import {createHash} from "node:crypto";
import {join} from "node:path";
import {init, NavMeshQuery} from "recast-navigation";
import {generateSoloNavMesh} from "recast-navigation/generators";
import type {BuildingVertex} from "../lib/building-model";
import type {Room} from "../lib/room-layout";

type Vertex = BuildingVertex;
type Vector = {x: number; y: number; z: number};
type Face = {object: string; corners: Vertex[]};
type Building = {
  building: string;
  modelFile: string;
  rooms: Room[];
  entry: Vertex;
  access: {object: string; roadObject: string; kind: "stairs" | "ramp"; width: number; openingHeight: number;
    start: Vertex; riser: number; tread: number; topLanding: number};
  transform: {origin: Vertex; xAxis: readonly [number, number]; zAxis: readonly [number, number]};
};
type Scene = {kind: "layout-lab-building-site"; version: 2; buildings: Building[]};

const epsilon = 1e-6;
const cs = 0.025;
const ch = 0.025;
const walkableClimb = 8;
const walkableHeight = 72;
const testRadius = 0.15;
const largerRadius = 0.30;
const cropMargin = 2;
const endpointTolerance = {x: cs, y: 3 * ch, z: cs};

function parseSiteObj(obj: string): Face[] {
  const vertices: Vertex[] = [];
  const faces: Face[] = [];
  let object = "";
  for (const line of obj.split("\n")) {
    const [command, ...args] = line.trim().split(/\s+/);
    if (command === "o") {
      object = args.join(" ");
    } else if (command === "v") {
      const [x, y, z] = args.map(Number);
      if (![x, y, z].every(Number.isFinite)) {
        throw new Error("Invalid vertex in site OBJ");
      }
      vertices.push([x, y, z]);
    } else if (command === "f") {
      const corners = args.map(arg => vertices[Number(arg.split("/")[0]) - 1]);
      if (!object || corners.length < 3 || corners.some(vertex => !vertex)) {
        throw new Error("Expected named OBJ faces with positive vertex references");
      }
      faces.push({object, corners});
    }
  }
  return faces;
}

function localCoordinates([x, y, z]: Vertex, {entry, transform: {xAxis, zAxis}}: Building): Vertex {
  const dx = x - entry[0], dz = z - entry[2];
  return [dx * xAxis[0] + dz * xAxis[1], y - entry[1], dx * zAxis[0] + dz * zAxis[1]];
}

function extent(points: readonly Vertex[], axis: 0 | 1 | 2): [number, number] {
  return [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))];
}

function opening(faces: Face[], building: Building) {
  const prefix = building.modelFile.replace(/\.obj$/, "_");
  const wall = faces.filter(face => face.object.startsWith(prefix)
    && ["post", "exterior-wall", "sill", "lintel"].includes(face.object.slice(prefix.length)))
    .map(face => face.corners.map(vertex => localCoordinates(vertex, building)))
    .filter(corners => corners.every(([along]) => Math.abs(along) < epsilon));
  const solidAcross = wall.filter(corners => {
    const [bottom, top] = extent(corners, 1);
    return bottom <= 1 + epsilon && top >= 1 - epsilon && top - bottom > epsilon;
  }).map(corners => extent(corners, 2));
  if (solidAcross.some(([left, right]) => left < 0 && right > 0)) {
    throw new Error(`${building.building} threshold is obstructed at 1 m above its floor`);
  }
  const left = Math.max(...solidAcross.map(span => span[1]).filter(x => x < 0));
  const right = Math.min(...solidAcross.map(span => span[0]).filter(x => x > 0));
  const head = Math.min(...wall.flatMap(corners => {
    const [min, max] = extent(corners, 2);
    const [bottom] = extent(corners, 1);
    return min < 0 && max > 0 && bottom > 1 ? [bottom] : [];
  }));
  if (![left, right, head].every(Number.isFinite)
      || Math.abs(right - left - building.access.width) > epsilon || Math.abs(head - building.access.openingHeight) > epsilon) {
    throw new Error(`${building.building} access dimensions disagree with the exterior OBJ opening (${left}, ${right}, ${head})`);
  }
  return {left, right, head, width: right - left};
}

