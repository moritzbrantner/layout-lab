import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PaintOrderVisualizationExperiment } from "../../components/PaintOrderVisualizationExperiment";
import { renderedText } from "../rendered-text";

describe("PaintOrderVisualizationExperiment", () => {
  const text = renderedText(<PaintOrderVisualizationExperiment />);
  const markup = renderToStaticMarkup(<PaintOrderVisualizationExperiment />);

  test("lists the model order from the bottom to the top", () => {
    expect(markup).toContain('id="paint-order-visualization"');
    expect(text).toContain(
      "|Model, bottom → top|root|root-background|negative-a|negative-positioned, z -3|negative-b|negative-positioned, z -1|block|in-flow-block|inline|inline-content|positioned|positioned-auto-zero|positive-a|positive-positioned, z 1|positive-b|positive-positioned, z 3|",
    );
    expect(text).toContain("|Browser, top → bottom|");
  });

  test("names what the model leaves out", () => {
    expect(text).toContain("Floats, outlines and the top layer are not part of the model.");
  });
});
