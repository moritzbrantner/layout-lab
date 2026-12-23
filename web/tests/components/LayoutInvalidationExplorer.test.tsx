import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LayoutInvalidationExplorer } from "../../components/LayoutInvalidationExplorer";
import { renderedText } from "../rendered-text";

describe("LayoutInvalidationExplorer", () => {
  const text = renderedText(<LayoutInvalidationExplorer />);
  const markup = renderToStaticMarkup(<LayoutInvalidationExplorer />);

  test("offers block, flex and grid", () => {
    expect(markup).toContain('<option value="block" selected="">Block flow</option>');
    expect(markup).toContain('<option value="flex">Flex row</option>');
    expect(markup).toContain('<option value="grid">Grid row</option>');
    expect(text).toContain("|Children reorder|");
  });

  test("shows what a new content height recomputes and reuses", () => {
    expect(text).toContain("|content.height|");
    expect(text).toContain("|phases changed directly|content:block-size|");
    expect(text).toContain("|dirty phases|7 of 20|");
    expect(text).toContain("|graph rebuild|not required|");
    expect(text).toContain("|recomputed nodes|3|reused nodes|1|visited nodes|4|solver passes|0|");
    expect(text).toContain(
      "|boundary visits / provenance comparisons|12 / 8|dependency graph rebuilds|0|incremental vs clean geometry|identical|",
    );
    expect(text).toContain("|header|Header|reused from cache|x 0, y 0, 420×56|");
    expect(text).toContain("|footer|Footer|recomputed|x 0, y 280, 280×44|");
  });
});
