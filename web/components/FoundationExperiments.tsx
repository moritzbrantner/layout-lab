"use client";

import { useUrlFlag, useUrlNumber, useUrlValue } from "@/lib/use-url-value";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import {
  Controls,
  Experiment,
  Metric,
  Metrics,
  Result,
  RuleList,
  SelectField,
  ToggleField,
  Trace,
  TraceHeading,
  TraceNote,
} from "./lab";
import { PrecisionRange as RangeField } from "./PrecisionRange";
import { CSSProperties, RefObject, useEffect, useRef, useState } from "react";
import {
  resolveEqualFractionTracks,
  resolveFitContentSize,
  resolveFlexLine,
  type FlexItemInput,
} from "@/lib/layout-analysis";
import { experiments } from "@/lib/experiments";

type Geometry = {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type ContainerMetrics = {
  innerWidth: number;
  innerHeight: number;
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number) {
  return `${round(value)}px`;
}

function useLayoutMeasurement<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, Geometry[], ContainerMetrics] {
  const ref = useRef<T>(null);
  const [geometry, setGeometry] = useState<Geometry[]>([]);
  const [metrics, setMetrics] = useState<ContainerMetrics>({ innerWidth: 0, innerHeight: 0 });

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const read = () => {
      const containerRect = container.getBoundingClientRect();
      const computed = getComputedStyle(container);
      const horizontalPadding =
        parseFloat(computed.paddingLeft) + parseFloat(computed.paddingRight);
      const verticalPadding = parseFloat(computed.paddingTop) + parseFloat(computed.paddingBottom);
      setMetrics({
        innerWidth: round(Math.max(0, container.clientWidth - horizontalPadding)),
        innerHeight: round(Math.max(0, container.clientHeight - verticalPadding)),
      });

      const next = Array.from(container.querySelectorAll<HTMLElement>("[data-geometry-item]")).map(
        (element, index) => {
          const rect = element.getBoundingClientRect();
          return {
            label: element.dataset.geometryItem ?? `item ${index + 1}`,
            x: round(rect.left - containerRect.left),
            y: round(rect.top - containerRect.top),
            width: round(rect.width),
            height: round(rect.height),
          };
        },
      );
      setGeometry(next);
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(container);
    container
      .querySelectorAll<HTMLElement>("[data-geometry-item]")
      .forEach((item) => observer.observe(item));
    window.addEventListener("resize", read);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, geometry, metrics];
}

