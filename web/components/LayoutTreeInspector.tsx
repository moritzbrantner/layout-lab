import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Metric, Metrics, Panel, Result } from "./lab";
import { LayoutCanvasRenderer } from "@/components/LayoutCanvasRenderer";
import { buildFlexEngineTree, buildGridEngineTree } from "@/lib/layout-engine-fixtures";
import {
  layoutBlockTree,
  layoutFlexTree,
  layoutGridTree,
  type BlockLayoutResult,
  type FlexLayoutResult,
  type GridLayoutResult,
} from "@/lib/layout-engine";
import {
  adaptFlexTree,
  adaptGridTree,
  buildBlockLayoutTree,
  buildFlexLayoutTree,
  buildGridLayoutTree,
  flattenLayoutTree,
} from "@/lib/layout-tree";
import type { AlgorithmScenario } from "@/lib/algorithm-pipeline";

function formatNumber(value: number) {
  return Math.round(value * 100) / 100;
}

function formatPx(value: number) {
  return `${formatNumber(value)}px`;
}

function EngineGeometryTable({
  boxes,
}: {
  boxes: readonly {
    id: string;
    label: string;
    rect: { x: number; y: number; width: number; height: number };
  }[];
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Box</TableHead>
          <TableHead scope="col">X</TableHead>
          <TableHead scope="col">Y</TableHead>
          <TableHead scope="col">Width</TableHead>
          <TableHead scope="col">Height</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {boxes.map((box) => (
          <TableRow key={box.id}>
            <TableHead scope="row">
              {box.label}{" "}
              <code className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                {box.id}
              </code>
            </TableHead>
            <TableCell>{formatPx(box.rect.x)}</TableCell>
            <TableCell>{formatPx(box.rect.y)}</TableCell>
            <TableCell>{formatPx(box.rect.width)}</TableCell>
            <TableCell>{formatPx(box.rect.height)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BlockLayoutBaseline({ result }: { result: BlockLayoutResult }) {
  return (
    <Panel
      id="block-engine-title"
      title="Block layout"
      description="Widths, vertical flow, derived heights and collapsed margins between siblings, computed without the DOM."
    >
      <Metrics>
        <Metric label="visited tree nodes" value={result.visitedNodes} />
        <Metric
          label="derived root geometry"
          value={
            <>
              {formatPx(result.root.rect.width)} × {formatPx(result.root.rect.height)}
            </>
          }
        />
        <Metric label="adjacent margin collapses" value={result.marginCollapses.length} />
      </Metrics>

      <EngineGeometryTable boxes={result.boxes} />

      <Metrics className="sm:grid-cols-1" aria-label="Block margin collapse evidence">
        {result.marginCollapses.map((collapse) => (
          <Metric
            key={`${collapse.beforeId}-${collapse.afterId}`}
            label={
              <>
                {collapse.beforeId} → {collapse.afterId}
              </>
            }
            value={
              <>
                {formatPx(collapse.beforeMargin)} vs {formatPx(collapse.afterMargin)} →{" "}
                {formatPx(collapse.resolvedGap)} collapsed gap
              </>
            }
          />
        ))}
      </Metrics>
    </Panel>
  );
}

function FlexLayoutBaseline({ result }: { result: FlexLayoutResult }) {
  return (
    <Panel
      id="flex-engine-title"
      title="Flexbox"
      description="One row of blocks. The resolver freezes items at their limits and shares the rest again."
    >
      <Metrics>
        <Metric label="resolution passes" value={result.resolution.iterations.length} />
        <Metric label="frozen items" value={result.resolution.frozenCount} />
        <Metric
          label="root geometry"
          value={
            <>
              {formatPx(result.root.rect.width)} × {formatPx(result.root.rect.height)}
            </>
          }
        />
      </Metrics>

      <EngineGeometryTable boxes={result.boxes} />

      <Metrics className="sm:grid-cols-1" aria-label="Flex resolution evidence">
        {result.resolution.iterations.map((iteration) => (
          <Metric
            key={iteration.iteration}
            label={<>pass {iteration.iteration}</>}
            value={
              <>
                {formatPx(iteration.freeSpace)} free,{" "}
                {iteration.newlyFrozen.length > 0
                  ? `freeze ${iteration.newlyFrozen.join(", ")}`
                  : "accept remaining targets"}
              </>
            }
          />
        ))}
      </Metrics>
    </Panel>
  );
}

function GridLayoutBaseline({ result }: { result: GridLayoutResult }) {
  const frozenTracks = result.resolution.tracks
    .filter((track) => track.frozen)
    .map((track) => track.label);

  return (
    <Panel
      id="grid-engine-title"
      title="Grid"
      description="One row with explicit placement. Spanning items first grow the tracks, then the free space is shared."
    >
      <Metrics>
        <Metric label="resolved 1fr" value={formatPx(result.resolution.flexFraction)} />
        <Metric
          label="minimum-frozen tracks"
          value={frozenTracks.length > 0 ? frozenTracks.join(", ") : "none"}
        />
        <Metric
          label="root geometry"
          value={
            <>
              {formatPx(result.root.rect.width)} × {formatPx(result.root.rect.height)}
            </>
          }
        />
      </Metrics>

      <EngineGeometryTable boxes={result.boxes} />

      <Metrics className="sm:grid-cols-1" aria-label="Grid resolution evidence">
        {result.resolution.contributionSteps.map((step) => (
          <Metric
            key={step.label}
            label={<>{step.label}</>}
            value={
              <>
                span {step.span}, grow bases by {formatPx(step.deficit)}
              </>
            }
          />
        ))}
        {result.resolution.tracks.map((track, index) => (
          <Metric
            key={track.label}
            label={<>track {track.label}</>}
            value={
              <>
                x {formatPx(result.trackStarts[index]!)}, width {formatPx(track.targetSize)}
                {track.frozen ? ", frozen at minimum" : ""}
              </>
            }
          />
        ))}
      </Metrics>
    </Panel>
  );
}

export function LayoutTreeInspector({
  scenario,
  innerSize,
  gapSize,
}: {
  scenario: AlgorithmScenario;
  innerSize: number;
  gapSize: number;
}) {
  const tree =
    scenario === "flex"
      ? buildFlexLayoutTree(innerSize, gapSize)
      : buildGridLayoutTree(innerSize, gapSize);
  const snapshots = flattenLayoutTree(tree);
  const adapterSummary =
    scenario === "flex"
      ? (() => {
          const adapter = adaptFlexTree(tree);
          return `${adapter.items.length} flex items, ${adapter.innerSize}px main size, ${adapter.gapSize}px gap`;
        })()
      : (() => {
          const adapter = adaptGridTree(tree);
          return `${adapter.tracks.length} grid tracks, ${adapter.contributions.length} spanning contribution, ${adapter.innerSize}px inline size`;
        })();
  const scenarioResult =
    scenario === "flex"
      ? layoutFlexTree(buildFlexEngineTree(innerSize, gapSize))
      : layoutGridTree(buildGridEngineTree(innerSize, gapSize));

  return (
    <Result>
      <LayoutCanvasRenderer
        root={scenarioResult.root}
        title={scenario === "flex" ? "Flex engine geometry" : "Grid engine geometry"}
      />
      <section aria-labelledby="layout-tree-title" className="grid gap-2">
        <h2 id="layout-tree-title" className="text-sm font-medium">
          Typed layout tree
        </h2>
        <ol
          aria-label={`${scenario} typed layout tree`}
          className="grid divide-y divide-border border-y border-border text-sm"
        >
          {snapshots.map((node) => (
            <li
              key={node.id}
              className="flex flex-wrap gap-x-4 py-1.5"
              style={{ paddingInlineStart: `${node.depth * 22}px` }}
            >
              <span>{node.label}</span>
              <code className="font-mono text-xs leading-5 text-muted-foreground">{node.id}</code>
              <span className="ml-auto text-muted-foreground">
                {node.display}, {node.childCount} {node.childCount === 1 ? "child" : "children"}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">{adapterSummary}</p>
      </section>
    </Result>
  );
}

export function EngineBaselines({
  scenario,
  innerSize,
  gapSize,
}: {
  scenario: AlgorithmScenario;
  innerSize: number;
  gapSize: number;
}) {
  return (
    <>
      <BlockLayoutBaseline result={layoutBlockTree(buildBlockLayoutTree())} />
      {scenario === "flex" ? (
        <FlexLayoutBaseline result={layoutFlexTree(buildFlexEngineTree(innerSize, gapSize))} />
      ) : (
        <GridLayoutBaseline result={layoutGridTree(buildGridEngineTree(innerSize, gapSize))} />
      )}
    </>
  );
}
