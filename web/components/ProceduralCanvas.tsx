"use client";

import {
  GraphCanvas,
  getGraphNodeSize,
  type GraphCanvasConnection,
  type GraphCanvasConnectionValidityInput,
  type GraphCanvasNodeData,
  type GraphCanvasViewport,
} from "@moritzbrantner/graph-editor/react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { proceduralNodeCatalog, type ProceduralNodeKind } from "@/lib/procedural-nodes";
import {
  createProceduralGraphNode,
  validateProceduralConnection,
  type ProceduralGraph,
  type ProceduralGraphNode,
} from "@/lib/procedural-graph";

import { parseNumericValue } from "./precision-value";
import styles from "./ProceduralCanvas.module.css";

export type ProceduralCanvasProps = {
  document: ProceduralGraph;
  onDocumentChange: (document: ProceduralGraph) => void;
  onViewportChange: (viewport: GraphCanvasViewport) => void;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
};

type Definition = (typeof proceduralNodeCatalog)[ProceduralNodeKind];
type Field = Definition["fields"][number];

const nodeWidth = () => 216;
const nodeLayout = { showPortColumnHeaders: false, nodeWidth };
const minZoom = 0.3;
const portColors: Record<string, string> = {
  number: "#f4cc75",
  room: "#ee9bb7",
  program: "#a29cff",
  layout: "#90b8ff",
  facade: "#ffa38f",
  shell: "#dbabf7",
  geometry: "#76e4c4",
  terrain: "#acca80",
};
const catalogKinds = Object.keys(proceduralNodeCatalog).filter(isNodeKind);

function isNodeKind(kind: string | undefined): kind is ProceduralNodeKind {
  return kind !== undefined && Object.hasOwn(proceduralNodeCatalog, kind);
}

function definitionFor(node: ProceduralGraphNode) {
  return isNodeKind(node.kind) ? proceduralNodeCatalog[node.kind] : undefined;
}

function toCanvasNode(node: ProceduralGraphNode): GraphCanvasNodeData {
  const definition = definitionFor(node);
  const colorPort = (port: Definition["inputs"][number]) => ({
    id: port.id,
    label: port.label,
    kind: port.type,
    color: portColors[port.type],
  });
  return {
    id: node.id,
    label: node.label,
    category: definition?.category,
    kind: node.kind,
    x: node.x,
    y: node.y,
    inputs: definition?.inputs.map(colorPort),
    outputs: definition?.outputs.map(colorPort),
    minimized: node.minimized,
  };
}

function initialViewport(nodes: GraphCanvasNodeData[], width: number, height: number) {
  if (nodes.length === 0) {
    return { x: 0, y: 0, zoom: 1 };
  }
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + nodeWidth()));
  const bottom = Math.max(
    ...nodes.map((node) => node.y + getGraphNodeSize(node, nodeLayout).height),
  );
  const padding = 22;
  const zoom = Math.max(
    width < 500 ? 0.58 : minZoom,
    Math.min(1, (width - padding * 2) / (right - left), (height - padding * 2) / (bottom - top)),
  );
  return {
    x: Math.max(padding, (width - (right - left) * zoom) / 2) - left * zoom,
    y: padding - top * zoom,
    zoom,
  };
}

function connectionMessage(reason?: string) {
  switch (reason) {
    case "type-mismatch":
    case "kind-mismatch":
      return "These ports have different types. Connect ports with matching types.";
    case "cycle":
    case "self-connection":
      return "This connection would create a cycle.";
    case "duplicate":
      return "These ports are already connected.";
    case "input-occupied":
      return "This input already has a connection.";
    default:
      return "The connection could not be made. Choose an available input and output.";
  }
}

