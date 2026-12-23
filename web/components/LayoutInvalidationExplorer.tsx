"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Metric, Metrics, Panel, Pick, Selector, TraceNote } from "./lab";
import { useState } from "react";
import { createIncrementalLayoutCache, recomputeIncrementalLayout } from "@/lib/incremental-layout";
import { buildGridEngineTree } from "@/lib/layout-engine-fixtures";
import {
  buildBlockLayoutTree,
  buildFlexLayoutTree,
  flattenLayoutTree,
  updateLayoutNode,
  type LayoutNode,
} from "@/lib/layout-tree";
import {
  buildLayoutInvalidationGraph,
  planLayoutInvalidation,
  type LayoutMutation,
} from "@/lib/layout-invalidation";

type InvalidationScenario = "block" | "flex" | "grid";

type MutationPreset = {
  id: string;
  label: string;
  summary: string;
  mutation: LayoutMutation;
  apply?: (tree: LayoutNode) => LayoutNode;
};

const presets: Record<InvalidationScenario, readonly MutationPreset[]> = {
  block: [
    {
      id: "content-height",
      label: "Content height changes",
      summary:
        "Recompute the changed block, later sibling positions, and auto-height ancestors; earlier siblings stay reusable.",
      mutation: { kind: "style", nodeId: "content", field: "height" },
      apply: (tree) =>
        updateLayoutNode(tree, "content", (node) => ({
          ...node,
          style: { ...node.style, height: 180 },
        })),
    },
    {
      id: "content-width",
      label: "Content width changes",
      summary:
        "The current numeric block baseline has no text reflow, so width changes stay local to Content geometry.",
      mutation: { kind: "style", nodeId: "content", field: "width" },
      apply: (tree) =>
        updateLayoutNode(tree, "content", (node) => ({
          ...node,
          style: { ...node.style, width: 300 },
        })),
    },
    {
      id: "content-margin-after",
      label: "Content trailing margin changes",
      summary:
        "Invalidation begins at the following Footer position and propagates through the parent flow extent.",
      mutation: { kind: "style", nodeId: "content", field: "marginBlockAfter" },
      apply: (tree) =>
        updateLayoutNode(tree, "content", (node) => ({
          ...node,
          style: { ...node.style, marginBlockAfter: 40 },
        })),
    },
    {
      id: "reorder",
      label: "Children reorder",
      summary:
        "A structural change dirties the ordered flow positions and requires rebuilding dependency edges for the new child order.",
      mutation: { kind: "children", parentId: "block-root", operation: "reorder" },
    },
  ],
  flex: [
    {
      id: "grow",
      label: "Item B flex-grow changes",
      summary:
        "The Flex line is the dependency boundary: all item main sizes and positions may change, but cross sizes remain reusable.",
      mutation: { kind: "style", nodeId: "item-b", field: "flexItem.grow" },
      apply: (tree) =>
        updateLayoutNode(tree, "item-b", (node) => ({
          ...node,
          style: { ...node.style, flexItem: { ...node.style.flexItem!, grow: 3 } },
        })),
    },
    {
      id: "height",
      label: "Item B height changes",
      summary:
        "Cross-size invalidation bypasses main-axis Flex resolution and reaches only Item B plus the auto-height root.",
      mutation: { kind: "style", nodeId: "item-b", field: "height" },
      apply: (tree) =>
        updateLayoutNode(tree, "item-b", (node) => ({
          ...node,
          style: { ...node.style, height: 104 },
        })),
    },
    {
      id: "width-ignored",
      label: "Item B width changes",
      summary:
        "Width is deliberately ignored by the current Flex subset; flex-basis remains authoritative, so no layout phase is dirty.",
      mutation: { kind: "style", nodeId: "item-b", field: "width" },
      apply: (tree) =>
        updateLayoutNode(tree, "item-b", (node) => ({
          ...node,
          style: { ...node.style, width: 999 },
        })),
    },
    {
      id: "insert",
      label: "Insert a Flex item",
      summary:
        "The line and auto cross-size must be recomputed, and the dependency graph must be rebuilt to include the new node.",
      mutation: { kind: "children", parentId: "root", operation: "insert" },
    },
  ],
  grid: [
    {
      id: "contribution",
      label: "Spanning contribution changes",
      summary:
        "The changed contribution feeds Grid track sizing, so every item using those resolved tracks becomes dirty.",
      mutation: { kind: "style", nodeId: "span-ab", field: "gridItem.minContribution" },
      apply: (tree) =>
        updateLayoutNode(tree, "span-ab", (node) => ({
          ...node,
          style: { ...node.style, gridItem: { ...node.style.gridItem!, minContribution: 340 } },
        })),
    },
    {
      id: "placement",
      label: "C placement changes",
      summary:
        "C has no sizing contribution, so changing its explicit column placement invalidates C geometry without rerunning track sizing.",
      mutation: { kind: "style", nodeId: "item-c", field: "gridItem.columnStart" },
      apply: (tree) =>
        updateLayoutNode(tree, "item-c", (node) => ({
          ...node,
          style: { ...node.style, gridItem: { ...node.style.gridItem!, columnStart: 1 } },
        })),
    },
    {
      id: "width-ignored",
      label: "C max-width changes",
      summary:
        "The current Grid subset derives item width from tracks and deliberately ignores item max-width, producing an empty dirty set.",
      mutation: { kind: "style", nodeId: "item-c", field: "maxWidth" },
      apply: (tree) =>
        updateLayoutNode(tree, "item-c", (node) => ({
          ...node,
          style: { ...node.style, maxWidth: 20 },
        })),
    },
    {
      id: "reorder",
      label: "Grid children reorder",
      summary:
        "Structural changes require rebuilding the graph; track sizing is conservatively dirtied because contribution order belongs to the current resolver input.",
      mutation: { kind: "children", parentId: "root", operation: "reorder" },
    },
  ],
};

