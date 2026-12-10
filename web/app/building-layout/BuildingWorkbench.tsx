"use client";
import {ProceduralWorkspace} from "@/components/ProceduralWorkspace";

function createSolverWorker() {
  return new Worker(new URL("../../workers/building-solver.ts",import.meta.url));
}
function createGraphWorker() {
  return new Worker(new URL("../../workers/procedural-graph.ts",import.meta.url));
}
export function BuildingWorkbench() {
  return <ProceduralWorkspace createSolverWorker={createSolverWorker} createGraphWorker={createGraphWorker}/>;
}
