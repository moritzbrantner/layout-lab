import { describe, expect, test } from "bun:test";
import {
  buildIncrementalRelayoutLessonTree,
  incrementalRelayoutBreakEven,
  incrementalRelayoutLessonSteps,
  MAX_ARCHIVE_ENTRIES,
  runIncrementalRelayoutLesson,
} from "./incremental-relayout-lesson";

describe("incremental relayout teaching case study", () => {
  test("keeps clean parity for every state and pins the final geometry", () => {
    const lesson = runIncrementalRelayoutLesson({ archiveEntries: 0 });

    expect(lesson.steps.map((step) => step.id)).toEqual([
      "leaf-size",
      "repeat-identical",
      "ancestor-constraint",
      "sibling-insertion",
    ]);
    expect(lesson.steps.every((step) => step.geometryMatchesClean)).toBe(true);
    const final = lesson.steps.at(-1)!.cleanGeometry;
    expect(final.map((row) => `${row.id}:${row.y}:${row.width}x${row.height}`)).toEqual([
      "page:0:480x488",
      "header:0:480x48",
      "archive:64:480x0",
      "main:80:320x352",
      "card-a:88:320x72",
      "card-b:168:320x104",
      "card-d:280:320x56",
      "card-c:344:320x80",
      "footer:448:480x40",
    ]);
  });

  test("reuses earlier boxes for a leaf edit and everything for an identical repeat", () => {
    const [leaf, repeat] = runIncrementalRelayoutLesson({ archiveEntries: 4 }).steps;

    expect(leaf!.execution).toBe("incremental");
    expect(leaf!.recomputedNodeIds).toEqual(["page", "main", "card-b", "card-c", "footer"]);
    expect(leaf!.reusedNodeIds).toContain("card-a");
    expect(leaf!.reusedNodeIds).toContain("archive-4");
    expect(repeat!.recomputedNodeIds).toEqual([]);
    expect(repeat!.incremental.invalidationPlanning).toBe(0);
    expect(repeat!.incremental.recompute).toBe(0);
    expect(repeat!.incremental.mutationVerification).toBeGreaterThan(0);
  });

  test("an ancestor constraint recomputes the whole column subtree", () => {
    const ancestor = runIncrementalRelayoutLesson({ archiveEntries: 0 }).steps[2]!;

    expect(ancestor.recomputedNodeIds).toEqual(["main", "card-a", "card-b", "card-c"]);
    expect(ancestor.cleanGeometry.find((row) => row.id === "card-a")!.width).toBe(320);
  });

  test("sibling insertion takes the bounded clean fallback with a graph rebuild", () => {
    const insertion = runIncrementalRelayoutLesson({ archiveEntries: 8 }).steps[3]!;

    expect(insertion.execution).toBe("clean-fallback");
    expect(insertion.reusedNodeIds).toEqual([]);
    expect(insertion.incremental.graphRebuild).toBeGreaterThan(0);
    expect(insertion.incremental.recompute).toBe(insertion.clean.recompute);
    expect(insertion.verdict).toBe("gain-erased");
  });

  test("style-edit overhead stays constant while clean work grows with unrelated content", () => {
    const small = runIncrementalRelayoutLesson({ archiveEntries: 0 });
    const large = runIncrementalRelayoutLesson({ archiveEntries: MAX_ARCHIVE_ENTRIES });

    for (const index of [0, 1, 2]) {
      expect(large.steps[index]!.incremental).toEqual(small.steps[index]!.incremental);
      expect(large.steps[index]!.clean.total - small.steps[index]!.clean.total).toBe(
        MAX_ARCHIVE_ENTRIES,
      );
      expect(small.steps[index]!.verdict).toBe("gain-erased");
      expect(large.steps[index]!.verdict).toBe("reuse-pays");
    }
  });

  test("break-even points are exact and the verdict is monotone in archive size", () => {
    const breakEven = incrementalRelayoutBreakEven();
    expect(breakEven).toEqual({
      "leaf-size": 57,
      "repeat-identical": 24,
      "ancestor-constraint": 45,
      "sibling-insertion": null,
    });

    for (let archiveEntries = 0; archiveEntries <= MAX_ARCHIVE_ENTRIES; archiveEntries += 1) {
      const lesson = runIncrementalRelayoutLesson({ archiveEntries });
      for (const step of lesson.steps) {
        const threshold = breakEven[step.id];
        const expected =
          threshold !== null && archiveEntries >= threshold ? "reuse-pays" : "gain-erased";
        expect(step.verdict).toBe(expected);
        expect(step.geometryMatchesClean).toBe(true);
      }
    }
  });

  test("is deterministic and rejects out-of-range inputs", () => {
    expect(runIncrementalRelayoutLesson({ archiveEntries: 12 })).toEqual(
      runIncrementalRelayoutLesson({ archiveEntries: 12 }),
    );
    expect(incrementalRelayoutLessonSteps).toHaveLength(4);
    expect(() => buildIncrementalRelayoutLessonTree(-1)).toThrow();
    expect(() => buildIncrementalRelayoutLessonTree(MAX_ARCHIVE_ENTRIES + 1)).toThrow();
    expect(() => buildIncrementalRelayoutLessonTree(1.5)).toThrow();
  });
});
