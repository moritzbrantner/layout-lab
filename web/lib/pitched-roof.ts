import type { BuildingMesh, BuildingModel, BuildingQuad, BuildingVertex } from "./building-model";

// Lift only the top of the closed roof slab. Splitting all crossing rectangles
// at the ridge preserves matching edges on the ceiling, slopes and gable ends.
export function pitchBuildingRoof(base: BuildingModel, degrees: number): BuildingModel {
  if (base.roof.kind !== "flat" || !Number.isFinite(degrees) || degrees < 0 || degrees > 60)
    throw new RangeError("Roof pitch requires a flat shell and an angle from 0 to 60 degrees.");
  if (degrees === 0) return base;
  const { min, max } = base.bounds;
  const axis = max[0] - min[0] < max[2] - min[2] ? 0 : 2;
  const ridge = (min[axis] + max[axis]) / 2;
  const span = (max[axis] - min[axis]) / 2;
  const grade = Math.tan((degrees * Math.PI) / 180);
  function slope(mesh: BuildingMesh): BuildingMesh {
    const vertices: BuildingVertex[] = [],
      quads: BuildingQuad[] = [];
    const index = new Map<string, number>();
    function vertex(v: BuildingVertex) {
      const lifted: BuildingVertex = [
        v[0],
        v[1] + (v[1] === base.roof.top ? (span - Math.abs(v[axis] - ridge)) * grade : 0),
        v[2],
      ];
      const key = lifted.join(",");
      const prior = index.get(key);
      if (prior !== undefined) return prior;
      index.set(key, vertices.length);
      return vertices.push(lifted) - 1;
    }
    function append(points: BuildingVertex[]) {
      if (points.length !== 4) throw Error("Roof input faces must be axis-aligned rectangles.");
      quads.push([vertex(points[0]), vertex(points[1]), vertex(points[2]), vertex(points[3])]);
    }
    for (const quad of mesh.quads) {
      const face = quad.map((i) => mesh.vertices[i]);
      if (!face.some((v) => v[axis] < ridge) || !face.some((v) => v[axis] > ridge)) {
        append(face);
        continue;
      }
      const low: BuildingVertex[] = [],
        high: BuildingVertex[] = [];
      for (const [i, a] of face.entries()) {
        const b = face[(i + 1) % 4];
        (a[axis] < ridge ? low : high).push(a);
        if (a[axis] < ridge !== b[axis] < ridge) {
          const crossing: BuildingVertex = axis === 0 ? [ridge, a[1], a[2]] : [a[0], a[1], ridge];
          low.push(crossing);
          high.push(crossing);
        }
      }
      append(low);
      append(high);
    }
    return { ...mesh, vertices, quads };
  }
  const top = base.roof.top + span * grade;
  return {
    ...base,
    meshes: base.meshes.map((m) => (m.material === "roof" ? slope(m) : m)),
    roof: { ...base.roof, kind: "gable", top },
    bounds: { min, max: [max[0], top, max[2]] },
  };
}
