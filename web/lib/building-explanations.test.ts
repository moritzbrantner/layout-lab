import { describe, expect, test } from "bun:test";
import { defaultDesign, roomProgram } from "./building-design";
import { explainMissingPlan } from "./building-explanations";
import { solveRooms, type Program } from "./room-layout";

const { program, roomNames } = roomProgram(defaultDesign);
const explain = (changed: Program, budget = 10_000) => {
  const { rooms, status } = solveRooms(changed, "branch-and-bound", budget);
  expect(rooms).toBeNull();
  return explainMissingPlan(changed, roomNames, status);
};

describe("why there is no floor plan", () => {
  test("names a room that is larger than the outline", () => {
    const rooms = program.rooms.with(1, { ...program.rooms[1]!, width: 5 });
    expect(explain({ ...program, rooms })).toStartWith("Office is larger than the outline");
  });

  test("compares the areas in square metres", () => {
    const rooms = program.rooms.map((room) => ({ ...room, width: 4 }));
    expect(explain({ ...program, rooms })).toContain("need 112 m², but the outline has only 64 m²");
  });

  test("blames the doors when the rooms fit by area", () => {
    // Four rooms of a quarter each: opposite corners never share a wall.
    const rooms = program.rooms.map((room) => ({ ...room, width: 2, depth: 2 }));
    expect(explain({ ...program, entranceY: 0, rooms })).toContain("required door");
  });

  test("does not call a plan impossible when the budget ran out", () => {
    expect(explain(program, 0)).toContain("work budget ran out");
  });
});
