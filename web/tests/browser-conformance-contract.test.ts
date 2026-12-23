import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "../..");
const workflow = readFileSync(path.join(root, ".github/workflows/browser-conformance.yml"), "utf8");
const runner = readFileSync(path.join(root, "web/scripts/browser-conformance.mjs"), "utf8");

describe("browser conformance CI contract", () => {
  test("runs the same corpus in Chromium, Firefox, and WebKit with pinned tooling", () => {
    expect(workflow).toContain("browser: [chromium, firefox, webkit]");
    expect(workflow).toContain("playwright@1.63.0");
    expect(workflow).toContain('LAYOUT_CONFORMANCE_SEED: "12648430"');
    expect(workflow).toContain('LAYOUT_CONFORMANCE_CASES: "16"');
    expect(workflow).toContain("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9");
  });

  test("captures real browser geometry and emits replay evidence only on mismatch", () => {
    expect(runner).toContain("getBoundingClientRect");
    expect(runner).toContain("createLayoutDifferentialCorpus");
    expect(runner).toContain("generateLayoutDifferentialCases");
    expect(runner).toContain("minimizeGeneratedLayoutMismatchAsync");
    expect(runner).toContain("createBrowserConformanceEvidence");
    expect(runner).toContain("summary-${browserName}.json");
    expect(runner).toContain("process.exitCode = 1");
  });

  test("verifies the scoped paint-order model with an ordered browser hit stack", () => {
    expect(runner).toContain("createPaintOrderFixture");
    expect(runner).toContain("topToBottomPaintIds");
    expect(runner).toContain("elementsFromPoint");
    expect(runner).toContain('type: "paint-order"');
    expect(runner).toContain("mismatch-scoped-paint-order.json");
  });
});
