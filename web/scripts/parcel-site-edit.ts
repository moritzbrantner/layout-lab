import { copyFile, mkdir, mkdtemp, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

import type { Design } from "../lib/building-design";
import type { BuildingVertex } from "../lib/building-model";
import { parcelFrame, type Cell, type Parcel } from "../lib/parcel-buildings";
import { roadNode, siteGeometryLimits } from "../lib/parcel-site";
import { parcelPlacement, readTerrain } from "./parcel-site-export";
import { parseSiteObj, replaceSiteObjects, type SiteObject } from "./parcel-site-obj";

type Placement = ReturnType<typeof parcelPlacement>["evidence"];
type Terrain = Awaited<ReturnType<typeof readTerrain>>;
type SiteManifest = {
  kind: string;
  version: number;
  siteGeometryLimits: typeof siteGeometryLimits;
  terrainPath: string;
  terrainDigest: string;
  lattice: Terrain["lattice"];
  sampleStepMetres: number;
  worldOriginMetres: BuildingVertex;
  route: string;
  allocation: string;
  suppliedPrograms: Record<string, unknown>;
  suppliedDesigns?: Record<string, unknown>;
  buildings: Placement[];
};
type Route = { terrainDigest: string; status: string; cells: Cell[] };
type Allocation = {
  terrainDigest: string;
  placed: number;
  plots: { building: string; plot: Parcel }[];
  routeCells: Cell[];
};

function asset(dir: string, name: string) {
  if (!name || name !== basename(name) || name === "." || name === "..") {
    throw new Error(`Invalid asset name in existing site: ${name}`);
  }
  return join(dir, name);
}

function checkTerrainMesh(
  mesh: SiteObject | undefined,
  terrain: Terrain,
  offset: BuildingVertex,
  requiredCells: readonly Cell[],
) {
  const { step, columns, rows } = terrain.ground;
  const startX = Math.round(offset[0] / step),
    startZ = Math.round(offset[2] / step);
  const same = Bun.deepEquals;
  const bad = () => new Error("Existing terrain mesh does not match the persisted terrain crop");
  if (!mesh || startX < 0 || startZ < 0 || mesh.vertices.length === 0) {
    throw bad();
  }
  const stride = mesh.vertices.findIndex((vertex) => vertex[2] > 0);
  const length = mesh.vertices.length / stride;
  const endX = startX + stride - 1,
    endZ = startZ + length - 1;
  const missesRequiredCell = requiredCells.some(
    ([x, z]) =>
      x < startX + Number(startX > 0) ||
      z < startZ + Number(startZ > 0) ||
      x > endX - Number(endX < columns - 1) ||
      z > endZ - Number(endZ < rows - 1),
  );
  if (
    stride < 2 ||
    length < 2 ||
    !Number.isInteger(length) ||
    endX >= columns ||
    endZ >= rows ||
    mesh.faces.length !== (stride - 1) * (length - 1) * 2 ||
    missesRequiredCell
  ) {
    throw bad();
  }
  let face = 0;
  for (const [i, vertex] of mesh.vertices.entries()) {
    const x = startX + (i % stride),
      z = startZ + Math.floor(i / stride);
    const expected = [x * step - offset[0], terrain.height(x, z), z * step - offset[2]];
    if (!same(vertex, expected)) {
      throw bad();
    }
    if (x > startX && z > startZ) {
      if (
        !same(mesh.faces[face++], [i - stride - 1, i - 1, i]) ||
        !same(mesh.faces[face++], [i - stride - 1, i, i - stride])
      ) {
        throw bad();
      }
    }
  }
}

export async function editParcelSite(
  source: string,
  id: string,
  design: Design,
  destination: string,
  terrainOverride?: string,
) {
  const dir = resolve(source),
    out = resolve(destination);
  const fromSource = relative(dir, out);
  if (!fromSource || (fromSource !== ".." && !fromSource.startsWith(`..${sep}`))) {
    throw new Error("The new output directory must be outside the source site");
  }
  const site: SiteManifest = await Bun.file(join(dir, "site.json")).json();
  const same = Bun.deepEquals;
  if (
    site.kind !== "layout-lab-building-site" ||
    site.version !== 2 ||
    !same(site.siteGeometryLimits, siteGeometryLimits)
  ) {
    throw new Error(
      "Local edits require a supported parcel-buildings site using the current geometry limits",
    );
  }
  const current = site.buildings.find((item) => item.building === id);
  if (!current) {
    throw new Error(`Building ${id} is not present in the existing site`);
  }
  const terrainPath = resolve(terrainOverride ?? site.terrainPath);
  const routeRequestFile = "route-request.json",
    parcelRequestFile = "parcel-request.json";
  const [route, allocation, routeRequest, parcelRequest, terrain, objSource]: [
    Route,
    Allocation,
    { terrainDigest: string; start: Cell; end: Cell },
    { buildings: { id: string }[] },
    Terrain,
    string,
  ] = await Promise.all([
    Bun.file(asset(dir, site.route)).json(),
    Bun.file(asset(dir, site.allocation)).json(),
    Bun.file(join(dir, routeRequestFile)).json(),
    Bun.file(join(dir, parcelRequestFile)).json(),
    readTerrain(terrainPath),
    Bun.file(join(dir, "site.obj")).text(),
  ]);
  if (
    [
      route.terrainDigest,
      allocation.terrainDigest,
      routeRequest.terrainDigest,
      terrain.digest,
    ].some((digest) => digest !== site.terrainDigest) ||
    route.status !== "optimal" ||
    !same(route.cells, allocation.routeCells) ||
    !same(routeRequest.start, route.cells[0]) ||
    !same(routeRequest.end, route.cells.at(-1)) ||
    allocation.placed !== allocation.plots.length ||
    !same(terrain.lattice, site.lattice) ||
    terrain.ground.step !== site.sampleStepMetres
  ) {
    throw new Error("Existing route, allocation or terrain does not match the site evidence");
  }
  const plots = allocation.plots.filter((plot) => plot.building === id);
  if (
    plots.length !== 1 ||
    !same(plots[0].plot, current.plot) ||
    !parcelRequest.buildings.some((building) => building.id === id)
  ) {
    throw new Error(`Existing parcel does not match the allocation and request for ${id}`);
  }
  const roadIndex = route.cells.findIndex((cell) => same(cell, current.plot.road));
  const roadName = `road_node_${roadIndex}`;
  if (roadIndex < 0 || current.access.roadObject !== roadName) {
    throw new Error(`Road approach is missing or mismatched for ${id}`);
  }
  const { origin } = terrain.lattice;
  const { step } = terrain.ground;
  const [worldX, worldY, worldZ] = site.worldOriginMetres;
  const offset: BuildingVertex = [
    Math.round((worldX - origin[0] / 100) / step) * step,
    0,
    Math.round((worldZ - origin[1] / 100) / step) * step,
  ];
  if (
    !same([origin[0] / 100 + offset[0], 0, origin[1] / 100 + offset[2]], [worldX, worldY, worldZ])
  ) {
    throw new Error("Existing site origin does not align to the terrain lattice");
  }
  const objects = parseSiteObj(objSource);
  const { min, max, door, road } = current.plot;
  parcelFrame(current.plot, step);
  checkTerrainMesh(objects.get("eroded_terrain"), terrain, offset, [min, max, door, road]);
  const node = roadNode(terrain.ground, road);
  const roadMesh = objects.get(roadName);
  if (
    !roadMesh ||
    !same(
      roadMesh.vertices,
      node.mesh.vertices.map(([x, y, z]) => [x - offset[0], y, z - offset[2]]),
    ) ||
    !same(roadMesh.faces, node.mesh.faces)
  ) {
    throw new Error(`Existing road geometry does not match the terrain approach for ${id}`);
  }
  const stem = basename(current.modelFile, ".obj");
  if (
    !/^building-\d+$/.test(stem) ||
    !objects.has(`${stem}_floor`) ||
    current.foundation.object !== `${stem}_foundation` ||
    !objects.has(current.foundation.object) ||
    current.access.object !== `${stem}_access` ||
    !objects.has(current.access.object)
  ) {
    throw new Error(`Existing site is missing placement geometry for ${id}`);
  }

  let placement;
  try {
    placement = parcelPlacement(
      id,
      current.plot,
      terrain,
      { ...node, object: roadName },
      offset,
      stem,
      { design },
    );
  } catch (error) {
    console.error(
      `Design not applied to ${id}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
  const { projectFile, modelFile, designFile } = placement.evidence;
  const replaced = new Set(["site.json", "site.obj", projectFile, modelFile, designFile]);
  const preserved = [
    site.route,
    site.allocation,
    routeRequestFile,
    parcelRequestFile,
    ...site.buildings
      .filter((building) => building !== current)
      .flatMap(({ projectFile, modelFile, designFile }) =>
        designFile ? [projectFile, modelFile, designFile] : [projectFile, modelFile],
      ),
  ];
  if (
    new Set(preserved).size !== preserved.length ||
    preserved.some((file) => replaced.has(file))
  ) {
    throw new Error("Conflicting filenames in existing site assets");
  }
  const { [id]: _previousProgram, ...suppliedPrograms } = site.suppliedPrograms;
  const updated = {
    ...site,
    terrainPath,
    suppliedPrograms,
    suppliedDesigns: { ...site.suppliedDesigns, [id]: design },
    buildings: site.buildings.map((building) =>
      building === current ? placement.evidence : building,
    ),
  };
  const geometry = replaceSiteObjects(objects, `${stem}_`, placement.addObjects);
  await mkdir(dirname(out), { recursive: true });
  const stage = await mkdtemp(join(dirname(out), ".parcel-site-edit-"));
  try {
    await Promise.all([
      ...preserved.map((name) => copyFile(asset(dir, name), join(stage, name))),
      placement.writeFiles(stage),
      writeFile(join(stage, "site.obj"), geometry),
      writeFile(join(stage, "site.json"), JSON.stringify(updated, null, 2) + "\n"),
    ]);
    // Claim a new directory exclusively before publishing the populated sibling.
    await mkdir(out);
    try {
      await rename(stage, out);
    } catch (error) {
      await rmdir(out);
      throw error;
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  console.log(
    `Applied design to ${id}. ${site.buildings.length - 1} other placements retained. ${out}`,
  );
  return 0;
}
