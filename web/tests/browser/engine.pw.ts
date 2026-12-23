/** Lays random trees out with real CSS and compares every box with the engine. */
import { expect, test } from "@playwright/test";
import * as fc from "fast-check";
import { layoutBlockTree, layoutFlexTree, layoutGridTree } from "../../lib/layout-engine";
import type { LayoutNode } from "../../lib/layout-tree";
import { blockTree, flexTree, gridTree, SEED } from "../property/arbitraries";

// The browser rounds every length to 1/64 pixel, and a row adds up to eight of them.
const tolerance = 0.2;
const count = 400;

const px = (name: string, value?: number) => (value === undefined ? "" : `${name}:${value}px;`);

function html({ id, style, children }: LayoutNode): string {
  const { flexContainer, flexItem, gridContainer, gridItem } = style;
  const css = [
    // A flow root keeps margins inside, as the engine does.
    `box-sizing:border-box;display:${style.display === "block" ? "flow-root" : style.display};`,
    px("width", style.width),
    px("height", style.height),
    px("min-width", style.minWidth ?? 0),
    px("max-width", style.maxWidth),
    px("min-height", style.minHeight),
    px("max-height", style.maxHeight),
    px("margin-top", style.marginBlockBefore),
    px("margin-bottom", style.marginBlockAfter),
    flexContainer && `gap:${flexContainer.gap}px;align-items:flex-start;`,
    flexItem && `flex:${flexItem.grow} ${flexItem.shrink} ${flexItem.basis}px;`,
    gridContainer &&
      `gap:${gridContainer.gap}px;align-items:start;grid-template-columns:${gridContainer.columns
        .map(({ minSize, fr }) => (fr > 0 ? `minmax(${minSize}px,${fr}fr)` : `${minSize}px`))
        .join(" ")};`,
    gridItem && `grid-area:1/${gridItem.columnStart + 1}/2/span ${gridItem.columnSpan};`,
  ];
  return `<div id="${id}" style="${css.filter(Boolean).join("")}">${children.map(html).join("")}</div>`;
}

for (const [name, trees, layout] of [
  ["blocks", blockTree, layoutBlockTree],
  ["flex rows", flexTree, layoutFlexTree],
  ["grid rows", gridTree, layoutGridTree],
] as const) {
  test(`the engine and this browser agree on ${count} random ${name}`, async ({ page }) => {
    const samples = await fc.sample(trees as fc.Arbitrary<LayoutNode>, {
      seed: SEED,
      numRuns: count,
    });
    await page.setContent("<!doctype html><style>body{margin:0}</style><main></main>");
    const measured = await page.evaluate(
      (documents) =>
        documents.map((document_) => {
          const main = document.querySelector("main")!;
          main.innerHTML = document_;
          const origin = main.firstElementChild!.getBoundingClientRect();
          return [...main.querySelectorAll("div")].map((element) => {
            const { left, top, width, height } = element.getBoundingClientRect();
            return [left - origin.left, top - origin.top, width, height];
          });
        }),
      samples.map(html),
    );
    const wrong = samples.flatMap((tree, index) =>
      layout(tree).boxes.flatMap(({ id, rect }, box) => {
        const browser = measured[index]![box]!;
        const engine = [rect.x, rect.y, rect.width, rect.height];
        return engine.some((value, side) => Math.abs(value - browser[side]!) > tolerance)
          ? [{ tree: JSON.stringify(tree), id, engine, browser }]
          : [];
      }),
    );
    wrong.sort((left, right) => left.tree.length - right.tree.length);
    expect(wrong.slice(0, 1), `${wrong.length} boxes differ`).toEqual([]);
  });
}
