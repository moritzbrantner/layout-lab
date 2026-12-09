import { describe, expect, test } from "bun:test";

import { buildingObj } from "./building-model";
import terrainFixture from "./fixtures/worldgen-terrain-patch.json";
import { runProceduralNode } from "./procedural-nodes";
import { parseTerrainPatch, terrainPatchGeometry, terrainPatchSurface } from "./procedural-terrain";

const twoByTwo = {
  format: "layout-lab.terrain-patch", version: 1,
  source: { digest: "b762d0350805f100", lattice: { origin: [4, -5], step: 200, columns: 8, rows: 8 } },
  column: 3, row: 4, columns: 2, rows: 2,
};

function patch(heightsMm: number[]) {
  return parseTerrainPatch(JSON.stringify({ ...twoByTwo, heightsMm }));
}

describe("registered terrain patches", () => {
  test("samples an analytic plane in metres and includes the last world-space vertex", () => {
    const plane = patch([1000, 3000, 4000, 6000]);
    const terrain = terrainPatchSurface(plane);
    expect(terrain.sample(0.25, 1.5)).toBeCloseTo(1 + 0.25 + 1.5 * 1.5);
    expect(terrain.sample(1.75, 0.75)).toBeCloseTo(1 + 1.75 + 1.5 * 0.75);
    expect(terrain.sample(2, 2)).toBe(6);
    expect(terrainPatchGeometry(plane).bounds).toEqual({ min: [0, 1, 0], max: [2, 6, 2] });
    expect(() => terrain.sample(2.001, 1)).toThrow("outside the terrain patch");
  });

  test("shares the parcel NW–SE diagonal on a nonplanar saddle", () => {
    const saddle = patch([0, 0, 0, 4000]);
    const surface = terrainPatchSurface(saddle);
    const geometry = terrainPatchGeometry(saddle);
    expect(geometry.meshes[0].vertices).toEqual([[0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 4, 2]]);
    expect(geometry.meshes[0].triangles).toEqual([[0, 2, 3], [0, 3, 1]]);
    expect(surface.sample(1.5, 0.5)).toBe(1);
    expect(surface.sample(0.5, 1.5)).toBe(1);
    expect(surface.sample(1, 1)).toBe(2);
    expect(surface.range({ min: [0.5, 0.5], max: [1.5, 1.5] })).toEqual({ min: 1, max: 3 });
    expect(buildingObj(geometry)).toContain("\nf 1 3 4\nf 1 4 2\n");
  });

  test("resolves measured coordinates and drives translation while merging real triangle faces", () => {
    const terrain = runProceduralNode("terrain-patch", {}, {}).outputs.terrain;
    if (terrain.type !== "terrain") {
      throw new Error("Expected a terrain patch");
    }
    expect(terrain.value).toEqual(parseTerrainPatch(JSON.stringify(terrainFixture)));
    const x = runProceduralNode("number", { value: 16 }, {}).outputs.value;
    const height = runProceduralNode("terrain-height", { x: 0, z: 16 }, { terrain, x }).outputs.height;
    expect(height).toEqual({ type: "number", value: 51.43 });
    const geometry = runProceduralNode("terrain-mesh", {}, { terrain }).outputs.geometry;
    const box = runProceduralNode("box", {}, {}).outputs.geometry;
    const placed = runProceduralNode("transform", { x: 16, z: 16 }, { geometry: box, y: height }).outputs.geometry;
    if (placed.type !== "geometry") {
      throw new Error("Expected box geometry");
    }
    expect(placed.value.bounds.min).toEqual([16, 51.43, 16]);
    const repeated = runProceduralNode("repeat", { count: 2, axis: "x", spacing: 44 }, { geometry }).outputs.geometry;
    const merged = runProceduralNode("merge", {}, { a: repeated, b: placed }).outputs.geometry;
    if (merged.type !== "geometry") {
      throw new Error("Expected assembly geometry");
    }
    const terrainMesh = merged.value.meshes.find(mesh => mesh.id === "terrain");
    expect(terrainMesh?.triangles).toHaveLength(2 * 11 * 11 * 2);
    expect(terrainMesh?.triangles?.[242]).toEqual([144, 156, 157]);
    expect(merged.value.meshes.find(mesh => mesh.id === "exterior-wall")?.quads).toHaveLength(6);
  });

  test("rejects malformed or oversized crops and incompatible source registration", () => {
    expect(() => patch([1000])).toThrow("one height in millimetres per crop vertex");
    expect(() => patch([1, 2, 3, 4.5])).toThrow("Terrain height (mm)");
    expect(() => parseTerrainPatch(JSON.stringify({ ...twoByTwo, row: 7 }))).toThrow("Crop start row");
    expect(() => parseTerrainPatch(JSON.stringify({ ...twoByTwo, columns: 33 }))).toThrow("Crop columns");
    expect(() => parseTerrainPatch(JSON.stringify({ ...twoByTwo, source: { ...twoByTwo.source, digest: "not-a-digest" } })))
      .toThrow("Worldgen terrain digest");
  });
});
