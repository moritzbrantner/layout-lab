import { solveFiniteLayout, type Compatibility, type SearchMode } from "./finite-layout-search";

export type Span = { start: number; end: number };
export type Facade = {
  width: number;
  rooms: Span[]; // Ordered exterior wall intervals of occupied rooms.
  posts: Span[];
  door: Span;
  windows: { room: number; width: number; target: number; lockedStart?: number }[]; // target in doubled centre coordinates
  clearance: number;
};

export function facadeFixture(seed: number, bay: number, count: number): Facade {
  if (
    ![seed, bay, count].every(Number.isSafeInteger) ||
    bay < 2 ||
    bay > 16 ||
    count < 0 ||
    count > 8
  )
    throw new RangeError("Invalid façade parameters");
  const width = bay * 4;
  const mid = bay * 2;
  const rooms = [
    { start: 0, end: mid },
    { start: mid, end: width },
  ];
  const posts = Array.from({ length: 5 }, (_, i) => ({
    start: Math.max(0, i * bay - 1),
    end: Math.min(width, i * bay + 1),
  }));
  const windows = Array.from({ length: count }, (_, i) => {
    const room = i % rooms.length;
    const value = Math.imul((seed ^ (i + 1)) >>> 0, 2654435761) >>> 0;
    return { room, width: 2 + (value % 2), target: 2 * rooms[room].start + 2 * (value % mid) };
  });
  return { width, rooms, posts, door: { start: 1, end: 3 }, windows, clearance: 1 };
}

// All intervals are half-open. Subtract occupied extents first, then enumerate
// only starts that fit in a remaining connected interval.
function subtract(free: Span[], blocked: Span): Span[] {
  return free.flatMap((s) => {
    if (s.end <= blocked.start || s.start >= blocked.end) return [s];
    const parts: Span[] = [];
    if (s.start < blocked.start) parts.push({ start: s.start, end: blocked.start });
    if (s.end > blocked.end) parts.push({ start: blocked.end, end: s.end });
    return parts;
  });
}

export function solveFacade(f: Facade, mode: SearchMode, budget: number) {
  if (
    !Number.isSafeInteger(f.width) ||
    f.width <= 0 ||
    !Number.isSafeInteger(f.clearance) ||
    f.clearance < 0
  )
    throw new RangeError("Invalid wall width or clearance");
  if (
    [...f.rooms, ...f.posts, f.door].some(
      (s) =>
        ![s.start, s.end].every(Number.isSafeInteger) ||
        s.start < 0 ||
        s.start >= s.end ||
        s.end > f.width,
    )
  )
    throw new RangeError("Invalid wall span");
  if (
    f.windows.some(
      (w) =>
        ![w.room, w.width, w.target].every(Number.isSafeInteger) ||
        w.room < 0 ||
        w.room >= f.rooms.length ||
        w.width <= 0 ||
        (w.lockedStart !== undefined && !Number.isSafeInteger(w.lockedStart)),
    )
  )
    throw new RangeError("Invalid window program");
  const validDoor =
    f.rooms.some((r) => r.start <= f.door.start && f.door.end <= r.end) &&
    f.posts.every((p) => p.end <= f.door.start || p.start >= f.door.end);
  const expanded = [...f.posts, f.door].map((s) => ({
    start: s.start - f.clearance,
    end: s.end + f.clearance,
  }));
  const free = f.rooms.map((room) => expanded.reduce(subtract, [room]));
  const starts = f.windows.map((w) =>
    free[w.room].flatMap((s) =>
      Array.from({ length: Math.max(0, s.end - s.start - w.width + 1) }, (_, n) => s.start + n),
    ),
  );
  for (const [i, w] of f.windows.entries()) {
    if (w.lockedStart !== undefined) starts[i] = starts[i].filter((x) => x === w.lockedStart);
  }
  const costs = starts.map((values, i) =>
    values.map((x) => Math.abs(2 * x + f.windows[i].width - f.windows[i].target)),
  );
  // A fixed door that intersects a post makes even the zero-window program infeasible.
  if (!validDoor) costs.push([]);
  const edges: Compatibility[] = [];
  for (let i = 0; i < starts.length; i++) {
    for (let j = i + 1; j < starts.length; j++) {
      edges.push({
        left: i,
        right: j,
        allows: (a, b) => {
          const x = starts[i][a],
            y = starts[j][b];
          return (
            x + f.windows[i].width + f.clearance <= y || y + f.windows[j].width + f.clearance <= x
          );
        },
      });
    }
  }
  const result = solveFiniteLayout({ costs, edges }, mode, budget);
  const openings =
    result.assignment?.map((choice, i) => {
      const start = starts[i][choice];
      return { start, end: start + f.windows[i].width };
    }) ?? null;
  return { ...result, openings, free };
}

// Independent verifier reads the original wall and the proposed opening extents.
export function inspectFacade(f: Facade, openings: Span[]) {
  const errors: string[] = [];
  let cost = 0;
  if (openings.length !== f.windows.length)
    errors.push("Window count differs from the room program");
  const gap = (a: Span, b: Span) => Math.max(a.start - b.end, b.start - a.end);
  if (
    !f.rooms.some((r) => r.start <= f.door.start && f.door.end <= r.end) ||
    f.posts.some((p) => gap(f.door, p) < 0)
  )
    errors.push("Door falls outside a room or through a post");
  openings.forEach((s, i) => {
    const w = f.windows[i];
    if (!w) return;
    const room = f.rooms[w.room];
    if (w.lockedStart !== undefined && s.start !== w.lockedStart)
      errors.push(`Window ${i + 1} moved from its locked position`);
    if (
      ![s.start, s.end].every(Number.isSafeInteger) ||
      s.end - s.start !== w.width ||
      s.start < 0 ||
      s.end > f.width ||
      s.start < room.start ||
      s.end > room.end
    )
      errors.push(`Window ${i + 1} violates its room or dimensions`);
    if ([...f.posts, f.door, ...openings.slice(0, i)].some((other) => gap(s, other) < f.clearance))
      errors.push(`Window ${i + 1} violates clearance`);
    cost += Math.abs(s.start + s.end - w.target);
  });
  return { errors, cost };
}
