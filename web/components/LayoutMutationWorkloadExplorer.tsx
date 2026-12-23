"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Panel, Pick, Selector, TraceNote } from "./lab";
import { useState } from "react";
import {
  mutationWorkloadDefinitions,
  runMutationWorkload,
  type MutationWorkloadId,
} from "@/lib/layout-mutation-workloads";

function nodeList(ids: readonly string[]) {
  return ids.length > 0 ? ids.join(", ") : "none";
}

export function LayoutMutationWorkloadExplorer() {
  const [workloadId, setWorkloadId] = useState<MutationWorkloadId>("block-structure");
  const result = runMutationWorkload(workloadId);

  return (
    <Panel
      id="layout-workload-title"
      title="Sequences of changes"
      description="Counts the checks, the planning, the graph rebuilds and the solver work of every step."
    >
      <Selector>
        <Pick
          label="workload"
          value={workloadId}
          onChange={(event) => setWorkloadId(event.target.value as MutationWorkloadId)}
        >
          {mutationWorkloadDefinitions.map((definition) => (
            <option key={definition.id} value={definition.id}>
              {definition.title}
            </option>
          ))}
        </Pick>
        <p className="text-sm leading-6 text-muted-foreground">{result.definition.summary}</p>
      </Selector>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Step</TableHead>
            <TableHead scope="col">Class</TableHead>
            <TableHead scope="col">Execution</TableHead>
            <TableHead scope="col">Dirty phases</TableHead>
            <TableHead scope="col">Boundary work</TableHead>
            <TableHead scope="col">Plan work</TableHead>
            <TableHead scope="col">Recomputed nodes</TableHead>
            <TableHead scope="col">Reused nodes</TableHead>
            <TableHead scope="col">Visited / clean</TableHead>
            <TableHead scope="col">Solver work / clean</TableHead>
            <TableHead scope="col">Graph rebuild</TableHead>
            <TableHead scope="col">Geometry</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.steps.map((step) => (
            <TableRow key={step.id} data-match={step.geometryMatchesClean ? "true" : "false"}>
              <TableHead scope="row">{step.label}</TableHead>
              <TableCell>{step.category}</TableCell>
              <TableCell>{step.mode}</TableCell>
              <TableCell>{step.dirtyPhaseCount}</TableCell>
              <TableCell>
                {step.boundaryNodeVisits} nodes / {step.provenanceComparisons} comparisons
              </TableCell>
              <TableCell>
                {step.invalidationPhaseVisits} phases / {step.invalidationEdgeTraversals} edges
              </TableCell>
              <TableCell>{nodeList(step.recomputedNodeIds)}</TableCell>
              <TableCell>{nodeList(step.reusedNodeIds)}</TableCell>
              <TableCell>
                {step.visitedNodes} / {step.cleanVisitedNodes}
              </TableCell>
              <TableCell>
                {step.algorithmIterations} / {step.cleanAlgorithmIterations}
              </TableCell>
              <TableCell>{step.graphRebuilds === 1 ? "yes" : "no"}</TableCell>
              <TableCell>{step.geometryMatchesClean ? "identical" : "mismatch"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableHead scope="row">Trace total</TableHead>
            <TableCell colSpan={3} />
            <TableCell>
              {result.totalBoundaryNodeVisits} nodes / {result.totalProvenanceComparisons}{" "}
              comparisons
            </TableCell>
            <TableCell>
              {result.totalInvalidationPhaseVisits} phases /{" "}
              {result.totalInvalidationEdgeTraversals} edges
            </TableCell>
            <TableCell colSpan={2} />
            <TableCell>
              {result.totalVisitedNodes} / {result.totalCleanVisitedNodes}
            </TableCell>
            <TableCell>
              {result.totalAlgorithmIterations} / {result.totalCleanAlgorithmIterations}
            </TableCell>
            <TableCell>{result.totalGraphRebuilds}</TableCell>
            <TableCell>
              {result.steps.every((step) => step.geometryMatchesClean)
                ? "all identical"
                : "mismatch"}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </Panel>
  );
}
