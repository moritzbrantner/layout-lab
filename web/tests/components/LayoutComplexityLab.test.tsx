import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LayoutComplexityLab } from "../../components/LayoutComplexityLab";
import { renderedText } from "../rendered-text";

describe("LayoutComplexityLab", () => {
  test("shows the counted work of every size without timings", () => {
    const markup = renderToStaticMarkup(<LayoutComplexityLab />);

    expect(markup).toContain("Browser measurement, drawing and time are not part of it.");
    expect(markup).toContain("Flex resolution scaling");
    expect(markup).toContain("Grid track scaling");
    expect(markup).toContain("Cassowary constraint scaling");
    expect(markup).toContain("Incremental versus full layout");
    expect(markup).toContain("flex-64");
    expect(markup).toContain("grid-64");
    expect(markup).toContain("constraints-32");
    expect(markup).toContain("incremental-16-16-8");
    expect(markup).not.toContain("milliseconds");
    expect(markup).not.toContain("duration:");
    expect(markup).not.toContain("elapsed time");
  });

  test("exposes deterministic passes, freezes, pivots, and visited-node evidence", () => {
    const markup = renderToStaticMarkup(<LayoutComplexityLab />);

    expect(markup).toContain("resolution passes");
    expect(markup).toContain("frozen items");
    expect(markup).toContain("flex-track passes");
    expect(markup).toContain("frozen tracks");
    expect(markup).toContain("simplex pivots");
    expect(markup).toContain("incremental visited nodes");
    expect(markup).toContain("full-layout visited nodes");
  });

  test("shows the cases that freeze one item per pass", () => {
    const text = renderedText(<LayoutComplexityLab />);

    expect(text).toContain("flex-freeze-ladder");
    expect(text).toContain("grid-freeze-ladder");
    expect(text).toContain("item-1 → item-2");
    expect(text).toContain("track-1 → track-2");
  });
});
