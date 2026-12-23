import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PositioningBoundariesExperiment } from "../../components/PositioningBoundariesExperiment";
import { renderedText } from "../rendered-text";

describe("PositioningBoundariesExperiment", () => {
  const text = renderedText(<PositioningBoundariesExperiment />);
  const markup = renderToStaticMarkup(<PositioningBoundariesExperiment />);

  test("shows the reference box of each position value", () => {
    expect(markup).toContain('id="positioning-boundaries"');
    expect(text).toContain("|Absolute|");
    expect(text).toContain("|Fixed|");
    expect(text).toContain("|Sticky|");
    expect(text).toContain("inner, position: relative");
    expect(text).toContain("inner, transform: translateZ(0)");
    expect(text).toContain("|declared inset|24px / 18px|");
    expect(text).toContain("|model top|72px|");
  });

  test("states that the outer box is always transformed", () => {
    expect(text).toContain("The outer box here is always transformed");
  });
});
