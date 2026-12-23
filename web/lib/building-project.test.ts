import { describe, expect, test } from "bun:test";
import {
  parseBuildingProject,
  serializeBuildingProject,
  validateBuildingProject,
  type BuildingProject,
} from "./building-project";
import { pinwheelProgram } from "./guillotine-layout";
import { inspectRooms, roomFixture, solveRooms } from "./room-layout";

const seeded: BuildingProject = {
  name: "Courtyard – west wing",
  roomNames: ["Entry", "Dining", "Kitchen"],
  program: roomFixture(5, 6),
};

describe("room program files", () => {
  test("round-trips edits and every starting preset", () => {
    const edited: BuildingProject = {
      name: "Two rooms",
      roomNames: ["Hall", "Studio"],
      program: {
        width: 4,
        depth: 3,
        entranceY: 2,
        rooms: [
          { width: 2, depth: 2, target: { x: 0, y: 1 } },
          { width: 2, depth: 1, target: { x: 2, y: 1 } },
        ],
        passages: [[1, 0]],
      },
    };
    const pinwheel = {
      name: "Pinwheel",
      roomNames: ["Entry", "Den", "Workshop", "Studio", "Pantry"],
      program: pinwheelProgram(),
    };
    for (const project of [
      edited,
      seeded,
      pinwheel,
      { ...pinwheel, program: pinwheelProgram("expanded") },
    ]) {
      expect(parseBuildingProject(serializeBuildingProject(project))).toEqual(project);
    }
    const imported = parseBuildingProject(serializeBuildingProject(edited));
    const solved = solveRooms(imported.program, "branch-and-bound", 10_000);
    expect(solved.rooms).not.toBeNull();
    expect(inspectRooms(imported.program, solved.rooms ?? [], solved.doors).errors).toEqual([]);
  });

  test("rejects malformed, unsupported and oversized files", () => {
    expect(() => parseBuildingProject("{")).toThrow("invalid JSON");
    expect(() =>
      parseBuildingProject(
        serializeBuildingProject(seeded).replace('"version": 1', '"version": 2'),
      ),
    ).toThrow("supported Layout Lab");
    expect(() => parseBuildingProject(" ".repeat(32_769))).toThrow("at most 32 KB");
  });

  test("rejects malformed and out-of-range program data", () => {
    expect(() => validateBuildingProject({ ...seeded, roomNames: ["Entry"] })).toThrow(
      "one name for each room",
    );
    expect(() =>
      validateBuildingProject({ ...seeded, roomNames: [" ", "Dining", "Kitchen"] }),
    ).toThrow("Room 1 name");
    expect(() =>
      validateBuildingProject({ ...seeded, program: { ...seeded.program, width: 13 } }),
    ).toThrow("Envelope width");
    expect(() =>
      validateBuildingProject({ ...seeded, program: { ...seeded.program, entranceY: 4 } }),
    ).toThrow("West entrance row");
    expect(() =>
      validateBuildingProject({
        ...seeded,
        program: { ...seeded.program, rooms: Array(7).fill(seeded.program.rooms[0]) },
      }),
    ).toThrow("1–6 rooms");
    const rooms = seeded.program.rooms.map((room) => ({ ...room, target: { x: NaN, y: 0 } }));
    expect(() =>
      validateBuildingProject({ ...seeded, program: { ...seeded.program, rooms } }),
    ).toThrow("target X");
  });

  test("requires unique door pairs that connect every room", () => {
    for (const [passages, message] of [
      [[[0, 1]], "connect every room"],
      [
        [
          [0, 1],
          [1, 0],
        ],
        "repeated doorway",
      ],
      [
        [
          [0, 0],
          [1, 2],
        ],
        "Invalid or repeated doorway",
      ],
      [
        [
          [0, 3],
          [1, 2],
        ],
        "room index",
      ],
      [[[0, 1, 2]], "two room indices"],
    ] as const) {
      expect(() =>
        validateBuildingProject({ ...seeded, program: { ...seeded.program, passages } }),
      ).toThrow(message);
    }
  });
});
