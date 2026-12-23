import type { BuildingVertex } from "./building-model";
import {
  placeBuildingVertex,
  type Cell,
  type Parcel,
  type SitePoint,
  type solveParcelBuilding,
} from "./parcel-buildings";

type Rect = { min: SitePoint; max: SitePoint };
export type SiteMesh = { vertices: BuildingVertex[]; faces: number[][] };
type SolvedShell = ReturnType<typeof solveParcelBuilding>;

export const siteGeometryLimits = {
  shellClearance: 0.05,
  buriedDepth: 0.15,
  roadClearance: 0.1,
  maxRampGrade: 0.08,
  maxRiser: 0.19,
  minTread: 0.24,
  minTopLanding: 0.3,
};
const epsilon = 1e-8;

function bounds(points: readonly BuildingVertex[]): Rect {
  return {
    min: [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[2]))],
    max: [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[2]))],
  };
}

/** The terrain OBJ uses the NW–SE diagonal. Sample every vertex of the
 * intersection of its triangles with a rectangle to bound any affine surface. */
export function siteTerrain(
  step: number,
  columns: number,
  rows: number,
  height: (x: number, z: number) => number,
) {
  function range(rect: Rect, surface: (x: number, z: number) => number = () => 0) {
    if (
      rect.min[0] < -epsilon ||
      rect.min[1] < -epsilon ||
      rect.max[0] > (columns - 1) * step + epsilon ||
      rect.max[1] > (rows - 1) * step + epsilon
    ) {
      throw new Error("Geometry extends beyond the terrain lattice");
    }
    let min = Infinity,
      max = -Infinity;
    for (
      let z = Math.max(0, Math.floor(rect.min[1] / step));
      z < Math.min(rows - 1, Math.ceil(rect.max[1] / step));
      z++
    ) {
      for (
        let x = Math.max(0, Math.floor(rect.min[0] / step));
        x < Math.min(columns - 1, Math.ceil(rect.max[0] / step));
        x++
      ) {
        const a = height(x, z),
          b = height(x + 1, z),
          c = height(x, z + 1),
          d = height(x + 1, z + 1);
        const x0 = Math.max(0, rect.min[0] / step - x),
          x1 = Math.min(1, rect.max[0] / step - x);
        const z0 = Math.max(0, rect.min[1] / step - z),
          z1 = Math.min(1, rect.max[1] / step - z);
        function sample(u: number, v: number) {
          const ground = u >= v ? a + u * (b - a) + v * (d - b) : a + v * (c - a) + u * (d - c);
          const delta = ground - surface((x + u) * step, (z + v) * step);
          min = Math.min(min, delta);
          max = Math.max(max, delta);
        }
        sample(x0, z0);
        sample(x0, z1);
        sample(x1, z0);
        sample(x1, z1);
        const diagonalStart = Math.max(x0, z0),
          diagonalEnd = Math.min(x1, z1);
        if (diagonalStart <= diagonalEnd) {
          sample(diagonalStart, diagonalStart);
          sample(diagonalEnd, diagonalEnd);
        }
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      throw new Error("Geometry has no valid terrain surface below it");
    }
    return { min, max };
  }
  return { step, columns, rows, range };
}

type SiteTerrain = ReturnType<typeof siteTerrain>;

export function roadNode(terrain: SiteTerrain, [x, z]: Cell) {
  const { step, columns, rows } = terrain;
  const radius = step / 8;
  const rect: Rect = {
    min: [x * step - radius, z * step - radius],
    max: [x * step + radius, z * step + radius],
  };
  const clipped = bounds([
    [Math.max(0, rect.min[0]), 0, Math.max(0, rect.min[1])],
    [Math.min((columns - 1) * step, rect.max[0]), 0, Math.min((rows - 1) * step, rect.max[1])],
  ]);
  const range = terrain.range(clipped);
  const y = range.max + siteGeometryLimits.roadClearance;
  const [[left, near], [right, far]] = [rect.min, rect.max];
  const vertices: BuildingVertex[] = [
    [left, y, near],
    [left, y, far],
    [right, y, far],
    [right, y, near],
  ];
  const base = range.min - siteGeometryLimits.buriedDepth;
  vertices.push(...vertices.map(([x, , z]): BuildingVertex => [x, base, z]));
  return {
    radius,
    y,
    mesh: {
      vertices,
      faces: [
        [0, 1, 2, 3],
        [7, 6, 5, 4],
        [1, 0, 4, 5],
        [2, 1, 5, 6],
        [3, 2, 6, 7],
        [0, 3, 7, 4],
      ],
    },
  };
}

function foundation(shell: SolvedShell, terrain: SiteTerrain) {
  const floor = shell.model.meshes.find((mesh) => mesh.id === "floor");
  if (!floor) {
    throw new Error("Shell has no slab");
  }
  const scale = shell.model.metresPerUnit,
    underside = shell.model.bounds.min[1];
  const bottomFaces = floor.quads.filter((quad) =>
    quad.every((i) => floor.vertices[i][1] === underside),
  );
  if (!bottomFaces.length) {
    throw new Error("Slab has no support footprint");
  }
  const footprint = new Map<number, number>();
  const topVertices: BuildingVertex[] = [];
  let terrainMin = Infinity,
    terrainMax = -Infinity;
  for (const quad of bottomFaces) {
    const points = quad.map((i) => {
      const [x, , z] = floor.vertices[i];
      const point = placeBuildingVertex(shell.transform, [x * scale, 0, z * scale]);
      if (!footprint.has(i)) {
        footprint.set(i, topVertices.length);
        topVertices.push(point);
      }
      return point;
    });
    const range = terrain.range(bounds(points));
    terrainMin = Math.min(terrainMin, range.min);
    terrainMax = Math.max(terrainMax, range.max);
  }
  const { shellClearance, buriedDepth } = siteGeometryLimits;
  const topY = terrainMax + shellClearance;
  const bottomY = terrainMin - buriedDepth;
  const vertices: BuildingVertex[] = [
    ...topVertices.map(([x, , z]): BuildingVertex => [x, topY, z]),
    ...topVertices.map(([x, , z]): BuildingVertex => [x, bottomY, z]),
  ];
  const layerSize = topVertices.length;
  const faces: number[][] = [],
    perimeter = new Map<string, [number, number]>();
  for (const quad of bottomFaces) {
    const top = quad.map((i) => footprint.get(i)!);
    faces.push(
      top.slice().reverse(),
      top.map((i) => i + layerSize),
    );
    for (let edge = 0; edge < top.length; edge++) {
      const a = top[edge],
        b = top[(edge + 1) % top.length];
      if (!perimeter.delete(`${b},${a}`)) {
        perimeter.set(`${a},${b}`, [a, b]);
      }
    }
  }
  for (const [a, b] of perimeter.values()) {
    faces.push([a, b, b + layerSize, a + layerSize]);
  }
  return {
    mesh: { vertices, faces },
    floorY: topY - underside * scale,
    evidence: {
      topY,
      bottomY,
      terrainMin,
      terrainMax,
      slabClearance: topY - terrainMax,
      embedment: terrainMin - bottomY,
    },
  };
}

type Surface = { start: number; end: number; startY: number; endY: number };
type AccessProfile = {
  kind: "ramp" | "stairs";
  surfaces: Surface[];
  riser: number;
  tread: number;
  landing: number;
};

function accessMesh(
  point: (along: number, y: number, across: number) => BuildingVertex,
  profile: AccessProfile,
  width: number,
  roadY: number,
  floorY: number,
  baseY: number,
): SiteMesh {
  const vertices: BuildingVertex[] = [],
    faces: number[][] = [];
  const indices = new Map<string, number>();
  const face = (section: [number, number, number][]) => {
    faces.push(
      section.map(([x, y, side]) => {
        const key = `${x},${y},${side}`;
        const existing = indices.get(key);
        if (existing !== undefined) {
          return existing;
        }
        const index = vertices.length;
        vertices.push(point(x, y, (side * width) / 2));
        indices.set(key, index);
        return index;
      }),
    );
  };
  for (const [i, { start, end, startY, endY }] of profile.surfaces.entries()) {
    const previousY = profile.surfaces[i - 1]?.endY ?? roadY;
    if (startY !== previousY) {
      face([
        [start, previousY, -1],
        [start, previousY, 1],
        [start, startY, 1],
        [start, startY, -1],
      ]);
    }
    face([
      [start, startY, -1],
      [start, startY, 1],
      [end, endY, 1],
      [end, endY, -1],
    ]);
    // Split each side at shared risers so its edges match the top surface.
    const side: [number, number][] = [
      [start, baseY],
      [end, baseY],
    ];
    const nextY = profile.surfaces[i + 1]?.startY ?? floorY;
    if (nextY < endY) {
      side.push([end, nextY]);
    }
    side.push([end, endY], [start, startY]);
    if (previousY < startY) {
      side.push([start, previousY]);
    }
    face(side.map(([x, y]) => [x, y, 1]));
    face(side.reverse().map(([x, y]) => [x, y, -1]));
    face([
      [start, baseY, 1],
      [start, baseY, -1],
      [end, baseY, -1],
      [end, baseY, 1],
    ]);
  }
  const last = profile.surfaces[profile.surfaces.length - 1];
  face([
    [0, baseY, -1],
    [0, baseY, 1],
    [0, roadY, 1],
    [0, roadY, -1],
  ]);
  face([
    [last.end, baseY, -1],
    [last.end, floorY, -1],
    [last.end, floorY, 1],
    [last.end, baseY, 1],
  ]);
  return { vertices, faces };
}

function access(
  shell: SolvedShell,
  plot: Parcel,
  terrain: SiteTerrain,
  node: ReturnType<typeof roadNode>,
) {
  const { minTopLanding, minTread, maxRiser, maxRampGrade, buriedDepth } = siteGeometryLimits;
  const { step } = terrain;
  const {
    entry,
    transform: { xAxis, zAxis },
    entryOpening,
  } = shell;
  const start: BuildingVertex = [
    plot.road[0] * step + xAxis[0] * node.radius,
    node.y,
    plot.road[1] * step + xAxis[1] * node.radius,
  ];
  const run = step / 2 - node.radius;
  const rise = entry[1] - node.y;
  const width = entryOpening.width;
  const point = (along: number, y: number, across: number): BuildingVertex => [
    start[0] + xAxis[0] * along + zAxis[0] * across,
    y,
    start[2] + xAxis[1] * along + zAxis[1] * across,
  ];
  const end = point(run, entry[1], 0);
  if (
    Math.hypot(entry[0] - end[0], entry[2] - end[2]) > epsilon ||
    width > node.radius * 2 + epsilon
  ) {
    throw new Error("Road edge cannot align to the full doorway width");
  }
  for (const side of [-1, 1]) {
    const [x, , z] = point(run, entry[1], (side * width) / 2);
    if (
      x < (plot.min[0] - 0.5) * step - epsilon ||
      x > (plot.max[0] + 0.5) * step + epsilon ||
      z < (plot.min[1] - 0.5) * step - epsilon ||
      z > (plot.max[1] + 0.5) * step + epsilon
    ) {
      throw new Error("Doorway edge extends beyond the allocated parcel frontage");
    }
  }
  const rect = (from: number, to: number) =>
    bounds([point(from, 0, -width / 2), point(to, 0, width / 2)]);
  const baseY = terrain.range(rect(0, run)).min - buriedDepth;
  const walkingRun = run - minTopLanding;
  const rampGrade = rise / walkingRun;
  const profiles: AccessProfile[] = [];
  const landing = { start: walkingRun, end: run, startY: entry[1], endY: entry[1] };
  if (walkingRun > 0 && Math.abs(rampGrade) <= maxRampGrade) {
    profiles.push({
      kind: "ramp",
      surfaces: [{ start: 0, end: walkingRun, startY: node.y, endY: entry[1] }, landing],
      riser: 0,
      tread: 0,
      landing: minTopLanding,
    });
  }
  const risers = Math.ceil(Math.abs(rise) / maxRiser);
  const treadCount = rise < 0 ? risers : risers - 1;
  const tread = treadCount > 0 ? walkingRun / treadCount : 0;
  if (walkingRun >= 0 && risers > 0 && (treadCount === 0 || tread + epsilon >= minTread)) {
    const stairLanding = treadCount === 0 ? { ...landing, start: 0 } : landing;
    const surfaces = Array.from({ length: treadCount }, (_, i) => {
      const y = node.y + (rise * (rise < 0 ? i : i + 1)) / risers;
      return {
        start: i * tread,
        end: i + 1 === treadCount ? walkingRun : (i + 1) * tread,
        startY: y,
        endY: y,
      };
    });
    surfaces.push(stairLanding);
    profiles.push({
      kind: "stairs",
      surfaces,
      riser: rise / risers,
      tread,
      landing: run - stairLanding.start,
    });
  }
  if (!profiles.length) {
    throw new Error(
      `Door-to-road rise ${rise.toFixed(3)} m exceeds the ramp or stair limits for ${run.toFixed(3)} m of run`,
    );
  }

  for (const profile of profiles) {
    const clearance = Math.min(
      ...profile.surfaces.map(
        (surface) =>
          -terrain.range(rect(surface.start, surface.end), (x, z) => {
            const along = (x - start[0]) * xAxis[0] + (z - start[2]) * xAxis[1];
            return (
              surface.startY +
              ((surface.endY - surface.startY) * (along - surface.start)) /
                (surface.end - surface.start)
            );
          }).max,
      ),
    );
    if (clearance >= -epsilon) {
      return {
        mesh: accessMesh(point, profile, width, node.y, entry[1], baseY),
        evidence: {
          kind: profile.kind,
          start,
          end,
          width,
          openingHeight: entryOpening.height,
          rise,
          run,
          maxGrade: profile.kind === "ramp" ? Math.abs(rampGrade) : null,
          risers: profile.kind === "stairs" ? risers : 0,
          riser: profile.riser,
          tread: profile.tread,
          topLanding: profile.landing,
          terrainClearance: Math.max(0, clearance),
          approachBaseY: baseY,
        },
      };
    }
  }
  throw new Error("Terrain intersects every feasible door-to-road walking surface");
}

export function supportParcelShell(
  shell: SolvedShell,
  plot: Parcel,
  terrain: SiteTerrain,
  road: ReturnType<typeof roadNode>,
) {
  const support = foundation(shell, terrain);
  const entry: BuildingVertex = [shell.entry[0], support.floorY, shell.entry[2]];
  const origin: BuildingVertex = [
    shell.transform.origin[0],
    support.floorY,
    shell.transform.origin[2],
  ];
  const placed = { ...shell, entry, transform: { ...shell.transform, origin } };
  return { shell: placed, foundation: support, access: access(placed, plot, terrain, road) };
}
