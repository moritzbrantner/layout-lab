import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LogicalWritingModesExperiment } from "../../components/LogicalWritingModesExperiment";
import { renderedText } from "../rendered-text";

describe("LogicalWritingModesExperiment", () => {
  const text = renderedText(<LogicalWritingModesExperiment />);
  const markup = renderToStaticMarkup(<LogicalWritingModesExperiment />);

  test("maps logical to physical sides", () => {
    expect(markup).toContain('id="logical-writing-modes"');
    expect(text).toContain("|inline-start|left|inline-end|right|block-start|top|block-end|bottom|");
    expect(text).toContain("|Size|210px × 120px logical|");
    expect(text).toContain("|Position|inline 20px, block 28px|");
    expect(text).toContain("|model left|20px|model top|28px|");
    expect(text).toContain("writing-mode: horizontal-tb");
    expect(text).toContain("inset-inline-start: 20px");
  });

  test("names the covered writing modes", () => {
    expect(text).toContain("|Covers|horizontal-tb|,|vertical-rl|and|vertical-lr|.|");
  });
});
