import committed from "../../.performance/results.json";
import { countedWorkloads, type CountedWorkload, type Counts } from "./workloads";

export type Row = { size: number; counts: Counts };
export type Column = { counter: string; label: string; stroke?: string };
export type CostView = {
  id: string;
  label: string;
  description: string;
  workload: CountedWorkload;
  /** What grows from row to row. */
  size: string;
  unit: string;
  /** Spreads counts that differ by orders of magnitude. */
  log?: boolean;
  /** A stroke puts the column into the chart. */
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

const other = "var(--chart-4)";
const main = "var(--chart-2)";

export const costViews: CostView[] = [
  {
    id: "contained",
    label: "Editing a page",
    description:
      "A hundred edits of single blocks. Every section has its own height, so an edit moves at most the blocks of one section. The incremental layout still compares the list of sections each time. A clean layout computes every box.",
    workload: countedWorkloads.edits,
    size: "Blocks on the page",
    unit: "Steps",
    log: true,
    columns: [
      { counter: "contained-boxes-changed", label: "Boxes that changed" },
      { counter: "clean-work", label: "Clean layout", stroke: other },
      { counter: "contained-work", label: "Incremental layout", stroke: main },
    ],
    rows: rows(countedWorkloads.edits),
  },
  {
    id: "flowing",
    label: "Editing a flowing page",
    description:
      "The same edits, but sections grow with their blocks. Everything below an edit moves, on average half the page. Finding out what is affected then costs more than computing every box again.",
    workload: countedWorkloads.edits,
    size: "Blocks on the page",
    unit: "Steps",
    log: true,
    columns: [
      { counter: "flowing-boxes-changed", label: "Boxes that changed" },
      { counter: "clean-work", label: "Clean layout", stroke: other },
      { counter: "flowing-work", label: "Incremental layout", stroke: main },
    ],
    rows: rows(countedWorkloads.edits),
  },
  {
    id: "flex",
    label: "Flex rows",
    description:
      "A hundred rows of items with minimum and maximum widths. When items hit a limit they stop there, and the remaining space is shared again in another pass.",
    workload: countedWorkloads.rows,
    size: "Items in a row",
    unit: "Items",
    columns: [
      { counter: "items", label: "Items", stroke: other },
      { counter: "items-computed", label: "Items computed", stroke: main },
      { counter: "passes", label: "Passes" },
      { counter: "items-stopped", label: "Items at a limit" },
    ],
    rows: rows(countedWorkloads.rows),
  },
  {
    id: "lines",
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
      { counter: "greedy-candidates", label: "Greedy", stroke: other },
      { counter: "optimal-candidates", label: "Knuth and Plass", stroke: main },
    ],
    rows: rows(countedWorkloads.paragraph),
  },
  {
    id: "graph",
    label: "Layered graphs",
    description:
      "Nodes are put into layers and reordered in six sweeps so that fewer edges cross. Most of the work is counting the crossings again after every sweep.",
    workload: countedWorkloads.layers,
    size: "Nodes",
    unit: "Crossings",
    columns: [
      { counter: "edges", label: "Edges" },
      { counter: "crossings-before", label: "Crossings before", stroke: other },
      { counter: "crossings-after", label: "Crossings after", stroke: main },
      { counter: "comparisons", label: "Pairs of edges compared" },
    ],
    rows: rows(countedWorkloads.layers),
  },
  {
    id: "packing",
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
      { counter: "shortest-candidates", label: "Shortest column", stroke: main },
      { counter: "first-fit-candidates", label: "First fit", stroke: other },
    ],
    rows: rows(countedWorkloads.packing),
  },
];

export type Live = { milliseconds: Counts; matches: boolean };

/** Runs a workload in this browser, size by size, and compares every count with the committed one. */
export async function runHere({ workload, rows }: CostView, onRow: (row: Live) => void) {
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
