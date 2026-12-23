import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LayoutMutationWorkloadExplorer } from "../../components/LayoutMutationWorkloadExplorer";
import { renderedText } from "../rendered-text";

describe("LayoutMutationWorkloadExplorer", () => {
  const text = renderedText(<LayoutMutationWorkloadExplorer />);
  const markup = renderToStaticMarkup(<LayoutMutationWorkloadExplorer />);

  test("shows every step of the block sequence", () => {
    expect(markup).toContain(
      '<option value="block-structure" selected="">Block structural trace</option>',
    );
    expect(markup).toContain('<option value="flex-solver">Flex solver trace</option>');
    expect(markup).toContain('<option value="grid-solver">Grid solver trace</option>');
    expect(text).toContain(
      "|Resize containing block|resize|incremental|6|12 nodes / 3 comparisons|6 phases / 5 edges|",
    );
    expect(text).toContain("|Content measurement changes|content|incremental|7|");
    expect(text).toContain("|Insert an Aside block|insert|graph-rebuild|");
    expect(text).toContain("|Reorder Content and Aside|reorder|graph-rebuild|");
    expect(text).toContain("|Remove the Aside block|remove|graph-rebuild|");
  });

  test("adds the counts up and compares with a clean layout", () => {
    expect(text.match(/\|identical(?=\|)/g)).toHaveLength(5);
    expect(text).toContain(
      "|Trace total|24 nodes / 11 comparisons|44 phases / 48 edges|22 / 22|0 / 0|3|all identical|",
    );
    expect(text).not.toContain("duration");
    expect(text).not.toContain("elapsed");
    expect(text).not.toContain("mismatch");
  });
});