function GeometryTable({ geometry }: { geometry: Geometry[] }) {
  return (
    <Trace>
      <TraceHeading title="Measured boxes" note="relative to the container" />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Box</TableHead>
            <TableHead>x</TableHead>
            <TableHead>y</TableHead>
            <TableHead>Width</TableHead>
            <TableHead>Height</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {geometry.map((item) => (
            <TableRow key={item.label}>
              <TableCell>{item.label}</TableCell>
              <TableCell>{item.x}</TableCell>
              <TableCell>{item.y}</TableCell>
              <TableCell>{item.width}</TableCell>
              <TableCell>{item.height}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Trace>
  );
}

function FlexTrace({
  direction,
  gap,
  items,
  metrics,
  geometry,
}: {
  direction: string;
  gap: number;
  items: readonly FlexItemInput[];
  metrics: ContainerMetrics;
  geometry: Geometry[];
}) {
  const isRow = direction.startsWith("row");
  const mainSize = isRow ? metrics.innerWidth : metrics.innerHeight;
  const resolution = resolveFlexLine({ innerSize: mainSize, gapSize: gap, items });

  return (
    <Trace>
      <TraceHeading
        title="Flex sizing trace"
        note="single-line free-space model"
        code={resolution.mode}
      />
      <Metrics>
        <Metric label="inner main size" value={formatPx(resolution.innerSize)} />
        <Metric label="basis total" value={formatPx(resolution.totalBasis)} />
        <Metric label="gaps" value={formatPx(resolution.totalGap)} />
        <Metric label="free space" value={formatPx(resolution.freeSpace)} />
      </Metrics>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>item</TableHead>
            <TableHead>basis</TableHead>
            <TableHead>factor</TableHead>
            <TableHead>delta</TableHead>
            <TableHead>model</TableHead>
            <TableHead>browser</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {resolution.items.map((item) => {
            const measured = geometry.find((candidate) => candidate.label === item.label);
            const measuredSize = measured ? (isRow ? measured.width : measured.height) : null;
            const matches =
              measuredSize !== null && Math.abs(measuredSize - item.targetSize) <= 1.5;
            return (
              <TableRow key={item.label}>
                <TableCell>{item.label}</TableCell>
                <TableCell>{formatPx(item.basis)}</TableCell>
                <TableCell>{round(item.weight)}</TableCell>
                <TableCell>{formatPx(item.delta)}</TableCell>
                <TableCell>{formatPx(item.targetSize)}</TableCell>
                <TableCell>
                  {measuredSize === null
                    ? "none"
                    : `${formatPx(measuredSize)}${matches ? " ✓" : ""}`}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <TraceNote>
        This intentionally models one flex line before min/max freezing and intrinsic clamping.
        Browser geometry remains the source of truth when those constraints become relevant.
      </TraceNote>
    </Trace>
  );
}

export function FlexExperiment() {
  const [direction, setDirection] = useUrlValue("flex", "direction");
  const [justify, setJustify] = useUrlValue("flex", "justify");
  const [align, setAlign] = useUrlValue("flex", "align");
  const [gap, setGap] = useUrlNumber("flex", "gap");
  const [growEnabled, setGrowEnabled] = useUrlFlag("flex", "grow");
  const refreshKey = `${direction}:${justify}:${align}:${gap}:${growEnabled}`;
  const [containerRef, geometry, metrics] = useLayoutMeasurement<HTMLDivElement>(refreshKey);
  const items: readonly FlexItemInput[] = [
    { label: "A", basis: 72, grow: 0, shrink: 1 },
    { label: "B", basis: 120, grow: growEnabled ? 1 : 0, shrink: 1 },
    { label: "C", basis: 96, grow: growEnabled ? 2 : 0, shrink: 1 },
  ];

  const style: CSSProperties = {
    flexDirection: direction as CSSProperties["flexDirection"],
    justifyContent: justify,
    alignItems: align,
    gap,
  };

  const itemStyle = (item: FlexItemInput): CSSProperties => ({
    flex: `${item.grow} ${item.shrink} ${item.basis}px`,
    minWidth: 0,
    minHeight: 0,
  });

  return (
    <Experiment id="flex">
      <Result>
        <div ref={containerRef} className="demo-stage flex-stage" style={style}>
          <div className="demo-box box-a" style={itemStyle(items[0]!)} data-geometry-item="A">
            A <small>72px</small>
          </div>
          <div className="demo-box box-b" style={itemStyle(items[1]!)} data-geometry-item="B">
            B <small>120px</small>
          </div>
          <div className="demo-box box-c" style={itemStyle(items[2]!)} data-geometry-item="C">
            C <small>96px</small>
          </div>
        </div>
        <FlexTrace
          direction={direction}
          gap={gap}
          items={items}
          metrics={metrics}
          geometry={geometry}
        />
        <GeometryTable geometry={geometry} />
      </Result>
      <Controls>
        <SelectField
          label="direction"
          value={direction}
          options={["row", "row-reverse", "column", "column-reverse"]}
          onChange={setDirection}
        />
        <SelectField
          label="justify-content"
          value={justify}
          options={[
            "flex-start",
            "center",
            "flex-end",
            "space-between",
            "space-around",
            "space-evenly",
          ]}
          onChange={setJustify}
        />
        <SelectField
          label="align-items"
          value={align}
          options={["stretch", "flex-start", "center", "flex-end"]}
          onChange={setAlign}
        />
        <RangeField label="gap" value={gap} min={0} max={40} unit="px" onChange={setGap} />
        <ToggleField label="enable B/C flex-grow" checked={growEnabled} onChange={setGrowEnabled} />
        <RuleList
          rules={[
            "display: flex;",
            `flex-direction: ${direction};`,
            `justify-content: ${justify};`,
            `align-items: ${align};`,
            `gap: ${gap}px;`,
            `.B { flex: ${items[1]?.grow} 1 120px; }`,
            `.C { flex: ${items[2]?.grow} 1 96px; }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}

function GridTrace({
  columns,
  gap,
  metrics,
  geometry,
}: {
  columns: number;
  gap: number;
  metrics: ContainerMetrics;
  geometry: Geometry[];
}) {
  const resolution = resolveEqualFractionTracks({
    innerSize: metrics.innerWidth,
    count: columns,
    gapSize: gap,
  });
  const measuredTrack = geometry.find((item) => item.label === "B")?.width;
  const matches =
    measuredTrack !== undefined && Math.abs(measuredTrack - resolution.trackSize) <= 1.5;

  return (
    <Trace>
      <TraceHeading
        title="Grid track trace"
        note="repeat(n, minmax(0, 1fr))"
        code={<>{columns} × 1fr</>}
      />
      <Metrics>
        <Metric label="inner inline size" value={formatPx(resolution.innerSize)} />
        <Metric label="gap total" value={formatPx(resolution.totalGap)} />
        <Metric label="for tracks" value={formatPx(resolution.distributableSize)} />
        <Metric label="each 1fr" value={formatPx(resolution.trackSize)} />
      </Metrics>
      <TraceNote>
        ({round(resolution.innerSize)} − {round(resolution.totalGap)}) ÷ {columns} ={" "}
        <strong>{formatPx(resolution.trackSize)}</strong>
        {measuredTrack === undefined ? null : (
          <>
            , browser B ={" "}
            <strong>
              {formatPx(measuredTrack)}
              {matches ? " ✓" : ""}
            </strong>
          </>
        )}
      </TraceNote>
      <TraceNote>
        `minmax(0, 1fr)` removes intrinsic minimums from this baseline. Content-based tracks, minmax
        constraints, and spanning contributions are the next Grid sizing layer.
      </TraceNote>
    </Trace>
  );
}

export function GridExperiment() {
  const [columns, setColumns] = useUrlNumber("grid", "columns");
  const [gap, setGap] = useUrlNumber("grid", "gap");
  const [dense, setDense] = useUrlFlag("grid", "dense");
  const refreshKey = `${columns}:${gap}:${dense}`;
  const [containerRef, geometry, metrics] = useLayoutMeasurement<HTMLDivElement>(refreshKey);

  return (
    <Experiment id="grid">
      <Result>
        <div
          ref={containerRef}
          className="demo-stage grid-stage"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gap,
            gridAutoFlow: dense ? "row dense" : "row",
          }}
        >
          <div className="demo-box box-a wide-grid-item" data-geometry-item="A">
            A <small>span 2</small>
          </div>
          <div className="demo-box box-b" data-geometry-item="B">
            B
          </div>
          <div className="demo-box box-c" data-geometry-item="C">
            C
          </div>
          <div className="demo-box box-d" data-geometry-item="D">
            D
          </div>
          <div className="demo-box box-e wide-grid-item" data-geometry-item="E">
            E <small>span 2</small>
          </div>
        </div>
        <GridTrace columns={columns} gap={gap} metrics={metrics} geometry={geometry} />
        <GeometryTable geometry={geometry} />
      </Result>
      <Controls>
        <RangeField label="columns" integer value={columns} min={2} max={5} onChange={setColumns} />
        <RangeField label="gap" value={gap} min={0} max={32} unit="px" onChange={setGap} />
        <ToggleField label="dense auto-placement" checked={dense} onChange={setDense} />
        <RuleList
          rules={[
            "display: grid;",
            `grid-template-columns: repeat(${columns}, minmax(0, 1fr));`,
            `grid-auto-flow: ${dense ? "row dense" : "row"};`,
            `gap: ${gap}px;`,
            ".wide { grid-column: span 2; }",
          ]}
        />
      </Controls>
    </Experiment>
  );
}

function IntrinsicTrace({
  geometry,
  metrics,
}: {
  geometry: Geometry[];
  metrics: ContainerMetrics;
}) {
  const minimum = geometry.find((item) => item.label === "min-content")?.width;
  const maximum = geometry.find((item) => item.label === "max-content")?.width;
  const fit = geometry.find((item) => item.label === "fit-content")?.width;
  const model =
    minimum !== undefined && maximum !== undefined
      ? resolveFitContentSize({
          minContent: minimum,
          maxContent: maximum,
          available: metrics.innerWidth,
        })
      : null;
  const matches = fit !== undefined && model !== null && Math.abs(fit - model) <= 1.5;

  return (
    <Trace>
      <TraceHeading
        title="Intrinsic clamp"
        note="fit-content uses intrinsic bounds"
        code="min(max(min, available), max)"
      />
      <Metrics>
        <Metric label="available" value={formatPx(metrics.innerWidth)} />
        <Metric label="min-content" value={minimum === undefined ? "none" : formatPx(minimum)} />
        <Metric label="max-content" value={maximum === undefined ? "none" : formatPx(maximum)} />
        <Metric
          label="fit-content"
          value={fit === undefined ? "none" : `${formatPx(fit)}${matches ? " ✓" : ""}`}
        />
      </Metrics>
      <TraceNote>
        The intrinsic bounds above are measured from the browser itself; the clamp model then
        predicts the fit-content result. Toggle wrapping to see the minimum contribution change.
      </TraceNote>
    </Trace>
  );
}

export function IntrinsicSizingExperiment() {
  const [frameWidth, setFrameWidth] = useUrlNumber("intrinsic-sizing", "width");
  const [wrapMode, setWrapMode] = useUrlValue("intrinsic-sizing", "wrap");
  const refreshKey = `${frameWidth}:${wrapMode}`;
  const [frameRef, geometry, metrics] = useLayoutMeasurement<HTMLDivElement>(refreshKey);
  const text =
    "Layout engines preserve layoutalgorithmvisualizer constraints across available space.";
  const boxStyle: CSSProperties = { overflowWrap: wrapMode as CSSProperties["overflowWrap"] };

  return (
    <Experiment id="intrinsic-sizing">
      <Result>
        <div className="demo-stage intrinsic-stage">
          <div
            ref={frameRef}
            className="intrinsic-frame"
            style={{ width: frameWidth, maxWidth: "100%" }}
          >
            <div className="intrinsic-row">
              <code>min-content</code>
              <div
                className="intrinsic-box box-a"
                style={{ ...boxStyle, width: "min-content" }}
                data-geometry-item="min-content"
              >
                {text}
              </div>
            </div>
            <div className="intrinsic-row">
              <code>max-content</code>
              <div
                className="intrinsic-box box-b"
                style={{ ...boxStyle, width: "max-content" }}
                data-geometry-item="max-content"
              >
                {text}
              </div>
            </div>
            <div className="intrinsic-row">
              <code>fit-content</code>
              <div
                className="intrinsic-box box-c"
                style={{ ...boxStyle, width: "fit-content" }}
                data-geometry-item="fit-content"
              >
                {text}
              </div>
            </div>
          </div>
        </div>
        <IntrinsicTrace geometry={geometry} metrics={metrics} />
        <GeometryTable geometry={geometry} />
      </Result>
      <Controls>
        <RangeField
          label="containing block"
          value={frameWidth}
          min={220}
          max={620}
          step={10}
          unit="px"
          onChange={setFrameWidth}
        />
        <SelectField
          label="overflow-wrap"
          value={wrapMode}
          options={["normal", "anywhere"]}
          onChange={setWrapMode}
        />
        <RuleList
          rules={[
            `.frame { width: ${frameWidth}px; }`,
            `.box { overflow-wrap: ${wrapMode}; }`,
            ".min { width: min-content; }",
            ".max { width: max-content; }",
            ".fit { width: fit-content; }",
          ]}
        />
      </Controls>
    </Experiment>
  );
}

export function PositioningExperiment() {
  const [x, setX] = useUrlNumber("positioning", "x");
  const [y, setY] = useUrlNumber("positioning", "y");
  const [rotate, setRotate] = useUrlNumber("positioning", "rotate");
  const [scale, setScale] = useUrlNumber("positioning", "scale");

  return (
    <Experiment id="positioning">
      <Result>
        <div className="position-stage demo-stage">
          <div className="origin-marker">containing block</div>
          <div
            className="positioned-box"
            style={{ left: x, top: y, transform: `rotate(${rotate}deg) scale(${scale})` }}
          >
            transformed box
          </div>
          <div className="axis axis-x" aria-hidden="true" />
          <div className="axis axis-y" aria-hidden="true" />
        </div>
      </Result>
      <Controls>
        <RangeField label="left" value={x} min={0} max={220} unit="px" onChange={setX} />
        <RangeField label="top" value={y} min={0} max={130} unit="px" onChange={setY} />
        <RangeField
          label="rotate"
          value={rotate}
          min={-45}
          max={45}
          unit="°"
          onChange={setRotate}
        />
        <RangeField
          label="scale"
          value={scale}
          min={0.5}
          max={1.5}
          step={0.05}
          onChange={setScale}
        />
        <RuleList
          rules={[
            ".frame { position: relative; }",
            ".box { position: absolute;",
            `  left: ${x}px; top: ${y}px;`,
            `  transform: rotate(${rotate}deg) scale(${scale});`,
            "}",
          ]}
        />
      </Controls>
    </Experiment>
  );
}

export function ThreeDExperiment() {
  const [perspective, setPerspective] = useUrlNumber("transforms-3d", "perspective");
  const [rotateX, setRotateX] = useUrlNumber("transforms-3d", "rotateX");
  const [rotateY, setRotateY] = useUrlNumber("transforms-3d", "rotateY");
  const [depth, setDepth] = useUrlNumber("transforms-3d", "depth");

  return (
    <Experiment id="transforms-3d">
      <Result>
        <div className="scene-3d demo-stage" style={{ perspective }}>
          <div
            className="stack-3d"
            style={{ transform: `rotateX(${rotateX}deg) rotateY(${rotateY}deg)` }}
          >
            <div className="plane-3d plane-back" style={{ transform: `translateZ(-${depth}px)` }}>
              <span>back</span>
              <code>-{depth}px</code>
            </div>
            <div className="plane-3d plane-middle">
              <span>origin plane</span>
              <code>0px</code>
            </div>
            <div className="plane-3d plane-front" style={{ transform: `translateZ(${depth}px)` }}>
              <span>front</span>
              <code>+{depth}px</code>
            </div>
          </div>
        </div>
      </Result>
      <Controls>
        <RangeField
          label="perspective"
          value={perspective}
          min={300}
          max={1400}
          step={20}
          unit="px"
          onChange={setPerspective}
        />
        <RangeField
          label="rotateX"
          value={rotateX}
          min={-60}
          max={60}
          unit="°"
          onChange={setRotateX}
        />
        <RangeField
          label="rotateY"
          value={rotateY}
          min={-60}
          max={60}
          unit="°"
          onChange={setRotateY}
        />
        <RangeField
          label="Z separation"
          value={depth}
          min={20}
          max={140}
          unit="px"
          onChange={setDepth}
        />
        <RuleList
          rules={[
            `.scene { perspective: ${perspective}px; }`,
            ".stack { transform-style: preserve-3d;",
            `  transform: rotateX(${rotateX}deg) rotateY(${rotateY}deg);`,
            "}",
            `.front { transform: translateZ(${depth}px); }`,
            `.back { transform: translateZ(-${depth}px); }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
