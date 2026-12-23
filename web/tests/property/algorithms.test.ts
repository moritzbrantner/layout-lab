/** Random inputs against short, slow answers that share no code with the algorithms. */
import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  breakLinesGreedy,
  breakLinesKnuthPlass,
  type LineBreakInput,
} from "../../lib/line-breaking";
import { packFirstFit, packShortestColumn, type PackingInput } from "../../lib/packing";
import { layoutSugiyama, type SugiyamaInput } from "../../lib/sugiyama";
import { layoutTidyTree, type TidyTreeNode } from "../../lib/tidy-tree";
import { SEED } from "./arbitraries";

const runs = { seed: SEED, numRuns: 600 };

const paragraph: fc.Arbitrary<LineBreakInput> = fc.record({
  words: fc
    .array(fc.record({ width: fc.integer({ min: 5, max: 90 }), penalty: fc.nat(60) }), {
      minLength: 1,
      maxLength: 11,
    })
    .map((words) =>
      words.map(({ width, penalty }, index) => ({
        id: `w${index}`,
        width,
        penaltyAfter: penalty > 40 ? penalty : 0,
      })),
    ),
  lineWidth: fc.integer({ min: 90, max: 240 }),
  lineHeight: fc.constant(20),
  spaceWidth: fc.integer({ min: 4, max: 12 }),
  spaceStretch: fc.integer({ min: 0, max: 24 }),
  spaceShrink: fc.integer({ min: 0, max: 4 }),
});

/** Demerits of one way to break, straight from Knuth and Plass, or null if a line does not fit. */
function demerits(input: LineBreakInput, breaks: number[]) {
  let total = 0;
  let previousClass: number | null = null;
  for (const [line, end] of breaks.entries()) {
    const words = input.words.slice(breaks[line - 1] ?? 0, end);
    const spaces = words.length - 1;
    const last = end === input.words.length;
    const short =
      input.lineWidth -
      words.reduce((sum, word) => sum + word.width, 0) -
      spaces * input.spaceWidth;
    let ratio = 0;
    if (short < 0 || (short > 0 && !last)) {
      const give = spaces * (short < 0 ? input.spaceShrink : input.spaceStretch);
      if (give === 0) return null;
      ratio = short / give;
      if (Math.abs(ratio) > 1 + 1e-9) return null;
    }
    const fitness = ratio < -0.5 ? 0 : ratio <= 0.5 ? 1 : 2;
    const penalty = last ? 0 : (words.at(-1)!.penaltyAfter ?? 0);
    total += (10 + 100 * Math.abs(ratio) ** 3) ** 2 + penalty ** 2;
    if (previousClass !== null && Math.abs(previousClass - fitness) > 1) total += 10_000;
    previousClass = fitness;
  }
  return total;
}

describe("line breaking", () => {
  test("Knuth-Plass finds the best of all ways to break", async () => {
    let feasible = 0;
    await fc.assert(
      fc.property(paragraph, (input) => {
        const count = input.words.length;
        let best = Infinity;
        for (let mask = 0; mask < 2 ** (count - 1); mask += 1) {
          const breaks = [];
          for (let word = 1; word < count; word += 1)
            if (mask & (1 << (word - 1))) breaks.push(word);
          best = Math.min(best, demerits(input, [...breaks, count]) ?? Infinity);
        }
        if (best === Infinity) {
          expect(() => breakLinesKnuthPlass(input)).toThrow("no feasible");
          return;
        }
        feasible += 1;
        const result = breakLinesKnuthPlass(input);
        expect(result.totalDemerits).toBeCloseTo(best, 1);
        const chosen = result.lines.map(({ end }) => end);
        expect(demerits(input, chosen)).toBeCloseTo(best, 1);
        for (const line of result.lines.slice(0, -1)) {
          const last = result.geometry.find(({ id }) => id === line.wordIds.at(-1))!;
          expect(last.x + last.width).toBeCloseTo(input.lineWidth, 2);
        }
      }),
      runs,
    );
    expect(feasible).toBeGreaterThan(200);
  });

  test("greedy fills every line as far as it goes", async () => {
    await fc.assert(
      fc.property(paragraph, (input) => {
        const { lines } = breakLinesGreedy(input);
        expect(lines.flatMap(({ wordIds }) => wordIds)).toEqual(input.words.map(({ id }) => id));
        const width = (start: number, end: number) =>
          input.words.slice(start, end).reduce((sum, word) => sum + word.width, 0) +
          (end - start - 1) * input.spaceWidth;
        for (const { start, end } of lines) {
          expect(width(start, end)).toBeLessThanOrEqual(input.lineWidth);
          if (end < input.words.length)
            expect(width(start, end + 1)).toBeGreaterThan(input.lineWidth);
        }
      }),
      runs,
    );
  });
});

