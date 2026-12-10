import {describe, expect, test} from "bun:test";
import corpus from "./spatial-cases.json";
import {facadeFixture, inspectFacade, solveFacade} from "../lib/facade-layout";
import {inspectRooms, roomFixture, solveRooms} from "../lib/room-layout";
import {solveFiniteLayout, type Compatibility} from "../lib/finite-layout-search";

describe("architectural reference certificates", () => {
  for (const c of corpus) test(`replay seed ${c.seed}`, () => {
    const facade = facadeFixture(c.seed, 4 + c.seed % 7, c.seed % 5);
    const plan = roomFixture(c.seed, 3 + c.seed % 5);
    expect(facade).toEqual(c.facade);
    expect(c.program).toEqual(plan);
    for (const mode of ["backtracking", "branch-and-bound"] as const) {
      const wall = solveFacade(facade, mode, 100000);
      expect(wall.status).toBe(c.facadeCost === null ? "infeasible" : "optimal");
      expect(wall.cost).toBe(c.facadeCost);
      if (wall.openings) expect(inspectFacade(facade, wall.openings)).toEqual({errors: [], cost: wall.cost!});
      const floor = solveRooms(plan, mode, 100000);
      expect(floor.status).toBe(c.roomCost === null ? "infeasible" : "optimal");
      expect(floor.cost).toBe(c.roomCost);
      if (floor.rooms) expect(inspectRooms(plan, floor.rooms, floor.doors)).toEqual({errors: [], cost: floor.cost!});
    }
  });
});

test("geometric checkers reject corrupted dimensions, room assignment, intersections and disconnected doors", () => {
  const f = facadeFixture(1, 10, 2);
  const wall = solveFacade(f, "branch-and-bound", 10000);
  const windows = wall.openings!;
  for (const corrupt of [[], [f.door, windows[1]], [windows[0], windows[0]], [{start: 4, end: 4.5}, windows[1]]])
    expect(inspectFacade(f, corrupt).errors.length).toBeGreaterThan(0);
  const p = roomFixture(0, 6);
  const floor = solveRooms(p, "branch-and-bound", 10000);
  const rooms = floor.rooms!;
  expect(inspectRooms(p, rooms, floor.doors.slice(1)).errors).toContain("Missing exterior entrance into room 1");
  expect(inspectRooms(p, rooms, floor.doors.slice(0, -1)).errors).toContain("Room unreachable from entrance");
  expect(inspectRooms(p, [rooms[0], rooms[0], rooms[2]], floor.doors).errors.some(e => e.includes("Overlap"))).toBe(true);
});

test("all binary tables on two edges of a three-variable chain match raw Cartesian enumeration", () => {
  const costs = [[0, 3], [2, -1], [1, 0]];
  for (let mask = 0; mask < 256; mask++) {
    const edges: Compatibility[] = [0, 1].map(i => ({
      left: i, right: i+1, allows: (a, b) => !!(mask & (1 << (i*4 + a*2 + b))),
    }));
    const scores = [];
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
      const bit0 = (mask >> (2*a + b)) % 2, bit1 = (mask >> (4 + 2*b + c)) % 2;
      if (bit0 && bit1) scores.push(costs[0][a] + costs[1][b] + costs[2][c]);
    }
    const result = solveFiniteLayout({costs, edges}, "branch-and-bound", 30);
    expect(result.cost).toBe(scores.length ? Math.min(...scores) : null);
    expect(result.status).toBe(scores.length ? "optimal" : "infeasible");
  }
});

test("budgets and greedy dead ends never certify absence; an arc-consistent odd cycle needs search", () => {
  const model = {costs: [[0,1],[0,2]], edges: [{left: 0, right: 1, allows: (a: number) => a === 1}]};
  expect(solveFiniteLayout(model, "greedy", 20).status).toBe("heuristic failure");
  expect(solveFiniteLayout(model, "branch-and-bound", 1).status).toBe("unknown");
  const bounded = solveFiniteLayout(model, "branch-and-bound", 3);
  expect(bounded.status).toBe("feasible");
  expect(bounded.cost).toBe(1);
  expect(bounded.bound).toBeLessThanOrEqual(bounded.cost!);
  const cycle = {costs: [[0,0],[0,0],[0,0]], edges: [0,1,2].map(i => ({
    left: i, right: (i+1)%3, allows: (a: number,b: number) => a !== b,
  }))};
  const result = solveFiniteLayout(cycle, "branch-and-bound", 20);
  expect(result.status).toBe("infeasible");
  expect(result.work.nodes).toBeGreaterThan(1);
});

