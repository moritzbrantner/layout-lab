import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { parseDesignFile } from "../lib/building-design";
import type { BuildingVertex } from "../lib/building-model";
import { parseBuildingProject } from "../lib/building-project";
import type { Cell, Parcel, ParcelBuildingInput } from "../lib/parcel-buildings";
import { roadNode, siteGeometryLimits, type siteTerrain } from "../lib/parcel-site";
import { editParcelSite } from "./parcel-site-edit";
import { parcelPlacement, readTerrain } from "./parcel-site-export";
import { objWriter } from "./parcel-site-obj";

const usage = `Usage: bun web/scripts/parcel-buildings.ts --access-route /absolute/path/access_route
  --terrain ERODED_DIR --guide GUIDE.json --out NEW_OUTPUT_DIR [--program ID=PROJECT.json ...]
  Supply authored workbench designs with [--design ID=DESIGN.json ...].
  Or replace --guide with --route-request REQUEST.json --parcel-request PARCELS.json.
  A guide provides routeRequest and parcelRequest, as exported by the Worldgen inspector.
  To apply one saved design to an existing site:
    bun web/scripts/parcel-buildings.ts --edit-site EXISTING_SITE_DIR
      --design ID=DESIGN.json --out NEW_OUTPUT_DIR
`;

type Route = { status: string; cells?: Cell[]; bridgeBanks?: [Cell, Cell][] };
type Allocation = { status: string; placed: number; plots: { building: string; plot: Parcel }[] };

function runWorldgen(executable: string, args: string[]) {
  const result = Bun.spawnSync([executable, ...args]);
  if (!result.success) throw new Error(`access_route failed: ${result.stderr.toString().trim()}`);
  return result.stdout.toString();
}

function addContext(
  obj: Pick<ReturnType<typeof objWriter>, "add">,
  route: Cell[],
  banks: [Cell, Cell][],
  height: (x: number, z: number) => number,
  terrain: ReturnType<typeof siteTerrain>,
  min: Cell,
  max: Cell,
) {
  const { step } = terrain;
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
  const nodes = new Map(
    route.map((cell, i) => {
      const node = roadNode(terrain, cell),
        object = `road_node_${i}`;
      obj.add(object, node.mesh.vertices, node.mesh.faces);
      return [cell.join(","), { ...node, object }] as const;
    }),
  );
  const bridgeStarts = new Set(banks.map(([a]) => a.join(",")));
  for (const [i, a] of route.slice(0, -1).entries()) {
    const b = route[i + 1],
      dx = Math.sign(b[0] - a[0]),
      dz = Math.sign(b[1] - a[1]);
    const edge = (cell: Cell, inward: number, side: number): BuildingVertex => {
      const { radius, y } = nodes.get(cell.join(","))!;
      return [
        cell[0] * step + (inward * dx - side * dz) * radius,
        y,
        cell[1] * step + (inward * dz + side * dx) * radius,
      ];
    };
    obj.add(
      `${bridgeStarts.has(a.join(",")) ? "bridge" : "road"}_${i}`,
      [edge(a, 1, -1), edge(a, 1, 1), edge(b, -1, 1), edge(b, -1, -1)],
      [[0, 1, 2, 3]],
    );
  }
  return nodes;
}

