import {
  analyzeWorkflowEditorPortTypes,
  normalizeWorkflowEditorDocument,
  validateWorkflowEditorConnection,
  type WorkflowEditorConnectionInput,
  type WorkflowEditorDocument,
  type WorkflowEditorNode,
  type WorkflowEditorPort,
} from "@moritzbrantner/workflow-editor/core";
import {
  buildWorkflowEditorDocumentFile,
  parseWorkflowEditorDocumentFile,
} from "@moritzbrantner/workflow-editor/persistence";

import { buildingProjectLimits } from "./building-project";
import { proceduralNodeCatalog, type ProceduralNodeDefinition, type ProceduralNodeKind, type ProceduralPort } from "./procedural-nodes";

export type ProceduralNodeData = {
  parameters: Record<string, string | number>;
};
export type ProceduralGraph = WorkflowEditorDocument<ProceduralNodeData>;
export type ProceduralGraphNode = WorkflowEditorNode<ProceduralNodeData>;
export type ProceduralGraphPreset = "building" | "shapes";

const maxGraphBytes = 1_000_000;
const maxGraphNodes = 128;
const maxGraphEdges = 512;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNodeKind(kind: unknown): kind is ProceduralNodeKind {
  return typeof kind === "string" && Object.hasOwn(proceduralNodeCatalog, kind);
}

function checkId(id: string) {
  // The runner stores results by node ID in a record.
  if (!id || id.length > 200 || Object.hasOwn(Object.prototype, id)) {
    throw new Error(`Invalid graph ID "${id.slice(0, 40)}".`);
  }
}

function readParameters(kind: ProceduralNodeKind, overrides: unknown): ProceduralNodeData["parameters"] {
  if (!isRecord(overrides)) throw new Error("Node parameters must be an object.");

  const { fields } = proceduralNodeCatalog[kind];
  const parameters = Object.fromEntries(fields.map((field) => [field.id, field.defaultValue]));
  for (const [id, value] of Object.entries(overrides)) {
    const field = fields.find((candidate) => candidate.id === id);
    if (!field) throw new Error(`Unknown parameter "${id}" for ${kind}.`);
    const valid = field.type === "number"
      ? typeof value === "number" && Number.isFinite(value)
      : typeof value === "string" && (field.type === "select"
        ? field.options.some((option) => option.value === value)
        : new TextEncoder().encode(value).byteLength <= buildingProjectLimits.fileBytes);
    if (!valid || (typeof value !== "number" && typeof value !== "string")) {
      throw new Error(`Invalid value for ${field.label}.`);
    }
    parameters[id] = value;
  }
  return parameters;
}

export function createProceduralGraphNode(
  kind: ProceduralNodeKind,
  id: string,
  position: { x: number; y: number },
  parameters: ProceduralNodeData["parameters"] = {},
): ProceduralGraphNode {
  const definition: ProceduralNodeDefinition = proceduralNodeCatalog[kind];
  const port = ({ id, label, type, optional }: ProceduralPort): WorkflowEditorPort => ({
    id,
    label,
    type: { kind: "object", properties: { type: { type: { kind: "literal", value: type } } } },
    ...(optional ? { optional: true } : {}),
  });
  return {
    id,
    kind,
    label: definition.label,
    x: position.x,
    y: position.y,
    inputs: definition.inputs.map((input) => ({
      ...port(input),
      cardinality: { min: input.optional ? 0 : 1, max: 1 },
    })),
    outputs: definition.outputs.map(port),
    data: { parameters: readParameters(kind, parameters) },
  };
}

export function validateProceduralConnection(
  graph: ProceduralGraph,
  connection: WorkflowEditorConnectionInput,
  replacingEdgeId?: string,
) {
  return validateWorkflowEditorConnection(graph, connection, { replacingEdgeId });
}

export function validateProceduralGraph(graph: WorkflowEditorDocument<unknown>): ProceduralGraph {
  if (graph.nodes.length > maxGraphNodes || graph.edges.length > maxGraphEdges) {
    throw new Error(`Graphs may contain at most ${maxGraphNodes} nodes and ${maxGraphEdges} connections.`);
  }
  const nodes = graph.nodes.map((node) => {
    checkId(node.id);
    if (!isNodeKind(node.kind)) throw new Error(`Unknown procedural node kind "${node.kind}".`);
    const parameters = isRecord(node.data) ? node.data.parameters : undefined;
    return {
      ...createProceduralGraphNode(node.kind, node.id, node),
      data: { parameters: readParameters(node.kind, parameters) },
      label: node.label,
      ...(node.minimized ? { minimized: true } : {}),
    };
  });
  const edges = graph.edges.map(({ id, sourceNodeId, sourcePortId, targetNodeId, targetPortId }) => {
    checkId(id);
    return { id, sourceNodeId, sourcePortId, targetNodeId, targetPortId };
  });
  const validated = normalizeWorkflowEditorDocument({
    nodes,
    edges,
    ...(graph.viewport ? { viewport: graph.viewport } : {}),
  }).document;
  const [typeError] = analyzeWorkflowEditorPortTypes(validated);
  if (typeError) throw new Error(typeError.message);
  return validated;
}

export function serializeProceduralGraph(graph: ProceduralGraph): string {
  const source = JSON.stringify(buildWorkflowEditorDocumentFile(validateProceduralGraph(graph)), null, 2);
  checkFileSize(source);
  return source;
}

function checkFileSize(source: string) {
  if (source.length > maxGraphBytes || new TextEncoder().encode(source).byteLength > maxGraphBytes) {
    throw new Error("The workflow JSON file is too large.");
  }
}

export function parseProceduralGraph(source: string): ProceduralGraph {
  checkFileSize(source);
  return validateProceduralGraph(parseWorkflowEditorDocumentFile<unknown>(source).document);
}

function connect(
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
) {
  return {
    id: `${sourceNodeId}.${sourcePortId}--${targetNodeId}.${targetPortId}`,
    sourceNodeId,
    sourcePortId,
    targetNodeId,
    targetPortId,
  };
}

export function createProceduralGraphPreset(preset: ProceduralGraphPreset): ProceduralGraph {
  const node = (
    kind: ProceduralNodeKind,
    x: number,
    y: number,
    parameters?: ProceduralNodeData["parameters"],
  ) => createProceduralGraphNode(kind, kind, { x, y }, parameters);

  if (preset === "shapes") {
    return {
      nodes: [
        node("box", 20, 20, { width: 2 }),
        node("transform", 300, 220, { x: 3 }),
        node("repeat", 580, 220, { count: 3, spacing: 3 }),
        node("merge", 860, 20),
        node("output", 1140, 20),
      ],
      edges: [
        connect("box", "geometry", "merge", "a"),
        connect("box", "geometry", "transform", "geometry"),
        connect("transform", "geometry", "repeat", "geometry"),
        connect("repeat", "geometry", "merge", "b"),
        connect("merge", "geometry", "output", "geometry"),
      ],
    };
  }

  return {
    nodes: [
      node("program", 20, 20),
      node("layout", 300, 20),
      node("facade", 580, 250),
      node("shell", 580, 350),
      node("roof", 300, 350, { pitch: 32 }),
      node("output", 20, 350),
    ],
    edges: [
      connect("program", "program", "layout", "program"),
      connect("layout", "layout", "facade", "layout"),
      connect("facade", "layout", "shell", "layout"),
      connect("facade", "facade", "shell", "facade"),
      connect("shell", "shell", "roof", "shell"),
      connect("roof", "geometry", "output", "geometry"),
    ],
  };
}
