import { getGraphEditorNodeSize } from "@moritzbrantner/graph-editor/layout";
import {
  copyWorkflowEditorSelection,
  pasteWorkflowEditorClipboardPayload,
} from "@moritzbrantner/workflow-editor/core";
import { validateProceduralGraph, type ProceduralGraph } from "./procedural-graph";

/** Persist the selected output and all upstream inputs, using the editor's ordinary document format. */
export function upstreamBranch(graph: ProceduralGraph, nodeId: string): ProceduralGraph {
  if (!graph.nodes.some((n) => n.id === nodeId)) throw Error("Select a node to save its branch.");
  const included = new Set([nodeId]);
  for (const id of included)
    for (const edge of graph.edges) {
      if (edge.targetNodeId === id) included.add(edge.sourceNodeId);
    }
  const payload = copyWorkflowEditorSelection(graph, { nodeIds: [...included], edgeIds: [] });
  return validateProceduralGraph({ nodes: payload.nodes, edges: payload.edges });
}

/** Insert an independent editable copy; shared upstream nodes stay shared within the copy. */
export function insertProceduralBranch(graph: ProceduralGraph, branch: ProceduralGraph) {
  if (!branch.nodes.length) throw Error("The selected graph is empty.");
  const payload = copyWorkflowEditorSelection(branch, {
    nodeIds: branch.nodes.map((n) => n.id),
    edgeIds: [],
  });
  const top = Math.min(...branch.nodes.map((n) => n.y));
  const bottom = graph.nodes.length
    ? Math.max(
        ...graph.nodes.map(
          (n) => n.y + getGraphEditorNodeSize(n, { showPortColumnHeaders: false }).height,
        ),
      ) + 30
    : top;
  const pasted = pasteWorkflowEditorClipboardPayload(graph, payload, {
    offsetX: 0,
    offsetY: bottom - top,
  });
  return { graph: validateProceduralGraph(pasted.document), firstId: pasted.nodeIds[0] };
}
