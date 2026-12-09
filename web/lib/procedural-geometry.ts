import { Matrix4, Vector3 } from "three";
import type {
  MeshGeometry,
  BuildingMaterial,
  GeometryMaterial,
  GeometryMesh,
  MeshQuad,
  MeshTriangle,
  MeshVertex,
} from "./mesh-geometry";

const boxQuads: readonly MeshQuad[] = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 7, 6, 2],
  [0, 4, 7, 3],
  [1, 2, 6, 5],
];

export function boxGeometry([width, height, depth]: MeshVertex, role: BuildingMaterial): MeshGeometry {
  const vertices: readonly MeshVertex[] = [
    [0, 0, 0],
    [width, 0, 0],
    [width, height, 0],
    [0, height, 0],
    [0, 0, depth],
    [width, 0, depth],
    [width, height, depth],
    [0, height, depth],
  ];
  return {
    meshes: [{ id: role, material: role, vertices, quads: boxQuads }],
    metresPerUnit: 1,
    bounds: { min: [0, 0, 0], max: [width, height, depth] },
  };
}

export function translateGeometry(geometry: MeshGeometry, offset: MeshVertex): MeshGeometry {
  const unit = geometry.metresPerUnit;
  const move = ([x, y, z]: MeshVertex): MeshVertex => [
    x + offset[0] / unit,
    y + offset[1] / unit,
    z + offset[2] / unit,
  ];
  return {
    meshes: geometry.meshes.map((mesh) => ({ ...mesh, vertices: mesh.vertices.map(move) })),
    metresPerUnit: unit,
    bounds: { min: move(geometry.bounds.min), max: move(geometry.bounds.max) },
  };
}

const geometryLimit = 200_000;

function geometrySize(geometry: MeshGeometry) {
  return geometry.meshes.reduce(
    (size, mesh) => size + mesh.vertices.length + mesh.quads.length + (mesh.triangles?.length ?? 0),
    0,
  );
}

function checkGeometrySize(size: number) {
  if (size > geometryLimit) {
    throw new RangeError(`Assembly exceeds the limit of ${geometryLimit} combined vertices and faces.`);
  }
}

/** Group components by their existing named mesh roles, preserving their faces independently. */
export function mergeGeometry(parts: readonly MeshGeometry[]): MeshGeometry {
  checkGeometrySize(parts.reduce((size, part) => size + geometrySize(part), 0));
  const groups = new Map<
    string,
    { material: GeometryMaterial; vertices: MeshVertex[]; quads: MeshQuad[]; triangles: MeshTriangle[] }
  >();
  let min: MeshVertex = [Infinity, Infinity, Infinity];
  let max: MeshVertex = [-Infinity, -Infinity, -Infinity];
  for (const { meshes, metresPerUnit: unit, bounds } of parts) {
    min = [
      Math.min(min[0], bounds.min[0] * unit),
      Math.min(min[1], bounds.min[1] * unit),
      Math.min(min[2], bounds.min[2] * unit),
    ];
    max = [
      Math.max(max[0], bounds.max[0] * unit),
      Math.max(max[1], bounds.max[1] * unit),
      Math.max(max[2], bounds.max[2] * unit),
    ];
    for (const mesh of meshes) {
      let group = groups.get(mesh.id);
      if (!group) {
        group = { material: mesh.material, vertices: [], quads: [], triangles: [] };
        groups.set(mesh.id, group);
      }
      const offset = group.vertices.length;
      for (const [x, y, z] of mesh.vertices) {
        group.vertices.push([x * unit, y * unit, z * unit]);
      }
      for (const [a, b, c, d] of mesh.quads) {
        group.quads.push([a + offset, b + offset, c + offset, d + offset]);
      }
      for (const [a, b, c] of mesh.triangles ?? []) {
        group.triangles.push([a + offset, b + offset, c + offset]);
      }
    }
  }
  const meshes: GeometryMesh[] = [...groups].map(([id, { triangles, ...group }]) => ({
    id,
    ...group,
    ...(triangles.length ? { triangles } : {}),
  }));
  return { meshes, bounds: { min, max }, metresPerUnit: 1 };
}

export function repeatGeometry(
  geometry: MeshGeometry,
  count: number,
  spacing: number,
  axis: string,
): MeshGeometry {
  checkGeometrySize(geometrySize(geometry) * count);
  const parts = Array.from({ length: count }, (_, index) => {
    const distance = index * spacing;
    const offset: MeshVertex = [
      axis === "x" ? distance : 0,
      axis === "y" ? distance : 0,
      axis === "z" ? distance : 0,
    ];
    return translateGeometry(geometry, offset);
  });
  return mergeGeometry(parts);
}

/** Apply a linear transform about the origin. A reflection reverses mesh winding. */
function applyMatrix(geometry: MeshGeometry, matrix: Matrix4): MeshGeometry {
  const point = new Vector3(),
    min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity);
  const reverse = matrix.determinant() < 0;
  const meshes = geometry.meshes.map((mesh) => {
    const vertices = mesh.vertices.map(([x, y, z]): MeshVertex => {
      point.set(x, y, z).applyMatrix4(matrix);
      if (
        ![point.x, point.y, point.z].every((value) =>
          Number.isFinite(Math.fround(value * geometry.metresPerUnit)),
        )
      ) {
        throw new RangeError("Transformed coordinates exceed the mesh precision range.");
      }
      min.min(point);
      max.max(point);
      return [point.x, point.y, point.z];
    });
    if (!reverse) return { ...mesh, vertices };
    return {
      ...mesh,
      vertices,
      quads: mesh.quads.map(([a, b, c, d]): MeshQuad => [a, d, c, b]),
      ...(mesh.triangles && { triangles: mesh.triangles.map(([a, b, c]): MeshTriangle => [a, c, b]) }),
    };
  });
  return {
    meshes,
    metresPerUnit: geometry.metresPerUnit,
    bounds: { min: [min.x, min.y, min.z], max: [max.x, max.y, max.z] },
  };
}

export function rotateGeometry(geometry: MeshGeometry, axis: string, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const matrix = new Matrix4();
  if (axis === "x") matrix.makeRotationX(angle);
  else if (axis === "y") matrix.makeRotationY(angle);
  else if (axis === "z") matrix.makeRotationZ(angle);
  else throw new RangeError("Choose X, Y, or Z as rotation axis.");
  return applyMatrix(geometry, matrix);
}

export function scaleGeometry(geometry: MeshGeometry, [x, y, z]: MeshVertex) {
  if (!x || !y || !z) throw new RangeError("Every scale factor must be nonzero.");
  return applyMatrix(geometry, new Matrix4().makeScale(x, y, z));
}
