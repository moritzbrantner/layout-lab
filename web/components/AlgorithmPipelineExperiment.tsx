"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Controls, Experiment, Metric, Metrics, Note, Panel, ToolButton } from "./lab";
import { PrecisionRange } from "./PrecisionRange";
import { useState } from "react";
import { AlgorithmZooExplorer } from "@/components/AlgorithmZooExplorer";
import { BrowserEngineComparison } from "@/components/BrowserEngineComparison";
import { useUrlNumber } from "@/lib/use-url-value";
import { EngineBaselines, LayoutTreeInspector } from "@/components/LayoutTreeInspector";
import { algorithmCorpusCases } from "@/lib/algorithm-corpus";
import {
  buildFlexAlgorithmPipeline,
  buildGridAlgorithmPipeline,
  type AlgorithmPipeline,
  type AlgorithmScenario,
} from "@/lib/algorithm-pipeline";

/** The nodes of one phase, with the arrows that lead into them. */
function PhaseNodes({ pipeline, phaseId }: { pipeline: AlgorithmPipeline; phaseId: string }) {
  const nodeById = new Map(pipeline.nodes.map((node) => [node.id, node]));
  const nodes = pipeline.nodes.filter((node) => node.phase === phaseId);

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {nodes.map((node) => {
        const incoming = pipeline.edges.filter((edge) => edge.to === node.id);
        return (
          <li
            key={node.id}
            data-kind={node.kind}
            className="grid content-start gap-1 rounded-md border border-border p-3 text-sm"
          >
            <span className="font-medium">{node.label}</span>
            <span className="text-muted-foreground">{node.detail}</span>
            {incoming.map((edge) => (
              <span key={`${edge.from}-${edge.to}`} className="text-xs text-muted-foreground">
                {edge.kind === "feedback" ? "Again from" : "From"}{" "}
                {nodeById.get(edge.from)?.label ?? edge.from}: {edge.label}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

function PipelineGraph({ pipeline }: { pipeline: AlgorithmPipeline }) {
  const [active, setActive] = useState(0);
  const phase = pipeline.phases[active]!;

  return (
    <Panel id="algorithm-phases-title" title={pipeline.title} description={pipeline.summary}>
      <div role="group" aria-label="Algorithm phases" className="flex flex-wrap gap-1.5">
        {pipeline.phases.map((candidate, index) => (
          <ToolButton
            key={candidate.id}
            aria-pressed={active === index}
            onClick={() => setActive(index)}
          >
            {index + 1}. {candidate.label}
          </ToolButton>
        ))}
      </div>
      <section
        aria-label={`${pipeline.title} dependency graph`}
        aria-live="polite"
        className="grid gap-3"
      >
        <p className="text-sm text-muted-foreground">{phase.summary}</p>
        <PhaseNodes pipeline={pipeline} phaseId={phase.id} />
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <ToolButton disabled={active === 0} onClick={() => setActive(active - 1)}>
          Previous phase
        </ToolButton>
        <ToolButton
          disabled={active === pipeline.phases.length - 1}
          onClick={() => setActive(active + 1)}
        >
          Next phase
        </ToolButton>
      </div>
    </Panel>
  );
}

function AlgorithmEvidence({ pipeline }: { pipeline: AlgorithmPipeline }) {
  const declared = pipeline.nodes.filter((node) => node.phase === "inputs");
  const resolved = pipeline.nodes.filter(
    (node) => node.phase === "constraints" || node.phase === "resolution",
  );

  return (
    <Panel
      id="algorithm-evidence-title"
      title="From style to geometry"
      description="Model values, not the computed style of the browser. The geometry on the right is what the comparison with the browser uses."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-label="Declared style" className="grid content-start gap-2">
          <h3 className="text-sm font-medium">Declared style</h3>
          <Metrics className="sm:grid-cols-1">
            {declared.map((node) => (
              <Metric key={node.id} label={node.label} value={node.detail} />
            ))}
          </Metrics>
        </section>

        <section aria-label="Resolved values" className="grid content-start gap-2">
          <h3 className="text-sm font-medium">Resolved values</h3>
          <Metrics className="sm:grid-cols-1">
            {resolved.map((node) => (
              <Metric key={node.id} label={node.label} value={node.detail} />
            ))}
          </Metrics>
        </section>

        <section aria-label="Final geometry" className="grid content-start gap-2">
          <h3 className="text-sm font-medium">Final geometry</h3>
          <ul className="font-mono text-xs leading-6">
            {pipeline.finalGeometry.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </section>
      </div>
    </Panel>
  );
}

function AlgorithmCorpus({ scenario }: { scenario: AlgorithmScenario }) {
  const fixtures = algorithmCorpusCases.filter((fixture) => fixture.scenario === scenario);

  return (
    <Panel
      id="algorithm-corpus-title"
      title="Edge cases"
      description="Small inputs with known results, checked with the same resolver as the steps above."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Case</TableHead>
            <TableHead scope="col">Expected geometry</TableHead>
            <TableHead scope="col">Current geometry</TableHead>
            <TableHead scope="col">Result</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fixtures.map((fixture) => (
            <TableRow key={fixture.id} data-pass={fixture.passes ? "true" : "false"}>
              <TableHead scope="row">
                <span className="grid whitespace-normal">
                  <span>{fixture.title}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {fixture.purpose}
                  </span>
                </span>
              </TableHead>
              <TableCell>{fixture.expectedGeometry.join(", ")}</TableCell>
              <TableCell>{fixture.actualGeometry.join(", ")}</TableCell>
              <TableCell>{fixture.passes ? "matches expected" : "mismatch"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

export function AlgorithmPipelineExperiment() {
  const [scenario, setScenario] = useState<AlgorithmScenario>("flex");
  const [innerSize, setInnerSize] = useUrlNumber("algorithm-pipeline", "width");
  const [gapSize, setGapSize] = useUrlNumber("algorithm-pipeline", "gap");
  const pipeline =
    scenario === "flex"
      ? buildFlexAlgorithmPipeline({ innerSize, gapSize })
      : buildGridAlgorithmPipeline({ innerSize, gapSize });

  return (
    <div id="algorithm-pipeline" className="grid grid-cols-1 gap-6">
      <Experiment id="algorithm-pipeline">
        <LayoutTreeInspector scenario={scenario} innerSize={innerSize} gapSize={gapSize} />
        <Controls>
          <div role="group" aria-label="Layout algorithm" className="flex gap-1.5">
            <ToolButton aria-pressed={scenario === "flex"} onClick={() => setScenario("flex")}>
              Flexbox
            </ToolButton>
            <ToolButton aria-pressed={scenario === "grid"} onClick={() => setScenario("grid")}>
              Grid
            </ToolButton>
          </div>
          <PrecisionRange
            label="Container size"
            value={innerSize}
            min={360}
            max={760}
            step={10}
            unit="px"
            onChange={setInnerSize}
          />
          <PrecisionRange
            label="Gap"
            value={gapSize}
            min={0}
            max={40}
            step={2}
            unit="px"
            onChange={setGapSize}
          />
          <Note title="Result">
            <p className="font-mono text-xs">{pipeline.finalGeometry.join(", ")}</p>
          </Note>
        </Controls>
      </Experiment>
      <PipelineGraph key={scenario} pipeline={pipeline} />
      <AlgorithmEvidence pipeline={pipeline} />
      <EngineBaselines scenario={scenario} innerSize={innerSize} gapSize={gapSize} />
      <BrowserEngineComparison scenario={scenario} innerSize={innerSize} gapSize={gapSize} />
      <AlgorithmCorpus scenario={scenario} />
      <AlgorithmZooExplorer />
    </div>
  );
}
