/** Random layout trees within the documented subset, for the property tests and the browser test. */
import * as fc from "fast-check";
import type { LayoutBoxStyle, LayoutNode } from "../../lib/layout-tree";

export const SEED = 20_261_223;

const length = (max: number) => fc.integer({ min: 0, max });
const often = <T>(value: fc.Arbitrary<T>) => fc.option(value, { nil: undefined, freq: 2 });

function ordered(min?: number, max?: number) {
  return min === undefined || max === undefined || min <= max ? [min, max] : [max, min];
}

const limits = (size: number) =>
  fc.tuple(often(length(size)), often(length(size))).map(([min, max]) => ordered(min, max));

function prune<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

const blockStyle = fc
  .record({
    width: often(length(300)),
    widths: limits(300),
    height: often(length(80)),
    heights: limits(80),
    marginBlockBefore: often(length(30)),
    marginBlockAfter: often(length(30)),
  })
  .map(({ widths, heights, ...style }): LayoutBoxStyle =>
    prune({
      ...style,
      minWidth: widths[0],
      maxWidth: widths[1],
      minHeight: heights[0],
      maxHeight: heights[1],
    }),
  );

type Shape = { style: LayoutBoxStyle; children: Shape[] };
const shape = fc.letrec<{ node: Shape }>((tie) => ({
  node: fc.record({
    style: blockStyle,
    children: fc.oneof(
      { maxDepth: 3, withCrossShrink: true },
      fc.constant<Shape[]>([]),
      fc.array(tie("node"), { maxLength: 4 }),
    ),
  }),
})).node;

/** A tree of blocks. The root has a definite width. */
export const blockTree: fc.Arbitrary<LayoutNode> = fc
  .record({ width: fc.integer({ min: 40, max: 500 }), root: shape })
  .map(({ width, root }) => {
    let count = 0;
    const node = ({ style, children }: Shape): LayoutNode => {
      const id = `n${count++}`;
      return { id, label: id, style: { display: "block", ...style }, children: children.map(node) };
    };
    const tree = node(root);
    return { ...tree, style: { ...tree.style, width } };
  });

const factor = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: 0, max: 6 }) },
  { weight: 1, arbitrary: fc.constantFrom(0.125, 0.25, 0.5) },
);

/** One flex row. Items can hit their minimum and their maximum in the same pass. */
export const flexTree: fc.Arbitrary<LayoutNode> = fc
  .record({
    width: fc.integer({ min: 40, max: 700 }),
    gap: length(24),
    items: fc.array(
      fc.record({
        basis: length(260),
        grow: factor,
        shrink: factor,
        widths: limits(260),
        height: length(80),
      }),
      { minLength: 1, maxLength: 7 },
    ),
  })
  .map(({ width, gap, items }) => ({
    id: "root",
    label: "root",
    style: { display: "flex", width, flexContainer: { gap, direction: "row" } },
    children: items.map(({ basis, grow, shrink, widths, height }, index) => ({
      id: `i${index}`,
      label: `i${index}`,
      style: prune({
        display: "block" as const,
        height,
        minWidth: widths[0],
        maxWidth: widths[1],
        flexItem: { basis, grow, shrink },
      }),
      children: [],
    })),
  }));

/** One grid row of `minmax(px, fr)` columns with items that span several columns. */
export const gridTree: fc.Arbitrary<LayoutNode> = fc
  .record({
    width: fc.integer({ min: 40, max: 700 }),
    gap: length(24),
    columns: fc.array(fc.record({ minSize: length(200), fr: factor }), {
      minLength: 1,
      maxLength: 7,
    }),
    items: fc.array(fc.record({ start: fc.nat(6), span: fc.nat(6), height: length(80) }), {
      minLength: 1,
      maxLength: 5,
    }),
  })
  .map(({ width, gap, columns, items }) => ({
    id: "root",
    label: "root",
    style: {
      display: "grid",
      width,
      gridContainer: {
        gap,
        columns: columns.map((column, index) => ({ ...column, label: `t${index}` })),
      },
    },
    children: items.map(({ start, span, height }, index) => {
      const columnStart = start % columns.length;
      const columnSpan = 1 + (span % (columns.length - columnStart));
      return {
        id: `i${index}`,
        label: `i${index}`,
        style: { display: "block", height, gridItem: { columnStart, columnSpan } },
        children: [],
      };
    }),
  }));
