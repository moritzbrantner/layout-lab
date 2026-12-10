import { mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { buildingObj } from "../lib/building-model";
import { runProceduralGraph } from "../lib/procedural-graph-run";
import { parseProceduralGraph, type ProceduralGraph, type ProceduralGraphNode } from "../lib/procedural-graph";

const usage = "Usage: bun web/scripts/run-procedural-graph.ts <workflow.json> <model.obj> [--output <label-or-id>]";

function outputDescription({ id, label }: ProceduralGraphNode) {
  return `${JSON.stringify(label)} (${id})`;
}

function chooseOutput(graph: ProceduralGraph, name: string | undefined) {
  const outputs = graph.nodes.filter(node => node.kind === "output");
  if (outputs.length === 0) {
    throw new Error("Add a Geometry Output node to the workflow before exporting OBJ.");
  }
  if (name === undefined && outputs.length === 1) {
    return outputs[0];
  }
  const idMatch = outputs.find(node => node.id === name);
  if (idMatch) {
    return idMatch;
  }
  const labelMatches = outputs.filter(node => node.label === name);
  if (labelMatches.length === 1) {
    return labelMatches[0];
  }
  const choices = `Available outputs: ${outputs.map(outputDescription).join(", ")}.`;
  if (name === undefined) {
    throw new Error(`The workflow has multiple outputs. Pass --output. ${choices}`);
  }
  if (labelMatches.length > 1) {
    throw new Error(`Output label ${JSON.stringify(name)} is ambiguous. Pass an output ID. ${choices}`);
  }
  throw new Error(`No output matches ${JSON.stringify(name)}. ${choices}`);
}

async function writeObj(destination: string, obj: string) {
  const temporaryDirectory = await mkdtemp(join(dirname(destination), ".procedural-obj-"));
  const temporaryFile = join(temporaryDirectory, "model.obj");
  try {
    await writeFile(temporaryFile, obj);
    await rename(temporaryFile, destination);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

async function run(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { output: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length !== 2) {
    throw new Error(usage);
  }
  const [source, target] = positionals;
  const graphPath = await realpath(source);
  const destination = resolve(target);
  const destinationPath = join(await realpath(dirname(destination)), basename(destination));
  if (graphPath === destinationPath) {
    throw new Error("Choose an OBJ path different from the workflow path.");
  }
  const graph = parseProceduralGraph(await readFile(graphPath, "utf8"));
  const node = chooseOutput(graph, values.output);
  const result = await runProceduralGraph(graph, { outputNodeId: node.id });
  if (result.status !== "succeeded" || !result.model) {
    const failures = graph.nodes.flatMap(entry => {
      const outcome = result.nodeResults[entry.id];
      return outcome?.status === "failed" ? [`  ${outputDescription(entry)}: ${outcome.message}`] : [];
    });
    const message = result.message ?? `Output ${outputDescription(node)} produced no geometry.`;
    throw new Error([message, ...failures].join("\n"));
  }
  await writeObj(destinationPath, buildingObj(result.model));
  console.log(`Wrote ${destination} from ${outputDescription(node)}.`);
}

try {
  await run(Bun.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
