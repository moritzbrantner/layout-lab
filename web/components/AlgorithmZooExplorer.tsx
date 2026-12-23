"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Metric, Metrics, Note, Panel, Pick, Selector } from "./lab";
import { useState } from "react";
import { useUrlValue } from "@/lib/use-url-value";
import { AlgorithmComparisonExplorer } from "@/components/AlgorithmComparisonExplorer";
import { AlgorithmTraceStepper } from "@/components/AlgorithmTraceStepper";
import { LayoutComplexityLab } from "@/components/LayoutComplexityLab";
import { LayoutInvalidationExplorer } from "@/components/LayoutInvalidationExplorer";
import { LayoutMutationWorkloadExplorer } from "@/components/LayoutMutationWorkloadExplorer";
import { IncrementalRelayoutLesson } from "@/components/IncrementalRelayoutLesson";
import {
  algorithmRegistryDefinitions,
  getAlgorithmRegistryDefinition,
  runRegistryAlgorithm,
  type AlgorithmRegistryId,
} from "@/lib/algorithm-zoo-registry";

function formatNumber(value: number) {
  return Math.round(value * 100) / 100;
}

export function AlgorithmZooExplorer() {
  const [algorithmId, setAlgorithmId] = useUrlValue("algorithm-pipeline", "algorithm") as [
    AlgorithmRegistryId,
    (next: string) => void,
  ];
  const [activeStep, setActiveStep] = useState(0);
  const definition = getAlgorithmRegistryDefinition(algorithmId);
  const execution = runRegistryAlgorithm(algorithmId);

  const selectAlgorithm = (nextId: AlgorithmRegistryId) => {
    setAlgorithmId(nextId);
    setActiveStep(0);
  };

  return (
    <>
      <Panel
        id="algorithm-zoo-title"
        title="Algorithms"
        description="Each one takes a fixed example and returns boxes, its steps and the work it counted."
      >
        <Selector>
          <Pick
            label="algorithm"
            value={algorithmId}
            onChange={(event) => selectAlgorithm(event.target.value as AlgorithmRegistryId)}
          >
            {algorithmRegistryDefinitions.map((algorithm) => (
              <option key={algorithm.id} value={algorithm.id}>
                {algorithm.title}
              </option>
            ))}
          </Pick>
          <p className="text-sm leading-6 text-muted-foreground">{definition.summary}</p>
          <p className="text-sm leading-6 text-muted-foreground">
            <strong className="font-medium text-foreground">input</strong>
            <br />
            {execution.input.kind}, {execution.input.fixtureId}
          </p>
        </Selector>

        <Metrics aria-label="Deterministic work evidence" className="lg:grid-cols-3">
          {execution.work.map((counter) => (
            <Metric
              key={counter.key}
              label={counter.label}
              value={`${formatNumber(counter.value)}${counter.unit ?? ""}`}
            />
          ))}
        </Metrics>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="grid min-w-0 content-start gap-2">
            <h3 className="text-sm font-medium">Boxes</h3>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Node</TableHead>
                  <TableHead scope="col">X</TableHead>
                  <TableHead scope="col">Y</TableHead>
                  <TableHead scope="col">Width</TableHead>
                  <TableHead scope="col">Height</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {execution.geometry.map((geometry) => (
                  <TableRow key={geometry.id}>
                    <TableHead scope="row">
                      <code>{geometry.id}</code>
                    </TableHead>
                    <TableCell>{formatNumber(geometry.x)}</TableCell>
                    <TableCell>{formatNumber(geometry.y)}</TableCell>
                    <TableCell>{formatNumber(geometry.width)}</TableCell>
                    <TableCell>{formatNumber(geometry.height)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <AlgorithmTraceStepper
            trace={execution.trace}
            activeStep={activeStep}
            onStepChange={setActiveStep}
          />
        </div>

        {execution.diagnostics.length > 0 ? (
          <Note title="Diagnostics">
            <ul>
              {execution.diagnostics.map((diagnostic) => (
                <li key={diagnostic}>{diagnostic}</li>
              ))}
            </ul>
          </Note>
        ) : null}
      </Panel>
      <AlgorithmComparisonExplorer />
      <LayoutInvalidationExplorer />
      <LayoutMutationWorkloadExplorer />
      <IncrementalRelayoutLesson />
      <LayoutComplexityLab />
    </>
  );
}
