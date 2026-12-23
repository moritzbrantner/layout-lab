import { expect, test } from "bun:test";
import {
  buildBuildingModel,
  type BuildingMesh,
  type BuildingModel,
  type BuildingVertex,
} from "./building-model";
import { solveFacade } from "./facade-layout";
import { pitchBuildingRoof } from "./pitched-roof";
import { westFacade } from "./room-facade";
import { planDoors, type Program, type Room } from "./room-layout";

function flatBuilding(rooms: Room[], passages: Program["passages"] = []) {
  const program: Program = {
    width: Math.max(...rooms.map((room) => room.x + room.width)),
    depth: Math.max(...rooms.map((room) => room.y + room.depth)),
    entranceY: 0,
    rooms: rooms.map(({ x, y, width, depth }) => ({ width, depth, target: { x, y } })),
    passages,
  };
  const facade = westFacade(program, rooms, 8);
  const { openings } = solveFacade(facade, "branch-and-bound", 1000);
  if (!openings) {
    throw new Error("Expected a solved west façade");
  }
  return buildBuildingModel({ program, rooms, doors: planDoors(program, rooms), facade, openings });
}

function roofMesh(model: BuildingModel) {
  const mesh = model.meshes.find(({ material }) => material === "roof");
  if (!mesh) {
    throw new Error("Expected a roof mesh");
  }
  return mesh;
}

function expectClosedBoundary(mesh: BuildingMesh) {
  const edges = new Map<string, number>();
  for (const quad of mesh.quads) {
    expect(new Set(quad.map((index) => mesh.vertices[index].join(","))).size).toBe(4);
    for (const [i, start] of quad.entries()) {
      const end = quad[(i + 1) % quad.length];
      const edge = `${mesh.vertices[start]}:${mesh.vertices[end]}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  for (const [edge, count] of edges) {
    expect(count).toBe(1);
    expect(edges.get(edge.split(":").reverse().join(":"))).toBe(1);
  }
}

// Each outward triangle and the origin enclose a signed tetrahedron.
function tetrahedronVolume(
  [ax, ay, az]: BuildingVertex,
  [bx, by, bz]: BuildingVertex,
  [cx, cy, cz]: BuildingVertex,
) {
  return (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
}

function signedVolume(mesh: BuildingMesh) {
  return mesh.quads.reduce((volume, quad) => {
    const [a, b, c, d] = quad.map((index) => mesh.vertices[index]);
    return volume + tetrahedronVolume(a, b, c) + tetrahedronVolume(a, c, d);
  }, 0);
}

test.each([
  { width: 3, depth: 4, crossRidgeAxis: 0 },
  { width: 4, depth: 3, crossRidgeAxis: 2 },
] as const)(
  "forms a closed gable along the longer axis for a $width × $depth footprint",
  ({ width, depth, crossRidgeAxis }) => {
    const base = flatBuilding([{ x: 0, y: 0, width, depth }]);
    const model = pitchBuildingRoof(base, 45);
    const mesh = roofMesh(model);

    expectClosedBoundary(mesh);
    expect(signedVolume(mesh)).toBeCloseTo(32 * (24 * 1 + (24 * 12) / 2), 8);
    expect(model.roof.kind).toBe("gable");
    expect(model.roof.bottom).toBe(base.roof.bottom);
    expect(model.roof.top).toBeCloseTo(25, 8);
    expect(model.bounds).toEqual({
      min: base.bounds.min,
      max: [width * 8, model.roof.top, depth * 8],
    });
    expect(model.metresPerUnit).toBe(base.metresPerUnit);
    expect(model.meshes.filter(({ material }) => material !== "roof")).toEqual(
      base.meshes.filter(({ material }) => material !== "roof"),
    );

    const ridge = mesh.vertices.filter(([, y]) => y === model.roof.top);
    expect(new Set(ridge.map((vertex) => vertex[crossRidgeAxis]))).toEqual(new Set([12]));
    const alongRidgeAxis = crossRidgeAxis === 0 ? 2 : 0;
    expect(ridge.some((vertex) => vertex[alongRidgeAxis] === 0)).toBe(true);
    expect(ridge.some((vertex) => vertex[alongRidgeAxis] === 32)).toBe(true);
    const underside = mesh.vertices.filter(([, y]) => y === base.roof.bottom);
    expect(new Set(underside.map((vertex) => vertex[crossRidgeAxis]))).toEqual(
      new Set([0, 12, 24]),
    );
  },
);

test("closes the courtyard boundary while keeping the roof open above the courtyard", () => {
  const base = flatBuilding(
    [
      { x: 0, y: 0, width: 1, depth: 3 },
      { x: 1, y: 0, width: 2, depth: 1 },
      { x: 2, y: 1, width: 1, depth: 2 },
      { x: 1, y: 2, width: 1, depth: 1 },
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
  const mesh = roofMesh(pitchBuildingRoof(base, 45));

  expectClosedBoundary(mesh);
  // The full roof averages 7 units thick. The removed central square averages 11.
  expect(signedVolume(mesh)).toBeCloseTo(24 * 24 * 7 - 8 * 8 * 11, 8);
  const projectedFacesAboveCourtyard = mesh.quads.filter((quad) => {
    const corners = quad.map((index) => mesh.vertices[index]);
    const xs = corners.map(([x]) => x);
    const zs = corners.map(([, , z]) => z);
    return (
      Math.min(...xs) < 11 && Math.max(...xs) > 11 && Math.min(...zs) < 11 && Math.max(...zs) > 11
    );
  });
  expect(projectedFacesAboveCourtyard).toHaveLength(0);
});

test("closes a concave footprint where the ridge meets the notch", () => {
  const base = flatBuilding(
    [
      { x: 0, y: 0, width: 1, depth: 2 },
      { x: 1, y: 0, width: 1, depth: 1 },
    ],
    [[0, 1]],
  );
  const mesh = roofMesh(pitchBuildingRoof(base, 45));

  expectClosedBoundary(mesh);
  // All three cells average 5 units thick, including the cell beside the notch.
  expect(signedVolume(mesh)).toBeCloseTo(3 * 8 * 8 * 5, 8);
});

test("keeps a zero-pitch slab and rejects invalid angles or a second pitch", () => {
  const base = flatBuilding([{ x: 0, y: 0, width: 2, depth: 2 }]);
  expect(pitchBuildingRoof(base, 0)).toEqual(base);
  for (const degrees of [-1, 61, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => pitchBuildingRoof(base, degrees)).toThrow(RangeError);
  }
  const pitched = pitchBuildingRoof(base, 60);
  expect(pitched.roof.top).toBeCloseTo(base.roof.top + 8 * Math.sqrt(3), 8);
  expect(() => pitchBuildingRoof(pitched, 30)).toThrow(RangeError);
});
