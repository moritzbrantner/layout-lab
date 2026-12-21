export type BuildingMaterial =
  "floor" | "exterior-wall" | "interior-wall" | "post" | "sill" | "lintel" | "roof";
export type GeometryMaterial = BuildingMaterial | "terrain";
export type MeshTriangle = readonly [number, number, number];
export type MeshVertex = readonly [x: number, y: number, z: number];
export type MeshQuad = readonly [number, number, number, number];
export type GeometryMesh = {
  readonly id: string;
  readonly material: GeometryMaterial;
  readonly vertices: readonly MeshVertex[];
  /** Zero-based local vertex indices, counterclockwise from the outside. */
  readonly quads: readonly MeshQuad[];
  readonly triangles?: readonly MeshTriangle[];
};

/** Bounds and vertices share local coordinates. Multiply by metresPerUnit to obtain metres. */
export type MeshGeometry = {
  readonly meshes: readonly GeometryMesh[];
  readonly metresPerUnit: number;
  readonly bounds: { readonly min: MeshVertex; readonly max: MeshVertex };
};

/** Wavefront OBJ in metres, with outward faces and one named object per material role. */
export function geometryObj(model: MeshGeometry): string {
  const lines = ["# Layout Lab building in metres, Y up"];
  let offset = 1;
  for (const { id, vertices, quads, triangles } of model.meshes) {
    lines.push(`o ${id}`);
    for (const vertex of vertices) {
      lines.push(`v ${vertex.map((value) => value * model.metresPerUnit).join(" ")}`);
    }
    for (const face of triangles ? [...quads, ...triangles] : quads) {
      lines.push(`f ${face.map((index) => index + offset).join(" ")}`);
    }
    offset += vertices.length;
  }
  return lines.join("\n") + "\n";
}