export function ProceduralCanvas({
  document,
  onDocumentChange,
  onViewportChange,
  selectedNodeId,
  onSelectNode,
}: ProceduralCanvasProps) {
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [draftNodes, setDraftNodes] = useState<GraphCanvasNodeData[] | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const paletteButton = useRef<HTMLButtonElement>(null);
  const connectionAttempt = useRef(false);
  const rejectedDrop = useRef(false);
  const paletteId = useId();
  const canvasNodes = draftNodes ?? document.nodes.map(toCanvasNode);
  const selectedNode = document.nodes.find((node) => node.id === selectedNodeId);
  const knownEdgeId =
    !selectedNode && document.edges.some((edge) => edge.id === selectedEdgeId)
      ? selectedEdgeId
      : null;
  const currentViewport =
    document.viewport ?? initialViewport(canvasNodes, size.width || 740, size.height || 440);
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  const canvasEdges = document.edges.map((edge) => {
    const source = nodeById.get(edge.sourceNodeId);
    const port =
      source && definitionFor(source)?.outputs.find((port) => port.id === edge.sourcePortId);
    return { ...edge, color: port && portColors[port.type] };
  });

  useLayoutEffect(() => {
    const surface = canvasRef.current?.querySelector("[data-slot='workflow-builder-surface']");
    if (!surface) {
      return;
    }
    const resize = () => setSize({ width: surface.clientWidth, height: surface.clientHeight });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);

  const commitNodes = (nextNodes: GraphCanvasNodeData[]) => {
    const nextById = new Map(nextNodes.map((node) => [node.id, node]));
    const nodes = document.nodes.flatMap((node) => {
      const next = nextById.get(node.id);
      if (!next) {
        return [];
      }
      if (node.x === next.x && node.y === next.y && node.minimized === next.minimized) {
        return [node];
      }
      return [{ ...node, x: next.x, y: next.y, minimized: next.minimized }];
    });
    if (
      nodes.length !== document.nodes.length ||
      nodes.some((node, index) => node !== document.nodes[index])
    ) {
      onDocumentChange({
        ...document,
        nodes,
        edges: document.edges.filter(
          (edge) => nextById.has(edge.sourceNodeId) && nextById.has(edge.targetNodeId),
        ),
      });
    }
  };

  const markConnectionAttempt = () => {
    connectionAttempt.current = true;
    rejectedDrop.current = false;
  };

  const getInputConnection = (
    connection: Pick<GraphCanvasConnection, "targetNodeId" | "targetPortId">,
  ) =>
    document.edges.find(
      (edge) =>
        edge.targetNodeId === connection.targetNodeId &&
        edge.targetPortId === connection.targetPortId,
    );

  // A new connection may replace the wire at its target. Rewiring an existing wire uses its own ID.
  const getValidity = (connection: GraphCanvasConnection, edgeId?: string) =>
    validateProceduralConnection(
      document,
      connection,
      edgeId ?? getInputConnection(connection)?.id,
    );

  const validateCanvasConnection = ({
    nodes: _nodes,
    edges: _edges,
    ignoreEdgeId,
    ...connection
  }: GraphCanvasConnectionValidityInput) => {
    const validity = getValidity(connection, ignoreEdgeId);
    if (connectionAttempt.current && !validity.valid) {
      rejectedDrop.current = true;
      setStatus(connectionMessage(validity.reason));
    }
    return { valid: validity.valid };
  };

  const connect = (connection: GraphCanvasConnection, edgeId?: string) => {
    const validity = getValidity(connection, edgeId);
    if (!validity.valid) {
      setStatus(connectionMessage(validity.reason));
      return true;
    }
    const previous = edgeId ?? getInputConnection(connection)?.id;
    const id = previous ?? crypto.randomUUID();
    const edge = { id, ...connection };
    const edges = previous
      ? document.edges.map((existing) => (existing.id === previous ? edge : existing))
      : [...document.edges, edge];
    onDocumentChange({ ...document, edges });
    setStatus("");
    return true;
  };

  const disconnect = (id: string) => {
    onDocumentChange({ ...document, edges: document.edges.filter((edge) => edge.id !== id) });
    setSelectedEdgeId(null);
    setStatus("");
  };

  const closePalette = () => {
    setPaletteOpen(false);
    paletteButton.current?.focus();
  };

  const addNode = (kind: ProceduralNodeKind) => {
    const { x, y, zoom } = currentViewport;
    let position = { x: Math.round((28 - x) / zoom), y: Math.round((28 - y) / zoom) };
    const id = `${kind}-${crypto.randomUUID()}`;
    const template = createProceduralGraphNode(kind, id, position);
    const labels = new Set(document.nodes.map((node) => node.label));
    let label = template.label;
    for (let suffix = 2; labels.has(label); suffix++) {
      label = `${template.label} ${suffix}`;
    }
    const height = getGraphNodeSize(toCanvasNode(template), nodeLayout).height;
    const boxes = canvasNodes.map((node) => ({ ...node, ...getGraphNodeSize(node, nodeLayout) }));
    const gap = 30;
    while (
      boxes.some(
        (box) =>
          position.x < box.x + box.width + gap &&
          position.x + nodeWidth() + gap > box.x &&
          position.y < box.y + box.height + gap &&
          position.y + height + gap > box.y,
      )
    ) {
      position = { x: position.x + nodeWidth() + gap, y: position.y };
    }
    onDocumentChange({
      ...document,
      nodes: [...document.nodes, { ...template, ...position, label }],
    });
    if (
      (position.x + nodeWidth()) * zoom + x > size.width - 22 ||
      (position.y + height) * zoom + y > size.height - 22
    ) {
      onViewportChange({ x: 24 - position.x * zoom, y: 24 - position.y * zoom, zoom });
    }
    setSelectedEdgeId(null);
    onSelectNode(id);
    closePalette();
  };

  return (
    <section className={styles.editor} aria-label="Procedural graph editor">
      <div className={styles.workArea}>
        <div className={styles.paletteControl}>
          <button
            ref={paletteButton}
            type="button"
            className={styles.addButton}
            aria-expanded={paletteOpen}
            aria-controls={paletteOpen ? paletteId : undefined}
            onClick={() => setPaletteOpen(!paletteOpen)}
          >
            <span aria-hidden="true">+</span> Add node
          </button>
          {paletteOpen && <NodePalette id={paletteId} onAdd={addNode} onClose={closePalette} />}
        </div>
        <div
          ref={canvasRef}
          className={styles.canvasFrame}
          onPointerUpCapture={markConnectionAttempt}
          onMouseUpCapture={markConnectionAttempt}
          onClickCapture={markConnectionAttempt}
          onPointerMoveCapture={() => {
            connectionAttempt.current = false;
          }}
          onMouseMoveCapture={() => {
            connectionAttempt.current = false;
          }}
        >
          <GraphCanvas
            aria-label="Node canvas"
            className={styles.canvas}
            nodes={canvasNodes}
            edges={canvasEdges}
            viewport={currentViewport}
            onViewportChange={onViewportChange}
            canvasSize={size.width && size.height ? size : undefined}
            surfaceHeight="clamp(390px, 55vh, 640px)"
            minZoom={minZoom}
            showMiniMap={false}
            enableMarqueeSelection={false}
            showPortColumnHeaders={false}
            measurePorts="dom"
            showNodeCategory={false}
            getNodeWidth={nodeWidth}
            selectionMode="single"
            selectedNodeId={selectedNodeId}
            selectedEdgeId={knownEdgeId}
            onSelectionChange={(selection) => {
              onSelectNode(selection?.type === "node" ? selection.id : null);
              setSelectedEdgeId(selection?.type === "edge" ? selection.id : null);
            }}
            onNodesChange={(next) => {
              if (
                next.length !== canvasNodes.length ||
                next.some((node, index) => node.minimized !== canvasNodes[index]?.minimized)
              ) {
                commitNodes(next);
                setDraftNodes(null);
                return;
              }
              // Delay publishing positions so moving a node doesn't re-run the building pipeline.
              if (!document.viewport) onViewportChange(currentViewport);
              setDraftNodes(next);
            }}
            onNodesChangeEnd={(next) => {
              commitNodes(next);
              setDraftNodes(null);
            }}
            isConnectionValid={validateCanvasConnection}
            onConnectionStart={() => setStatus("Choose an input with the same type. Esc cancels.")}
            onConnectionCancel={() => {
              if (!rejectedDrop.current) {
                setStatus("");
              }
            }}
            onConnectionCreate={connect}
            onConnectionRewire={(edge, connection) => connect(connection, edge.id)}
            onConnectionDelete={(edge, reason) => {
              if (reason !== "endpoint-detach" || !rejectedDrop.current) {
                disconnect(edge.id);
              }
            }}
            toolbarLabel="Node graph"
          />
        </div>
        <div className={styles.graphFooter}>
          <span role="status">
            {status || "Drag the background to pan. Connect matching ports."}
          </span>
        </div>
      </div>
      <section className={styles.inspector} aria-label="Node inspector">
        {selectedNode ? (
          <NodeInspector
            key={selectedNode.id}
            node={selectedNode}
            document={document}
            onConnect={connect}
            onDisconnect={disconnect}
            onRename={(label) =>
              onDocumentChange({
                ...document,
                nodes: document.nodes.map((node) =>
                  node.id === selectedNode.id ? { ...node, label } : node,
                ),
              })
            }
            onParameterChange={(id, value) =>
              onDocumentChange({
                ...document,
                nodes: document.nodes.map((node) =>
                  node.id === selectedNode.id
                    ? {
                        ...node,
                        data: { parameters: { ...node.data?.parameters, [id]: value } },
                      }
                    : node,
                ),
              })
            }
          />
        ) : (
          <p className={styles.hint}>Select a node to edit its parameters and inputs.</p>
        )}
      </section>
    </section>
  );
}

function NodePalette({
  id,
  onAdd,
  onClose,
}: {
  id: string;
  onAdd: (kind: ProceduralNodeKind) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const matches = catalogKinds.filter((kind) => {
    const definition = proceduralNodeCatalog[kind];
    return `${definition.label} ${definition.category} ${kind}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  useLayoutEffect(() => {
    search.current?.focus();
  }, []);
  return (
    <section
      id={id}
      className={styles.palette}
      aria-label="Node palette"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
        if (event.key === "Enter" && event.target === search.current && matches[0]) {
          event.preventDefault();
          onAdd(matches[0]);
        }
      }}
    >
      <input
        ref={search}
        type="search"
        aria-label="Search nodes"
        placeholder="Search nodes…"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      <ul>
        {matches.map((kind) => {
          const definition = proceduralNodeCatalog[kind];
          const port = definition.outputs[0];
          return (
            <li key={kind}>
              <button type="button" onClick={() => onAdd(kind)}>
                <i aria-hidden="true" style={{ backgroundColor: port && portColors[port.type] }} />
                <span>{definition.label}</span>
                <small>{definition.category}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {!matches.length && <p className={styles.hint}>No nodes match that search.</p>}
    </section>
  );
}

function NodeInspector({
  node,
  document,
  onRename,
  onParameterChange,
  onConnect,
  onDisconnect,
}: {
  node: ProceduralGraphNode;
  document: ProceduralGraph;
  onRename: (label: string) => void;
  onParameterChange: (id: string, value: string | number) => void;
  onConnect: (connection: GraphCanvasConnection, edgeId?: string) => void;
  onDisconnect: (edgeId: string) => void;
}) {
  const definition = definitionFor(node);
  if (!definition) {
    return null;
  }
  const fields = definition.fields.filter(
    (field) => field.id !== "project" || node.data?.parameters.preset === "custom",
  );
  return (
    <>
      <label className={`${styles.field} ${styles.nameField}`}>
        <span>Node name</span>
        <input
          key={node.label}
          type="text"
          defaultValue={node.label}
          maxLength={80}
          onBlur={(event) => {
            const label = event.currentTarget.value.trim();
            if (!label) {
              event.currentTarget.value = node.label;
            } else if (label !== node.label) {
              onRename(label);
            }
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (event.key === "Escape") {
              event.currentTarget.value = node.label;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
      </label>
      <div className={styles.inspectorContent}>
        {fields.length > 0 && (
          <fieldset>
            <legend>Parameters</legend>
            <div className={styles.fields}>
              {fields.map((field) => (
                <ParameterField
                  key={field.id}
                  field={field}
                  value={node.data?.parameters[field.id] ?? field.defaultValue}
                  wired={document.edges.some(
                    (edge) => edge.targetNodeId === node.id && edge.targetPortId === field.id,
                  )}
                  onChange={(value) => onParameterChange(field.id, value)}
                />
              ))}
            </div>
          </fieldset>
        )}
        {definition.inputs.length > 0 && (
          <fieldset>
            <legend>Inputs</legend>
            <div className={styles.fields}>
              {definition.inputs.map((input) => {
                const edge = document.edges.find(
                  (edge) => edge.targetNodeId === node.id && edge.targetPortId === input.id,
                );
                const choices = document.nodes
                  .flatMap(
                    (source) =>
                      definitionFor(source)
                        ?.outputs.filter((port) => port.type === input.type)
                        .map((port) => ({
                          connection: {
                            sourceNodeId: source.id,
                            sourcePortId: port.id,
                            targetNodeId: node.id,
                            targetPortId: input.id,
                          },
                          label: `${source.label} · ${port.label}`,
                          key: JSON.stringify([source.id, port.id]),
                        })) ?? [],
                  )
                  .filter(
                    ({ connection }) =>
                      validateProceduralConnection(document, connection, edge?.id).valid,
                  );
                return (
                  <label key={input.id} className={styles.field}>
                    <span>
                      {input.label} <small>{input.type}</small>
                    </span>
                    <select
                      aria-label={`${input.label} input source`}
                      value={edge ? JSON.stringify([edge.sourceNodeId, edge.sourcePortId]) : ""}
                      onChange={(event) => {
                        const choice = choices.find(
                          (choice) => choice.key === event.currentTarget.value,
                        );
                        if (choice) {
                          onConnect(choice.connection, edge?.id);
                        } else if (edge) {
                          onDisconnect(edge.id);
                        }
                      }}
                    >
                      <option value="">{edge ? "Disconnect" : "Unconnected"}</option>
                      {choices.map((choice) => (
                        <option key={choice.key} value={choice.key}>
                          {choice.label}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {!definition.fields.length && !definition.inputs.length && (
          <p className={styles.hint}>This node has no editable settings.</p>
        )}
      </div>
    </>
  );
}

function ParameterField({
  field,
  value,
  wired,
  onChange,
}: {
  field: Field;
  value: string | number;
  wired: boolean;
  onChange: (value: string | number) => void;
}) {
  const [draft, setDraft] = useState<{ baseline: string | number; text: string } | null>(null);
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  const commit = () => {
    if (!draft || draft.baseline !== value) {
      return;
    }
    const next =
      field.type === "number"
        ? parseNumericValue(draft.text, {
            min: field.min,
            max: field.max,
            integer: field.step === 1,
          })
        : draft.text;
    if (next === null) {
      setInvalid(true);
      return;
    }
    setDraft(null);
    setInvalid(false);
    if (next !== value) {
      onChange(next);
    }
  };

  return (
    <label className={styles.field}>
      <span>
        {field.label} {wired && <small>Wired input</small>}
      </span>
      {field.type === "select" ? (
        <select
          aria-label={field.label}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          aria-label={field.label}
          inputMode={field.type === "number" ? "decimal" : undefined}
          disabled={wired}
          value={draft?.baseline === value ? draft.text : String(value)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? id : undefined}
          onChange={(event) => {
            setDraft({ baseline: value, text: event.currentTarget.value });
            setInvalid(false);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              commit();
            }
            if (event.key === "Escape") {
              setDraft(null);
              setInvalid(false);
            }
          }}
        />
      )}
      {invalid && field.type === "number" && (
        <small id={id} className={styles.error}>
          Enter a {field.step === 1 ? "whole " : ""}number from {field.min} to {field.max}.
        </small>
      )}
    </label>
  );
}
