import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { IncrementalRelayoutLesson } from "../../components/IncrementalRelayoutLesson";

describe("IncrementalRelayoutLesson", () => {
  test("renders the explanation, controls, and the default leaf step", () => {
    const markup = renderToStaticMarkup(<IncrementalRelayoutLesson />);

    expect(markup).toContain("Incremental relayout and invalidation work");
    for (const heading of ["Baseline", "Trade-off", "Failure modes", "Where it matters"]) {
      expect(markup).toContain(heading);
    }
    expect(markup).toContain("unrelated archive entries before the edit: 64");
    expect(markup).toContain("Card B grows from 64 to 104 px");
    expect(markup).toContain("Main column max-width drops from 400 to 320 px");
    expect(markup).toContain("Insert Card D after Card B");
    expect(markup).toContain("reuse pays; break-even at 57 archive entries");
  });

  test("shows matched geometry and separated work counters with attribution", () => {
    const markup = renderToStaticMarkup(<IncrementalRelayoutLesson />);

    expect(markup).toContain("Clean relayout (reference)");
    expect(markup).toContain("identical geometry");
    expect(markup).toContain("Mutation verification");
    expect(markup).toContain("Invalidation planning");
    expect(markup).toContain("Recompute (node visits + solver passes)");
    expect(markup).toContain("web/lib/incremental-layout.ts");
    expect(markup).toContain("Hardware measurements: None.");
    expect(markup).not.toContain("mismatch");
  });
});