function roadStart(faces: Face[], building: Building): Vertex {
  const points = faces.filter(face => face.object === building.access.roadObject).flatMap(face => face.corners);
  if (!points.length) {
    throw new Error(`Missing road pad ${building.access.roadObject}`);
  }
  const [left, right] = extent(points, 0), [near, far] = extent(points, 2);
  return [(left + right) / 2, extent(points, 1)[1], (near + far) / 2];
}

function roomCenter({x, y, width, depth}: Room, building: Building): Vertex {
  const {origin, xAxis, zAxis} = building.transform;
  // Scene rooms are in the documented two-metre plan grid. Actual walking
  // surfaces always come from OBJ triangles.
  const along = 2 * x + width, across = 2 * y + depth;
  return [origin[0] + along * xAxis[0] + across * zAxis[0], origin[1], origin[2] + along * xAxis[1] + across * zAxis[1]];
}

function blockOpening(building: Building, gap: ReturnType<typeof opening>): Face[] {
  const {entry, transform: {xAxis, zAxis}} = building;
  const point = (along: number, y: number, across: number): Vertex => [
    entry[0] + along * xAxis[0] + across * zAxis[0], entry[1] + y,
    entry[2] + along * xAxis[1] + across * zAxis[1],
  ];
  const top = [
    point(0, gap.head, gap.left), point(0, gap.head, gap.right),
    point(0.25, gap.head, gap.right), point(0.25, gap.head, gap.left),
  ];
  const points = [...top, ...top.map(([x, , z]): Vertex => [x, entry[1], z])];
  return [[0, 1, 2, 3], [7, 6, 5, 4], [1, 0, 4, 5], [2, 1, 5, 6], [3, 2, 6, 7], [0, 3, 7, 4]]
    .map(face => ({object: "blocked-door-mutation", corners: face.map(i => points[i])}));
}

type Probe = {position: Vertex; nearest: Vector | null; polyRef: number};
function close(actual: Vector, expected: Vertex) {
  return Math.abs(actual.x - expected[0]) <= endpointTolerance.x && Math.abs(actual.y - expected[1]) <= endpointTolerance.y
    && Math.abs(actual.z - expected[2]) <= endpointTolerance.z;
}

function probe(query: NavMeshQuery, position: Vertex): Probe {
  const [x, y, z] = position;
  const found = query.findClosestPoint({x, y, z}, {halfExtents: endpointTolerance});
  if (found.success && found.polyRef && close(found.point, position)) {
    return {position, nearest: found.point, polyRef: found.polyRef};
  }
  return {position, nearest: null, polyRef: 0};
}

function detourPath(query: NavMeshQuery, from: Probe, to: Probe) {
  if (!from.nearest || !to.nearest) {
    return {complete: false, path: []};
  }
  const route = query.findPath(from.polyRef, to.polyRef, from.nearest, to.nearest);
  try {
    if (!route.success || !route.polys.size || route.polys.get(route.polys.size - 1) !== to.polyRef) {
      return {complete: false, path: []};
    }
    // Ask Detour for the elevation at each crossed polygon portal. The default
    // corner-only straight path can interpolate through the middle of a stair.
    const allPolygonCrossings = 2;
    const straight = query.findStraightPath(from.nearest, to.nearest, route.polys, {straightPathOptions: allPolygonCrossings});
    try {
      const path = Array.from({length: straight.straightPathCount}, (_, i) => ({
        x: straight.straightPath.get(i * 3),
        y: straight.straightPath.get(i * 3 + 1),
        z: straight.straightPath.get(i * 3 + 2),
      }));
      const last = path.at(-1);
      return {complete: straight.success && !!last && close(last, to.position), path};
    } finally {
      straight.straightPath.destroy();
      straight.straightPathFlags.destroy();
      straight.straightPathRefs.destroy();
    }
  } finally {
    route.polys.destroy();
  }
}

function firstForwardCrossing(path: readonly Vertex[], along: number) {
  for (const [i, [a, ay, az]] of path.entries()) {
    const next = path[i + 1];
    if (next && a < along && next[0] >= along) {
      const ratio = (along - a) / (next[0] - a);
      return {y: ay + ratio * (next[1] - ay), across: az + ratio * (next[2] - az)};
    }
  }
  return null;
}

