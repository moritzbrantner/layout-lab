import {expect, test} from "bun:test";
import {pinwheelProgram, solveGuillotine} from "../lib/guillotine-layout";
import {inspectRooms, roomFixture, solveRooms, type Program} from "../lib/room-layout";
import corpus from "./spatial-cases.json";

// Independently replay the drawn cut segments against the room witness. Every cut
// has to span one current leaf and the final leaves must each contain one room.
function validCuts(p: Program, result: ReturnType<typeof solveGuillotine>) {
  if (!result.rooms) return false;
  const leaves = [{x: 0, y: 0, width: p.width, depth: p.depth}];
  for (const cut of result.cuts) {
    const {axis, start, end, position} = cut;
    const other = axis === "x" ? "y" : "x";
    const length = axis === "x" ? "width" : "depth";
    const breadth = axis === "x" ? "depth" : "width";
    const i = leaves.findIndex(r => r[axis] < position && position < r[axis] + r[length]
      && r[other] === start && start + r[breadth] === end);
    if (i < 0) return false;
    const r = leaves[i];
    leaves.splice(i, 1, {...r, [length]: position - r[axis]},
      {...r, [axis]: position, [length]: r[axis] + r[length] - position});
  }
  return leaves.length === result.rooms.length && leaves.every(leaf =>
    result.rooms!.filter(r => r.x >= leaf.x && r.y >= leaf.y && r.x + r.width <= leaf.x + leaf.width
      && r.y + r.depth <= leaf.y + leaf.depth).length === 1);
}

test("slicing optima match the independent CP-SAT and raw cell optima for all three-room fixtures", () => {
  for (const c of corpus) {
    const p = roomFixture(c.seed, c.program.width);
    const result = solveGuillotine(p, 100000);
    expect(result.cost).toBe(c.roomCost);
    expect(result.status).toBe(c.roomCost === null ? "no slicing layout" : "slicing optimum");
    if (result.rooms) {
      expect(inspectRooms(p, result.rooms, result.doors)).toEqual({errors: [], cost: result.cost!});
      expect(validCuts(p, result)).toBe(true);
    }
  }
});

test("a five-room interlocking pinwheel admits doors and a zero-cost layout but no first cut", () => {
  const p = pinwheelProgram();
  const floor = solveRooms(p, "branch-and-bound", 10000);
  expect(floor.status).toBe("optimal");
  expect(inspectRooms(p, floor.rooms!, floor.doors)).toEqual({errors: [], cost: 0});
  expect(solveGuillotine(p, 10000).status).toBe("no slicing layout");
  expect(solveGuillotine(p, 1).status).toBe("unknown");
});

test("the enlarged envelope and four doors admit a slicing plan with a strict objective gap", () => {
  const p = pinwheelProgram("expanded");
  const unrestricted = solveRooms(p, "branch-and-bound", 10000);
  const slicing = solveGuillotine(p, 100000);
  expect(unrestricted.cost).toBe(0);
  expect(slicing.status).toBe("slicing optimum");
  expect(inspectRooms(p, slicing.rooms!, slicing.doors)).toEqual({errors: [], cost: 3});
  expect(slicing.cost).toBe(3);
  expect(validCuts(p, slicing)).toBe(true);
});

test("cut replay rejects truncated or misplaced segments; a partial search preserves a verified incumbent", () => {
  const p = roomFixture(5, 6);
  const reference = solveGuillotine(p, 10000);
  const units = reference.work.partitions + reference.work.placements;
  const partial = solveGuillotine(p, units - 1);
  expect(partial.status).toBe("feasible");
  expect(partial.work.partitions + partial.work.placements).toBe(units - 1);
  expect(partial).toEqual(solveGuillotine(p, units - 1));
  expect(inspectRooms(p, partial.rooms!, partial.doors)).toEqual({errors: [], cost: partial.cost!});
  expect(validCuts(p, partial)).toBe(true);
  expect(validCuts(p, {...partial, cuts: partial.cuts.slice(1)})).toBe(false);
  expect(validCuts(p, {...partial, cuts: partial.cuts.map(c => ({...c, end: c.start}))})).toBe(false);
});

test("one-unit required doors support a six-room corridor in both reflected orientations", () => {
  for (const reverse of [false, true]) {
    const p: Program = {width: 1, depth: 6, entranceY: reverse ? 5 : 0,
      rooms: Array.from({length: 6}, (_, i) => ({width: 1, depth: 1, target: {x: 0, y: reverse ? 5-i : i}})),
      passages: [[0,1],[1,2],[2,3],[3,4],[4,5]]};
    const result = solveGuillotine(p, 100000);
    expect(result.status).toBe("slicing optimum");
    expect(inspectRooms(p, result.rooms!, result.doors)).toEqual({errors: [], cost: 0});
    expect(validCuts(p, result)).toBe(true);
  }
});