const boxes: fc.Arbitrary<PackingInput> = fc
  .record({
    columns: fc.integer({ min: 1, max: 6 }),
    gap: fc.integer({ min: 0, max: 5 }),
    items: fc.array(fc.record({ span: fc.nat(5), height: fc.integer({ min: 1, max: 12 }) }), {
      minLength: 1,
      maxLength: 14,
    }),
  })
  .map(({ columns, gap, items }) => ({
    columns,
    gap,
    containerWidth: columns * 20 + (columns - 1) * gap,
    items: items.map(({ span, height }, index) => ({
      id: `b${index}`,
      columnSpan: 1 + (span % columns),
      height,
    })),
  }));

describe("packing", () => {
  test("first fit takes the highest free place, then the leftmost", async () => {
    await fc.assert(
      fc.property(boxes, (input) => {
        // Every cell a box covers, with the gap below it. Heights and gaps are whole numbers.
        const taken = new Set<string>();
        for (const [index, { x, y }] of packFirstFit(input).placements.entries()) {
          const { columnSpan, height } = input.items[index]!;
          const cells = (row: number, column: number, tall: number) =>
            Array.from({ length: tall * columnSpan }, (_, cell) =>
              [row + Math.floor(cell / columnSpan), column + (cell % columnSpan)].join(),
            );
          let row = 0;
          let column = 0;
          while (cells(row, column, height + input.gap).some((cell) => taken.has(cell))) {
            column += 1;
            if (column + columnSpan > input.columns) [row, column] = [row + 1, 0];
          }
          expect([x, y]).toEqual([column * (20 + input.gap), row]);
          for (const cell of cells(row, column, height + input.gap)) taken.add(cell);
        }
      }),
      runs,
    );
  });

  test("shortest column puts every box on the lowest skyline", async () => {
    await fc.assert(
      fc.property(boxes, (input) => {
        const { placements, containerHeight } = packShortestColumn(input);
        const skyline = Array.from({ length: input.columns }, () => 0);
        for (const { columnStart, columnSpan, y, height } of placements) {
          const tops = skyline
            .map((_, start) => Math.max(...skyline.slice(start, start + columnSpan)))
            .slice(0, input.columns - columnSpan + 1);
          expect(y).toBe(Math.min(...tops));
          expect(columnStart).toBe(tops.indexOf(y));
          skyline.fill(y + height + input.gap, columnStart, columnStart + columnSpan);
        }
        expect(containerHeight).toBe(Math.max(...placements.map(({ y, height }) => y + height)));
      }),
      runs,
    );
  });
});

const dag: fc.Arbitrary<SugiyamaInput> = fc
  .record({
    size: fc.integer({ min: 1, max: 12 }),
    links: fc.uniqueArray(fc.tuple(fc.nat(11), fc.nat(11)), {
      maxLength: 22,
      selector: ([from, to]) => `${Math.min(from, to)}-${Math.max(from, to)}`,
    }),
  })
  .map(({ size, links }) => ({
    nodeWidth: 20,
    nodeHeight: 10,
    nodeGap: 10,
    rankGap: 20,
    sweeps: 4,
    nodes: Array.from({ length: size }, (_, index) => ({ id: `v${index}` })),
    edges: links
      .filter(([from, to]) => from !== to && from < size && to < size)
      .map(([from, to]) => ({
        id: `e${from}-${to}`,
        from: `v${Math.min(from, to)}`,
        to: `v${Math.max(from, to)}`,
      })),
  }));

