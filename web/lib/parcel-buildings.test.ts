import { describe, expect, test } from "bun:test";

import { defaultDesign, designFile, parseDesignFile, type Design } from "./building-design";
import { parseBuildingProject, serializeBuildingProject } from "./building-project";
import {
  parcelFrame,
  placeBuildingVertex,
  solveParcelBuilding,
  type Parcel,
} from "./parcel-buildings";

describe("parcel building placement", () => {
  const cases: { name: string; plot: Parcel; threshold: (step: number) => [number, number] }[] = [
    {
      name: "west",
      plot: { min: [4, 6], max: [5, 8], door: [4, 7], road: [3, 7] },
      threshold: (s) => [3.5 * s, 7 * s],
    },
    {
      name: "east",
      plot: { min: [4, 6], max: [5, 8], door: [5, 7], road: [6, 7] },
      threshold: (s) => [5.5 * s, 7 * s],
    },
    {
      name: "north",
      plot: { min: [6, 4], max: [8, 5], door: [7, 4], road: [7, 3] },
      threshold: (s) => [7 * s, 3.5 * s],
    },
    {
      name: "south",
      plot: { min: [6, 4], max: [8, 5], door: [7, 5], road: [7, 6] },
      threshold: (s) => [7 * s, 5.5 * s],
    },
  ];

  for (const { name, plot, threshold } of cases) {
    for (const step of [2, 4]) {
      test(`${name} road at ${step} m spacing has a centered doorway and contained mesh`, () => {
        const { model, entry, transform, rooms } = solveParcelBuilding(
          name,
          parcelFrame(plot, step),
          123,
        );
        const [x, z] = threshold(step);
        expect(entry).toEqual([x, 123, z]);
        const vertices = model.meshes.flatMap((mesh) =>
          mesh.vertices.map(([x, y, z]) =>
            placeBuildingVertex(transform, [
              x * model.metresPerUnit,
              y * model.metresPerUnit,
              z * model.metresPerUnit,
            ]),
          ),
        );
        const xValues = vertices.map((v) => v[0]),
          zValues = vertices.map((v) => v[2]);
        expect(Math.min(...xValues)).toBeGreaterThanOrEqual((plot.min[0] - 0.5) * step);
        expect(Math.max(...xValues)).toBeLessThanOrEqual((plot.max[0] + 0.5) * step);
        expect(Math.min(...zValues)).toBeGreaterThanOrEqual((plot.min[1] - 0.5) * step);
        expect(Math.max(...zValues)).toBeLessThanOrEqual((plot.max[1] + 0.5) * step);
        expect(rooms.length).toBe(2);
        // Slice the exported wall surface 1.125 m above the threshold.
        // On the road-facing plane the nearest wall edges bracket a 0.5 m opening.
        const fixedAxis = plot.road[0] === plot.door[0] ? 2 : 0;
        const alongAxis = fixedAxis === 0 ? 2 : 0;
        const edges = model.meshes.flatMap((mesh) =>
          mesh.quads.flatMap((quad) => {
            const points = quad.map((index) => {
              const [x, y, z] = mesh.vertices[index];
              return placeBuildingVertex(transform, [
                x * model.metresPerUnit,
                y * model.metresPerUnit,
                z * model.metresPerUnit,
              ]);
            });
            const elevations = points.map((p) => p[1]);
            return points.every((p) => p[fixedAxis] === entry[fixedAxis]) &&
              Math.min(...elevations) < 124.125 &&
              Math.max(...elevations) > 124.125
              ? points.map((p) => p[alongAxis])
              : [];
          }),
        );
        const center = entry[alongAxis];
        expect(Math.max(...edges.filter((edge) => edge < center))).toBe(center - 0.25);
        expect(Math.min(...edges.filter((edge) => edge > center))).toBe(center + 0.25);
      });
    }
  }

  test("preserves a supplied project and rejects one whose entry cannot align", () => {
    const { plot } = cases[0];
    const frame = parcelFrame(plot, 4);
    const project = parseBuildingProject(
      serializeBuildingProject({
        name: "Custom",
        roomNames: ["Main"],
        program: {
          width: 3,
          depth: 4,
          entranceY: 2,
          rooms: [{ width: 3, depth: 4, target: { x: 0, y: 0 } }],
          passages: [],
        },
      }),
    );
    expect(solveParcelBuilding("west", frame, 20, project).project).toEqual(project);
    expect(() =>
      solveParcelBuilding("west", frame, 20, {
        ...project,
        program: { ...project.program, entranceY: 0 },
      }),
    ).toThrow("does not fit");
  });
  test("replays workbench room, bay, locked opening and pitch settings for a fitting design", () => {
    const { plot } = cases[0];
    const frame = parcelFrame(plot, 4);
    const { project } = solveParcelBuilding("Named workshop", frame, 0);
    const design: Design = {
      ...defaultDesign,
      preset: "custom",
      custom: project,
      pitch: 32,
      windowStart: 9,
      mode: "backtracking",
      repair: true,
      settings: { ...defaultDesign.settings, seed: 127, bay: 13 },
    };
    const solved = solveParcelBuilding("workshop", frame, 0, {
      design: parseDesignFile(designFile(design)),
    });
    expect(solved.project).toEqual(project);
    expect(solved.openings[0].start).toBe(9);
    expect(solved.pitch).toBe(32);
    expect(solved.model.roof.kind).toBe("gable");
    const roof = solved.model.meshes.find((mesh) => mesh.id === "roof");
    expect(Math.max(...(roof?.vertices ?? []).map((vertex) => vertex[1]))).toBeCloseTo(
      13 +
        Math.min(project.program.width, project.program.depth) * 4 * Math.tan((32 * Math.PI) / 180),
    );
  });

  test("rejects independent façades and authored envelopes that cannot align to the parcel", () => {
    const { plot } = cases[0];
    const frame = parcelFrame(plot, 4);
    expect(() =>
      solveParcelBuilding("workshop", frame, 0, { design: { ...defaultDesign, linked: false } }),
    ).toThrow("linked west elevation");
    const { project } = solveParcelBuilding("Workshop", frame, 0);
    expect(() =>
      solveParcelBuilding("workshop", frame, 0, {
        design: {
          ...defaultDesign,
          preset: "custom",
          custom: { ...project, program: { ...project.program, width: 10 } },
        },
      }),
    ).toThrow("does not fit");
  });
});
