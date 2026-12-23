"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Metric, Metrics, Panel, Pick, Selector } from "./lab";
import { useUrlValue } from "@/lib/use-url-value";
import {
  algorithmComparisonDefinitions,
  algorithmComparisonTitles,
  runAlgorithmComparison,
  type AlgorithmComparisonId,
} from "@/lib/algorithm-comparison";

function formatNumber(value: number) {
  return Math.round(value * 100) / 100;
}

function formatGeometry(value: { x: number; y: number; width: number; height: number } | null) {
  if (!value) return "missing";
  return `x ${formatNumber(value.x)}, y ${formatNumber(value.y)}, ${formatNumber(value.width)}×${formatNumber(value.height)}`;
}

export function AlgorithmComparisonExplorer() {
  const [comparisonId, setComparisonId] = useUrlValue("algorithm-pipeline", "comparison") as [
    AlgorithmComparisonId,
    (next: string) => void,
  ];
  const comparison = runAlgorithmComparison(comparisonId);
  const [firstTitle, secondTitle] = algorithmComparisonTitles(comparisonId);
  const [firstExecution, secondExecution] = comparison.executions;

  return (
    <Panel
      id="algorithm-comparison-title"
      title="Two algorithms on the same input"
      description="Both algorithms get identical input, so every difference comes from the algorithm."
    >
      <Selector>
        <Pick
          label="comparison"
          value={comparisonId}
          onChange={(event) => setComparisonId(event.target.value as AlgorithmComparisonId)}
        >
          {algorithmComparisonDefinitions.map((definition) => (
            <option key={definition.id} value={definition.id}>
              {definition.title}
            </option>
          ))}
        </Pick>
        <p className="text-sm leading-6 text-muted-foreground">{comparison.definition.summary}</p>
        <p className="text-sm leading-6 text-muted-foreground">
          <strong className="font-medium text-foreground">shared fixture</strong>
          <br />
          {comparison.inputKind}, {comparison.fixtureId}, exact input match
        </p>
      </Selector>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Measure</TableHead>
            <TableHead scope="col">{firstTitle}</TableHead>
            <TableHead scope="col">{secondTitle}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableHead scope="row">{comparison.definition.primaryMeasure.label}</TableHead>
            <TableCell>
              {formatNumber(comparison.primaryValues[0])}
              {comparison.definition.primaryMeasure.unit}
            </TableCell>
            <TableCell>
              {formatNumber(comparison.primaryValues[1])}
              {comparison.definition.primaryMeasure.unit}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableHead scope="row">trace steps</TableHead>
            <TableCell>{firstExecution.trace.length}</TableCell>
            <TableCell>{secondExecution.trace.length}</TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <div className="grid gap-6 lg:grid-cols-2">
        {[firstExecution, secondExecution].map((execution, index) => (
          <section
            key={execution.algorithmId}
            aria-label={`${index === 0 ? firstTitle : secondTitle} work evidence`}
            className="grid content-start gap-2"
          >
            <h3 className="text-sm font-medium">{index === 0 ? firstTitle : secondTitle}</h3>
            <Metrics className="sm:grid-cols-1">
              {execution.work.map((counter) => (
                <Metric
                  key={counter.key}
                  label={counter.label}
                  value={`${formatNumber(counter.value)}${counter.unit ?? ""}`}
                />
              ))}
            </Metrics>
          </section>
        ))}
      </div>

      <div className="grid min-w-0 gap-2">
        <h3 className="text-sm font-medium">Geometry from the same fixture</h3>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Node</TableHead>
              <TableHead scope="col">{firstTitle}</TableHead>
              <TableHead scope="col">{secondTitle}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {comparison.geometryRows.map((row) => (
              <TableRow key={row.id}>
                <TableHead scope="row">
                  <code>{row.id}</code>
                </TableHead>
                <TableCell>{formatGeometry(row.values[0] ?? null)}</TableCell>
                <TableCell>{formatGeometry(row.values[1] ?? null)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}
