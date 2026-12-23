"use client";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Metric, Metrics, Note, Panel, ToolButton, TraceNote } from "./lab";
import { PrecisionRange } from "./PrecisionRange";
import { useState } from "react";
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

function GeometryTable({
  caption,
  rows,
  changedIds,
}: {
  caption: string;
  rows: readonly LessonGeometryRow[];
  changedIds: ReadonlySet<string>;
}) {
  const visible = rows.filter((row) => !archiveEntryPattern.test(row.id));
  const hidden = rows.length - visible.length;
  return (
    <Table>
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Box</TableHead>
          <TableHead scope="col">x</TableHead>
          <TableHead scope="col">y</TableHead>
          <TableHead scope="col">width</TableHead>
          <TableHead scope="col">height</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {visible.map((row) => (
          <TableRow key={row.id} data-recomputed={changedIds.has(row.id) ? "true" : "false"}>
            <TableHead scope="row" style={{ paddingInlineStart: `${10 + row.depth * 14}px` }}>
              {row.label}
            </TableHead>
            <TableCell>{row.x}</TableCell>
            <TableCell>{row.y}</TableCell>
            <TableCell>{row.width}</TableCell>
            <TableCell>{row.height}</TableCell>
          </TableRow>
        ))}
      </TableBody>
      {hidden > 0 ? (
        <TableFooter>
          <TableRow>
            <TableCell colSpan={5}>+ {hidden} archive entries (compared, not listed)</TableCell>
          </TableRow>
        </TableFooter>
      ) : null}
    </Table>
  );
}

const operationRows: readonly { key: keyof LessonOperationCounts; label: string }[] = [
  { key: "mutationVerification", label: "Mutation verification" },
  { key: "invalidationPlanning", label: "Invalidation planning" },
  { key: "graphRebuild", label: "Graph rebuild" },
  { key: "recompute", label: "Recompute (node visits + solver passes)" },
  { key: "total", label: "Total operations" },
];

export function IncrementalRelayoutLesson() {
  const [archiveEntries, setArchiveEntries] = useState(DEFAULT_ARCHIVE_ENTRIES);
  const [stepId, setStepId] = useState<LessonStepKind>("leaf-size");
  const lesson = runIncrementalRelayoutLesson({ archiveEntries });
  const breakEven = incrementalRelayoutBreakEven();
  const step = lesson.steps.find((candidate) => candidate.id === stepId)!;
  const recomputed = new Set(step.recomputedNodeIds);

  return (
    <Panel
      id="relayout-lesson-title"
      title="When incremental layout pays"
      description="Checking a cache costs work too. Every step runs the incremental and the clean layout on the same tree."
    >
      <PrecisionRange
        label="Entries before the edit"
        integer
        value={archiveEntries}
        min={0}
        max={MAX_ARCHIVE_ENTRIES}
        className="max-w-md"
        onChange={setArchiveEntries}
      />
      <div role="group" aria-label="Edits in order" className="flex flex-wrap gap-1.5">
        {lesson.steps.map((candidate, index) => (
          <ToolButton
            key={candidate.id}
            aria-pressed={candidate.id === stepId}
            onClick={() => setStepId(candidate.id)}
          >
            {index + 1}. {candidate.label}
          </ToolButton>
        ))}
      </div>

      <div className="grid min-w-0 gap-3" data-verdict={step.verdict}>
        <h3 className="text-sm font-medium">{step.question}</h3>
        <TraceNote>{step.explanation}</TraceNote>
        <Metrics className="sm:grid-cols-1">
          <Metric
            label="Mutation"
            value={
              <>
                <code>{JSON.stringify(step.mutation)}</code>
              </>
            }
          />
          <Metric label="Execution" value={<>{step.execution}</>} />
          <Metric label="Seed phases" value={<>{step.seedPhaseIds.join(", ") || "none"}</>} />
          <Metric
            label="Dirty phases"
            value={
              <>
                {step.dirtyPhaseIds.length} (
                {step.dirtyPhaseIds
                  .filter((id) => !archiveEntryPattern.test(id.split(":")[0]!))
                  .join(", ") || "none"}
                )
              </>
            }
          />
          <Metric label="Recomputed nodes" value={<>{nodeList(step.recomputedNodeIds)}</>} />
          <Metric label="Reused nodes" value={<>{nodeList(step.reusedNodeIds)}</>} />
          <Metric
            label="Clean parity"
            value={
              <>
                {step.geometryMatchesClean ? "identical geometry" : "mismatch"} (
                {step.cleanGeometry.length} boxes compared)
              </>
            }
          />
        </Metrics>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Deterministic work</TableHead>
            <TableHead scope="col">Incremental</TableHead>
            <TableHead scope="col">Clean</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {operationRows.map((row) => (
            <TableRow key={row.key}>
              <TableHead scope="row">{row.label}</TableHead>
              <TableCell>{step.incremental[row.key]}</TableCell>
              <TableCell>{step.clean[row.key]}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableHead scope="row">Verdict</TableHead>
            <TableCell colSpan={2}>
              {step.verdict === "reuse-pays" ? "reuse pays" : "gain erased"}; break-even at{" "}
              {breakEven[step.id] === null
                ? `no archive size up to ${MAX_ARCHIVE_ENTRIES}`
                : `${breakEven[step.id]} archive entries`}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <GeometryTable
          caption="Clean relayout (reference)"
          rows={step.cleanGeometry}
          changedIds={recomputed}
        />
        <GeometryTable
          caption="Incremental relayout"
          rows={step.incrementalGeometry}
          changedIds={recomputed}
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Note title="Baseline">
          <p>
            Clean relayout visits every box once. It needs no cache, no dependency graph and no
            proof that a cached box is still valid, so its cost grows with the tree and nothing
            else.
          </p>
        </Note>
        <Note title="Trade-off">
          <p>
            Incremental relayout first verifies the mutation against the previous snapshot, then
            walks the invalidation graph to find dirty phases, and only then recomputes. That fixed
            overhead pays off only when enough of the tree can be reused.
          </p>
        </Note>
        <Note title="Failure modes">
          <p>
            Tiny trees, where verification and planning alone exceed a clean pass; constraints on
            ancestors whose subtree is most of the tree; structural edits that make the dependency
            graph stale and force a rebuild plus clean fallback; and any reuse decision that skips a
            real dependency, which the clean-parity check below would expose.
          </p>
        </Note>
        <Note title="Where it matters">
          <p>
            Editing one card in a long feed, chat log or dashboard: most boxes precede the edit and
            never move, so verifying a short path is far cheaper than laying out the whole page
            again.
          </p>
        </Note>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Note title="Source implementation">
          <ul>
            {incrementalRelayoutLessonModel.sourceImplementation.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Note>
        <Note title="Reference oracle">
          <p>{incrementalRelayoutLessonModel.reference}</p>
        </Note>
        <Note title="Model assumptions">
          <ul>
            {incrementalRelayoutLessonModel.assumptions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Note>
        <Note title="Kind of evidence">
          <ul>
            <li>
              Deterministic counts:{" "}
              {incrementalRelayoutLessonModel.evidenceKinds.deterministicCounts}
            </li>
            <li>Simulation: {incrementalRelayoutLessonModel.evidenceKinds.simulation}</li>
            <li>
              Hardware measurements:{" "}
              {incrementalRelayoutLessonModel.evidenceKinds.hardwareMeasurements}
            </li>
          </ul>
        </Note>
      </div>
    </Panel>
  );
}
