"use client";
import { useEffect, useState } from "react";
import type { Design } from "../lib/building-design";
import type { ProceduralGraph } from "../lib/procedural-graph";
import { graphFromDesign } from "../lib/procedural-examples";
import { BuildingLayoutLab } from "./BuildingLayoutLab";
import { ProceduralComposer } from "./ProceduralComposer";

export function ProceduralWorkspace({
  createGraphWorker,
  createSolverWorker,
  standalone = false,
}: {
  createGraphWorker: () => Worker;
  createSolverWorker: () => Worker;
  standalone?: boolean;
}) {
  const [mode, show] = useState<"composer" | "solver" | null>(null);
  const [visited, visit] = useState({ composer: false, solver: false });
  const [designGraph, setDesignGraph] = useState<ProceduralGraph>();
  function open(which: "composer" | "solver") {
    visit((v) => ({ ...v, [which]: true }));
    show(which);
  }
  useEffect(() => {
    // Existing site and seed URLs identify an authored solver design.
    open(location.search || location.hash === "#solver" ? "solver" : "composer");
  }, []);
  function compose(design: Design) {
    const graph = graphFromDesign(design);
    setDesignGraph(graph);
    open("composer");
  }
  return (
    <div className="pg-app">
      <nav className="pg-appbar" aria-label="Procedural workspaces">
        <span className="pg-brand">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <path
              d="M5 6 L18 3 L22 16 L9 21 Z M5 6 L15 12 L22 16 M15 12 L9 21"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            />
          </svg>
          {standalone ? "Layout Lab" : <a href="../">Layout Lab</a>}
        </span>
        <button aria-pressed={mode === "composer"} onClick={() => open("composer")}>
          Node composer
        </button>
        <button aria-pressed={mode === "solver"} onClick={() => open("solver")}>
          Building solver
        </button>
      </nav>
      {visited.composer && (
        <div hidden={mode !== "composer"}>
          <ProceduralComposer initialGraph={designGraph} createWorker={createGraphWorker} />
        </div>
      )}
      {visited.solver && (
        <div hidden={mode !== "solver"}>
          <BuildingLayoutLab
            standalone={standalone}
            createSolverWorker={createSolverWorker}
            onCompose={compose}
          />
        </div>
      )}
    </div>
  );
}