function accessSurfaceY(faces: Face[], along: number, across: number) {
  for (const {corners} of faces) {
    const [minAlong, maxAlong] = extent(corners, 0), [minAcross, maxAcross] = extent(corners, 2);
    if (along < minAlong || along > maxAlong || across < minAcross || across > maxAcross) {
      continue;
    }
    const [a, b, c] = corners;
    const u = b.map((coordinate, i) => coordinate - a[i]);
    const v = c.map((coordinate, i) => coordinate - a[i]);
    const normalY = u[2] * v[0] - u[0] * v[2];
    if (normalY > epsilon) {
      const normalX = u[1] * v[2] - u[2] * v[1];
      const normalZ = u[0] * v[1] - u[1] * v[0];
      return a[1] - (normalX * (along - a[0]) + normalZ * (across - a[2])) / normalY;
    }
  }
  return null;
}

function paths(faces: Face[], building: Building, gap: ReturnType<typeof opening>, start: Vertex, radius: number) {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const {corners} of faces) {
    const startIndex = vertices.length / 3;
    vertices.push(...corners.flat());
    for (let i = 1; i < corners.length - 1; i++) {
      indices.push(startIndex, startIndex + i, startIndex + i + 1);
    }
  }
  const nav = generateSoloNavMesh(vertices, indices, {
    cs, ch, walkableRadius: Math.ceil(radius / cs), walkableClimb, walkableHeight, walkableSlopeAngle: 45,
    minRegionArea: 0, mergeRegionArea: 0, maxSimplificationError: 0.5,
  });
  if (!nav.success) {
    throw new Error(nav.error);
  }
  const query = new NavMeshQuery(nav.navMesh);
  const localAccess = faces.filter(face => face.object === building.access.object)
    .map(face => ({...face, corners: face.corners.map(vertex => localCoordinates(vertex, building))}));
  const [approachStart] = localCoordinates(building.access.start, building);
  // One voxel of horizontal rounding and one climb plus height snap allowed
  // when comparing Recast's simplified stair mesh with the OBJ surfaces.
  const heightTolerance = walkableClimb * ch + endpointTolerance.y;
  const withinGap = (across: number) => across >= gap.left + radius - cs && across <= gap.right - radius + cs;
  try {
    const from = probe(query, start);
    const destinations = building.rooms.map(room => {
      const to = probe(query, roomCenter(room, building));
      const {complete: reachedRoom, path} = detourPath(query, from, to);
      const local = path.map(({x, y, z}) => localCoordinates([x, y, z], building));
      const threshold = firstForwardCrossing(local, 0);
      const usedDoor = !!threshold && withinGap(threshold.across) && Math.abs(threshold.y) <= heightTolerance;
      const approachCrossings = [0.75 * approachStart, 0.5 * approachStart, 0.25 * approachStart, -building.access.topLanding / 2]
        .map(along => {
          const crossing = firstForwardCrossing(local, along);
          const surfaceY = crossing && accessSurfaceY(localAccess, along, crossing.across);
          const usedAccess = !!crossing && surfaceY !== null && withinGap(crossing.across)
            && Math.abs(crossing.y - surfaceY) <= heightTolerance;
          return {along, crossing, surfaceY, usedAccess};
        });
      const belowRoof = path.every(point => point.y <= building.entry[1] + endpointTolerance.y);
      return {to, reachedRoom, threshold, usedDoor, approachCrossings, belowRoof, path};
    });
    const approach = {
      landing: probe(query, [
        building.entry[0] - building.transform.xAxis[0] * building.access.topLanding / 2,
        building.entry[1],
        building.entry[2] - building.transform.xAxis[1] * building.access.topLanding / 2,
      ]),
    };
    return {from, approach, destinations};
  } finally {
    query.destroy();
    nav.navMesh.destroy();
  }
}

function usesExportedRoute(result: ReturnType<typeof paths>["destinations"][number]) {
  return result.reachedRoom && result.usedDoor && result.belowRoof && result.approachCrossings.every(crossing => crossing.usedAccess);
}