test("the west wall inherits the real entrance and frontages; a locked window survives a preference edit", async () => {
  const {westFacade} = await import("../lib/room-facade");
  const p = roomFixture(5, 6);
  const floor = solveRooms(p, "branch-and-bound", 10000);
  const f = westFacade(p, floor.rooms!, 8);
  expect(f.door.start).toBe(floor.doors[0].to.y * 8 + 3);
  expect(f.rooms.map(r => [r.start, r.end])).toEqual(floor.rooms!.filter(r => r.x === 0).map(r => [r.y*8,(r.y+r.depth)*8]));
  const first = solveFacade(f, "branch-and-bound", 10000);
  const old = first.openings![0].start;
  f.windows[0] = {...f.windows[0], target: 0, lockedStart: old};
  const fixed = solveFacade(f, "branch-and-bound", 10000);
  expect(fixed.openings![0].start).toBe(old);
  f.windows[0].lockedStart = f.door.start;
  expect(solveFacade(f, "branch-and-bound", 10000).status).toBe("infeasible");
  expect(inspectFacade(f, fixed.openings!).errors.join(" ")).toContain("locked");
});

test("MiniZinc Challenge rpp05_true, including the unit square, in each admissible container", async () => {
  const {cases} = (await import("./rpp05-cases.json")).default;
  for (const {width, height, feasible} of cases) {
    const sizes = [1,2,3,4,5];
    const slots = sizes.map(n => Array.from({length: (width-n+1)*(height-n+1)}, (_, i) =>
      ({x: i%(width-n+1), y: Math.floor(i/(width-n+1))})));
    const edges: Compatibility[] = [];
    for (let a = 0; a < sizes.length; a++) for (let b = a+1; b < sizes.length; b++) {
      edges.push({left: a, right: b, allows: (u,v) => {
        const p = slots[a][u], q = slots[b][v];
        return p.x+sizes[a] <= q.x || q.x+sizes[b] <= p.x || p.y+sizes[a] <= q.y || q.y+sizes[b] <= p.y;
      }});
    }
    const result = solveFiniteLayout({costs: slots.map(s => s.map(() => 0)), edges}, "branch-and-bound", 100000);
    expect(result.status).toBe(feasible ? "optimal" : "infeasible");
    if (result.assignment) {
      const covered = new Set<number>();
      result.assignment.forEach((v,i) => {
        const p = slots[i][v];
        for (let y = p.y; y < p.y+sizes[i]; y++) for (let x = p.x; x < p.x+sizes[i]; x++) covered.add(y*width+x);
      });
      expect(covered.size).toBe(55);
    }
  }
});

test("the input contract rejects disconnected door programs and invalid dimensions", () => {
  const p = roomFixture(2, 5);
  expect(() => solveRooms({...p, passages: [[0, 1]]}, "branch-and-bound", 100)).toThrow("connect every room");
  const f = facadeFixture(1, 8, 2);
  expect(() => solveFacade({...f, posts: [{start: 2, end: 1}]}, "greedy", 100)).toThrow("wall span");
});

test("failed glazing feeds back into the plan and keeps the original entrance and local lock", async () => {
  const {repairWestElevation, westFacade} = await import("../lib/room-facade");
  const p = roomFixture(1, 4);
  const original = solveRooms(p, "branch-and-bound", 10000).rooms!;
  const wall = westFacade(p, original, 7);
  wall.windows[0].lockedStart = 2;
  expect(solveFacade(wall, "branch-and-bound", 10000).status).toBe("infeasible");
  expect(repairWestElevation(p, 7, 2, original, 1).status).toBe("unknown");
  const repair = repairWestElevation(p, 7, 2, original, 10000);
  expect(repair.status).toBe("feasible");
  if (repair.status !== "feasible") throw new Error("Missing alternative");
  expect(repair.openings[0].start).toBe(2);
  expect(inspectRooms(p, repair.rooms, repair.doors).errors).toEqual([]);
  expect(inspectFacade(repair.facade, repair.openings).errors).toEqual([]);
  expect(repair.rooms).not.toEqual(original);
  expect(repairWestElevation(p, 7, 100, original, 10000).status).toBe("infeasible");
});
