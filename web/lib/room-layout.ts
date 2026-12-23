import { solveFiniteLayout, type SearchMode, type Compatibility } from "./finite-layout-search";

type Point = { x: number; y: number };
export type Room = Point & { width: number; depth: number };
export type Program = {
  width: number;
  depth: number;
  entranceY: number;
  rooms: { width: number; depth: number; target: Point }[];
  passages: [number, number][];
};
// A unit doorway joins two grid cells. The exterior cell has x = -1.
export type Door = { from: Point; to: Point };

export function roomFixture(seed: number, width: number): Program {
  if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(width) || width < 3 || width > 12)
    throw new RangeError("Invalid floor plan parameters");
  return {
    width,
    depth: 4,
    entranceY: (seed >>> 0) % 4,
    rooms: [
      { width: 2, depth: 2, target: { x: 0, y: 1 } },
      { width: 2, depth: 2, target: { x: width - 2, y: 0 } },
      { width: 2 + ((seed >>> 1) % 2), depth: 2, target: { x: width - 2, y: 2 } },
    ],
    passages: [
      [0, 1],
      [1, 2],
    ],
  };
}

export function passage(a: Room, b: Room): Door | null {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y);
  if (y < Math.min(a.y + a.depth, b.y + b.depth)) {
    if (a.x + a.width === b.x || b.x + b.width === a.x)
      return { from: { x: x - 1, y }, to: { x, y } };
  }
  if (x < Math.min(a.x + a.width, b.x + b.width)) {
    if (a.y + a.depth === b.y || b.y + b.depth === a.y)
      return { from: { x, y: y - 1 }, to: { x, y } };
  }
  return null;
}

export function roomNeighbors(p: Program) {
  if (
    ![p.width, p.depth, p.entranceY].every(Number.isSafeInteger) ||
    p.width < 1 ||
    p.depth < 1 ||
    p.entranceY < 0 ||
    p.entranceY >= p.depth ||
    !p.rooms.length
  )
    throw new RangeError("Invalid envelope or entrance");
  if (
    p.rooms.some(
      (r) =>
        ![r.width, r.depth, r.target.x, r.target.y].every(Number.isSafeInteger) ||
        r.width < 1 ||
        r.depth < 1,
    )
  )
    throw new RangeError("Invalid room dimensions or target");
  const neighbors = p.rooms.map(() => new Set<number>());
  for (const [a, b] of p.passages) {
    if (
      ![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < p.rooms.length) ||
      a === b ||
      neighbors[a].has(b)
    )
      throw new RangeError("Invalid or repeated doorway in the program");
    neighbors[a].add(b);
    neighbors[b].add(a);
  }
  const reached = new Set([0]);
  for (const u of reached) for (const v of neighbors[u]) reached.add(v);
  if (reached.size !== p.rooms.length)
    throw new RangeError("The prescribed doors must connect every room");
  return neighbors;
}

export function solveRooms(
  p: Program,
  mode: SearchMode,
  budget: number,
  accept?: (rooms: Room[]) => boolean,
) {
  const neighbors = roomNeighbors(p);
  const positions = p.rooms.map((r, i) => {
    const choices: Room[] = [];
    for (let y = 0; y + r.depth <= p.depth; y++) {
      for (let x = 0; x + r.width <= p.width; x++) {
        if (i === 0 && (x !== 0 || p.entranceY < y || p.entranceY >= y + r.depth)) continue;
        choices.push({ x, y, width: r.width, depth: r.depth });
      }
    }
    return choices;
  });
  const costs = positions.map((choices, i) =>
    choices.map((r) => Math.abs(r.x - p.rooms[i].target.x) + Math.abs(r.y - p.rooms[i].target.y)),
  );
  const edges: Compatibility[] = [];
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const connected = neighbors[i].has(j);
      edges.push({
        left: i,
        right: j,
        allows: (left, right) => {
          const a = positions[i][left],
            b = positions[j][right];
          if (connected) return passage(a, b) !== null;
          return (
            a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.depth <= b.y ||
            b.y + b.depth <= a.y
          );
        },
      });
    }
  }
  const placed = (assignment: number[]) => assignment.map((v, i) => positions[i][v]);
  const result = solveFiniteLayout(
    { costs, edges },
    mode,
    budget,
    accept && ((a) => accept(placed(a))),
  );
  const rooms = result.assignment && placed(result.assignment);
  const doors = rooms ? planDoors(p, rooms) : [];
  return { ...result, rooms, doors };
}

export function planDoors(p: Program, rooms: Room[]): Door[] {
  return [
    { from: { x: -1, y: p.entranceY }, to: { x: 0, y: p.entranceY } },
    ...p.passages.map(([a, b]) => passage(rooms[a], rooms[b])!),
  ];
}

// Raster occupancy is exact for these integer rectangles. Reconstruct the
// graph by looking up the cells on the two sides of each proposed doorway.
export function inspectRooms(p: Program, rooms: Room[], doors: Door[]) {
  const errors: string[] = [];
  const grid = new Map<string, number>();
  let cost = 0;
  if (rooms.length !== p.rooms.length) errors.push("Room count differs from the program");
  rooms.forEach((r, i) => {
    const spec = p.rooms[i];
    if (
      !spec ||
      ![r.x, r.y, r.width, r.depth].every(Number.isSafeInteger) ||
      r.width !== spec.width ||
      r.depth !== spec.depth ||
      r.x < 0 ||
      r.y < 0 ||
      r.x + r.width > p.width ||
      r.y + r.depth > p.depth
    ) {
      errors.push(`Room ${i + 1} violates its dimensions or envelope`);
      return;
    }
    cost += Math.abs(r.x - spec.target.x) + Math.abs(r.y - spec.target.y);
    for (let y = r.y; y < r.y + r.depth; y++) {
      for (let x = r.x; x < r.x + r.width; x++) {
        const key = `${x},${y}`;
        if (grid.has(key)) errors.push(`Overlap at ${key}`);
        grid.set(key, i);
      }
    }
  });
  const links = new Map<number, Set<number>>();
  const owner = (q: Point) => (q.x === -1 && q.y === p.entranceY ? -1 : grid.get(`${q.x},${q.y}`));
  for (const { from, to } of doors) {
    const a = owner(from),
      b = owner(to);
    if (
      Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1 ||
      a === undefined ||
      b === undefined ||
      a === b
    ) {
      errors.push("Door must join two occupied neighbors or the entrance");
      continue;
    }
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!links.has(u)) links.set(u, new Set());
      links.get(u)!.add(v);
    }
  }
  if (!links.get(-1)?.has(0)) errors.push("Missing exterior entrance into room 1");
  for (const [a, b] of p.passages)
    if (!links.get(a)?.has(b)) errors.push(`Missing door between rooms ${a + 1} and ${b + 1}`);
  const reached = new Set([-1]);
  for (const u of reached) for (const v of links.get(u) ?? []) reached.add(v);
  if (p.rooms.some((_, i) => !reached.has(i))) errors.push("Room unreachable from entrance");
  return { errors, cost };
}
