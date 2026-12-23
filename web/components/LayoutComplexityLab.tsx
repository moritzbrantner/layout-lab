"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Note, Panel } from "./lab";
import {
  runLayoutComplexityLab,
  type ComplexitySample,
  type ComplexitySuite,
} from "@/lib/layout-complexity-lab";

const suiteOrder: readonly ComplexitySuite[] = ["flex", "grid", "constraints", "incremental"];
const suiteTitles: Record<ComplexitySuite, string> = {
  flex: "Flex resolution scaling",
  grid: "Grid track scaling",
  constraints: "Cassowary constraint scaling",
  incremental: "Incremental versus full layout",
};

function values(values: ComplexitySample["dimensions"] | ComplexitySample["counters"]) {
  return values.map((value) => `${value.label}: ${value.value}`).join(", ");
}

export function LayoutComplexityLab() {
  const result = runLayoutComplexityLab();

  return (
    <Panel
      id="layout-complexity-title"
      title="Work as the input grows"
      description="Counted resolver work. Browser measurement, drawing and time are not part of it."
    >
      {suiteOrder.map((suite) => {
        const samples = result.samples.filter((sample) => sample.suite === suite);
        return (
          <section
            className="grid min-w-0 gap-2"
            key={suite}
            aria-labelledby={`complexity-${suite}`}
          >
            <h3 className="text-sm font-medium" id={`complexity-${suite}`}>
              {suiteTitles[suite]}
            </h3>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Fixture</TableHead>
                  <TableHead scope="col">Scale inputs</TableHead>
                  <TableHead scope="col">Raw deterministic work</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {samples.map((sample) => (
                  <TableRow key={sample.id}>
                    <TableHead scope="row">
                      <span className="grid whitespace-normal">
                        <span>{sample.title}</span>
                        <code className="text-xs font-normal text-muted-foreground">
                          {sample.id}
                        </code>
                      </span>
                    </TableHead>
                    <TableCell className="whitespace-normal">{values(sample.dimensions)}</TableCell>
                    <TableCell className="whitespace-normal">{values(sample.counters)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}

      <section className="grid min-w-0 gap-2" aria-labelledby="layout-complexity-pathologies-title">
        <h3 className="text-sm font-medium" id="layout-complexity-pathologies-title">
          Close to the worst case
        </h3>
        <p className="text-sm text-muted-foreground">
          Built so that exactly one item freezes on each pass. Eight items take eight passes and 36
          evaluations.
        </p>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Fixture</TableHead>
              <TableHead scope="col">Scale</TableHead>
              <TableHead scope="col">Passes</TableHead>
              <TableHead scope="col">Evaluations</TableHead>
              <TableHead scope="col">Freeze sequence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.pathologies.map((pathology) => (
              <TableRow key={pathology.id}>
                <TableHead scope="row">
                  <span className="grid whitespace-normal">
                    <span>{pathology.title}</span>
                    <code className="text-xs font-normal text-muted-foreground">
                      {pathology.id}
                    </code>
                  </span>
                </TableHead>
                <TableCell>{pathology.scale}</TableCell>
                <TableCell>{pathology.passes}</TableCell>
                <TableCell>{pathology.evaluations}</TableCell>
                <TableCell className="whitespace-normal">
                  {pathology.freezeSequence
                    .map((frozen) => (frozen.length > 0 ? frozen.join(", ") : "accept"))
                    .join(" → ")}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <Note title={`Method, ${result.version}`}>
        <ul>
          {result.methodology.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Note>
    </Panel>
  );
}
