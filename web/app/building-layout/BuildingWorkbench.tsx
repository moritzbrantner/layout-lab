"use client";

import { BuildingLayoutLab } from "@/components/BuildingLayoutLab";

function createSolverWorker() {
  return new Worker(new URL("../../workers/building-solver.ts", import.meta.url));
}

export function BuildingWorkbench() {
  return <BuildingLayoutLab createSolverWorker={createSolverWorker} />;
}
