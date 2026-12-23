/** Random edits: the incremental layout has to equal a clean layout after every one of them. */
import { expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  createIncrementalLayoutCache,
  recomputeIncrementalLayout,
} from "../../lib/incremental-layout";
import { layoutBlockTree, layoutFlexTree, layoutGridTree } from "../../lib/layout-engine";
import type { LayoutMutationField } from "../../lib/layout-invalidation";
import { updateLayoutNode, validateLayoutTree, type LayoutNode } from "../../lib/layout-tree";
import { blockTree, flexTree, gridTree, SEED } from "./arbitraries";

const boxFields = [
  "width",
  "minWidth",
  "maxWidth",
  "height",
  "minHeight",
  "maxHeight",
  "marginBlockBefore",
  "marginBlockAfter",
] as const;
const nested = {
  "flexContainer.gap": "flexContainer",
  "flexItem.basis": "flexItem",
  "flexItem.grow": "flexItem",
  "flexItem.shrink": "flexItem",
  "gridContainer.gap": "gridContainer",
  "gridItem.columnStart": "gridItem",
  "gridItem.columnSpan": "gridItem",
} as const;
type Edit = { node: number; field: LayoutMutationField; value: number | undefined };

const edits = (fields: readonly LayoutMutationField[]) =>
  fc.array(
    fc.record({
      // Often the root, whose size reaches everything below it.
      node: fc.oneof(fc.constant(0), fc.nat(1_000)),
      // A width that comes and goes changes what depends on what.
      field: fc.oneof(fc.constantFrom("width" as const, "height"), fc.constantFrom(...fields)),
      value: fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined, freq: 2 }),
    }),
    { minLength: 1, maxLength: 20 },
  );

const ids = (node: LayoutNode): string[] => [node.id, ...node.children.flatMap(ids)];

/** The edited tree, or null where the edit has no meaning. */
function apply(tree: LayoutNode, nodeId: string, { field, value }: Edit): LayoutNode | null {
  let applies = true;
  const next = updateLayoutNode(tree, nodeId, (node) => {
    const [group, name] = field.split(".") as [keyof typeof node.style, string | undefined];
    if (name === undefined) return { ...node, style: { ...node.style, [group]: value } };
    const settings = node.style[group];
    applies = settings !== undefined && value !== undefined;
    if (!applies) return node;
    const small = name === "gap" || name === "basis" ? value! : value! % 4;
    return {
      ...node,
      style: { ...node.style, [group]: { ...(settings as object), [name]: small } },
    };
  });
  if (!applies || tree.style.width === undefined || next.style.width === undefined) return null;
  if (validateLayoutTree(next).length > 0) return null;
  const columns = next.style.gridContainer?.columns.length ?? 0;
  const fits = next.children.every(({ style: { gridItem: item } }) =>
    item ? item.columnSpan > 0 && item.columnStart + item.columnSpan <= columns : true,
  );
  return fits ? next : null;
}

const own = (prefix: string) =>
  (Object.keys(nested) as (keyof typeof nested)[]).filter((field) => field.startsWith(prefix));

for (const [name, trees, layout, fields] of [
  ["blocks", blockTree, layoutBlockTree, boxFields],
  ["a flex row", flexTree, layoutFlexTree, [...boxFields, ...own("flex")]],
  ["a grid row", gridTree, layoutGridTree, [...boxFields, ...own("grid")]],
] as const) {
  test(`edits of ${name} give the same boxes as a clean layout`, async () => {
    let checked = 0;
    await fc.assert(
      fc.property(trees as fc.Arbitrary<LayoutNode>, edits(fields), (start, sequence) => {
        let cache = createIncrementalLayoutCache(start);
        const nodes = ids(start);
        for (const edit of sequence) {
          const nodeId = nodes[edit.node % nodes.length]!;
          const next = apply(cache.tree, nodeId, edit);
          if (!next) continue;
          const before = new Map(cache.boxes.map(({ id, rect }) => [id, rect]));
          const result = recomputeIncrementalLayout(cache, next, {
            kind: "style",
            nodeId,
            field: edit.field,
          });
          const clean = layout(next).boxes;
          expect(result.cache.boxes).toEqual([...clean]);
          // A box that moved has to be reported as computed again.
          const again = new Set(result.recomputedNodeIds);
          for (const { id, rect } of clean)
            if (!again.has(id)) expect(rect).toEqual(before.get(id)!);
          cache = result.cache;
          checked += 1;
        }
      }),
      { seed: SEED, numRuns: 1_000 },
    );
    expect(checked).toBeGreaterThan(1_000);
  });
}
