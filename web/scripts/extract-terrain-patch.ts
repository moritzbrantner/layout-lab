import { open, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { validateTerrainCrop, validateTerrainSource, type TerrainPatch } from "../lib/procedural-terrain";

const usage = "Usage: bun web/scripts/extract-terrain-patch.ts <eroded-directory> <patch.json> --column N --row N --columns N --rows N";

function index(value: string | undefined, flag: string) {
  if (!value || !/^\d+$/u.test(value)) {
    throw new RangeError(`Provide a nonnegative integer for --${flag}.`);
  }
  return Number(value);
}

async function run(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      column: { type: "string" }, row: { type: "string" }, columns: { type: "string" }, rows: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length !== 2) {
    throw new Error(usage);
  }
  const [directory, destination] = positionals;
  const header = JSON.parse(await readFile(join(directory, "eroded.json"), "utf8"));
  if (header?.format !== "worldgen.eroded-terrain" || header.version !== 1 || header.revision !== 2 || header.heightUnit !== "mm") {
    throw new RangeError("Expected Worldgen eroded terrain version 1, revision 2, with millimetre heights.");
  }
  const source = validateTerrainSource(header);
  const crop = validateTerrainCrop({
    column: index(values.column, "column"), row: index(values.row, "row"),
    columns: index(values.columns, "columns"), rows: index(values.rows, "rows"),
  }, source.lattice);
  const bodyBytes = source.lattice.columns * source.lattice.rows * 10;
  if (!Number.isSafeInteger(bodyBytes) || header.bodyBytes !== bodyBytes) {
    throw new RangeError("Unexpected Worldgen terrain body layout.");
  }

  const file = await open(join(directory, "eroded.bin"), "r");
  const heightsMm: number[] = [];
  try {
    if ((await file.stat()).size !== bodyBytes) {
      throw new RangeError("Worldgen terrain body length does not match the header.");
    }
    const row = Buffer.alloc(crop.columns * 4);
    for (let z = 0; z < crop.rows; z++) {
      const offset = ((crop.row + z) * source.lattice.columns + crop.column) * 4;
      const { bytesRead } = await file.read(row, 0, row.length, offset);
      if (bytesRead !== row.length) {
        throw new RangeError("Worldgen terrain body ended inside the crop.");
      }
      for (let column = 0; column < crop.columns; column++) {
        heightsMm.push(row.readInt32LE(column * 4));
      }
    }
  } finally {
    await file.close();
  }

  const patch: TerrainPatch = { format: "layout-lab.terrain-patch", version: 1, source, ...crop, heightsMm };
  await writeFile(destination, JSON.stringify(patch, null, 2) + "\n", { flag: "wx" });
  console.log(`Wrote ${crop.columns} × ${crop.rows} terrain vertices from ${source.digest} to ${destination}.`);
}

try {
  await run(Bun.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
