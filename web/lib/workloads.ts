/**
 * The counted workloads of the Benchmarks page and of `scripts/performance.ts`. Every count is exact and
 * the same on every machine. No clock is read here.
 */
import { createIncrementalLayoutCache, recomputeIncrementalLayout } from "./incremental-layout";
import { resolveFlexLine, type FlexItemInput } from "./layout-analysis";
import { layoutBlockTree } from "./layout-engine";
import { updateLayoutNode, type LayoutNode } from "./layout-tree";
import { breakLinesGreedy, breakLinesKnuthPlass, type LineBreakInput } from "./line-breaking";
import { packFirstFit, packShortestColumn, type PackingInput } from "./packing";
import { layoutSugiyama } from "./sugiyama";

export type Counts = Record<string, number>;
export type CountedWorkload = {
  id: string;
  /** What grows from size to size. */
  dimension: string;
  sizes: readonly number[];
  seed: number;
  /** `timed` wraps the work behind one counter. Without it nothing is timed. */
  run(size: number, timed?: Timed): Counts;
};
export type Timed = <T>(counter: string, work: () => T) => T;
const untimed: Timed = (_, work) => work();

/** Mulberry32, integers only. */
export function seededIntegers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
}

const inSection = 15;

/** Sections of fifteen blocks. A section either has its own height or grows with its blocks. */
function page(blocks: number, fixedHeight: boolean): LayoutNode {
  return {
    id: "page",
    label: "Page",
    style: { display: "block", width: 640 },
    children: Array.from({ length: blocks / (inSection + 1) }, (_, section) => ({
      id: `section-${section}`,
      label: `Section ${section}`,
      style: { display: "block", marginBlockAfter: 8, ...(fixedHeight && { height: 700 }) },
      children: Array.from({ length: inSection }, (_block, block) => ({
        id: `block-${section}-${block}`,
        label: `Block ${section}.${block}`,
        style: { display: "block", width: 320, height: 30 },
        children: [],
      })),
    })),
  };
}

/** A hundred new block heights, and now and then a block that starts or stops to follow its parent. */
function editPage(blocks: number, timed = untimed): Counts {
  const counts = {
    "contained-boxes-changed": 0,
    "contained-work": 0,
    "flowing-boxes-changed": 0,
    "flowing-work": 0,
    "clean-work": 0,
    "graph-rebuilds": 0,
  };
  for (const kind of ["contained", "flowing"] as const) {
    const integer = seededIntegers(5);
    let cache = createIncrementalLayoutCache(page(blocks, kind === "contained"));
    for (let edit = 1; edit <= 100; edit += 1) {
      const nodeId = `block-${integer(blocks / (inSection + 1))}-${integer(inSection)}`;
      const field = edit % 20 === 0 ? "width" : "height";
      const value = 20 + integer(30);
      const tree = updateLayoutNode(cache.tree, nodeId, (node) => ({
        ...node,
        style: {
          ...node.style,
          [field]: field === "width" && node.style.width !== undefined ? undefined : value,
        },
      }));
      const { cache: next, work } = timed(`${kind}-work`, () =>
        recomputeIncrementalLayout(cache, tree, { kind: "style", nodeId, field }),
      );
      const clean =
        kind === "contained"
          ? layoutBlockTree(tree)
          : timed("clean-work", () => layoutBlockTree(tree));
      if (kind === "flowing") counts["clean-work"] += clean.visitedNodes;
      for (const [index, { id, rect }] of clean.boxes.entries()) {
        const { x, y, width, height } = next.boxes[index]!.rect;
        if (x !== rect.x || y !== rect.y || width !== rect.width || height !== rect.height)
          throw new Error(`${id} differs from a clean layout after edit ${edit}`);
        const before = cache.boxes[index]!.rect;
        if (y !== before.y || width !== before.width || height !== before.height)
          counts[`${kind}-boxes-changed`] += 1;
      }
      counts[`${kind}-work`] +=
        work.boundaryNodeVisits +
        work.provenanceComparisons +
        work.invalidationPhaseVisits +
        work.invalidationEdgeTraversals +
        work.visitedNodes;
      counts["graph-rebuilds"] += work.graphRebuilds;
      cache = next;
    }
  }
  return counts;
}

