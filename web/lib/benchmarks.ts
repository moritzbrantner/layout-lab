import committed from "../../.performance/results.json";
import { countedWorkloads, type CountedWorkload, type Counts } from "./workloads";

export type Row = { size: number; counts: Counts };
export type Column = { counter: string; label: string; charted?: true };
export type Benchmark = {
  id: string;
  label: string;
  /** What the largest size shows, in one sentence. */
  conclusion(largest: Row): string;
  description: string;
  workload: CountedWorkload;
  /** What grows from row to row. */
  size: string;
  unit: string;
  /** Spreads counts that differ by orders of magnitude. */
  log?: boolean;
  columns: Column[];
  /** The committed counts that CI reproduces exactly. */
  rows: Row[];
};

function rows({ id, dimension }: CountedWorkload): Row[] {
  const { samples } = committed.find((operation) => operation.id === id)!;
  return samples.map((sample) => ({
    size: (sample.dimensions as Counts)[dimension]!,
    counts: sample.metrics as unknown as Counts,
  }));
}

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const ratio = (counts: Counts, a: string, b: string) => counts[a]! / counts[b]!;
const times = (counts: Counts, a: string, b: string) => {
  const value = ratio(counts, a, b);
  return format.format(value < 10 ? value : Math.round(value));
};
const percentLess = (counts: Counts, a: string, b: string) =>
  Math.round(100 * (1 - ratio(counts, a, b)));

