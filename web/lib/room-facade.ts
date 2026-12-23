import { solveFacade, type Facade } from "./facade-layout";
import { doorSpan } from "./wall-assembly";
import { planDoors, solveRooms, type Program, type Room } from "./room-layout";

// West elevation. Each plan cell spans eight wall units. The fixed entry
// derives from the actual exterior door, and only rooms on this wall request glass.
export function westFacade(p: Program, rooms: Room[], bay: number, doorWidth = 2): Facade {
  if (!Number.isSafeInteger(bay) || bay <= 0) throw new RangeError("Invalid bay spacing");
  const scale = 8;
  const width = p.depth * scale;
  const frontage = rooms.flatMap((r, i) =>
    r.x === 0 ? [{ room: i, start: r.y * scale, end: (r.y + r.depth) * scale }] : [],
  );
  const anchors = Array.from({ length: Math.ceil(width / bay) }, (_, i) => i * bay);
  return {
    width,
    rooms: frontage,
    clearance: 1,
    posts: frontage.flatMap((r) =>
      [r.start, ...anchors.filter((x) => r.start < x && x < r.end), r.end].map((x) => ({
        start: Math.max(r.start, x - 1),
        end: Math.min(r.end, x + 1),
      })),
    ),
    door: doorSpan(p.entranceY * scale + 4, doorWidth),
    windows: frontage.map((r, i) => ({ room: i, width: 2, target: r.start + r.end })),
  };
}

// The west elevation depends only on these ordered frontages, the bay spacing
// and the entrance. One proved wall failure rules out all plans sharing it.
function frontageKey(rooms: Room[]) {
  return JSON.stringify(rooms.filter((r) => r.x === 0).map((r) => [r.y, r.depth]));
}

export function repairWestElevation(
  p: Program,
  bay: number,
  lockedStart: number | null,
  initial: Room[],
  budget: number,
  doorWidth = 2,
) {
  let remaining = budget;
  let proposals = 0;
  let rooms = initial;
  const rejected = new Set<string>();
  while (remaining > 0) {
    proposals++;
    const facade = westFacade(p, rooms, bay, doorWidth);
    if (lockedStart !== null) facade.windows[0].lockedStart = lockedStart;
    const wall = solveFacade(facade, "branch-and-bound", remaining);
    remaining -= wall.work.nodes;
    if (wall.openings)
      return {
        status: "feasible" as const,
        rooms,
        doors: planDoors(p, rooms),
        facade,
        openings: wall.openings,
        proposals,
        nodes: budget - remaining,
      };
    if (wall.status !== "infeasible") break;
    rejected.add(frontageKey(rooms));
    const floor = solveRooms(
      p,
      "branch-and-bound",
      remaining,
      (candidate) => !rejected.has(frontageKey(candidate)),
    );
    remaining -= floor.work.nodes;
    if (!floor.rooms) {
      return {
        status: floor.status === "infeasible" ? ("infeasible" as const) : ("unknown" as const),
        proposals,
        nodes: budget - remaining,
      };
    }
    rooms = floor.rooms;
  }
  return { status: "unknown" as const, proposals, nodes: budget - remaining };
}
