import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowFormattingExperiment } from "../../components/FlowFormattingExperiment";
import { renderedText } from "../rendered-text";

describe("FlowFormattingExperiment", () => {
  const text = renderedText(<FlowFormattingExperiment />);
  const markup = renderToStaticMarkup(<FlowFormattingExperiment />);

  test("shows collapsing margins and inline fragments", () => {
    expect(markup).toContain('id="flow-formatting"');
    expect(text).toContain("|Block margins|max(36, 20)|");
    expect(text).toContain("|model gap|36px|");
    expect(text).toContain("|Inline boxes|display: inline|");
    expect(text).toContain("vertical layout");
    expect(text).toContain("inline display");
  });

  test("names the scope of the margin model", () => {
    expect(text).toContain(
      "The model covers two positive margins, not negative ones or parent and child.",
    );
    expect(text).toContain("getClientRects()");
  });
});
