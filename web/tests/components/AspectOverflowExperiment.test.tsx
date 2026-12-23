import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AspectOverflowExperiment } from "../../components/AspectOverflowExperiment";
import { renderedText } from "../rendered-text";

describe("AspectOverflowExperiment", () => {
  const text = renderedText(<AspectOverflowExperiment />);
  const markup = renderToStaticMarkup(<AspectOverflowExperiment />);

  test("shows ratio, image and overflow next to the model", () => {
    expect(markup).toContain('id="aspect-overflow"');
    expect(text).toContain("|Aspect ratio|16 / 9|");
    expect(text).toContain("|model height|180px|");
    expect(text).toContain("|natural size|none|");
    expect(text).toContain("|clamped request|0px|");
    expect(text).toContain("560 × 260 overflow content");
  });
});