/** A hundred rows whose items often hit a minimum or a maximum. */
function fillRows(size: number, timed = untimed): Counts {
  const integer = seededIntegers(3);
  const rows = Array.from({ length: 100 }, () =>
    Array.from({ length: size }, (_, index): FlexItemInput => {
      const basis = 40 + integer(120);
      return {
        label: `item-${index}`,
        basis,
        grow: 1 + integer(4),
        shrink: 1,
        minSize: basis - integer(60),
        maxSize: basis + integer(120),
      };
    }),
  );
  const resolved = timed("items-computed", () =>
    rows.map((items) =>
      resolveFlexLine({ innerSize: size * (80 + integer(60)), gapSize: 8, items }),
    ),
  );
  const counts = { items: size * rows.length, "items-computed": 0, passes: 0, "items-stopped": 0 };
  for (const { iterations, frozenCount } of resolved) {
    counts.passes += iterations.length;
    counts["items-stopped"] += frozenCount;
    for (const { items } of iterations) counts["items-computed"] += items.length;
  }
  return counts;
}

function breakParagraph(size: number, timed = untimed): Counts {
  const integer = seededIntegers(13);
  const input: LineBreakInput = {
    words: Array.from({ length: size }, (_, index) => ({
      id: `w${index}`,
      width: 14 + integer(70),
    })),
    lineWidth: 520,
    lineHeight: 24,
    spaceWidth: 6,
    spaceStretch: 12,
    spaceShrink: 2,
  };
  const greedy = timed("greedy-candidates", () => breakLinesGreedy(input));
  const optimal = timed("optimal-candidates", () => breakLinesKnuthPlass(input));
  return {
    "greedy-lines": greedy.lines.length,
    "optimal-lines": optimal.lines.length,
    "greedy-candidates": greedy.candidateEvaluations,
    "optimal-candidates": optimal.candidateEvaluations,
    "optimal-states": optimal.dynamicStates,
  };
}

/** Every node points to two or three of the next ten. */
function orderLayers(size: number, timed = untimed): Counts {
  const integer = seededIntegers(17);
  const edges = Array.from({ length: size }, (_, from) => {
    const targets = new Set(
      Array.from({ length: 2 + integer(2) }, () => from + 1 + integer(10)).filter(
        (to) => to < size,
      ),
    );
    return [...targets].map((to) => ({ id: `e${from}-${to}`, from: `n${from}`, to: `n${to}` }));
  }).flat();
  const result = timed("comparisons", () =>
    layoutSugiyama({
      nodes: Array.from({ length: size }, (_, index) => ({ id: `n${index}` })),
      edges,
      nodeWidth: 40,
      nodeHeight: 24,
      nodeGap: 16,
      rankGap: 32,
      sweeps: 6,
    }),
  );
  return {
    "crossings-before": result.initialCrossings,
    "crossings-after": result.finalCrossings,
    edges: edges.length,
    "edge-pieces": result.segmentCount,
    comparisons: result.crossingComparisons,
  };
}

function packBoxes(size: number, timed = untimed): Counts {
  const integer = seededIntegers(19);
  const input: PackingInput = {
    containerWidth: 1_180,
    columns: 6,
    gap: 20,
    items: Array.from({ length: size }, (_, index) => ({
      id: `b${index}`,
      columnSpan: 1 + Math.floor(integer(5) / 2),
      height: 60 + integer(240),
    })),
  };
  const shortest = timed("shortest-candidates", () => packShortestColumn(input));
  const first = timed("first-fit-candidates", () => packFirstFit(input));
  return {
    "shortest-height": shortest.containerHeight,
    "first-fit-height": first.containerHeight,
    "shortest-candidates": shortest.candidateEvaluations,
    "first-fit-candidates": first.candidateEvaluations,
  };
}

export const countedWorkloads = {
  edits: {
    id: "page-edits",
    dimension: "blocks",
    sizes: [64, 256, 1_024, 4_096],
    seed: 5,
    run: editPage,
  },
  rows: { id: "flex-rows", dimension: "items", sizes: [4, 8, 16, 32, 64], seed: 3, run: fillRows },
  paragraph: {
    id: "paragraph",
    dimension: "words",
    sizes: [50, 100, 200, 400],
    seed: 13,
    run: breakParagraph,
  },
  layers: {
    id: "layered-graph",
    dimension: "nodes",
    sizes: [20, 40, 80, 160],
    seed: 17,
    run: orderLayers,
  },
  packing: {
    id: "box-packing",
    dimension: "boxes",
    sizes: [25, 50, 100, 200],
    seed: 19,
    run: packBoxes,
  },
} satisfies Record<string, CountedWorkload>;