async function main() {
  const { values } = parseArgs({
    options: {
      "access-route": { type: "string" },
      "edit-site": { type: "string" },
      terrain: { type: "string" },
      guide: { type: "string" },
      "route-request": { type: "string" },
      "parcel-request": { type: "string" },
      out: { type: "string" },
      program: { type: "string", multiple: true },
      design: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const {
    "access-route": executable,
    terrain,
    guide,
    "route-request": routeFile,
    "parcel-request": parcelFile,
    out,
  } = values;

  const supplied = new Map<string, ParcelBuildingInput>();
  for (const [kind, options] of [
    ["program", values.program ?? []],
    ["design", values.design ?? []],
  ] as const) {
    for (const option of options) {
      const index = option.indexOf("="),
        id = option.slice(0, index);
      if (index < 1 || supplied.has(id)) {
        throw new Error(`Expected unique per-building --${kind} ID=FILE.json: ${option}`);
      }
      const text = await Bun.file(option.slice(index + 1)).text();
      supplied.set(
        id,
        kind === "design" ? { design: parseDesignFile(text) } : parseBuildingProject(text),
      );
    }
  }
  if (values["edit-site"]) {
    if (
      !out ||
      executable ||
      guide ||
      routeFile ||
      parcelFile ||
      values.program?.length ||
      supplied.size !== 1
    ) {
      throw new Error(usage);
    }
    for (const [building, input] of supplied) {
      if ("design" in input) {
        process.exitCode = await editParcelSite(
          values["edit-site"],
          building,
          input.design,
          out,
          terrain,
        );
        return;
      }
    }
    throw new Error(usage);
  }
  if (
    !executable ||
    !isAbsolute(executable) ||
    !terrain ||
    !out ||
    (guide ? routeFile || parcelFile : !routeFile || !parcelFile)
  ) {
    throw new Error(usage);
  }
  const inputs: unknown = guide
    ? await Bun.file(guide).json()
    : {
        routeRequest: await Bun.file(routeFile!).json(),
        parcelRequest: await Bun.file(parcelFile!).json(),
      };
  if (
    !inputs ||
    typeof inputs !== "object" ||
    !("routeRequest" in inputs) ||
    !("parcelRequest" in inputs)
  ) {
    throw new Error("Provide routeRequest and parcelRequest");
  }
  const demand = inputs.parcelRequest;
  if (
    !demand ||
    typeof demand !== "object" ||
    !("buildings" in demand) ||
    !Array.isArray(demand.buildings)
  ) {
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
    if (!route.cells?.length || !route.bridgeBanks)
      throw new Error(`Route returned ${route.status}`);
    await writeFile(routeResult, routeJson);
    const allocationJson = runWorldgen(executable, [
      "parcels",
      terrain,
      routeRequest,
      routeResult,
      parcelRequest,
    ]);
    const allocation: Allocation = JSON.parse(allocationJson);
    const terrainSource = await readTerrain(terrain);
    const { lattice, digest, ground, height } = terrainSource;
    const { columns, rows, origin } = lattice;
    const { step } = ground;

    const absoluteOut = resolve(out);
    await mkdir(dirname(absoluteOut), { recursive: true });
    // Stage alongside the destination so publication is a single rename.
    const stage = await mkdtemp(join(dirname(absoluteOut), ".parcel-buildings-"));
    try {
      const site = objWriter();
      const sites = [
        ...route.cells,
        ...allocation.plots.flatMap(({ plot }) => [plot.min, plot.max]),
      ];
      const min: Cell = [
        Math.max(0, Math.min(...sites.map((c) => c[0])) - 2),
        Math.max(0, Math.min(...sites.map((c) => c[1])) - 2),
      ];
      const max: Cell = [
        Math.min(columns - 1, Math.max(...sites.map((c) => c[0])) + 2),
        Math.min(rows - 1, Math.max(...sites.map((c) => c[1])) + 2),
      ];
      // Use the crop's first sample as the site origin for compact, stable OBJ coordinates.
      const siteOffset: BuildingVertex = [min[0] * step, 0, min[1] * step];
      const sitePoint = (vertex: BuildingVertex): BuildingVertex => [
        vertex[0] - siteOffset[0],
        vertex[1],
        vertex[2] - siteOffset[2],
      ];
      const siteContext = {
        add: (
          name: string,
          points: readonly BuildingVertex[],
          faces: readonly (readonly number[])[],
        ) => site.add(name, points.map(sitePoint), faces),
      };
      const nodes = addContext(
        siteContext,
        route.cells,
        route.bridgeBanks,
        height,
        ground,
        min,
        max,
      );
      const buildings = [];
      const failures: { building: string; reason: string }[] = [];
      for (const [i, { building, plot }] of allocation.plots.entries()) {
        const node = nodes.get(plot.road.join(","));
        if (!node) {
          failures.push({ building, reason: "Parcel road cell has no route surface" });
          continue;
        }
        let placement;
        try {
          placement = parcelPlacement(
            building,
            plot,
            terrainSource,
            node,
            siteOffset,
            `building-${i + 1}`,
            supplied.get(building),
          );
        } catch (error) {
          failures.push({
            building,
            reason: error instanceof Error ? error.message : String(error),
          });
          continue;
        }
        await placement.writeFiles(stage);
        placement.addObjects(site);
        buildings.push(placement.evidence);
      }
      const provenance = {
        kind: "layout-lab-building-site",
        version: 2,
        siteGeometryLimits,
        terrainDigest: digest,
        lattice,
        terrainPath: resolve(terrain),
        accessRoutePath: executable,
        accessRouteSha256: createHash("sha256")
          .update(await Bun.file(executable).bytes())
          .digest("hex"),
        sampleStepMetres: step,
        worldOriginMetres: [origin[0] / 100 + siteOffset[0], 0, origin[1] / 100 + siteOffset[2]],
        route: "route.json",
        allocation: "parcels.json",
        suppliedPrograms: Object.fromEntries(
          [...supplied].filter(([, input]) => "program" in input),
        ),
        suppliedDesigns: Object.fromEntries(
          [...supplied].flatMap(([id, input]) => ("design" in input ? [[id, input.design]] : [])),
        ),
        unallocated: ids.filter((id) => !allocation.plots.some(({ building }) => building === id)),
        buildings,
        failures,
      };
      await Promise.all([
        writeFile(join(stage, "site.obj"), site.text()),
        writeFile(join(stage, "site.json"), JSON.stringify(provenance, null, 2) + "\n"),
        writeFile(join(stage, "route.json"), routeJson),
        writeFile(join(stage, "parcels.json"), allocationJson),
        writeFile(
          join(stage, "route-request.json"),
          JSON.stringify(inputs.routeRequest, null, 2) + "\n",
        ),
        writeFile(join(stage, "parcel-request.json"), JSON.stringify(demand, null, 2) + "\n"),
      ]);
      await rename(stage, absoluteOut);
      console.log(
        `Solved ${buildings.length}/${ids.length} buildings (${allocation.placed} allocated), ${route.cells.length} road cells, ${route.bridgeBanks.length} bridges. ${absoluteOut}`,
      );
      for (const { building, reason } of failures) console.error(`${building}: ${reason}`);
      if (buildings.length !== ids.length) process.exitCode = 1;
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