export const benchmarks: Benchmark[] = [
  {
    id: "contained",
    conclusion: ({ size, counts }) =>
      `Updating only what an edit can move pays off on a large page: on ${format.format(size)} blocks a clean layout takes ${times(counts, "clean-work", "contained-work")} times the steps. On a small page it costs more than it saves.`,
    label: "Editing a page",
    description:
      "A hundred edits of single blocks. Every section has its own height, so an edit moves at most the blocks of one section. The incremental layout still compares the list of sections each time. A clean layout computes every box.",
    workload: countedWorkloads.edits,
    size: "Blocks on the page",
    unit: "Steps",
    log: true,
    columns: [
      { counter: "contained-boxes-changed", label: "Boxes that changed" },
      { counter: "clean-work", label: "Clean layout", charted: true },
      { counter: "contained-work", label: "Incremental layout", charted: true },
    ],
    rows: rows(countedWorkloads.edits),
  },
  {
    id: "flowing",
    conclusion: ({ size, counts }) =>
      `When an edit moves everything below it, starting over is cheaper: on ${format.format(size)} blocks the incremental layout takes ${times(counts, "flowing-work", "clean-work")} times the steps.`,
    label: "Editing a flowing page",
    description:
      "The same edits, but sections grow with their blocks. Everything below an edit moves, on average half the page. Finding out what is affected then costs more than computing every box again.",
    workload: countedWorkloads.edits,
    size: "Blocks on the page",
    unit: "Steps",
    log: true,
    columns: [
      { counter: "flowing-boxes-changed", label: "Boxes that changed" },
      { counter: "clean-work", label: "Clean layout", charted: true },
      { counter: "flowing-work", label: "Incremental layout", charted: true },
    ],
    rows: rows(countedWorkloads.edits),
  },
  {
    id: "flex",
    conclusion: ({ size, counts }) =>
      `In rows of ${size} items, items that hit a limit make the engine compute every item ${times(counts, "items-computed", "items")} times on average.`,
    label: "Flex rows",
    description:
      "A hundred rows of items with minimum and maximum widths. When items hit a limit they stop there, and the remaining space is shared again in another pass.",
    workload: countedWorkloads.rows,
    size: "Items in a row",
    unit: "Items",
    columns: [
      { counter: "items", label: "Items", charted: true },
      { counter: "items-computed", label: "Items computed", charted: true },
      { counter: "passes", label: "Passes" },
      { counter: "items-stopped", label: "Items at a limit" },
    ],
    rows: rows(countedWorkloads.rows),
  },
  {
    id: "lines",
    conclusion: ({ size, counts }) =>
      `Comparing whole paragraphs of ${size} words tries ${times(counts, "optimal-candidates", "greedy-candidates")} times as many lines as the greedy method, to end with ${counts["optimal-lines"]} lines instead of ${counts["greedy-lines"]}.`,
    label: "Line breaking",
    description:
      "A paragraph with lines 520 pixels wide. The greedy method fills one line after the other. Knuth and Plass compare whole paragraphs, and this version tries every pair of start and end.",
    workload: countedWorkloads.paragraph,
    size: "Words",
    unit: "Lines tried",
    log: true,
    columns: [
      { counter: "greedy-lines", label: "Lines, greedy" },
      { counter: "optimal-lines", label: "Lines, Knuth and Plass" },
      { counter: "greedy-candidates", label: "Greedy", charted: true },
      { counter: "optimal-candidates", label: "Knuth and Plass", charted: true },
    ],
    rows: rows(countedWorkloads.paragraph),
  },
  {
    id: "graph",
    conclusion: ({ size, counts }) =>
      `Reordering a graph of ${size} nodes removes ${percentLess(counts, "crossings-after", "crossings-before")}% of the crossings.`,
    label: "Layered graphs",
    description:
      "Nodes are put into layers and reordered in six sweeps so that fewer edges cross. Most of the work is counting the crossings again after every sweep.",
    workload: countedWorkloads.layers,
    size: "Nodes",
    unit: "Crossings",
    columns: [
      { counter: "edges", label: "Edges" },
      { counter: "crossings-before", label: "Crossings before", charted: true },
      { counter: "crossings-after", label: "Crossings after", charted: true },
      { counter: "comparisons", label: "Pairs of edges compared" },
    ],
    rows: rows(countedWorkloads.layers),
  },
  {
    id: "packing",
    conclusion: ({ size, counts }) =>
      `Searching for holes tries ${times(counts, "first-fit-candidates", "shortest-candidates")} times as many places for ${size} boxes, and the result is ${percentLess(counts, "first-fit-height", "shortest-height")}% lower.`,
    label: "Packing boxes",
    description:
      "Boxes one to three columns wide in six columns. The shortest column method only looks at the lower edge of each column. First fit searches from the top for a hole, and needs a little less height once there are enough boxes.",
    workload: countedWorkloads.packing,
    size: "Boxes",
    unit: "Places tried",
    log: true,
    columns: [
      { counter: "shortest-height", label: "Height, shortest column" },
      { counter: "first-fit-height", label: "Height, first fit" },
      { counter: "shortest-candidates", label: "Shortest column", charted: true },
      { counter: "first-fit-candidates", label: "First fit", charted: true },
    ],
    rows: rows(countedWorkloads.packing),
  },
];

export type Live = { milliseconds: Counts; matches: boolean };

/** Runs a workload in this browser, size by size, and compares every count with the committed one. */
export async function runHere({ workload, rows }: Benchmark, onRow: (row: Live) => void) {
  for (const { size, counts } of rows) {
    // Lets the page show the previous row before the next one blocks it.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const milliseconds: Counts = {};
    const counted = workload.run(size, (counter, work) => {
      const start = performance.now();
      const result = work();
      milliseconds[counter] = (milliseconds[counter] ?? 0) + performance.now() - start;
      return result;
    });
    const names = new Set([...Object.keys(counts), ...Object.keys(counted)]);
    onRow({ milliseconds, matches: [...names].every((name) => counted[name] === counts[name]) });
  }
}

/** Browser and system, as a caption for measured times. */
export function browserName(agent: string): string {
  const [, name, version] = /(Firefox|Edg|OPR|Chrome|Version)\/(\d+)/.exec(
    agent.replace(/Chrome(?=.*(Edg|OPR)\/)/, ""),
  ) ?? [null, "an unknown browser", ""];
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", Version: "Safari" };
  const system = /Android|iPhone|iPad|Windows|Mac OS|Linux/.exec(agent)?.[0] ?? "an unknown system";
  return `${names[name!] ?? name} ${version} on ${system}`.replace("  ", " ");
}
