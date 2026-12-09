import {createHash} from "node:crypto";
import {mkdir, mkdtemp, rename, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname, isAbsolute, join, resolve} from "node:path";
import {parseArgs} from "node:util";

import {designFile, parseDesignFile} from "../lib/building-design";
import {buildingObj, type BuildingVertex} from "../lib/building-model";
import {parseBuildingProject, serializeBuildingProject} from "../lib/building-project";
import {parcelFrame, placeBuildingVertex, solveParcelBuilding, type Cell, type Parcel, type ParcelBuildingInput} from "../lib/parcel-buildings";
import {roadNode, siteGeometryLimits, siteTerrain, supportParcelShell} from "../lib/parcel-site";

const usage = `Usage: bun web/scripts/parcel-buildings.ts --access-route /absolute/path/access_route
  --terrain ERODED_DIR --guide GUIDE.json --out NEW_OUTPUT_DIR [--program ID=PROJECT.json ...]
  Supply authored workbench designs with [--design ID=DESIGN.json ...].
  Or replace --guide with --route-request REQUEST.json --parcel-request PARCELS.json.
  A guide provides routeRequest and parcelRequest, as exported by the Worldgen inspector.
`;

type ErodedHeader = {
  digest: string;
  lattice: {origin: Cell; step: number; columns: number; rows: number};
};
type Route = {status: string; cells?: Cell[]; bridgeBanks?: [Cell, Cell][]};
type Allocation = {status: string; placed: number; plots: {building: string; plot: Parcel}[]};

function runWorldgen(executable: string, args: string[]) {
  const result = Bun.spawnSync([executable, ...args]);
  if (!result.success) throw new Error(`access_route failed: ${result.stderr.toString().trim()}`);
  return result.stdout.toString();
}

function objWriter() {
  const lines = ["# Worldgen parcels and Layout Lab building shells, metres, Y up"];
  let offset = 1;
  return {
    add(name: string, vertices: readonly BuildingVertex[], faces: readonly (readonly number[])[]) {
      lines.push(`o ${name}`);
      for (const vertex of vertices) lines.push(`v ${vertex.join(" ")}`);
      for (const face of faces) lines.push(`f ${face.map(i => offset + i).join(" ")}`);
      offset += vertices.length;
    },
    text: () => lines.join("\n") + "\n",
  };
}

function addContext(obj: Pick<ReturnType<typeof objWriter>, "add">, route: Cell[], banks: [Cell, Cell][],
  height: (x: number, z: number) => number, terrain: ReturnType<typeof siteTerrain>, min: Cell, max: Cell) {
  const {step} = terrain;
  const vertices: BuildingVertex[] = [];
  const faces: number[][] = [];
  const columns = max[0] - min[0] + 1;
  for (let z = min[1]; z <= max[1]; z++) {
    for (let x = min[0]; x <= max[0]; x++) {
      const i = vertices.length;
      vertices.push([x * step, height(x, z), z * step]);
      if (x > min[0] && z > min[1]) {
        faces.push([i - columns - 1, i - 1, i], [i - columns - 1, i, i - columns]);
      }
    }
  }
  obj.add("eroded_terrain", vertices, faces);
  const nodes = new Map(route.map((cell, i) => {
    const node = roadNode(terrain, cell), object = `road_node_${i}`;
    obj.add(object, node.mesh.vertices, node.mesh.faces);
    return [cell.join(","), {...node, object}] as const;
  }));
  const bridgeStarts = new Set(banks.map(([a]) => a.join(",")));
  for (const [i, a] of route.slice(0, -1).entries()) {
    const b = route[i + 1], dx = Math.sign(b[0] - a[0]), dz = Math.sign(b[1] - a[1]);
    const edge = (cell: Cell, inward: number, side: number): BuildingVertex => {
      const {radius, y} = nodes.get(cell.join(","))!;
      return [cell[0] * step + (inward * dx - side * dz) * radius, y,
        cell[1] * step + (inward * dz + side * dx) * radius];
    };
    obj.add(`${bridgeStarts.has(a.join(",")) ? "bridge" : "road"}_${i}`,
      [edge(a, 1, -1), edge(a, 1, 1), edge(b, -1, 1), edge(b, -1, -1)], [[0, 1, 2, 3]]);
  }
  return nodes;
}

