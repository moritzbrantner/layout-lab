import { describe, expect, test } from "bun:test";

import { parcelFrame, solveParcelBuilding } from "./parcel-buildings";
import {
  roadNode,
  siteGeometryLimits,
  siteTerrain,
  supportParcelShell,
  type SiteMesh,
} from "./parcel-site";

const plot = { min: [3, 2], max: [4, 3], door: [3, 2], road: [2, 2] } as const;
const shell = solveParcelBuilding("Parcel", parcelFrame(plot, 4), 0);

function expectClosedMesh({ faces }: SiteMesh) {
  const edges = new Map<string, number>();
  for (const face of faces) {
    for (const [i, start] of face.entries()) {
      const end = face[(i + 1) % face.length];
      const opposite = `${end},${start}`;
      if (!edges.delete(opposite)) {
        const edge = `${start},${end}`;
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
  }
  expect(edges.size).toBe(0);
}

describe("parcel site geometry", () => {
  test("finds bounds at terrain triangle diagonals inside a clipped rectangle edge", () => {
    const terrain = siteTerrain(1, 2, 2, (x, z) => (x === z ? 1 : 0));
    const range = terrain.range({ min: [0.2, 0.1], max: [0.4, 0.9] });
    expect(range.min).toBeCloseTo(0.3);
    expect(range.max).toBe(1);
  });

  test("founds the slab and generates closed stairs that align with the road and door", () => {
    const terrain = siteTerrain(4, 8, 8, (x) => x / 5);
    const road = roadNode(terrain, plot.road);
    const supported = supportParcelShell(shell, plot, terrain, road);
    const { foundation, access } = supported;
    expect(foundation.evidence.topY).toBeCloseTo(supported.shell.entry[1] - 0.25);
    expect(foundation.evidence.slabClearance).toBeCloseTo(siteGeometryLimits.shellClearance);
    expect(foundation.evidence.embedment).toBeCloseTo(siteGeometryLimits.buriedDepth);
    expect(access.evidence.kind).toBe("stairs");
    expect(access.evidence.end).toEqual(supported.shell.entry);
    expect(access.evidence.start).toEqual([8.5, road.y, 8]);
    expect(access.evidence.width).toBe(0.5);
    expect(access.evidence.risers * access.evidence.riser).toBeCloseTo(access.evidence.rise);
    expect(
      (access.evidence.risers - 1) * access.evidence.tread + access.evidence.topLanding,
    ).toBeCloseTo(access.evidence.run);
    expect(access.evidence.terrainClearance).toBeGreaterThan(0);
    expectClosedMesh(road.mesh);
    expectClosedMesh(foundation.mesh);
    expectClosedMesh(access.mesh);
  });

  test("produces a descending stair when the road is higher than the shell", () => {
    const terrain = siteTerrain(4, 8, 8, (x) => -x);
    const { access } = supportParcelShell(shell, plot, terrain, roadNode(terrain, plot.road));
    expect(access.evidence.kind).toBe("stairs");
    expect(access.evidence.riser).toBeLessThan(0);
    expectClosedMesh(access.mesh);
  });

  test("produces a shallow ramp on a suitably aligned slope", () => {
    const terrain = siteTerrain(4, 8, 8, (x) => -x * 0.3);
    const { access } = supportParcelShell(shell, plot, terrain, roadNode(terrain, plot.road));
    expect(access.evidence.kind).toBe("ramp");
    expect(access.evidence.maxGrade).toBeLessThanOrEqual(siteGeometryLimits.maxRampGrade);
    expectClosedMesh(access.mesh);
  });

  test("reports when the available approach cannot fit the rise", () => {
    const terrain = siteTerrain(4, 8, 8, (x) => x * 2);
    expect(() => supportParcelShell(shell, plot, terrain, roadNode(terrain, plot.road))).toThrow(
      "exceeds the ramp or stair limits",
    );
  });
});
