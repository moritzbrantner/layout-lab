import { describe, expect, test } from "bun:test";
import { IncrementalRelayoutLesson } from "../../components/IncrementalRelayoutLesson";
import { renderedText } from "../rendered-text";

describe("IncrementalRelayoutLesson", () => {
  const text = renderedText(<IncrementalRelayoutLesson />);

  test("shows the four steps and starts with the leaf edit", () => {
    expect(text).toContain("|When incremental layout pays|");
    expect(text).toContain("|Baseline|");
    expect(text).toContain("|Trade-off|");
    expect(text).toContain("|Failure modes|");
    expect(text).toContain("|Where it matters|");
    expect(text).toContain("|Entries before the edit|");
    expect(text).toContain("1. Card B grows from 64 to 104 px");
    expect(text).toContain("3. Main column max-width drops from 400 to 320 px");
    expect(text).toContain("4. Insert Card D after Card B");
    expect(text).toContain("|Verdict|reuse pays; break-even at 57 archive entries|");
  });

  test("shows matching boxes and separate work counts", () => {
    expect(text).toContain("|Clean relayout (reference)|");
    expect(text).toContain("|Clean parity|identical geometry (72 boxes compared)|");
    expect(text).toContain("|Mutation verification|31|0|");
    expect(text).toContain("|Invalidation planning|25|0|");
    expect(text).toContain("|Recompute (node visits + solver passes)|8|72|");
    expect(text).toContain("|Total operations|64|72|");
    expect(text).toContain("web/lib/incremental-layout.ts");
    expect(text).not.toContain("mismatch");
  });
});
