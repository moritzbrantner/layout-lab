import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AlgorithmPipelineExperiment } from "../../components/AlgorithmPipelineExperiment";
import { renderedText } from "../rendered-text";

describe("AlgorithmPipelineExperiment", () => {
  const text = renderedText(<AlgorithmPipelineExperiment />);
  const markup = renderToStaticMarkup(<AlgorithmPipelineExperiment />);

  test("shows the four phases of flexbox", () => {
    expect(markup).toContain('id="algorithm-pipeline"');
    expect(text).toContain("|Flexbox free-space resolution|");
    expect(text).toContain(
      "|1. Declared inputs|2. Derived constraints|3. Iterative resolution|4. Resolved geometry|",
    );
  });

  test("shows declared, resolved and final values side by side", () => {
    expect(markup).toContain('aria-label="Declared style"');
    expect(markup).toContain('aria-label="Resolved values"');
    expect(markup).toContain('aria-label="Final geometry"');
    expect(text).toContain("|Free space|124px → grow|");
    expect(text).toContain("|Clamp / freeze loop|pass 1: 124px free; freeze B, pass 2: 72px free|");
    expect(text).toContain("|Final geometry|A: 144px|B: 184px|C: 160px|");
  });

  test("checks the edge cases against expected boxes", () => {
    expect(text).toContain("|Positive free-space distribution|");
    expect(text).toContain("A: 175px, B: 175px");
    expect(text).toContain("matches expected");
    expect(text).not.toContain("|mismatch|");
  });

  test("does not present model values as computed style", () => {
    expect(text).toContain("Model values, not the computed style of the browser.");
  });
});
