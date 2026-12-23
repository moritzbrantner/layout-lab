import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { designFile } from "../lib/building-design";
import { buildingObj, type BuildingVertex } from "../lib/building-model";
import { serializeBuildingProject } from "../lib/building-project";
import {
  parcelFrame,
  placeBuildingVertex,
  solveParcelBuilding,
  type Cell,
  type Parcel,
  type ParcelBuildingInput,
} from "../lib/parcel-buildings";
import { roadNode, siteTerrain, supportParcelShell } from "../lib/parcel-site";
import type { objWriter } from "./parcel-site-obj";

type ErodedHeader = {
  digest: string;
  lattice: { origin: Cell; step: number; columns: number; rows: number };
};

export async function readTerrain(terrain: string) {
  const { digest, lattice }: ErodedHeader = await Bun.file(join(terrain, "eroded.json")).json();
  const { origin, step: stepCm, columns, rows } = lattice;
  if (
    typeof digest !== "string" ||
    !Array.isArray(origin) ||
    origin.length !== 2 ||
    ![...origin, stepCm, columns, rows].every(Number.isSafeInteger) ||
    stepCm < 1 ||
    columns < 2 ||
    rows < 2 ||
    !Number.isSafeInteger(columns * rows * 10)
  ) {
    throw new Error("Invalid eroded terrain lattice");
  }
  const step = stepCm / 100;
  const body = await Bun.file(join(terrain, "eroded.bin")).arrayBuffer();
  if (body.byteLength !== columns * rows * 10) {
    throw new Error("Unexpected eroded terrain body size");
  }
  const heights = new DataView(body);
  const height = (x: number, z: number) => heights.getInt32((z * columns + x) * 4, true) / 1000;
  return { digest, lattice, ground: siteTerrain(step, columns, rows, height), height };
}

export function parcelPlacement(
  building: string,
  plot: Parcel,
  terrain: Awaited<ReturnType<typeof readTerrain>>,
  node: ReturnType<typeof roadNode> & { object: string },
  siteOffset: BuildingVertex,
  stem: string,
  authored?: ParcelBuildingInput,
) {
  const { ground, height } = terrain;
  const { step, columns, rows } = ground;
  const shell = solveParcelBuilding(building, parcelFrame(plot, step), 0, authored);
  const {
    shell: { model, project, pitch, transform, entry, rooms, doors, openings },
    foundation,
    access,
  } = supportParcelShell(shell, plot, ground, node);
  const samples: number[] = [];
  for (let z = Math.max(0, plot.min[1] - 1); z <= Math.min(rows - 1, plot.max[1] + 1); z++) {
    for (let x = Math.max(0, plot.min[0] - 1); x <= Math.min(columns - 1, plot.max[0] + 1); x++) {
      samples.push(height(x, z));
    }
  }
  const minY = Math.min(...samples),
    maxY = Math.max(...samples);
  const sitePoint = (vertex: BuildingVertex): BuildingVertex => [
    vertex[0] - siteOffset[0],
    vertex[1],
    vertex[2] - siteOffset[2],
  ];
  const projectFile = `${stem}.project.json`,
    modelFile = `${stem}.obj`;
  const foundationObject = `${stem}_foundation`,
    accessObject = `${stem}_access`;
  const design = authored && "design" in authored ? authored.design : undefined;
  const savedDesign = design ? `${stem}.design.json` : undefined;
  const doorY = height(...plot.door),
    roadY = height(...plot.road);

  return {
    async writeFiles(out: string) {
      await Promise.all([
        writeFile(join(out, projectFile), serializeBuildingProject(project)),
        writeFile(join(out, modelFile), buildingObj(model)),
        ...(design && savedDesign
          ? [writeFile(join(out, savedDesign), designFile(design) + "\n")]
          : []),
      ]);
    },
    addObjects(output: ReturnType<typeof objWriter>) {
      output.add(foundationObject, foundation.mesh.vertices.map(sitePoint), foundation.mesh.faces);
      output.add(accessObject, access.mesh.vertices.map(sitePoint), access.mesh.faces);
      for (const mesh of model.meshes) {
        output.add(
          `${stem}_${mesh.id}`,
          mesh.vertices.map((vertex) =>
            sitePoint(
              placeBuildingVertex(transform, [
                vertex[0] * model.metresPerUnit,
                vertex[1] * model.metresPerUnit,
                vertex[2] * model.metresPerUnit,
              ]),
            ),
          ),
          mesh.quads,
        );
      }
    },
    evidence: {
      building,
      plot,
      projectFile,
      modelFile,
      designFile: savedDesign,
      rooms,
      doors,
      openings,
      roof: { kind: model.roof.kind, pitchDegrees: pitch },
      transform: { ...transform, origin: sitePoint(transform.origin) },
      entry: sitePoint(entry),
      foundation: { ...foundation.evidence, object: foundationObject },
      access: {
        ...access.evidence,
        object: accessObject,
        roadObject: node.object,
        start: sitePoint(access.evidence.start),
        end: sitePoint(access.evidence.end),
      },
      terrain: {
        minY,
        maxY,
        doorY,
        roadY,
        thresholdAboveDoorSample: entry[1] - doorY,
        roadToDoorSampleGrade: (doorY - roadY) / step,
      },
    },
  };
}
