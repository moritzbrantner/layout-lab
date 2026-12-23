"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Panel } from "./lab";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { measureBrowserLayout, type GeometryComparison } from "@/lib/browser-layout-adapter";
import {
  compareLayoutDifferentialFixture,
  getLayoutDifferentialFixture,
  type BrowserFixtureNode,
  type LayoutDifferentialFixture,
} from "@/lib/layout-differential-corpus";
import type { AlgorithmScenario } from "@/lib/algorithm-pipeline";

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return "none";
  return `${Math.round(value * 10_000) / 10_000}`;
}

function summarizeGeometry(box: { x: number; y: number; width: number; height: number }) {
  return `x ${formatNumber(box.x)}, y ${formatNumber(box.y)}, ${formatNumber(box.width)}×${formatNumber(box.height)}`;
}

function policySummary(fixture: LayoutDifferentialFixture) {
  const tolerance = fixture.policy.tolerance;
  return `${fixture.policy.version}, x ${tolerance.x}px, y ${tolerance.y}px, width ${tolerance.width}px, height ${tolerance.height}px, ${fixture.policy.roundingDecimals} decimal normalization`;
}

function useBrowserGeometryComparison(fixture: LayoutDifferentialFixture, refreshKey: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [comparisons, setComparisons] = useState<GeometryComparison[]>([]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const read = () => {
      const browser = measureBrowserLayout(root);
      setComparisons(compareLayoutDifferentialFixture(fixture, browser));
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(root);
    root
      .querySelectorAll<HTMLElement>("[data-layout-engine-node]")
      .forEach((element) => observer.observe(element));
    window.addEventListener("resize", read);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [fixture, refreshKey]);

  return [ref, comparisons] as const;
}

function BrowserFixtureTree({
  node,
  rootRef,
  isRoot = false,
}: {
  node: BrowserFixtureNode;
  rootRef: React.RefObject<HTMLDivElement | null>;
  isRoot?: boolean;
}) {
  return (
    <div
      ref={isRoot ? rootRef : undefined}
      data-layout-engine-node={node.id}
      style={node.style as unknown as CSSProperties}
    >
      {node.children.map((child) => (
        <BrowserFixtureTree key={child.id} node={child} rootRef={rootRef} />
      ))}
    </div>
  );
}

function BrowserFixtureComparison({
  fixture,
  refreshKey,
}: {
  fixture: LayoutDifferentialFixture;
  refreshKey: string;
}) {
  const [ref, comparisons] = useBrowserGeometryComparison(fixture, refreshKey);
  const measured = comparisons.length > 0;
  const matches = measured && comparisons.every((comparison) => comparison.matches);

  return (
    <article className="grid min-w-0 content-start gap-3" data-differential-fixture={fixture.id}>
      <h3 className="text-sm font-medium">{fixture.title}</h3>
      <p className="text-sm text-muted-foreground">{fixture.summary}</p>
      <p
        className="text-sm"
        data-browser-comparison-status={measured ? (matches ? "match" : "mismatch") : "pending"}
      >
        {measured ? (matches ? "The browser agrees" : "The browser differs") : "Not measured yet"}{" "}
        <code className="font-mono text-xs text-muted-foreground">{policySummary(fixture)}</code>
      </p>

      <div className="overflow-x-auto rounded-md border border-border p-4">
        <div className="w-max [&_[data-layout-engine-node]_[data-layout-engine-node]]:outline [&_[data-layout-engine-node]_[data-layout-engine-node]]:-outline-offset-1 [&_[data-layout-engine-node]_[data-layout-engine-node]]:outline-foreground/40">
          <BrowserFixtureTree node={fixture.browserTree} rootRef={ref} isRoot />
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Box</TableHead>
            <TableHead scope="col">Engine geometry</TableHead>
            <TableHead scope="col">Browser geometry</TableHead>
            <TableHead scope="col">Largest difference</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {measured
            ? comparisons.map((comparison) => (
                <TableRow key={comparison.id} data-match={comparison.matches ? "true" : "false"}>
                  <TableHead scope="row">
                    <code>{comparison.id}</code>
                  </TableHead>
                  <TableCell>
                    {comparison.engine ? summarizeGeometry(comparison.engine) : "missing"}
                  </TableCell>
                  <TableCell>
                    {comparison.browser ? summarizeGeometry(comparison.browser) : "missing"}
                  </TableCell>
                  <TableCell>{formatNumber(comparison.maximumDelta)}px</TableCell>
                </TableRow>
              ))
            : fixture.engineBoxes.map((box) => (
                <TableRow key={box.id}>
                  <TableHead scope="row">
                    <code>{box.id}</code>
                  </TableHead>
                  <TableCell>{summarizeGeometry(box.rect)}</TableCell>
                  <TableCell>pending</TableCell>
                  <TableCell>pending</TableCell>
                </TableRow>
              ))}
        </TableBody>
      </Table>
    </article>
  );
}

export function BrowserEngineComparison({
  scenario,
  innerSize,
  gapSize,
}: {
  scenario: AlgorithmScenario;
  innerSize: number;
  gapSize: number;
}) {
  const options = {
    flexInnerSize: innerSize,
    flexGapSize: gapSize,
    gridInnerSize: innerSize,
    gridGapSize: gapSize,
  };
  const block = getLayoutDifferentialFixture("block-baseline", options);
  const selected = getLayoutDifferentialFixture(
    scenario === "flex" ? "flex-engine" : "grid-engine",
    options,
  );

  return (
    <Panel
      id="browser-engine-comparison-title"
      title="Engine and browser"
      description="The same tree laid out by the engine and by this browser."
    >
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <BrowserFixtureComparison fixture={block} refreshKey="block-baseline" />
        <BrowserFixtureComparison
          fixture={selected}
          refreshKey={`${selected.id}:${innerSize}:${gapSize}:${selected.policy.version}`}
        />
      </div>
    </Panel>
  );
}
