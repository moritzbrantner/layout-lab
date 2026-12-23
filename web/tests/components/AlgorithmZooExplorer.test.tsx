import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AlgorithmZooExplorer } from "../../components/AlgorithmZooExplorer";
import { renderedText } from "../rendered-text";

describe("AlgorithmZooExplorer", () => {
  const text = renderedText(<AlgorithmZooExplorer />);
  const markup = renderToStaticMarkup(<AlgorithmZooExplorer />);

  test("offers every registered algorithm", () => {
    expect(markup).toContain('<option value="block-flow" selected="">Block flow</option>');
    expect(markup).toContain('<option value="flex-row">Flex row</option>');
    expect(markup).toContain('<option value="grid-row">Grid row</option>');
    expect(markup).toContain(
      '<option value="constraint-cassowary">Incremental constraints</option>',
    );
    expect(markup).toContain('<option value="line-greedy">Greedy line breaking</option>');
    expect(markup).toContain('<option value="line-knuth-plass">Knuth–Plass line breaking</option>');
    expect(markup).toContain(
      '<option value="packing-shortest-column">Shortest-column masonry</option>',
    );
    expect(markup).toContain('<option value="packing-first-fit">First-fit packing</option>');
    expect(markup).toContain('<option value="tree-tidy">Tidy tree</option>');
    expect(markup).toContain('<option value="dag-sugiyama">Layered DAG</option>');
    expect(markup).toContain('<option value="graph-force">Seeded force-directed graph</option>');
  });

  test("shows the boxes and the steps of block flow", () => {
    expect(text).toContain("|input|layout-tree, block-baseline|");
    expect(text).toContain("|visited nodes|4|margin collapses|2|");
    expect(text).toContain("|content|0|76|360|132|");
    expect(text).toContain("|Step 1 of 2|");
    expect(text).toContain("20px vs 12px resolves to 20px");
    expect(text).toContain("|Previous step|Next step|");
  });

  test("shows the comparison, the invalidation and the change sequences on the same page", () => {
    expect(text).toContain("|Two algorithms on the same input|");
    expect(text).toContain("exact input match");
    expect(text).toContain("|What a change makes dirty|");
    expect(text).toContain("|Sequences of changes|");
    expect(text).toContain("|Visited / clean|Solver work / clean|");
    expect(text).toContain("|all identical|");
  });
});