function inspectBuilding(faces: Face[], building: Building) {
  const gap = opening(faces, building);
  const start = roadStart(faces, building);
  const prefix = building.modelFile.replace(/\.obj$/, "_");
  const focus = [...faces.filter(face => face.object.startsWith(prefix)).flatMap(face => face.corners), start];
  const [left, right] = extent(focus, 0), [near, far] = extent(focus, 2);
  const nearby = faces.filter(({corners}) => {
    const [x0, x1] = extent(corners, 0), [z0, z1] = extent(corners, 2);
    return x1 >= left - cropMargin && x0 <= right + cropMargin && z1 >= near - cropMargin && z0 <= far + cropMargin;
  });
  if (!nearby.some(face => face.object === building.access.object)) {
    throw new Error(`Missing access object ${building.access.object}`);
  }

  const largerCylinder = paths(nearby, building, gap, start, largerRadius);
  return {
    building: building.building, opening: gap, approach: building.access, collisionFaces: nearby.length,
    exported: paths(nearby, building, gap, start, testRadius),
    blockedOpening: paths([...nearby, ...blockOpening(building, gap)], building, gap, start, testRadius),
    missingApproach: paths(nearby.filter(face => face.object !== building.access.object), building, gap, start, testRadius),
    largerCylinder: {
      ...largerCylinder,
      fitsMeasuredOpening: largerRadius * 2 <= gap.width,
      roomsReachedViaEntrance: largerCylinder.destinations.filter(usesExportedRoute).length,
    },
  };
}

if (import.meta.main) {
  const [directory, output] = Bun.argv.slice(2);
  if (!directory || !output) {
    throw new Error("Usage: bun oracles/site-navigation.ts <site directory> <report.json>");
  }
  const sceneJson = await Bun.file(join(directory, "site.json")).text();
  const scene: Scene = JSON.parse(sceneJson);
  const obj = await Bun.file(join(directory, "site.obj")).text();
  const faces = parseSiteObj(obj);
  if (scene.kind !== "layout-lab-building-site" || scene.version !== 2 || !scene.buildings.length || !faces.length) {
    throw new Error("Expected a version 2 Layout Lab site export with at least one building");
  }
  await init();
  const buildings = scene.buildings.map(building => inspectBuilding(faces, building));
  const reached = buildings.every(({exported}) => exported.destinations.every(usesExportedRoute));
  const controls = buildings.every(({blockedOpening, missingApproach}) =>
    [blockedOpening, missingApproach].every(run =>
      run.from.nearest && run.destinations.every(result => result.to.nearest && !result.reachedRoom)));
  const clearanceChecks = buildings.every(({largerCylinder}) =>
    largerCylinder.fitsMeasuredOpening || largerCylinder.destinations.every(result => !result.reachedRoom));
  const report = {
    sceneSha256: createHash("sha256").update(sceneJson).digest("hex"),
    objSha256: createHash("sha256").update(obj).digest("hex"),
    siteKind: scene.kind,
    siteVersion: scene.version,
    geometry: "Named site OBJ faces with terrain, road pads, stairs or ramps, foundation, exterior, partitions, floor, and roof; per-building crop by face overlap. Scene metadata supplies room probe placement and expected doorway.",
    parameters: {horizontalCellMetres: cs, verticalCellMetres: ch, walkableClimbMetres: walkableClimb * ch,
      horizontalCellRadius: Math.ceil(testRadius / cs), largerHorizontalCellRadius: Math.ceil(largerRadius / cs),
      cylinderHeightMetres: walkableHeight * ch, testRadiusMetres: testRadius, largerRadiusMetres: largerRadius,
      maxSlopeDegrees: 45, cropMarginMetres: cropMargin, endpointToleranceMetres: endpointTolerance},
    reached, controls, clearanceChecks, buildings,
  };
  await Bun.write(output, JSON.stringify(report, null, 2) + "\n");
  console.log(`Exported routes reached every room: ${reached}. All negative controls blocked: ${controls}. Report: ${output}`);
  if (!reached || !controls || !clearanceChecks) {
    process.exitCode = 1;
  }
}
