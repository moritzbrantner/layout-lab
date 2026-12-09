import type { BuildingGeometry, BuildingVertex } from "./building-model";
import { siteTerrain } from "./parcel-site";

export const terrainPatchLimits = { side: 32, stepCm: 100_000, textBytes: 32_768 } as const;
export const maxTerrainPatchMetres = (terrainPatchLimits.side - 1) * terrainPatchLimits.stepCm / 100;

export type TerrainLattice = {
  readonly origin: readonly [number, number];
  readonly step: number;
  readonly columns: number;
  readonly rows: number;
};

export type TerrainCrop = {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
};

/** Worldgen registration is in centimetres and row-major elevations are in millimetres. */
export type TerrainPatch = TerrainCrop & {
  readonly format: "layout-lab.terrain-patch";
  readonly version: 1;
  readonly source: { readonly digest: string; readonly lattice: TerrainLattice };
  readonly heightsMm: readonly number[];
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Expected a terrain patch object.");
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

export function validateTerrainSource(value: unknown): TerrainPatch["source"] {
  const source = record(value);
  if (typeof source.digest !== "string" || !/^[0-9a-f]{16}$/u.test(source.digest)) {
    throw new RangeError("Expected a Worldgen terrain digest.");
  }
  const lattice = record(source.lattice);
  if (!Array.isArray(lattice.origin) || lattice.origin.length !== 2) {
    throw new RangeError("Terrain origin requires X and Z in centimetres.");
  }
  const max = 2 ** 31 - 1;
  return {
    digest: source.digest,
    lattice: {
      origin: [integer(lattice.origin[0], -max - 1, max, "Origin X"), integer(lattice.origin[1], -max - 1, max, "Origin Z")],
      step: integer(lattice.step, 1, terrainPatchLimits.stepCm, "Terrain step (cm)"),
      columns: integer(lattice.columns, 2, max, "Source columns"),
      rows: integer(lattice.rows, 2, max, "Source rows"),
    },
  };
}

export function validateTerrainCrop(value: unknown, lattice: TerrainLattice): TerrainCrop {
  const crop = record(value);
  const columns = integer(crop.columns, 2, Math.min(terrainPatchLimits.side, lattice.columns), "Crop columns");
  const rows = integer(crop.rows, 2, Math.min(terrainPatchLimits.side, lattice.rows), "Crop rows");
  return {
    columns,
    rows,
    column: integer(crop.column, 0, lattice.columns - columns, "Crop start column"),
    row: integer(crop.row, 0, lattice.rows - rows, "Crop start row"),
  };
}

export function parseTerrainPatch(text: string): TerrainPatch {
  if (text.length > terrainPatchLimits.textBytes || new TextEncoder().encode(text).byteLength > terrainPatchLimits.textBytes) {
    throw new RangeError("Terrain patch JSON must be at most 32 KB.");
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TypeError("Terrain patch contains invalid JSON.");
  }
  const patch = record(value);
  if (patch.format !== "layout-lab.terrain-patch" || patch.version !== 1) {
    throw new TypeError("Choose a supported Layout Lab terrain patch file.");
  }
  const source = validateTerrainSource(patch.source);
  const crop = validateTerrainCrop(patch, source.lattice);
  if (!Array.isArray(patch.heightsMm) || patch.heightsMm.length !== crop.columns * crop.rows) {
    throw new RangeError("Provide one height in millimetres per crop vertex.");
  }
  const heightsMm = patch.heightsMm.map(value => integer(value, -(2 ** 31), 2 ** 31 - 1, "Terrain height (mm)"));
  return { format: "layout-lab.terrain-patch", version: 1, source, ...crop, heightsMm };
}

export function terrainPatchSurface(patch: TerrainPatch) {
  const { columns, rows, heightsMm } = patch;
  const step = patch.source.lattice.step / 100;
  const height = (column: number, row: number) => heightsMm[row * columns + column] / 1000;
  return { ...siteTerrain(step, columns, rows, height), height };
}

export function terrainPatchGeometry(patch: TerrainPatch): BuildingGeometry {
  const { columns, rows, step, height } = terrainPatchSurface(patch);
  const vertices: BuildingVertex[] = [];
  const triangles: (readonly [number, number, number])[] = [];
  let bottom = Infinity;
  let top = -Infinity;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const y = height(column, row);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
      const i = vertices.length;
      vertices.push([column * step, y, row * step]);
      if (column > 0 && row > 0) {
        // Same NW–SE diagonal and upward winding as the parcel terrain OBJ.
        triangles.push([i - columns - 1, i - 1, i], [i - columns - 1, i, i - columns]);
      }
    }
  }
  return {
    meshes: [{ id: "terrain", material: "terrain", vertices, quads: [], triangles }],
    metresPerUnit: 1,
    bounds: { min: [0, bottom, 0], max: [(columns - 1) * step, top, (rows - 1) * step] },
  };
}