async function main() {
  const {values} = parseArgs({options: {
    "access-route": {type: "string"},
    terrain: {type: "string"},
    guide: {type: "string"},
    "route-request": {type: "string"},
    "parcel-request": {type: "string"},
    out: {type: "string"},
    program: {type: "string", multiple: true},
    design: {type: "string", multiple: true},
    help: {type: "boolean", short: "h"},
  }});
  if (values.help) {
    console.log(usage);
    return;
  }
  const {"access-route": executable, terrain, guide, "route-request": routeFile, "parcel-request": parcelFile, out} = values;
  if (!executable || !isAbsolute(executable) || !terrain || !out ||
      (guide ? routeFile || parcelFile : !routeFile || !parcelFile)) throw new Error(usage);

  const supplied = new Map<string, ParcelBuildingInput>();
  for (const [kind, options] of [["program", values.program ?? []], ["design", values.design ?? []]] as const) {
    for (const option of options) {
      const index = option.indexOf("="), id = option.slice(0, index);
      if (index < 1 || supplied.has(id)) {
        throw new Error(`Expected unique per-building --${kind} ID=FILE.json: ${option}`);
      }
      const text = await Bun.file(option.slice(index + 1)).text();
      supplied.set(id, kind === "design" ? {design: parseDesignFile(text)} : parseBuildingProject(text));
    }
  }
  const inputs: unknown = guide ? await Bun.file(guide).json() : {
    routeRequest: await Bun.file(routeFile!).json(), parcelRequest: await Bun.file(parcelFile!).json(),
  };
  if (!inputs || typeof inputs !== "object" || !("routeRequest" in inputs) || !("parcelRequest" in inputs)) {
    throw new Error("Provide routeRequest and parcelRequest");
  }
  const demand = inputs.parcelRequest;
  if (!demand || typeof demand !== "object" || !("buildings" in demand) || !Array.isArray(demand.buildings)) {
    throw new Error("Parcel request must provide buildings");
  }
  const ids = demand.buildings.map((item: unknown) => {
    if (!item || typeof item !== "object" || !("id" in item) || typeof item.id !== "string") {
      throw new Error("Every parcel request building must have a string id");
    }
    return item.id;
  });
  for (const id of supplied.keys()) {
    if (!ids.includes(id)) throw new Error(`No requested parcel for supplied building ${id}`);
  }

  const scratch = await mkdtemp(join(tmpdir(), "parcel-buildings-"));
  try {
    const routeRequest = join(scratch, "route-request.json");
    const parcelRequest = join(scratch, "parcel-request.json");
    const routeResult = join(scratch, "route.json");
    await Promise.all([
      writeFile(routeRequest, JSON.stringify(inputs.routeRequest, null, 2)),
      writeFile(parcelRequest, JSON.stringify(demand, null, 2)),
    ]);
    const routeJson = runWorldgen(executable, [terrain, routeRequest]);
    // The explicit Worldgen executable owns the input validation and witness contracts.
    const route: Route = JSON.parse(routeJson);
    if (!route.cells?.length || !route.bridgeBanks) throw new Error(`Route returned ${route.status}`);
    await writeFile(routeResult, routeJson);
    const allocationJson = runWorldgen(executable, ["parcels", terrain, routeRequest, routeResult, parcelRequest]);
    const allocation: Allocation = JSON.parse(allocationJson);
    const header: ErodedHeader = await Bun.file(join(terrain, "eroded.json")).json();
    const {lattice, digest} = header;
    const {step: stepCm, columns, rows, origin} = lattice;
    const step = stepCm / 100;
    const body = await Bun.file(join(terrain, "eroded.bin")).arrayBuffer();
    if (body.byteLength !== columns * rows * 10) throw new Error("Unexpected eroded terrain body size");
    const heights = new DataView(body);
    const height = (x: number, z: number) => heights.getInt32((z * columns + x) * 4, true) / 1000;

    const absoluteOut = resolve(out);
    await mkdir(dirname(absoluteOut), {recursive: true});
    // Stage alongside the destination so publication is a single rename.
    const stage = await mkdtemp(join(dirname(absoluteOut), ".parcel-buildings-"));
    try {
      const site = objWriter();
      const sites = [...route.cells, ...allocation.plots.flatMap(({plot}) => [plot.min, plot.max])];
      const min: Cell = [Math.max(0, Math.min(...sites.map(c => c[0])) - 2),
        Math.max(0, Math.min(...sites.map(c => c[1])) - 2)];
      const max: Cell = [Math.min(columns - 1, Math.max(...sites.map(c => c[0])) + 2),
        Math.min(rows - 1, Math.max(...sites.map(c => c[1])) + 2)];
      // Use the crop's first sample as the site origin for compact, stable OBJ coordinates.
      const siteOffset: BuildingVertex = [min[0] * step, 0, min[1] * step];
      const sitePoint = (vertex: BuildingVertex): BuildingVertex =>
        [vertex[0] - siteOffset[0], vertex[1], vertex[2] - siteOffset[2]];
      const siteContext = {
        add: (name: string, points: readonly BuildingVertex[], faces: readonly (readonly number[])[]) =>
          site.add(name, points.map(sitePoint), faces),
      };
      const ground = siteTerrain(step, columns, rows, height);
      const nodes = addContext(siteContext, route.cells, route.bridgeBanks, height, ground, min, max);
      const buildings = [];
      const failures: {building: string; reason: string}[] = [];
      for (const [i, {building, plot}] of allocation.plots.entries()) {
        const node = nodes.get(plot.road.join(","));
        if (!node) {
          failures.push({building, reason: "Parcel road cell has no route surface"});
          continue;
        }
        const samples: number[] = [];
        for (let z = Math.max(0, plot.min[1] - 1); z <= Math.min(rows - 1, plot.max[1] + 1); z++) {
          for (let x = Math.max(0, plot.min[0] - 1); x <= Math.min(columns - 1, plot.max[0] + 1); x++) {
            samples.push(height(x, z));
          }
        }
        const minY = Math.min(...samples), maxY = Math.max(...samples);
        const authored = supplied.get(building);
        let supported;
        try {
          const shell = solveParcelBuilding(building, parcelFrame(plot, step), 0, authored);
          supported = supportParcelShell(shell, plot, ground, node);
        } catch (error) {
          failures.push({building, reason: error instanceof Error ? error.message : String(error)});
          continue;
        }
        const stem = `building-${i + 1}`;
        const {shell: {model, project, pitch, transform, entry, rooms, doors, openings}, foundation, access} = supported;
        const foundationObject = `${stem}_foundation`, accessObject = `${stem}_access`;
        siteContext.add(foundationObject, foundation.mesh.vertices, foundation.mesh.faces);
        siteContext.add(accessObject, access.mesh.vertices, access.mesh.faces);
        const projectFile = `${stem}.project.json`, modelFile = `${stem}.obj`;
        const design = authored && "design" in authored ? authored.design : undefined;
        const savedDesign = design ? `${stem}.design.json` : undefined;
        await Promise.all([
          writeFile(join(stage, projectFile), serializeBuildingProject(project)),
          writeFile(join(stage, modelFile), buildingObj(model)),
          ...(design && savedDesign ? [writeFile(join(stage, savedDesign), designFile(design) + "\n")] : []),
        ]);
        for (const mesh of model.meshes) {
          site.add(`${stem}_${mesh.id}`, mesh.vertices.map(vertex => sitePoint(placeBuildingVertex(transform,
            [vertex[0] * model.metresPerUnit, vertex[1] * model.metresPerUnit, vertex[2] * model.metresPerUnit]))), mesh.quads);
        }
        const doorY = height(...plot.door), roadY = height(...plot.road);
        buildings.push({building, plot, projectFile, modelFile, designFile: savedDesign, rooms, doors, openings,
          roof: {kind: model.roof.kind, pitchDegrees: pitch},
          transform: {...transform, origin: sitePoint(transform.origin)}, entry: sitePoint(entry),
          foundation: {...foundation.evidence, object: foundationObject},
          access: {...access.evidence, object: accessObject, roadObject: node.object,
            start: sitePoint(access.evidence.start), end: sitePoint(access.evidence.end)},
          terrain: {minY, maxY, doorY, roadY, thresholdAboveDoorSample: entry[1] - doorY,
            roadToDoorSampleGrade: (doorY - roadY) / step}});
      }
      const provenance = {
        kind: "layout-lab-building-site", version: 2, siteGeometryLimits, terrainDigest: digest, lattice,
        terrainPath: resolve(terrain), accessRoutePath: executable,
        accessRouteSha256: createHash("sha256").update(await Bun.file(executable).bytes()).digest("hex"),
        sampleStepMetres: step, worldOriginMetres: [origin[0] / 100 + siteOffset[0], 0, origin[1] / 100 + siteOffset[2]],
        route: "route.json", allocation: "parcels.json",
        suppliedPrograms: Object.fromEntries([...supplied].filter(([, input]) => "program" in input)),
        suppliedDesigns: Object.fromEntries([...supplied].flatMap(([id, input]) => "design" in input ? [[id, input.design]] : [])),
        unallocated: ids.filter(id => !allocation.plots.some(({building}) => building === id)),
        buildings, failures,
      };
      await Promise.all([
        writeFile(join(stage, "site.obj"), site.text()),
        writeFile(join(stage, "site.json"), JSON.stringify(provenance, null, 2) + "\n"),
        writeFile(join(stage, "route.json"), routeJson),
        writeFile(join(stage, "parcels.json"), allocationJson),
        writeFile(join(stage, "route-request.json"), JSON.stringify(inputs.routeRequest, null, 2) + "\n"),
        writeFile(join(stage, "parcel-request.json"), JSON.stringify(demand, null, 2) + "\n"),
      ]);
      await rename(stage, absoluteOut);
      console.log(`Solved ${buildings.length}/${ids.length} buildings (${allocation.placed} allocated), ${route.cells.length} road cells, ${route.bridgeBanks.length} bridges. ${absoluteOut}`);
      for (const {building, reason} of failures) console.error(`${building}: ${reason}`);
      if (buildings.length !== ids.length) process.exitCode = 1;
    } finally {
      await rm(stage, {recursive: true, force: true});
    }
  } finally {
    await rm(scratch, {recursive: true, force: true});
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
