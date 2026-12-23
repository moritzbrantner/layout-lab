import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AlgorithmComparisonExplorer } from "../../components/AlgorithmComparisonExplorer";
import { renderedText } from "../rendered-text";

describe("AlgorithmComparisonExplorer", () => {
  const text = renderedText(<AlgorithmComparisonExplorer />);
  const markup = renderToStaticMarkup(<AlgorithmComparisonExplorer />);

  test("offers the registered comparison groups", () => {
    expect(markup).toContain('<option value="line-breaking" selected="">Line breaking</option>');
    expect(markup).toContain('<option value="packing">Packing</option>');
    expect(text).toContain("|shared fixture|line-break, premeasured-paragraph, exact input match|");
  });

  test("compares both line breakers on the same words", () => {
    expect(text).toContain(
      "|Measure|Greedy line breaking|Knuth–Plass line breaking|paragraph height|96px|64px|trace steps|3|2|",
    );
    expect(text).toContain("|paragraph|x 0, y 0, 260×96|x 0, y 0, 260×64|");
    expect(text).toContain("every difference comes from the algorithm");
  });
});
