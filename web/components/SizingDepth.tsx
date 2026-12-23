"use client";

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
  PhaseList,
  PhaseRow,
  Result,
  RuleList,
  ToggleField,
  Trace,
  TraceHeading,
  TraceNote,
} from "./lab";
import { PrecisionRange as RangeField } from "./PrecisionRange";
import { CSSProperties, RefObject, useEffect, useRef, useState } from "react";
import {
  resolveFlexLine,
  resolveMinMaxFractionTracks,
  type FlexItemInput,
  type GridTrackInput,
} from "@/lib/layout-analysis";
import { experiments } from "@/lib/experiments";

type MeasuredBox = {
  label: string;
  width: number;
  height: number;
};

type StageMetrics = {
  innerWidth: number;
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number) {
  return `${round(value)}px`;
}

function useMeasuredStage<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, MeasuredBox[], StageMetrics] {
  const ref = useRef<T>(null);
  const [boxes, setBoxes] = useState<MeasuredBox[]>([]);
  const [metrics, setMetrics] = useState<StageMetrics>({ innerWidth: 0 });

  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;

    const read = () => {
      const computed = getComputedStyle(stage);
      const horizontalPadding =
        parseFloat(computed.paddingLeft) + parseFloat(computed.paddingRight);
      setMetrics({ innerWidth: round(Math.max(0, stage.clientWidth - horizontalPadding)) });
      setBoxes(
        Array.from(stage.querySelectorAll<HTMLElement>("[data-depth-item]")).map(
          (element, index) => {
            const rect = element.getBoundingClientRect();
            return {
              label: element.dataset.depthItem ?? `item ${index + 1}`,
              width: round(rect.width),
              height: round(rect.height),
            };
          },
        ),
      );
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(stage);
    stage
      .querySelectorAll<HTMLElement>("[data-depth-item]")
      .forEach((item) => observer.observe(item));
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, boxes, metrics];
}

function bounds(item: FlexItemInput) {
  const min = item.minSize ?? 0;
  const max = item.maxSize ?? Number.POSITIVE_INFINITY;
  return `${formatPx(min)}…${Number.isFinite(max) ? formatPx(max) : "∞"}`;
}

