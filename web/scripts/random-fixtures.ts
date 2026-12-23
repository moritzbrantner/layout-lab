/**
 * Writes `contracts/fixtures/random-trees.json`: random trees and the boxes of the TypeScript
 * engine. The Rust engine replays them. The browser test checks the same kind of trees with CSS.
 */
import * as fc from "fast-check";
import { layoutBlockTree, layoutFlexTree, layoutGridTree } from "../lib/layout-engine";
import type { LayoutNode } from "../lib/layout-tree";
import {
  exportPortableLayoutGeometry,
  exportPortableLayoutTree,
} from "../lib/portable-layout-contract";
import { blockTree, flexTree, gridTree, SEED } from "../tests/property/arbitraries";

const lines: string[] = [];
for (const [trees, layout] of [
  [blockTree, layoutBlockTree],
  [flexTree, layoutFlexTree],
  [gridTree, layoutGridTree],
] as const) {
  const samples = await fc.sample(trees as fc.Arbitrary<LayoutNode>, { seed: SEED, numRuns: 40 });
  for (const tree of samples)
    lines.push(
      JSON.stringify({
        layout: exportPortableLayoutTree(tree),
        geometry: exportPortableLayoutGeometry(layout(tree).root),
      }),
    );
}
await Bun.write(
  new URL("../../contracts/fixtures/random-trees.json", import.meta.url),
  `[\n${lines.join(",\n")}\n]\n`,
);
