import {
  createIncrementalLayoutCache,
  recomputeIncrementalLayout,
  type IncrementalLayoutCache,
} from "./incremental-layout";
import {
  buildLayoutInvalidationGraph,
  planLayoutInvalidation,
  type LayoutInvalidationGraph,
  type LayoutMutation,
} from "./layout-invalidation";
import { updateLayoutNode, type LayoutNode } from "./layout-tree";

/**
 * Teaching case study: when does incremental relayout beat a clean relayout?
 *
 * The lesson drives the real clean executor (`layoutBlockTree` through
 * `createIncrementalLayoutCache`) and the real incremental executor
 * (`recomputeIncrementalLayout`) over one explicit mutation sequence. It does
 * not add layout rules: every number below is a deterministic work counter
 * reported by those implementations, summed under the unit-cost model that
 * `incrementalRelayoutLessonModel` states.
 */

export type LessonStepKind =
  | "leaf-size"
  | "repeat-identical"
  | "ancestor-constraint"
  | "sibling-insertion";
export type LessonExecution = "incremental" | "clean-fallback";
export type LessonVerdict = "reuse-pays" | "gain-erased";

export type LessonGeometryRow = {
  id: string;
  label: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type LessonOperationCounts = {
  /** Immutable-snapshot boundary walk plus provenance comparisons before reuse is trusted. */
  mutationVerification: number;
  /** Dirty invalidation phases visited plus dependency edges traversed. */
  invalidationPlanning: number;
  /** Phases plus edges of an invalidation graph built again for the next state. */
  graphRebuild: number;
  /** Layout nodes visited by the executor plus solver passes. */
  recompute: number;
  total: number;
};

export type LessonStepDefinition = {
  id: LessonStepKind;
  label: string;
  question: string;
  mutation: LayoutMutation;
  apply: (tree: LayoutNode) => LayoutNode;
};

export type LessonStepEvidence = {
  id: LessonStepKind;
  label: string;
  question: string;
  mutation: LayoutMutation;
  execution: LessonExecution;
  seedPhaseIds: readonly string[];
  dirtyPhaseIds: readonly string[];
  recomputedNodeIds: readonly string[];
  reusedNodeIds: readonly string[];
  incremental: LessonOperationCounts;
  clean: LessonOperationCounts;
  verdict: LessonVerdict;
  cleanGeometry: readonly LessonGeometryRow[];
  incrementalGeometry: readonly LessonGeometryRow[];
  /** Exact per-box equality of incremental and clean geometry for this state. */
  geometryMatchesClean: boolean;
  explanation: string;
};

export type IncrementalRelayoutLesson = {
  archiveEntries: number;
  initialGeometry: readonly LessonGeometryRow[];
  steps: readonly LessonStepEvidence[];
};

export const incrementalRelayoutLessonModel = {
  sourceImplementation: [
    "web/lib/incremental-layout.ts (recomputeIncrementalLayout: boundary verification, reuse, partial block recompute)",
    "web/lib/layout-invalidation.ts (buildLayoutInvalidationGraph, planLayoutInvalidation)",
    "web/lib/layout-tree.ts (immutable LayoutNode snapshots, updateLayoutNode structural sharing)",
  ],
  reference:
    "web/lib/layout-engine.ts layoutBlockTree — the clean executor is the semantic oracle; every state is compared box by box.",
  assumptions: [
    "Block-only subset: fixed-height leaves, numeric widths with min/max clamps, sibling margin collapsing, auto-height containers.",
    "The archive section holds unrelated 20 px entries before the edited column; no lesson mutation changes their geometry, so their count only scales the tree.",
    "No text measurement or reflow: a width change never changes a block height in this model.",
    "Unit-cost operation model: one executor node visit, solver pass, boundary node visit, provenance comparison, invalidation phase visit, edge traversal, or rebuilt graph phase/edge each count as one operation.",
    "Clean relayout cost is the clean executor's node visits plus solver passes; building its invalidation graph is not charged because a clean-only engine would not need one.",
    "Structural mutations (insert/remove/reorder) take the bounded clean fallback: plan once, rebuild the invalidation graph, then run the clean executor.",
  ],
  evidenceKinds: {
    deterministicCounts:
      "All operation counts and geometry come from running the real executors; they are identical on every machine and run.",
    simulation:
      "Nothing is simulated: there is no cost model beyond summing the reported counters with unit weights.",
    hardwareMeasurements:
      "None. Wall-clock timing is not used; per-operation hardware cost differs and is out of scope.",
  },
} as const;

export const DEFAULT_ARCHIVE_ENTRIES = 64;
export const MAX_ARCHIVE_ENTRIES = 256;

/**
 * Small nested block tree: a page with a header, an archive of unrelated
 * entries, a main column of cards, and a footer. The archive precedes the
 * edited column, so no lesson mutation changes its geometry; its size is the
 * knob that shows when reuse starts to pay.
 */
export function buildIncrementalRelayoutLessonTree(
  archiveEntries = DEFAULT_ARCHIVE_ENTRIES,
): LayoutNode {
  if (
    !Number.isInteger(archiveEntries) ||
    archiveEntries < 0 ||
    archiveEntries > MAX_ARCHIVE_ENTRIES
  ) {
    throw new Error(`archive entries must be an integer from 0 to ${MAX_ARCHIVE_ENTRIES}`);
  }
  const card = (id: string, label: string, height: number): LayoutNode => ({
    id,
    label,
    style: { display: "block", height, marginBlockBefore: 8, marginBlockAfter: 8 },
    children: [],
  });
  return {
    id: "page",
    label: "Page",
    style: { display: "block", width: 480 },
    children: [
      {
        id: "header",
        label: "Header",
        style: { display: "block", height: 48, marginBlockAfter: 16 },
        children: [],
      },
      {
        id: "archive",
        label: "Archive",
        style: { display: "block", marginBlockAfter: 16 },
        children: Array.from({ length: archiveEntries }, (_, index) => ({
          id: `archive-${index + 1}`,
          label: `Archive ${index + 1}`,
          style: { display: "block", height: 20 },
          children: [],
        })),
      },
      {
        id: "main",
        label: "Main column",
        style: { display: "block", maxWidth: 400, marginBlockAfter: 16 },
        children: [
          card("card-a", "Card A", 72),
          card("card-b", "Card B", 64),
          card("card-c", "Card C", 80),
        ],
      },
      { id: "footer", label: "Footer", style: { display: "block", height: 40 }, children: [] },
    ],
  };
}

function setStyle(tree: LayoutNode, nodeId: string, style: Partial<LayoutNode["style"]>) {
  return updateLayoutNode(tree, nodeId, (node) => ({
    ...node,
    style: { ...node.style, ...style },
  }));
}

export const incrementalRelayoutLessonSteps: readonly LessonStepDefinition[] = [
  {
    id: "leaf-size",
    label: "Card B grows from 64 to 104 px",
    question: "A leaf height edit: how much of the tree must move?",
    mutation: { kind: "style", nodeId: "card-b", field: "height" },
    apply: (tree) => setStyle(tree, "card-b", { height: 104 }),
  },
  {
    id: "repeat-identical",
    label: "Card B set to 104 px again",
    question: "A repeated identical value: is any layout work needed?",
    mutation: { kind: "style", nodeId: "card-b", field: "height" },
    apply: (tree) => setStyle(tree, "card-b", { height: 104 }),
  },
  {
    id: "ancestor-constraint",
    label: "Main column max-width drops from 400 to 320 px",
    question: "An ancestor constraint edit: does incremental still win?",
    mutation: { kind: "style", nodeId: "main", field: "maxWidth" },
    apply: (tree) => setStyle(tree, "main", { maxWidth: 320 }),
  },
  {
    id: "sibling-insertion",
    label: "Insert Card D after Card B",
    question: "A sibling insertion: what happens when the dependency graph itself changes?",
    mutation: { kind: "children", parentId: "main", operation: "insert" },
    apply: (tree) =>
      updateLayoutNode(tree, "main", (node) => ({
        ...node,
        children: [
          node.children[0]!,
          node.children[1]!,
          {
            id: "card-d",
            label: "Card D",
            style: { display: "block", height: 56, marginBlockBefore: 8, marginBlockAfter: 8 },
            children: [],
          },
          ...node.children.slice(2),
        ],
      })),
  },
];

function geometryRows(cache: IncrementalLayoutCache): LessonGeometryRow[] {
  const rows: LessonGeometryRow[] = [];
  const visit = (box: IncrementalLayoutCache["root"], depth: number) => {
    rows.push({ id: box.id, label: box.label, depth, ...box.rect });
    box.children.forEach((child) => visit(child, depth + 1));
  };
  visit(cache.root, 0);
  return rows;
}

function sameGeometry(left: readonly LessonGeometryRow[], right: readonly LessonGeometryRow[]) {
  return (
    left.length === right.length &&
    left.every((row, index) => {
      const other = right[index]!;
      return (
        row.id === other.id &&
        row.depth === other.depth &&
        row.x === other.x &&
        row.y === other.y &&
        row.width === other.width &&
        row.height === other.height
      );
    })
  );
}

function counts(parts: Omit<LessonOperationCounts, "total">): LessonOperationCounts {
  return {
    ...parts,
    total:
      parts.mutationVerification +
      parts.invalidationPlanning +
      parts.graphRebuild +
      parts.recompute,
  };
}

function graphSize(graph: LayoutInvalidationGraph) {
  return graph.nodes.length + graph.edges.length;
}

function cleanSolverPasses(cache: IncrementalLayoutCache) {
  if (cache.context === "flex") return cache.flexResolution?.iterations.length ?? 0;
  if (cache.context === "grid") return cache.gridResolution ? 1 : 0;
  return 0;
}

function explain(
  step: LessonStepDefinition,
  incremental: LessonOperationCounts,
  clean: LessonOperationCounts,
  reused: number,
) {
  const overhead =
    incremental.mutationVerification + incremental.invalidationPlanning + incremental.graphRebuild;
  const delta = clean.total - incremental.total;
  const outcome =
    delta > 0
      ? `${incremental.total} operations against ${clean.total} for clean relayout, ${delta} fewer.`
      : `${incremental.total} operations against ${clean.total} for clean relayout, ${-delta} more: the bookkeeping erases the gain.`;
  if (step.id === "sibling-insertion") {
    return `The child list changed, so the dependency graph is stale. The planner runs once, then the bounded fallback rebuilds the graph (${incremental.graphRebuild} phases and edges) and relays out cleanly: ${outcome}`;
  }
  if (step.id === "repeat-identical") {
    return `Provenance comparison proves nothing semantic changed, so planning is skipped and all ${reused} boxes are reused. Only the ${incremental.mutationVerification} verification operations remain: ${outcome}`;
  }
  if (step.id === "ancestor-constraint") {
    return `The new width flows into every descendant of the column, so its whole subtree is recomputed; ${reused} nodes outside it are reused. Verification and planning add ${overhead} operations: ${outcome}`;
  }
  return `Only the changed card, the later siblings and the auto-height ancestors are recomputed; ${reused} nodes are reused. Verification and planning add ${overhead} operations: ${outcome}`;
}

export type IncrementalRelayoutLessonInput = {
  /** Unrelated archive entries placed before the edited column (0 to MAX_ARCHIVE_ENTRIES). */
  archiveEntries?: number;
};

export function runIncrementalRelayoutLesson(
  input: IncrementalRelayoutLessonInput = {},
): IncrementalRelayoutLesson {
  const archiveEntries = input.archiveEntries ?? DEFAULT_ARCHIVE_ENTRIES;
  let cache = createIncrementalLayoutCache(buildIncrementalRelayoutLessonTree(archiveEntries));
  let graph = buildLayoutInvalidationGraph(cache.tree);
  const initialGeometry = geometryRows(cache);
  const steps: LessonStepEvidence[] = [];

  for (const step of incrementalRelayoutLessonSteps) {
    const nextTree = step.apply(cache.tree);
    const cleanCache = createIncrementalLayoutCache(nextTree);
    const cleanGeometry = geometryRows(cleanCache);
    const clean = counts({
      mutationVerification: 0,
      invalidationPlanning: 0,
      graphRebuild: 0,
      recompute: cleanCache.boxes.length + cleanSolverPasses(cleanCache),
    });

    let evidence: Omit<
      LessonStepEvidence,
      "verdict" | "explanation" | "clean" | "cleanGeometry" | "geometryMatchesClean"
    >;
    let nextCache: IncrementalLayoutCache;

    if (step.mutation.kind === "children") {
      const plan = planLayoutInvalidation(graph, step.mutation);
      if (!plan.requiresGraphRebuild)
        throw new Error(`${step.id}: structural mutation must rebuild the invalidation graph`);
      nextCache = createIncrementalLayoutCache(nextTree);
      graph = buildLayoutInvalidationGraph(nextTree);
      evidence = {
        id: step.id,
        label: step.label,
        question: step.question,
        mutation: step.mutation,
        execution: "clean-fallback",
        seedPhaseIds: plan.seedPhaseIds,
        dirtyPhaseIds: plan.dirtyPhaseIds,
        recomputedNodeIds: nextCache.boxes.map((box) => box.id),
        reusedNodeIds: [],
        incremental: counts({
          mutationVerification: 0,
          invalidationPlanning: plan.work.phaseVisits + plan.work.edgeTraversals,
          graphRebuild: graphSize(graph),
          recompute: nextCache.boxes.length + cleanSolverPasses(nextCache),
        }),
        incrementalGeometry: geometryRows(nextCache),
      };
    } else {
      const result = recomputeIncrementalLayout(cache, nextTree, step.mutation);
      nextCache = result.cache;
      const rebuilt = result.work.graphRebuilds > 0;
      if (rebuilt) graph = buildLayoutInvalidationGraph(nextTree);
      evidence = {
        id: step.id,
        label: step.label,
        question: step.question,
        mutation: step.mutation,
        execution: "incremental",
        seedPhaseIds: result.plan.seedPhaseIds,
        dirtyPhaseIds: result.plan.dirtyPhaseIds,
        recomputedNodeIds: result.recomputedNodeIds,
        reusedNodeIds: result.reusedNodeIds,
        incremental: counts({
          mutationVerification: result.work.boundaryNodeVisits + result.work.provenanceComparisons,
          invalidationPlanning:
            result.work.invalidationPhaseVisits + result.work.invalidationEdgeTraversals,
          graphRebuild: rebuilt ? graphSize(graph) : 0,
          recompute: result.work.visitedNodes + result.work.solverPasses,
        }),
        incrementalGeometry: geometryRows(nextCache),
      };
    }

    const geometryMatchesClean = sameGeometry(evidence.incrementalGeometry, cleanGeometry);
    if (!geometryMatchesClean)
      throw new Error(`${step.id}: incremental geometry diverged from clean relayout`);
    steps.push({
      ...evidence,
      clean,
      cleanGeometry,
      geometryMatchesClean,
      verdict: evidence.incremental.total < clean.total ? "reuse-pays" : "gain-erased",
      explanation: explain(step, evidence.incremental, clean, evidence.reusedNodeIds.length),
    });
    cache = nextCache;
  }

  return { archiveEntries, initialGeometry, steps };
}

let breakEvenCache: Readonly<Record<LessonStepKind, number | null>> | null = null;

/**
 * Smallest archive size at which each step's incremental total drops below
 * clean relayout, or `null` when reuse never pays up to MAX_ARCHIVE_ENTRIES.
 * Every probe runs the real lesson; the search relies on the verdict being
 * monotone in the archive size, which the lesson tests check over the full
 * range.
 */
export function incrementalRelayoutBreakEven(): Readonly<Record<LessonStepKind, number | null>> {
  if (breakEvenCache) return breakEvenCache;
  const runs = new Map<number, IncrementalRelayoutLesson>();
  const pays = (archiveEntries: number, id: LessonStepKind) => {
    let lesson = runs.get(archiveEntries);
    if (!lesson) {
      lesson = runIncrementalRelayoutLesson({ archiveEntries });
      runs.set(archiveEntries, lesson);
    }
    return lesson.steps.find((step) => step.id === id)!.verdict === "reuse-pays";
  };
  const result = {} as Record<LessonStepKind, number | null>;
  for (const { id } of incrementalRelayoutLessonSteps) {
    if (!pays(MAX_ARCHIVE_ENTRIES, id)) {
      result[id] = null;
      continue;
    }
    let low = 0;
    let high = MAX_ARCHIVE_ENTRIES;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (pays(middle, id)) high = middle;
      else low = middle + 1;
    }
    result[id] = low;
  }
  breakEvenCache = result;
  return result;
}
