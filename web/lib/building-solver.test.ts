import { expect, test } from "bun:test";
import { defaultDesign, roomProgram } from "./building-design";
import { runBuildingSolver, type BuildingSolverRequest } from "./building-solver";

test("elevation changes use the supplied room witness even with no room search budget", () => {
  const { program } = roomProgram(defaultDesign);
  const mode = "branch-and-bound";
  const roomResponse = runBuildingSolver({ kind: "rooms", program, mode, budget: 10_000 });
  if (roomResponse.kind !== "rooms" || !roomResponse.result.rooms) {
    throw new Error("Expected a solved workshop floor plan");
  }
  const elevationRequest = {
    kind: "elevation",
    program,
    rooms: roomResponse.result.rooms,
    mode,
    budget: 0,
    elevation: { kind: "linked", repair: false },
    bay: 8,
    windowStart: null,
  } satisfies BuildingSolverRequest;

  const initial = runBuildingSolver(elevationRequest);
  const edited = runBuildingSolver({ ...elevationRequest, windowStart: 2 });
  if (initial.kind !== "elevation" || edited.kind !== "elevation") {
    throw new Error("Expected an elevation from the supplied workshop rooms");
  }

  expect(initial.result.facade?.windows[0].lockedStart).toBeUndefined();
  expect(edited.result.facade?.windows[0].lockedStart).toBe(2);
  expect(edited.result.facade?.rooms.length).toBe(2);
  expect(edited.result.wall?.work.nodes).toBe(0);
});

test("door width changes linked elevation, preserves the floor, and survives repair and locks", () => {
  for (const preset of ["workshop", "courtyard"] as const) {
    const design = { ...defaultDesign, preset };
    const program = roomProgram(design).program;
    const floor = runBuildingSolver({ kind: "rooms", program, mode: design.mode, budget: 10000 });
    if (floor.kind !== "rooms" || !floor.result.rooms) throw new Error("Expected floor");
    const request = {
      kind: "elevation",
      program,
      rooms: floor.result.rooms,
      mode: design.mode,
      budget: 10000,
      elevation: { kind: "linked", repair: false },
      bay: 8,
      windowStart: null,
    } satisfies BuildingSolverRequest;
    const narrow = runBuildingSolver(request),
      wide = runBuildingSolver({ ...request, doorWidth: 4 });
    if (narrow.kind !== "elevation" || wide.kind !== "elevation")
      throw new Error("Expected elevation");
    expect(narrow.result.facade?.door).toEqual({ start: 11, end: 13 });
    expect(wide.result.facade?.door).toEqual({ start: 10, end: 14 });
    expect(wide.result.wall?.openings).not.toBeNull();
    expect(wide.result.facade?.rooms).toEqual(narrow.result.facade?.rooms);
    if (preset === "workshop") {
      const repaired = runBuildingSolver({
        ...request,
        doorWidth: 4,
        windowStart: 2,
        elevation: { kind: "linked", repair: true },
      });
      if (repaired.kind !== "elevation" || repaired.result.repaired?.status !== "feasible")
        throw new Error("Expected repaired plan");
      expect(repaired.result.repaired.facade.door).toEqual({ start: 10, end: 14 });
      expect(repaired.result.repaired.openings[0].start).toBe(2);
    }
  }
});