export function FlexFreezingExperiment() {
  const [frameWidth, setFrameWidth] = useState(620);
  const [gap, setGap] = useState(16);
  const [constraints, setConstraints] = useState(true);
  const refreshKey = `${frameWidth}:${gap}:${constraints}`;
  const [stageRef, boxes, metrics] = useMeasuredStage<HTMLDivElement>(refreshKey);
  const items: readonly FlexItemInput[] = [
    { label: "A", basis: 110, grow: 1, shrink: 1, minSize: constraints ? 70 : 0 },
    { label: "B", basis: 120, grow: 1, shrink: 1, maxSize: constraints ? 150 : undefined },
    { label: "C", basis: 100, grow: 2, shrink: 1, minSize: constraints ? 120 : 0 },
  ];
  const resolution = resolveFlexLine({ innerSize: metrics.innerWidth, gapSize: gap, items });

  const itemStyle = (item: FlexItemInput): CSSProperties => ({
    flex: `${item.grow} ${item.shrink} ${item.basis}px`,
    minWidth: item.minSize ?? 0,
    maxWidth: item.maxSize,
  });

  return (
    <Experiment id="flex-freezing">
      <Result>
        <div
          ref={stageRef}
          className="demo-stage flex-stage depth-flex-stage"
          style={{ width: frameWidth, maxWidth: "100%", gap }}
        >
          <div className="demo-box box-a" style={itemStyle(items[0]!)} data-depth-item="A">
            A <small>110px</small>
          </div>
          <div className="demo-box box-b" style={itemStyle(items[1]!)} data-depth-item="B">
            B <small>{constraints ? "max 150" : "open"}</small>
          </div>
          <div className="demo-box box-c" style={itemStyle(items[2]!)} data-depth-item="C">
            C <small>{constraints ? "min 120" : "open"}</small>
          </div>
        </div>

        <Trace>
          <TraceHeading
            title="Freeze / redistribute trace"
            note="definite bases + explicit min/max bounds"
            code={
              <>
                {resolution.mode}, {resolution.iterations.length} pass
                {resolution.iterations.length === 1 ? "" : "es"}
              </>
            }
          />
          <Metrics>
            <Metric label="initial free space" value={formatPx(resolution.freeSpace)} />
            <Metric label="final free space" value={formatPx(resolution.finalFreeSpace)} />
            <Metric label="frozen items" value={String(resolution.frozenCount)} />
            <Metric label="inner line" value={formatPx(resolution.innerSize)} />
          </Metrics>
          {resolution.iterations.length > 0 ? (
            <PhaseList aria-label="Flex resolution passes">
              {resolution.iterations.map((iteration) => (
                <PhaseRow key={iteration.iteration}>
                  <strong>pass {iteration.iteration}</strong>
                  <span>free {formatPx(iteration.freeSpace)}</span>
                  <span>
                    {iteration.newlyFrozen.length
                      ? `freeze ${iteration.newlyFrozen.join(", ")}`
                      : "settle remaining items"}
                  </span>
                </PhaseRow>
              ))}
            </PhaseList>
          ) : null}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>item</TableHead>
                <TableHead>basis</TableHead>
                <TableHead>bounds</TableHead>
                <TableHead>delta</TableHead>
                <TableHead>model</TableHead>
                <TableHead>state</TableHead>
                <TableHead>browser</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resolution.items.map((item) => {
                const measured = boxes.find((box) => box.label === item.label)?.width;
                const matches =
                  measured !== undefined && Math.abs(measured - item.targetSize) <= 1.5;
                return (
                  <TableRow key={item.label}>
                    <TableCell>{item.label}</TableCell>
                    <TableCell>{formatPx(item.basis)}</TableCell>
                    <TableCell>{bounds(item)}</TableCell>
                    <TableCell>{formatPx(item.delta)}</TableCell>
                    <TableCell>{formatPx(item.targetSize)}</TableCell>
                    <TableCell>{item.clamp ? `freeze ${item.clamp}` : "flex"}</TableCell>
                    <TableCell>
                      {measured === undefined
                        ? "none"
                        : `${formatPx(measured)}${matches ? " ✓" : ""}`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <TraceNote>
            This is a deliberately bounded subset of Flexbox: one line, definite flex bases, and
            explicit numeric min/max constraints. It now models repeated freezing and
            redistribution, while `auto` minimums and intrinsic flex bases remain browser-owned
            evidence.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <RangeField
          label="line width"
          value={frameWidth}
          min={340}
          max={720}
          step={10}
          unit="px"
          onChange={setFrameWidth}
        />
        <RangeField label="gap" value={gap} min={0} max={32} unit="px" onChange={setGap} />
        <ToggleField
          label="apply explicit min/max constraints"
          checked={constraints}
          onChange={setConstraints}
        />
        <RuleList
          rules={[
            `width: ${frameWidth}px;`,
            `gap: ${gap}px;`,
            ".A { flex: 1 1 110px; min-width: 70px; }",
            ".B { flex: 1 1 120px; max-width: 150px; }",
            ".C { flex: 2 1 100px; min-width: 120px; }",
          ]}
        />
      </Controls>
    </Experiment>
  );
}

export function GridTrackSizingExperiment() {
  const [frameWidth, setFrameWidth] = useState(460);
  const [gap, setGap] = useState(14);
  const [spanMinimum, setSpanMinimum] = useState(300);
  const [spanEnabled, setSpanEnabled] = useState(true);
  const refreshKey = `${frameWidth}:${gap}:${spanMinimum}:${spanEnabled}`;
  const [stageRef, boxes, metrics] = useMeasuredStage<HTMLDivElement>(refreshKey);
  const tracks: readonly GridTrackInput[] = [
    { label: "1", minSize: 80, fr: 1 },
    { label: "2", minSize: 120, fr: 1 },
    { label: "3", minSize: 80, fr: 1 },
  ];
  const contributions = spanEnabled
    ? ([{ label: "span 1–2", start: 0, span: 2, minSize: spanMinimum }] as const)
    : [];
  const resolution = resolveMinMaxFractionTracks({
    innerSize: metrics.innerWidth,
    gapSize: gap,
    tracks,
    contributions,
  });
  const columns = "minmax(80px, 1fr) minmax(120px, 1fr) minmax(80px, 1fr)";
  const spanStep = resolution.contributionSteps[0];

  return (
    <Experiment id="grid-track-sizing">
      <Result>
        <div
          ref={stageRef}
          className="demo-stage depth-grid-stage"
          style={{ width: frameWidth, maxWidth: "100%", gap, gridTemplateColumns: columns }}
        >
          <div className="demo-box box-a" style={{ gridColumn: 1, gridRow: 1 }} data-depth-item="1">
            1 <small>min 80</small>
          </div>
          <div className="demo-box box-b" style={{ gridColumn: 2, gridRow: 1 }} data-depth-item="2">
            2 <small>min 120</small>
          </div>
          <div className="demo-box box-c" style={{ gridColumn: 3, gridRow: 1 }} data-depth-item="3">
            3 <small>min 80</small>
          </div>
          <div
            className="span-contribution"
            style={{
              gridColumn: "1 / span 2",
              gridRow: 2,
              minWidth: spanEnabled ? spanMinimum : 0,
            }}
            data-depth-item="span"
          >
            spanning item, min {spanEnabled ? spanMinimum : 0}px
          </div>
        </div>

        <Trace>
          <TraceHeading
            title="Grid track phases"
            note="minimum bases → span contribution → flex fraction"
            code="minmax(min, 1fr)"
          />
          <Metrics>
            <Metric label="for tracks" value={formatPx(resolution.availableForTracks)} />
            <Metric label="base total" value={formatPx(resolution.baseTotal)} />
            <Metric label="flex fraction" value={formatPx(resolution.flexFraction)} />
            <Metric label="overflow" value={formatPx(resolution.overflow)} />
          </Metrics>
          <PhaseList aria-label="Grid sizing phases">
            <PhaseRow>
              <strong>1, initialize</strong>
              <span>80 / 120 / 80px</span>
              <span>track minimums become base sizes</span>
            </PhaseRow>
            <PhaseRow>
              <strong>2, spanning item</strong>
              <span>{spanStep ? `+${formatPx(spanStep.deficit)}` : "no contribution"}</span>
              <span>
                {spanStep ? `bases ${spanStep.after.map(formatPx).join(" / ")}` : "bases unchanged"}
              </span>
            </PhaseRow>
            <PhaseRow>
              <strong>3, resolve 1fr</strong>
              <span>{formatPx(resolution.flexFraction)}</span>
              <span>tracks above the candidate fraction freeze at their base</span>
            </PhaseRow>
          </PhaseList>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>track</TableHead>
                <TableHead>minimum</TableHead>
                <TableHead>base</TableHead>
                <TableHead>model</TableHead>
                <TableHead>state</TableHead>
                <TableHead>browser</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resolution.tracks.map((track) => {
                const measured = boxes.find((box) => box.label === track.label)?.width;
                const delta = measured === undefined ? null : measured - track.targetSize;
                const matches = delta !== null && Math.abs(delta) <= 1.5;
                return (
                  <TableRow key={track.label}>
                    <TableCell>{track.label}</TableCell>
                    <TableCell>{formatPx(track.minSize)}</TableCell>
                    <TableCell>{formatPx(track.baseSize)}</TableCell>
                    <TableCell>{formatPx(track.targetSize)}</TableCell>
                    <TableCell>{track.frozen ? "base frozen" : "flex"}</TableCell>
                    <TableCell>
                      {measured === undefined
                        ? "none"
                        : `${formatPx(measured)}${matches ? " ✓" : `, Δ ${formatPx(delta!)}`}`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <TraceNote>
            The spanning minimum is an explicit teaching input, not a claim to reproduce every
            intrinsic Grid contribution rule. The model captures the ordering that matters:
            establish bases, grow them for a span, then find an `fr` size while freezing tracks
            whose bases are already larger.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <RangeField
          label="grid width"
          value={frameWidth}
          min={340}
          max={720}
          step={10}
          unit="px"
          onChange={setFrameWidth}
        />
        <RangeField label="gap" value={gap} min={0} max={30} unit="px" onChange={setGap} />
        <RangeField
          label="span minimum"
          value={spanMinimum}
          min={180}
          max={440}
          step={10}
          unit="px"
          onChange={setSpanMinimum}
        />
        <ToggleField
          label="apply spanning minimum"
          checked={spanEnabled}
          onChange={setSpanEnabled}
        />
        <RuleList
          rules={[
            `width: ${frameWidth}px;`,
            `grid-template-columns: ${columns};`,
            `gap: ${gap}px;`,
            `.span { grid-column: 1 / span 2; min-width: ${spanEnabled ? spanMinimum : 0}px; }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
