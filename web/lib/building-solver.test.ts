import {expect, test} from "bun:test";
import {defaultDesign, roomProgram} from "./building-design";
import {runBuildingSolver, type BuildingSolverRequest} from "./building-solver";

test("elevation changes use the supplied room witness even with no room search budget", () => {
  const {program} = roomProgram(defaultDesign);
  const mode = "branch-and-bound";
  const roomResponse = runBuildingSolver({kind: "rooms", program, mode, budget: 10_000});
  if (roomResponse.kind !== "rooms" || !roomResponse.result.rooms) {
    throw new Error("Expected a solved workshop floor plan");
  }
  const elevationRequest = {
    kind: "elevation",
    program,
    rooms: roomResponse.result.rooms,
    mode,
    budget: 0,
    elevation: {kind: "linked", repair: false},
    bay: 8,
    windowStart: null,
  } satisfies BuildingSolverRequest;

  const initial = runBuildingSolver(elevationRequest);
  const edited = runBuildingSolver({...elevationRequest, windowStart: 2});
  if (initial.kind !== "elevation" || edited.kind !== "elevation") {
    throw new Error("Expected an elevation from the supplied workshop rooms");
  }

  expect(initial.result.facade?.windows[0].lockedStart).toBeUndefined();
  expect(edited.result.facade?.windows[0].lockedStart).toBe(2);
  expect(edited.result.facade?.rooms.length).toBe(2);
  expect(edited.result.wall?.work.nodes).toBe(0);
});