describe("layered graph", () => {
  test("uses the longest path as the layer and counts the crossings that are there", async () => {
    let counted = 0;
    await fc.assert(
      fc.property(dag, (input) => {
        const result = layoutSugiyama(input);
        const rank = new Map(result.ranks.map((entry) => [entry.nodeId, entry.rank]));
        // Edges only lead to higher numbers, so this order visits every start before its end.
        for (const { id } of input.nodes) {
          const above = input.edges
            .filter(({ to }) => to === id)
            .map(({ from }) => rank.get(from)!);
          expect(rank.get(id)!).toBe(above.length === 0 ? 0 : Math.max(...above) + 1);
        }
        const long = input.edges.reduce(
          (sum, { from, to }) => sum + rank.get(to)! - rank.get(from)!,
          0,
        );
        expect(result.segmentCount).toBe(long);
        expect(result.dummyCount).toBe(long - input.edges.length);
        expect(result.finalCrossings).toBeLessThanOrEqual(result.initialCrossings);
        if (result.dummyCount === 0) {
          const spot = (id: string) => result.geometry.find((box) => box.id === id)!.x;
          let crossings = 0;
          for (const a of input.edges)
            for (const b of input.edges)
              if (rank.get(a.from) === rank.get(b.from) && spot(a.from) < spot(b.from))
                crossings += spot(a.to) > spot(b.to) ? 1 : 0;
          expect(result.finalCrossings).toBe(crossings);
          counted += 1;
        }
        for (const layer of result.layerOrders) {
          const spots = layer.map((id) => result.geometry.find((box) => box.id === id)!);
          for (const [index, box] of spots.slice(1).entries())
            expect(box.x).toBeGreaterThanOrEqual(spots[index]!.x + spots[index]!.width);
        }
      }),
      runs,
    );
    expect(counted).toBeGreaterThan(100);
  });
});

type Branch = { children: Branch[] };
const branches = fc.letrec<{ node: Branch }>((tie) => ({
  node: fc.record({
    children: fc.oneof(
      { maxDepth: 5, withCrossShrink: true },
      fc.constant<Branch[]>([]),
      fc.array(tie("node"), { maxLength: 2 }),
    ),
  }),
})).node;

function named(branch: Branch, path = "r"): TidyTreeNode {
  return { id: path, children: branch.children.map((child, i) => named(child, `${path}.${i}`)) };
}

describe("tidy tree", () => {
  const size = { nodeWidth: 20, nodeHeight: 10, horizontalGap: 6, levelGap: 12 };
  test("keeps nodes apart, parents in the middle and mirrored trees mirrored", async () => {
    const mirror = ({ children }: Branch): Branch => ({ children: children.map(mirror).reverse() });
    await fc.assert(
      fc.property(branches, (branch) => {
        const { placements, drawingWidth } = layoutTidyTree({ root: named(branch), ...size });
        const levels = Map.groupBy(placements, ({ depth }) => depth);
        for (const [depth, level] of levels) {
          for (const [index, node] of level.entries()) {
            expect(node.y).toBe(depth * 22);
            if (index > 0) expect(node.x - level[index - 1]!.x).toBeGreaterThanOrEqual(26 - 1e-3);
          }
        }
        for (const { id, centerX } of placements) {
          const below = placements.filter(({ parentId }) => parentId === id);
          if (below.length > 0)
            expect(centerX).toBeCloseTo((below[0]!.centerX + below.at(-1)!.centerX) / 2, 2);
        }
        const mirrored = layoutTidyTree({ root: named(mirror(branch)), ...size });
        const flipped = mirrored.placements.map(({ centerX }) => drawingWidth - centerX);
        const sorted = (values: number[]) => values.sort((left, right) => left - right);
        for (const [index, x] of sorted(placements.map(({ centerX }) => centerX)).entries())
          expect(sorted(flipped)[index]!).toBeCloseTo(x, 2);
      }),
      runs,
    );
  });
});
