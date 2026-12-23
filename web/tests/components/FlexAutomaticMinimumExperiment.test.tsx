import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FlexAutomaticMinimumExperiment } from "../../components/FlexAutomaticMinimumExperiment";
import { renderedText } from "../rendered-text";

describe("FlexAutomaticMinimumExperiment", () => {
  const text = renderedText(<FlexAutomaticMinimumExperiment />);
  const markup = renderToStaticMarkup(<FlexAutomaticMinimumExperiment />);

  test("compares the model with the min-content width of the browser", () => {
    expect(markup).toContain('id="flex-auto-minimum"');
    expect(text).toContain("|B alone at min-content|");
    expect(text).toContain("|browser min-content|0px|");
    expect(text).toContain("|initial free space|-504px|");
    expect(text).toContain("B min-width");
    expect(text).toContain("overflow-wrap");
    expect(text).toContain(".B { flex: 0 1 280px; min-width: auto; overflow-wrap: normal; }");
  });

  test("says where the floor comes from", () => {
    expect(text).toContain(
      "It takes the min-content width from the browser and applies it as a floor.",
    );
  });
});
