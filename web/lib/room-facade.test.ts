import { expect, test } from "bun:test";
import { roomProgram, defaultDesign } from "./building-design";
import { solveFacade } from "./facade-layout";
import { westFacade } from "./room-facade";
import { solveRooms } from "./room-layout";

test("linked door widths are centered, and collisions with posts are rejected", () => {
  const program = roomProgram(defaultDesign).program;
  const { rooms } = solveRooms(program, "branch-and-bound", 10000);
  if (!rooms) throw new Error("Expected a floor plan");
  const wide = westFacade(program, rooms, 8, 4);
  expect(wide.door).toEqual({ start: 10, end: 14 });
  expect(solveFacade(wide, "branch-and-bound", 10000).openings).not.toBeNull();
  expect(
    solveFacade(
      { ...wide, posts: [...wide.posts, { start: 11, end: 12 }] },
      "branch-and-bound",
      10000,
    ).status,
  ).toBe("infeasible");
  expect(() => westFacade(program, rooms, 8, 3)).toThrow("Door width");
});
