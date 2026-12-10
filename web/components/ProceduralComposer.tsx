"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  createProceduralGraphPreset,
  parseProceduralGraph,
  serializeProceduralGraph,
  type ProceduralGraph,
} from "../lib/procedural-graph";
import { insertProceduralBranch, upstreamBranch } from "../lib/procedural-fragments";
import { roomStudioGraph, terrainSurveyGraph, timberFrameGraph } from "../lib/procedural-examples";
import { geometryObj } from "../lib/mesh-geometry";
import { buildingGlb } from "../lib/building-three";
import { downloadFile } from "../lib/download-file";
import { ProceduralCanvas } from "./ProceduralCanvas";
import { GeometryPreview, IntermediateValue } from "./ProceduralInspection";
import { useProceduralRun } from "./useProceduralRun";

type History = { back: ProceduralGraph[]; current: ProceduralGraph; forward: ProceduralGraph[] };
const storageKey = "layout-lab:procedural-composer:1";
const examples = {
  building: "Workshop",
  timber: "Timber arcade",
  rooms: "Two-room studio",
  terrain: "Terrain survey",
  shapes: "Branch and merge",
  empty: "Empty graph",
};
type Example = keyof typeof examples;
function exampleGraph(name: Example): ProceduralGraph {
  if (name === "empty") return { nodes: [], edges: [] };
  if (name === "terrain") return terrainSurveyGraph();
  if (name === "rooms") return roomStudioGraph();
  return name === "timber" ? timberFrameGraph() : createProceduralGraphPreset(name);
}
function saveGraph(graph: ProceduralGraph, name: string) {
  downloadFile(
    new Blob([serializeProceduralGraph(graph)], { type: "application/json" }),
    name + ".workflow.json",
  );
}
const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function ProceduralComposer({
  createWorker,
  initialGraph,
}: {
  createWorker: () => Worker;
  initialGraph?: ProceduralGraph;
}) {
  const [history, setHistory] = useState<History>(() => ({
    back: [],
    current: initialGraph ?? exampleGraph("timber"),
    forward: [],
  }));
  const graph = history.current;
  const [selectedId, select] = useState<string | null>(initialGraph ? null : "span");
  const [sample, setSample] = useState<Example | "custom">(initialGraph ? "custom" : "timber");
  const [epoch, resetCanvas] = useState(0);
  const [message, notify] = useState("");
  const [ready, setReady] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [chosenOutput, setOutput] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRevision = useRef(0);
  const { outcome, run, cancel } = useProceduralRun(graph, createWorker);
  useEffect(() => {
    if (initialGraph) {
      inputRevision.current++;
      setHistory((h) =>
        h.current === initialGraph
          ? h
          : { back: [...h.back.slice(-59), h.current], current: initialGraph, forward: [] },
      );
      select(null);
      setInspect(false);
      setOutput("");
      setSample("custom");
      resetCanvas((n) => n + 1);
      setReady(true);
      return;
    }
    try {
      const file = localStorage.getItem(storageKey);
      if (file) {
        setHistory({ back: [], current: parseProceduralGraph(file), forward: [] });
        select(null);
        setSample("custom");
      }
    } catch {
      notify("The previous graph draft could not be restored.");
    }
    setReady(true);
  }, [initialGraph]);
  useEffect(() => {
    if (!ready) return;
    const saveDraft = () => {
      try {
        localStorage.setItem(storageKey, serializeProceduralGraph(graph));
      } catch {
        notify("Browser draft storage is unavailable. Use Save graph to keep your work.");
      }
    };
    const timer = setTimeout(saveDraft, 450);
    window.addEventListener("pagehide", saveDraft);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", saveDraft);
    };
  }, [graph, ready]);
  function change(next: ProceduralGraph) {
    inputRevision.current++;
    setHistory((h) =>
      h.current === next ? h : { back: [...h.back.slice(-59), h.current], current: next, forward: [] },
    );
    setSample("custom");
    notify("");
  }
  function travel(forward: boolean) {
    inputRevision.current++;
    setHistory((h) => {
      if (forward)
        return h.forward.length
          ? { back: [...h.back, h.current], current: h.forward[0], forward: h.forward.slice(1) }
          : h;
      return h.back.length
        ? {
            back: h.back.slice(0, -1),
            current: h.back[h.back.length - 1],
            forward: [h.current, ...h.forward],
          }
        : h;
    });
    select(null);
    setInspect(false);
    setSample("custom");
  }
  function replace(next: ProceduralGraph) {
    change(next);
    select(null);
    setInspect(false);
    setOutput("");
    resetCanvas((n) => n + 1);
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>, insert: boolean) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const revision = ++inputRevision.current;
    try {
      if (file.size > 1_000_000) throw Error("Workflow files must fit within 1 MB.");
      const imported = parseProceduralGraph(await file.text());
      if (revision !== inputRevision.current) return;
      if (insert) {
        const pasted = insertProceduralBranch(graph, imported);
        change({ ...pasted.graph, viewport: undefined });
        select(pasted.firstId ?? null);
        resetCanvas((n) => n + 1);
      } else replace(imported);
      notify((insert ? "Inserted " : "Opened ") + file.name);
    } catch (error) {
      if (revision === inputRevision.current) notify(describe(error));
    }
  }
  const result = outcome?.result;
  const outputs = graph.nodes.filter((n) => n.kind === "output");
  const outputId =
    outputs.find((n) => n.id === chosenOutput)?.id ?? result?.outputNodeId ?? outputs[0]?.id;
  const displayId = inspect && selectedId ? selectedId : outputId;
  const selectedNode = graph.nodes.find((n) => n.id === selectedId);
  const displayNode = graph.nodes.find((n) => n.id === displayId);
  const display = displayId && result ? result.nodeResults[displayId] : undefined;
  const model = display && display.status === "succeeded" ? display.model : null;
  const failedNode = graph.nodes.find((n) => result?.nodeResults[n.id]?.status === "failed");
  const failure = failedNode && result?.nodeResults[failedNode.id];
  const reason =
    outcome?.error ??
    (failedNode && failure?.status === "failed"
      ? failedNode.label + " · " + failure.message
      : display && display.status !== "succeeded"
        ? display.message
        : result?.message);
  const completed = Object.values(result?.nodeResults ?? {}).filter(
    (r) => r.status === "succeeded",
  ).length;
  function selectNode(id: string | null) {
    select(id);
    if (!id) setInspect(false);
  }
  const status = outcome?.cancelled
    ? "Cancelled"
    : !outcome
      ? "Running"
      : result?.status === "succeeded"
        ? "Complete"
        : "Needs attention";
  const filename = (displayNode?.label ?? "geometry").replace(/[^\p{L}\p{N}_.-]+/gu, "-");
  async function exportModel(format: "obj" | "glb") {
    if (!model) return;
    setSaving(true);
    try {
      const file =
        format === "obj"
          ? new Blob([geometryObj(model)], { type: "text/plain" })
          : await buildingGlb(model);
      downloadFile(file, filename + "." + format);
    } catch (error) {
      notify(describe(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="pg-composer">
      <header className="pg-heading">
        <div>
          <h1>Procedural composer</h1>
          <span className="pg-count">
            {graph.nodes.length} nodes <span>·</span> {graph.edges.length} connections
          </span>
        </div>
        <div className="pg-project-tools">
          <label className="pg-chooser">
            Recipe
            <select
              aria-label="Recipe"
              value={sample}
              onChange={(event) => {
                const key = event.currentTarget.value as Example;
                replace(exampleGraph(key));
                setSample(key);
              }}
            >
              {sample === "custom" && <option value="custom">Current graph</option>}
              {Object.entries(examples).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="pg-file">
            Open graph
            <input
              type="file"
              aria-label="Open graph"
              accept=".json,application/json"
              onChange={(e) => void importFile(e, false)}
            />
          </label>
          <label className="pg-file">
            Insert graph
            <input
              type="file"
              aria-label="Insert graph"
              accept=".json,application/json"
              onChange={(e) => void importFile(e, true)}
            />
          </label>
          <button
            onClick={() => {
              try {
                saveGraph(graph, "procedural-graph");
              } catch (error) {
                notify(describe(error));
              }
            }}
          >
            Save graph
          </button>
        </div>
      </header>
      {message && (
        <p className="pg-notice" role="status">
          {message}
        </p>
      )}
      <div className="pg-workspace">
        <section className="pg-editor" aria-label="Graph workspace">
          <div className="pg-canvasbar">
            <h2>Node graph</h2>
            <div className="pg-actions">
              <button disabled={!history.back.length} onClick={() => travel(false)}>
                Undo
              </button>
              <button disabled={!history.forward.length} onClick={() => travel(true)}>
                Redo
              </button>
            </div>
          </div>
          <ProceduralCanvas
            key={epoch}
            document={graph}
            onDocumentChange={change}
            onViewportChange={(viewport) =>
              setHistory((h) => ({ ...h, current: { ...h.current, viewport } }))
            }
            selectedNodeId={selectedId}
            onSelectNode={selectNode}
          />
        </section>
        <aside className="pg-review" aria-label="Execution and output">
          <div className="pg-resultbar">
            <h2>Preview</h2>
            <span className={"pg-run-state " + (status === "Complete" ? "pg-ok" : "")} role="status">
              {status}
            </span>
          </div>
          <div className="pg-tabs" aria-label="Preview source">
            <button aria-pressed={!inspect} onClick={() => setInspect(false)}>
              Graph output
            </button>
            <button disabled={!selectedNode} aria-pressed={inspect} onClick={() => setInspect(true)}>
              Selected node
            </button>
          </div>
          {!inspect && outputs.length > 1 && (
            <select
              aria-label="Output to preview"
              value={outputId}
              onChange={(e) => setOutput(e.currentTarget.value)}
            >
              {outputs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label} · {n.id}
                </option>
              ))}
            </select>
          )}
          {model ? (
            <GeometryPreview model={model} title={displayNode?.label ?? "Output"} />
          ) : display && display.status === "succeeded" ? (
            <div className="pg-intermediate">
              <h3>{displayNode?.label}</h3>
              <IntermediateValue values={display.outputs} />
            </div>
          ) : (
            <div className="pg-empty" role="status">
              {reason ??
                (outcome?.cancelled
                  ? "Run again to inspect the result."
                  : !outcome
                    ? "Evaluating connections…"
                    : "Connect geometry to an output or inspect a node.")}
            </div>
          )}
          {model && (
            <div className="pg-downloads">
              <button disabled={saving} onClick={() => void exportModel("glb")}>
                Export GLB
              </button>
              <button disabled={saving} onClick={() => void exportModel("obj")}>
                Export OBJ
              </button>
            </div>
          )}
          <div className="pg-evidence">
            <h3>Execution</h3>
            <p>
              {result
                ? `${completed - result.reusedNodeCount} evaluated · ${result.reusedNodeCount} reused`
                : status}
            </p>
            {display && display.status === "succeeded" && <p>{display.summary}</p>}
            {reason && model && <p role="alert">{reason}</p>}
            <button onClick={outcome ? run : cancel}>{outcome ? "Run graph" : "Cancel run"}</button>
            {selectedNode && (
              <button
                onClick={() => {
                  try {
                    saveGraph(upstreamBranch(graph, selectedNode.id), selectedNode.id + "-branch");
                  } catch (error) {
                    notify(describe(error));
                  }
                }}
              >
                Save selected branch
              </button>
            )}
            {result && (
              <details>
                <summary>Node results</summary>
                <ul>
                  {graph.nodes.map((n) => {
                    const row = result.nodeResults[n.id];
                    return (
                      <li key={n.id}>
                        <button
                          onClick={() => {
                            select(n.id);
                            setInspect(true);
                          }}
                        >
                          {n.label}
                        </button>
                        <span>
                          {row?.status === "succeeded"
                            ? row.reused
                              ? "Reused"
                              : "Evaluated"
                            : (row?.status ?? "Waiting")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
