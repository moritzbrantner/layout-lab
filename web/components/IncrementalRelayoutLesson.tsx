"use client";

import {useState} from "react";
import {
  DEFAULT_ARCHIVE_ENTRIES,
  incrementalRelayoutBreakEven,
  incrementalRelayoutLessonModel,
  MAX_ARCHIVE_ENTRIES,
  runIncrementalRelayoutLesson,
  type LessonGeometryRow,
  type LessonOperationCounts,
  type LessonStepKind,
} from "@/lib/incremental-relayout-lesson";

const archiveEntryPattern = /^archive-\d+$/;

function nodeList(ids: readonly string[]) {
  const archived = ids.filter((id) => archiveEntryPattern.test(id)).length;
  const named = ids.filter((id) => !archiveEntryPattern.test(id));
  const parts = archived > 0 ? [...named, `${archived} archive entries`] : named;
  return parts.length > 0 ? parts.join(", ") : "none";
}

function GeometryTable({caption, rows, changedIds}: {
  caption: string;
  rows: readonly LessonGeometryRow[];
  changedIds: ReadonlySet<string>;
}) {
  const visible = rows.filter((row) => !archiveEntryPattern.test(row.id));
  const hidden = rows.length - visible.length;
  return (
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Box</th>
          <th scope="col">x</th>
          <th scope="col">y</th>
          <th scope="col">width</th>
          <th scope="col">height</th>
        </tr>
      </thead>
      <tbody>
        {visible.map((row) => (
          <tr key={row.id} data-recomputed={changedIds.has(row.id) ? "true" : "false"}>
            <th scope="row" style={{paddingInlineStart: `${10 + row.depth * 14}px`}}>{row.label}</th>
            <td>{row.x}</td>
            <td>{row.y}</td>
            <td>{row.width}</td>
            <td>{row.height}</td>
          </tr>
        ))}
      </tbody>
      {hidden > 0 ? (
        <tfoot>
          <tr>
            <td colSpan={5}>+ {hidden} archive entries (compared, not listed)</td>
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

const operationRows: readonly {key: keyof LessonOperationCounts; label: string}[] = [
  {key: "mutationVerification", label: "Mutation verification"},
  {key: "invalidationPlanning", label: "Invalidation planning"},
  {key: "graphRebuild", label: "Graph rebuild"},
  {key: "recompute", label: "Recompute (node visits + solver passes)"},
  {key: "total", label: "Total operations"},
];

export function IncrementalRelayoutLesson() {
  const [archiveEntries, setArchiveEntries] = useState(DEFAULT_ARCHIVE_ENTRIES);
  const [stepId, setStepId] = useState<LessonStepKind>("leaf-size");
  const lesson = runIncrementalRelayoutLesson({archiveEntries});
  const breakEven = incrementalRelayoutBreakEven();
  const step = lesson.steps.find((candidate) => candidate.id === stepId)!;
  const recomputed = new Set(step.recomputedNodeIds);

  return (
    <section className="relayout-lesson" aria-labelledby="relayout-lesson-title">
      <div className="algorithm-section-heading">
        <div>
          <div className="eyebrow">Teaching case study</div>
          <h3 id="relayout-lesson-title">Incremental relayout and invalidation work</h3>
        </div>
        <p>
          When can a small style edit avoid relaying out the whole tree, and when does cache verification erase the gain? Each state runs the real clean and incremental executors on the same immutable snapshot.
        </p>
      </div>

      <div className="relayout-lesson-explainer">
        <div>
          <strong>Baseline</strong>
          <p>Clean relayout visits every box once. It needs no cache, no dependency graph and no proof that a cached box is still valid, so its cost grows with the tree and nothing else.</p>
        </div>
        <div>
          <strong>Trade-off</strong>
          <p>Incremental relayout first verifies the mutation against the previous snapshot, then walks the invalidation graph to find dirty phases, and only then recomputes. That fixed overhead pays off only when enough of the tree can be reused.</p>
        </div>
        <div>
          <strong>Failure modes</strong>
          <p>Tiny trees, where verification and planning alone exceed a clean pass; constraints on ancestors whose subtree is most of the tree; structural edits that make the dependency graph stale and force a rebuild plus clean fallback; and any reuse decision that skips a real dependency, which the clean-parity check below would expose.</p>
        </div>
        <div>
          <strong>Where it matters</strong>
          <p>Editing one card in a long feed, chat log or dashboard: most boxes precede the edit and never move, so verifying a short path is far cheaper than laying out the whole page again.</p>
        </div>
      </div>

      <div className="layout-workload-selector relayout-lesson-controls">
        <label>
          <span>unrelated archive entries before the edit: {archiveEntries}</span>
          <input
            type="range"
            min={0}
            max={MAX_ARCHIVE_ENTRIES}
            step={1}
            value={archiveEntries}
            aria-label="archive entries"
            onChange={(event) => setArchiveEntries(Number(event.target.value))}
          />
        </label>
        <div role="group" aria-label="mutation step">
          <span>mutation sequence (each step applies to the previous state)</span>
          <div className="relayout-lesson-steps">
            {lesson.steps.map((candidate, index) => (
              <button
                key={candidate.id}
                type="button"
                aria-pressed={candidate.id === stepId}
                onClick={() => setStepId(candidate.id)}
              >
                {index + 1}. {candidate.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="relayout-lesson-step" data-verdict={step.verdict}>
        <strong>{step.question}</strong>
        <p>{step.explanation}</p>
        <dl>
          <dt>Mutation</dt>
          <dd><code>{JSON.stringify(step.mutation)}</code></dd>
          <dt>Execution</dt>
          <dd>{step.execution}</dd>
          <dt>Seed phases</dt>
          <dd>{step.seedPhaseIds.join(", ") || "none"}</dd>
          <dt>Dirty phases</dt>
          <dd>{step.dirtyPhaseIds.length} ({step.dirtyPhaseIds.filter((id) => !archiveEntryPattern.test(id.split(":")[0]!)).join(", ") || "none"})</dd>
          <dt>Recomputed nodes</dt>
          <dd>{nodeList(step.recomputedNodeIds)}</dd>
          <dt>Reused nodes</dt>
          <dd>{nodeList(step.reusedNodeIds)}</dd>
          <dt>Clean parity</dt>
          <dd>{step.geometryMatchesClean ? "identical geometry" : "mismatch"} ({step.cleanGeometry.length} boxes compared)</dd>
        </dl>
      </div>

      <div className="layout-workload-table-wrap relayout-lesson-operations">
        <table>
          <thead>
            <tr>
              <th scope="col">Deterministic work</th>
              <th scope="col">Incremental</th>
              <th scope="col">Clean</th>
            </tr>
          </thead>
          <tbody>
            {operationRows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td>{step.incremental[row.key]}</td>
                <td>{step.clean[row.key]}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Verdict</th>
              <td colSpan={2}>
                {step.verdict === "reuse-pays" ? "reuse pays" : "gain erased"}; break-even at{" "}
                {breakEven[step.id] === null ? `no archive size up to ${MAX_ARCHIVE_ENTRIES}` : `${breakEven[step.id]} archive entries`}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="relayout-lesson-geometry">
        <GeometryTable caption="Clean relayout (reference)" rows={step.cleanGeometry} changedIds={recomputed} />
        <GeometryTable caption="Incremental relayout" rows={step.incrementalGeometry} changedIds={recomputed} />
      </div>

      <div className="relayout-lesson-explainer relayout-lesson-provenance">
        <div>
          <strong>Source implementation</strong>
          <ul>{incrementalRelayoutLessonModel.sourceImplementation.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
        <div>
          <strong>Reference oracle</strong>
          <p>{incrementalRelayoutLessonModel.reference}</p>
        </div>
        <div>
          <strong>Model assumptions</strong>
          <ul>{incrementalRelayoutLessonModel.assumptions.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
        <div>
          <strong>Kind of evidence</strong>
          <ul>
            <li>Deterministic counts: {incrementalRelayoutLessonModel.evidenceKinds.deterministicCounts}</li>
            <li>Simulation: {incrementalRelayoutLessonModel.evidenceKinds.simulation}</li>
            <li>Hardware measurements: {incrementalRelayoutLessonModel.evidenceKinds.hardwareMeasurements}</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
