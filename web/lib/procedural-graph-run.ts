import {
  compileWorkflowEditorDocument,
  WorkflowEditorCompileError,
  type CompiledWorkflow,
} from "@moritzbrantner/workflow-editor/compiler";
// This pinned Git package ships its portable TypeScript sources and has no Git build lifecycle.
import { createWorkflowRunner } from "@moritzbrantner/workflow-runner/src/index";

import { validateProceduralGraph, type ProceduralGraph, type ProceduralNodeData } from "./procedural-graph";
import {
  proceduralNodeCatalog,
  runProceduralNode,
  type ProceduralGeometry,
  type ProceduralNodeKind,
  type ProceduralNodeResult,
} from "./procedural-nodes";

export type ProceduralGraphNodeResult =
  | (ProceduralNodeResult & {
      status: "succeeded";
      model: ProceduralGeometry | null;
      reused: boolean;
    })
  | { status: "failed" | "skipped"; message: string };

export type ProceduralGraphRun = {
  status: "succeeded" | "failed" | "cancelled";
  model: ProceduralGeometry | null;
  outputNodeId: string | null;
  nodeResults: Record<string, ProceduralGraphNodeResult>;
  reusedNodeCount: number;
  message?: string;
};

type RunOptions = { outputNodeId?: string; signal?: AbortSignal };

type CachedNode = {
  kind: ProceduralNodeKind;
  parameterKey: string;
  inputValues: readonly unknown[];
  result: ProceduralNodeResult;
};

const maxCachedNodes = 32;

export function createProceduralGraphRunner() {
  const cache = new Map<string, CachedNode>();

  return async function runProceduralGraph(
    document: ProceduralGraph,
    options: RunOptions = {},
  ): Promise<ProceduralGraphRun> {
    const nodeResults: ProceduralGraphRun["nodeResults"] = {};
    const emptyResult = { nodeResults, model: null, outputNodeId: null, reusedNodeCount: 0 };
    if (options.signal?.aborted) return { ...emptyResult, status: "cancelled" };

    let workflow: CompiledWorkflow<ProceduralNodeData>;
    let graph: ProceduralGraph;
    try {
      graph = validateProceduralGraph(document);
      workflow = compileWorkflowEditorDocument(graph);
    } catch (error) {
      if (error instanceof WorkflowEditorCompileError) {
        for (const diagnostic of error.diagnostics) {
          const id = diagnostic.nodeId;
          if (!id) continue;
          const existing = nodeResults[id];
          const previous = existing?.status === "failed" ? existing.message : undefined;
          const message = previous ? `${previous} ${diagnostic.message}` : diagnostic.message;
          nodeResults[id] = { status: "failed", message };
        }
      }
      return {
        ...emptyResult,
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      };
    }

    const parametersById = new Map(graph.nodes.map((node) => [node.id, node.data?.parameters ?? {}]));
    const runner = createWorkflowRunner();
    const executions = new Map<string, { result: ProceduralNodeResult; reused: boolean }>();
    let reusedNodeCount = 0;
    for (const kind of Object.keys(proceduralNodeCatalog) as ProceduralNodeKind[]) {
      runner.registerExecutor(kind, ({ node, inputs }) => {
        const parameters = parametersById.get(node.id) ?? {};
        const parameterKey = JSON.stringify(parameters);
        const inputValues = proceduralNodeCatalog[kind].inputs.map((port) => inputs[port.id]);
        const cached = cache.get(node.id);
        const reusable = cached?.kind === kind
          && cached.parameterKey === parameterKey
          && inputValues.every((value, index) => Object.is(value, cached.inputValues[index]));

        const result = reusable ? cached.result : runProceduralNode(kind, parameters, inputs);
        if (reusable) reusedNodeCount++;
        executions.set(node.id, { result, reused: reusable });
        cache.delete(node.id);
        cache.set(node.id, { kind, parameterKey, inputValues, result });
        for (const oldest of cache.keys()) {
          if (cache.size <= maxCachedNodes) break;
          cache.delete(oldest);
        }
        return { outputs: { ...result.outputs } };
      });
    }

    const outcome = await runner.dispatch({
      runId: "procedural-graph",
      workflow,
      signal: options.signal,
    });

    for (const [id, node] of Object.entries(outcome.nodeResults)) {
      if (node.status === "failed") {
        nodeResults[id] = { status: "failed", message: node.error.message };
      } else if (node.status === "skipped") {
        nodeResults[id] = { status: "skipped", message: "Required inputs did not produce values." };
      } else {
        const execution = executions.get(id);
        if (!execution) continue;
        const geometry = Object.values(execution.result.outputs).find((value) => value.type === "geometry");
        nodeResults[id] = {
          status: "succeeded",
          ...execution.result,
          model: geometry?.value ?? null,
          reused: execution.reused,
        };
      }
    }

    const outputNodeId = options.outputNodeId ?? graph.nodes.find((node) => node.kind === "output")?.id ?? null;
    const output = outputNodeId === null ? undefined : nodeResults[outputNodeId];
    const model = output?.status === "succeeded" ? output.model : null;

    switch (outcome.status) {
      case "succeeded":
      case "cancelled":
        return { status: outcome.status, model, outputNodeId, nodeResults, reusedNodeCount };
      case "failed":
        return { status: "failed", model, outputNodeId, nodeResults, reusedNodeCount, message: outcome.error.message };
      case "suspended":
        return { status: "failed", model, outputNodeId, nodeResults, reusedNodeCount, message: "Procedural nodes cannot suspend the workflow." };
    }
  };
}

export const runProceduralGraph = createProceduralGraphRunner();
