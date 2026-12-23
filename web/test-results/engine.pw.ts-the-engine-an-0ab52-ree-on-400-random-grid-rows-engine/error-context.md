# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: engine.pw.ts >> the engine and this browser agree on 400 random grid rows
- Location: tests/browser/engine.pw.ts:43:3

# Error details

```
Error: 54 boxes differ

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 18

- Array []
+ Array [
+   Object {
+     "browser": Array [
+       0,
+       0,
+       303,
+       76,
+     ],
+     "engine": Array [
+       0,
+       0,
+       606,
+       76,
+     ],
+     "id": "i0",
+     "tree": "{\"id\":\"root\",\"label\":\"root\",\"style\":{\"display\":\"grid\",\"width\":606,\"gridContainer\":{\"gap\":8,\"columns\":[{\"minSize\":128,\"fr\":0.5,\"label\":\"t0\"}]}},\"children\":[{\"id\":\"i0\",\"label\":\"i0\",\"style\":{\"display\":\"block\",\"height\":76,\"gridItem\":{\"columnStart\":0,\"columnSpan\":1}},\"children\":[]}]}",
+   },
+ ]
```

# Page snapshot

```yaml
- main [ref=e2]
```

# Test source

```ts
  1  | /** Lays random trees out with real CSS and compares every box with the engine. */
  2  | import { expect, test } from "@playwright/test";
  3  | import * as fc from "fast-check";
  4  | import { layoutBlockTree, layoutFlexTree, layoutGridTree } from "../../lib/layout-engine";
  5  | import type { LayoutNode } from "../../lib/layout-tree";
  6  | import { blockTree, flexTree, gridTree, SEED } from "../property/arbitraries";
  7  |
  8  | // The browser rounds every length to 1/64 pixel, and a row adds up to eight of them.
  9  | const tolerance = 0.2;
  10 | const count = 400;
  11 |
  12 | const px = (name: string, value?: number) => (value === undefined ? "" : `${name}:${value}px;`);
  13 |
  14 | function html({ id, style, children }: LayoutNode): string {
  15 |   const { flexContainer, flexItem, gridContainer, gridItem } = style;
  16 |   const css = [
  17 |     // A flow root keeps margins inside, as the engine does.
  18 |     `box-sizing:border-box;display:${style.display === "block" ? "flow-root" : style.display};`,
  19 |     px("width", style.width),
  20 |     px("height", style.height),
  21 |     px("min-width", style.minWidth ?? 0),
  22 |     px("max-width", style.maxWidth),
  23 |     px("min-height", style.minHeight),
  24 |     px("max-height", style.maxHeight),
  25 |     px("margin-top", style.marginBlockBefore),
  26 |     px("margin-bottom", style.marginBlockAfter),
  27 |     flexContainer && `gap:${flexContainer.gap}px;align-items:flex-start;`,
  28 |     flexItem && `flex:${flexItem.grow} ${flexItem.shrink} ${flexItem.basis}px;`,
  29 |     gridContainer &&
  30 |       `gap:${gridContainer.gap}px;align-items:start;grid-template-columns:${gridContainer.columns
  31 |         .map(({ minSize, fr }) => (fr > 0 ? `minmax(${minSize}px,${fr}fr)` : `${minSize}px`))
  32 |         .join(" ")};`,
  33 |     gridItem && `grid-area:1/${gridItem.columnStart + 1}/2/span ${gridItem.columnSpan};`,
  34 |   ];
  35 |   return `<div id="${id}" style="${css.filter(Boolean).join("")}">${children.map(html).join("")}</div>`;
  36 | }
  37 |
  38 | for (const [name, trees, layout] of [
  39 |   ["blocks", blockTree, layoutBlockTree],
  40 |   ["flex rows", flexTree, layoutFlexTree],
  41 |   ["grid rows", gridTree, layoutGridTree],
  42 | ] as const) {
  43 |   test(`the engine and this browser agree on ${count} random ${name}`, async ({ page }) => {
  44 |     const samples = await fc.sample(trees as fc.Arbitrary<LayoutNode>, {
  45 |       seed: SEED,
  46 |       numRuns: count,
  47 |     });
  48 |     await page.setContent("<!doctype html><style>body{margin:0}</style><main></main>");
  49 |     const measured = await page.evaluate(
  50 |       (documents) =>
  51 |         documents.map((document_) => {
  52 |           const main = document.querySelector("main")!;
  53 |           main.innerHTML = document_;
  54 |           const origin = main.firstElementChild!.getBoundingClientRect();
  55 |           return [...main.querySelectorAll("div")].map((element) => {
  56 |             const { left, top, width, height } = element.getBoundingClientRect();
  57 |             return [left - origin.left, top - origin.top, width, height];
  58 |           });
  59 |         }),
  60 |       samples.map(html),
  61 |     );
  62 |     const wrong = samples.flatMap((tree, index) =>
  63 |       layout(tree).boxes.flatMap(({ id, rect }, box) => {
  64 |         const browser = measured[index]![box]!;
  65 |         const engine = [rect.x, rect.y, rect.width, rect.height];
  66 |         return engine.some((value, side) => Math.abs(value - browser[side]!) > tolerance)
  67 |           ? [{ tree: JSON.stringify(tree), id, engine, browser }]
  68 |           : [];
  69 |       }),
  70 |     );
  71 |     wrong.sort((left, right) => left.tree.length - right.tree.length);
> 72 |     expect(wrong.slice(0, 1), `${wrong.length} boxes differ`).toEqual([]);
     |                                                               ^ Error: 54 boxes differ
  73 |   });
  74 | }
  75 |
```
