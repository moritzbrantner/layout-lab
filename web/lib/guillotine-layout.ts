import { passage, planDoors, roomNeighbors, type Program, type Room } from "./room-layout";

type Region = Room & { ids: number[] };
type Cut = { axis: "x" | "y"; position: number; start: number; end: number };
type Witness = { rooms: Room[]; cuts: Cut[]; cost: number };

export function pinwheelProgram(variant: "pinwheel" | "expanded" = "pinwheel"): Program {
  return {
    width: variant === "expanded" ? 4 : 3,
    depth: 3,
    entranceY: 0,
    rooms: [
      { width: 2, depth: 1, target: { x: 0, y: 0 } },
      { width: 1, depth: 2, target: { x: 2, y: 0 } },
      { width: 2, depth: 1, target: { x: 1, y: 2 } },
      { width: 1, depth: 2, target: { x: 0, y: 1 } },
      { width: 1, depth: 1, target: { x: 1, y: 1 } },
    ],
    passages:
      variant === "expanded"
        ? [
            [0, 1],
            [1, 2],
            [2, 3],
            [0, 4],
          ]
        : [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
            [0, 4],
            [1, 4],
            [2, 4],
            [3, 4],
          ],
  };
}

function fits(p: Program, region: Region) {
  let area = 0;
  for (const id of region.ids) {
    const room = p.rooms[id];
    if (room.width > region.width || room.depth > region.depth) return false;
    if (
      id === 0 &&
      (region.x !== 0 || p.entranceY < region.y || p.entranceY >= region.y + region.depth)
    )
      return false;
    area += room.width * room.depth;
  }
  return area <= region.width * region.depth;
}

// Every full-span integer cut has two nonempty, ordered room subsets.
// A singleton leaf may contain unused cells on any side of its fixed-size room.
export function solveGuillotine(p: Program, budget: number) {
  const neighbors = roomNeighbors(p);
  if (p.rooms.length > 6)
    throw new RangeError("The guillotine experiment supports up to six rooms");
  if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError("Invalid work budget");
  const work = { partitions: 0, placements: 0 };
  const placed = new Map<number, Room>();
  const cuts: Cut[] = [];
  let interrupted = false;
  const result: { best: Witness | null } = { best: null };

  // Charge failed assignments too, so expensive cut/partition scans are bounded.
  function spend(kind: keyof typeof work) {
    if (work.partitions + work.placements >= budget) {
      interrupted = true;
      return false;
    }
    work[kind]++;
    return true;
  }

  function search(pending: Region[], cost: number) {
    if (result.best && cost >= result.best.cost) return;
    if (!pending.length) {
      result.best = { rooms: p.rooms.map((_, i) => placed.get(i)!), cuts: [...cuts], cost };
      return;
    }
    const [region, ...rest] = pending;
    const { x, y, width, depth, ids } = region;
    if (ids.length === 1) {
      const [id] = ids;
      const spec = p.rooms[id];
      for (let v = y; v <= y + depth - spec.depth; v++) {
        for (let u = x; u <= x + width - spec.width; u++) {
          if (!spend("placements")) return;
          if (id === 0 && (u !== 0 || p.entranceY < v || p.entranceY >= v + spec.depth)) continue;
          const room = { x: u, y: v, width: spec.width, depth: spec.depth };
          if ([...neighbors[id]].some((i) => placed.has(i) && !passage(room, placed.get(i)!)))
            continue;
          placed.set(id, room);
          search(rest, cost + Math.abs(u - spec.target.x) + Math.abs(v - spec.target.y));
          placed.delete(id);
          if (interrupted || result.best?.cost === 0) return;
        }
      }
      return;
    }
    for (const axis of ["x", "y"] as const) {
      const size = axis === "x" ? "width" : "depth";
      for (let offset = 1; offset < region[size]; offset++) {
        const position = region[axis] + offset;
        const cut = {
          axis,
          position,
          start: axis === "x" ? y : x,
          end: axis === "x" ? y + depth : x + width,
        };
        // Both labellings matter because the entrance and target origins have absolute positions.
        for (let mask = 1; mask < (1 << ids.length) - 1; mask++) {
          if (!spend("partitions")) return;
          const low = {
            ...region,
            [size]: offset,
            ids: ids.filter((_, i) => (mask & (1 << i)) !== 0),
          };
          const high = {
            ...region,
            [axis]: position,
            [size]: region[size] - offset,
            ids: ids.filter((_, i) => (mask & (1 << i)) === 0),
          };
          if (!fits(p, low) || !fits(p, high)) continue;
          cuts.push(cut);
          search([low, high, ...rest], cost);
          cuts.pop();
          if (interrupted || result.best?.cost === 0) return;
        }
      }
    }
  }

  const root = { x: 0, y: 0, width: p.width, depth: p.depth, ids: p.rooms.map((_, i) => i) };
  if (fits(p, root)) search([root], 0);
  const best = result.best;
  const status = interrupted
    ? best
      ? "feasible"
      : "unknown"
    : best
      ? "slicing optimum"
      : "no slicing layout";
  return {
    status,
    cost: best?.cost ?? null,
    rooms: best?.rooms ?? null,
    doors: best ? planDoors(p, best.rooms) : [],
    cuts: best?.cuts ?? [],
    work,
  };
}
