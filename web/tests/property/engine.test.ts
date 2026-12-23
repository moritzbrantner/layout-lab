/** Random trees against answers that share no code with the engine. */
import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { layoutBlockTree, layoutFlexTree, layoutGridTree } from "../../lib/layout-engine";
import type { LayoutNode } from "../../lib/layout-tree";
import { blockTree, flexTree, gridTree, SEED } from "./arbitraries";

const runs = { seed: SEED, numRuns: 1_500 };
const clamp = (value: number, min = 0, max = Infinity) => Math.max(min, Math.min(max, value));

/** The one fraction for which the clamped sizes fill `space`. Found by halving, not by freezing. */
function fillingFraction(space: number, sizeAt: (fraction: number) => number, top: number) {
  let low = 0;
  let high = top;
  for (let step = 0; step < 200; step += 1) {
    const middle = (low + high) / 2;
    if (sizeAt(middle) < space) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function flexWidths(root: LayoutNode) {
  const items = root.children.map(({ style }) => ({
    ...style.flexItem!,
    min: style.minWidth ?? 0,
    max: style.maxWidth ?? Infinity,
  }));
  const space = root.style.width! - root.style.flexContainer!.gap * (items.length - 1);
  const base = items.map(({ basis, min, max }) => clamp(basis, min, max));
  const grows = sum(base) < space;
  const at = (fraction: number) =>
    items.map(({ basis, grow, shrink, min, max }) =>
      clamp(basis + fraction * (grows ? grow : -shrink * basis), min, max),
    );
  const fraction = grows
    ? fillingFraction(space, (value) => sum(at(value)), 1e5)
    : fillingFraction(-space, (value) => -sum(at(value)), 1e3);
  return at(fraction);
}

describe("flex row", () => {
  test("fills the row, or stops at the limits of every item", async () => {
    await fc.assert(
      fc.property(flexTree, (tree) => {
        // Factors that sum to less than one leave space empty. The browser test covers them.
        fc.pre(
          tree.children.every(({ style }) =>
            [style.flexItem!.grow, style.flexItem!.shrink].every(Number.isInteger),
          ),
        );
        const { root, boxes } = layoutFlexTree(tree);
        const expected = flexWidths(tree);
        let x = 0;
        for (const [index, { rect }] of root.children.entries()) {
          expect(rect.width).toBeCloseTo(expected[index]!, 5);
          expect(rect.x).toBeCloseTo(x, 5);
          expect(rect.height).toBe(tree.children[index]!.style.height!);
          x += expected[index]! + tree.style.flexContainer!.gap;
        }
        expect(boxes).toHaveLength(tree.children.length + 1);
      }),
      runs,
    );
  });
});

describe("grid row", () => {
  test("gives every column its minimum or its share", async () => {
    await fc.assert(
      fc.property(gridTree, (tree) => {
        const { columns, gap } = tree.style.gridContainer!;
        const space = tree.style.width! - gap * (columns.length - 1);
        const at = (fraction: number) =>
          columns.map(({ minSize, fr }) => Math.max(minSize, fraction * fr));
        fc.pre(columns.every(({ fr }) => Number.isInteger(fr)));
        const flexible = columns.some(({ fr }) => fr > 0);
        const widths = at(flexible ? fillingFraction(space, (value) => sum(at(value)), 1e5) : 0);
        const { root } = layoutGridTree(tree);
        for (const [index, { rect }] of root.children.entries()) {
          const { columnStart, columnSpan } = tree.children[index]!.style.gridItem!;
          const before = sum(widths.slice(0, columnStart)) + gap * columnStart;
          const inside = sum(widths.slice(columnStart, columnStart + columnSpan));
          expect(rect.x).toBeCloseTo(before, 5);
          expect(rect.width).toBeCloseTo(inside + gap * (columnSpan - 1), 5);
        }
      }),
      runs,
    );
  });
});

describe("block flow", () => {
  test("stacks children, collapses margins between them and grows with them", async () => {
    await fc.assert(
      fc.property(blockTree, (tree) => {
        const rects = new Map(layoutBlockTree(tree).boxes.map(({ id, rect }) => [id, rect]));
        const check = ({ id, style, children }: LayoutNode) => {
          const own = rects.get(id)!;
          let bottom = own.y;
          for (const [index, child] of children.entries()) {
            const rect = rects.get(child.id)!;
            const above = index === 0 ? 0 : (children[index - 1]!.style.marginBlockAfter ?? 0);
            expect(rect.y - bottom).toBe(Math.max(above, child.style.marginBlockBefore ?? 0));
            expect(rect.x).toBe(own.x);
            const { width = own.width, minWidth, maxWidth } = child.style;
            expect(rect.width).toBe(clamp(width, minWidth, maxWidth));
            bottom = rect.y + rect.height;
            check(child);
          }
          const content = bottom - own.y + (children.at(-1)?.style.marginBlockAfter ?? 0);
          expect(own.height).toBe(clamp(style.height ?? content, style.minHeight, style.maxHeight));
        };
        check(tree);
      }),
      runs,
    );
  });
});