function buildTree(scenario: InvalidationScenario): LayoutNode {
  if (scenario === "block") return buildBlockLayoutTree();
  if (scenario === "flex") return buildFlexLayoutTree();
  return buildGridEngineTree();
}

function mutationText(mutation: LayoutMutation) {
  return mutation.kind === "style"
    ? `${mutation.nodeId}.${mutation.field}`
    : `${mutation.operation} children of ${mutation.parentId}`;
}

function geometrySignature(cache: ReturnType<typeof createIncrementalLayoutCache>) {
  return JSON.stringify(cache.boxes.map((box) => ({ id: box.id, ...box.rect })));
}

export function LayoutInvalidationExplorer() {
  const [scenario, setScenario] = useState<InvalidationScenario>("block");
  const [presetId, setPresetId] = useState(presets.block[0]!.id);
  const scenarioPresets = presets[scenario];
  const preset =
    scenarioPresets.find((candidate) => candidate.id === presetId) ?? scenarioPresets[0]!;
  const tree = buildTree(scenario);
  const graph = buildLayoutInvalidationGraph(tree);
  const plan = planLayoutInvalidation(graph, preset.mutation);
  const dirty = new Set(plan.dirtyPhaseIds);
  const incomingByPhase = new Map<string, string[]>();
  graph.edges.forEach((edge) => {
    if (!dirty.has(edge.from) || !dirty.has(edge.to)) return;
    const reasons = incomingByPhase.get(edge.to) ?? [];
    reasons.push(edge.reason);
    incomingByPhase.set(edge.to, reasons);
  });

  const nextTree = preset.apply?.(tree);
  const initialCache = nextTree ? createIncrementalLayoutCache(tree) : undefined;
  const incremental =
    nextTree && initialCache
      ? recomputeIncrementalLayout(initialCache, nextTree, preset.mutation)
      : undefined;
  const clean = nextTree ? createIncrementalLayoutCache(nextTree) : undefined;
  const matchesClean =
    incremental && clean
      ? geometrySignature(incremental.cache) === geometrySignature(clean)
      : undefined;
  const recomputed = new Set(incremental?.recomputedNodeIds ?? []);
  const treeNodes = flattenLayoutTree(tree);

  const selectScenario = (next: InvalidationScenario) => {
    setScenario(next);
    setPresetId(presets[next][0]!.id);
  };

  return (
    <Panel
      id="layout-invalidation-title"
      title="What a change makes dirty"
      description="A style change runs only the phases that depend on it. The result is compared with a clean layout."
    >
      <Selector>
        <Pick
          label="formatting context"
          value={scenario}
          onChange={(event) => selectScenario(event.target.value as InvalidationScenario)}
        >
          <option value="block">Block flow</option>
          <option value="flex">Flex row</option>
          <option value="grid">Grid row</option>
        </Pick>
        <Pick
          label="mutation"
          value={preset.id}
          onChange={(event) => setPresetId(event.target.value)}
        >
          {scenarioPresets.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.label}
            </option>
          ))}
        </Pick>
        <p className="text-sm leading-6 text-muted-foreground">
          <strong className="font-medium text-foreground">{mutationText(preset.mutation)}</strong>
          <br />
          {preset.summary}
        </p>
      </Selector>

      <Metrics aria-label="Invalidation plan">
        <Metric label="phases changed directly" value={plan.seedPhaseIds.join(", ") || "none"} />
        <Metric
          label="dirty phases"
          value={`${plan.dirtyPhaseIds.length} of ${graph.nodes.length}`}
        />
        <Metric label="phases visited while planning" value={plan.work.phaseVisits} />
        <Metric label="dependency edges followed" value={plan.work.edgeTraversals} />
        <Metric
          label="graph rebuild"
          value={plan.requiresGraphRebuild ? "required" : "not required"}
        />
      </Metrics>

      {incremental ? (
        <Metrics aria-label="Incremental execution evidence">
          <Metric label="recomputed nodes" value={incremental.recomputedNodeIds.length} />
          <Metric label="reused nodes" value={incremental.work.reusedNodes} />
          <Metric label="visited nodes" value={incremental.work.visitedNodes} />
          <Metric label="solver passes" value={incremental.work.solverPasses} />
          <Metric
            label="boundary visits / provenance comparisons"
            value={
              <>
                {incremental.work.boundaryNodeVisits} / {incremental.work.provenanceComparisons}
              </>
            }
          />
          <Metric label="dependency graph rebuilds" value={incremental.work.graphRebuilds} />
          <Metric
            label="incremental vs clean geometry"
            value={matchesClean ? "identical" : "mismatch"}
          />
        </Metrics>
      ) : (
        <TraceNote role="note">
          This change alters the tree, so the graph has to be rebuilt and a clean layout runs
          instead.
        </TraceNote>
      )}

      {incremental ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Node</TableHead>
              <TableHead scope="col">Execution</TableHead>
              <TableHead scope="col">Final geometry</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {treeNodes.map((node) => {
              const box = incremental.cache.boxes.find((candidate) => candidate.id === node.id)!;
              const isRecomputed = recomputed.has(node.id);
              return (
                <TableRow key={node.id} data-recomputed={isRecomputed ? "true" : "false"}>
                  <TableHead scope="row">
                    <code>{node.id}</code> {node.label}
                  </TableHead>
                  <TableCell>{isRecomputed ? "recomputed" : "reused from cache"}</TableCell>
                  <TableCell>
                    x {box.rect.x}, y {box.rect.y}, {box.rect.width}×{box.rect.height}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Layout node</TableHead>
            <TableHead scope="col">Phase</TableHead>
            <TableHead scope="col">Plan</TableHead>
            <TableHead scope="col">Dirty dependency</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {graph.nodes.map((node) => {
            const isDirty = dirty.has(node.id);
            const reasons = incomingByPhase.get(node.id) ?? [];
            return (
              <TableRow key={node.id} data-dirty={isDirty ? "true" : "false"}>
                <TableHead scope="row">
                  <code>{node.layoutNodeId}</code>
                </TableHead>
                <TableCell>{node.phase}</TableCell>
                <TableCell>{isDirty ? "dirty" : "reusable"}</TableCell>
                <TableCell>
                  {plan.seedPhaseIds.includes(node.id)
                    ? "mutation seed"
                    : reasons.length > 0
                      ? reasons.join("; ")
                      : "none"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Panel>
  );
}
