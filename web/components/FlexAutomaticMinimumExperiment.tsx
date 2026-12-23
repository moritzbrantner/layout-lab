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
  SelectField,
  Trace,
  TraceHeading,
  TraceNote,
} from "./lab";
import { PrecisionRange as RangeField } from "./PrecisionRange";
import { CSSProperties, RefObject, useEffect, useRef, useState } from "react";
import { resolveFlexMinimumFloor, type FlexMinimumMode } from "@/lib/flex-auto-minimum";
import { resolveFlexLine, type FlexItemInput } from "@/lib/layout-analysis";
import { experiments } from "@/lib/experiments";

type MeasuredBox = {
  label: string;
  width: number;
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

function useMeasuredWidth<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setWidth(round(element.getBoundingClientRect().width));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [refreshKey]);

  return [ref, width];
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
        Array.from(stage.querySelectorAll<HTMLElement>("[data-flex-auto-item]")).map(
          (element, index) => ({
            label: element.dataset.flexAutoItem ?? `item ${index + 1}`,
            width: round(element.getBoundingClientRect().width),
          }),
        ),
      );
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(stage);
    stage
      .querySelectorAll<HTMLElement>("[data-flex-auto-item]")
      .forEach((item) => observer.observe(item));
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, boxes, metrics];
}

export function FlexAutomaticMinimumExperiment() {
  const [frameWidth, setFrameWidth] = useState(400);
  const [gap, setGap] = useState(12);
  const [minimumMode, setMinimumMode] = useState<FlexMinimumMode>("auto");
  const [wrapMode, setWrapMode] = useState("normal");
  const text = "layoutalgorithmvisualizerboundary";
  const contentStyle: CSSProperties = { overflowWrap: wrapMode as CSSProperties["overflowWrap"] };
  const [probeRef, minContent] = useMeasuredWidth<HTMLDivElement>(wrapMode);
  const refreshKey = `${frameWidth}:${gap}:${minimumMode}:${wrapMode}`;
  const [stageRef, boxes, metrics] = useMeasuredStage<HTMLDivElement>(refreshKey);
  const minimum = resolveFlexMinimumFloor({ mode: minimumMode, minContentSize: minContent });
  const items: readonly FlexItemInput[] = [
    { label: "A", basis: 110, grow: 0, shrink: 1, minSize: 0 },
    { label: "B", basis: 280, grow: 0, shrink: 1, minSize: minimum.minimum },
    { label: "C", basis: 90, grow: 0, shrink: 1, minSize: 0 },
  ];
  const resolution = resolveFlexLine({ innerSize: metrics.innerWidth, gapSize: gap, items });
  const flexStyle = (item: FlexItemInput): CSSProperties => ({
    flex: `${item.grow} ${item.shrink} ${item.basis}px`,
    minWidth: item.label === "B" ? (minimumMode === "auto" ? "auto" : 0) : 0,
  });

  return (
    <div className="sizing-depth-shell">
      <Experiment id="flex-auto-minimum">
        <Result>
          <div className="flex-auto-probe-strip">
            <span>browser min-content probe</span>
            <div
              ref={probeRef}
              className="demo-box box-b flex-auto-content flex-auto-probe"
              style={{ ...contentStyle, width: "min-content" }}
            >
              {text}
            </div>
          </div>

          <div
            ref={stageRef}
            className="demo-stage flex-stage depth-flex-stage flex-auto-stage"
            style={{ width: frameWidth, maxWidth: "100%", gap }}
          >
            <div className="demo-box box-a" style={flexStyle(items[0]!)} data-flex-auto-item="A">
              A
            </div>
            <div
              className="demo-box box-b flex-auto-content"
              style={{ ...flexStyle(items[1]!), ...contentStyle }}
              data-flex-auto-item="B"
            >
              {text}
            </div>
            <div className="demo-box box-c" style={flexStyle(items[2]!)} data-flex-auto-item="C">
              C
            </div>
          </div>

          <Trace>
            <TraceHeading
              title="Automatic minimum → flex shrink"
              note="browser supplies min-content; the deterministic solver applies that floor during redistribution"
              code={<>min-width: {minimumMode === "auto" ? "auto" : "0"}</>}
            />
            <Metrics>
              <Metric label="browser min-content" value={formatPx(minimum.measuredMinContent)} />
              <Metric label="B minimum used" value={formatPx(minimum.minimum)} />
              <Metric label="initial free space" value={formatPx(resolution.freeSpace)} />
              <Metric label="final free space" value={formatPx(resolution.finalFreeSpace)} />
            </Metrics>
            <PhaseList aria-label="Automatic minimum phases">
              <PhaseRow>
                <strong>1, measure</strong>
                <span>{formatPx(minimum.measuredMinContent)}</span>
                <span>browser measures B at min-content with the same wrapping rule</span>
              </PhaseRow>
              <PhaseRow>
                <strong>2, choose floor</strong>
                <span>{minimum.source}</span>
                <span>
                  {minimumMode === "auto"
                    ? "non-scroll automatic minimum uses the measured content floor in this scoped case"
                    : "explicit zero removes the intrinsic floor"}
                </span>
              </PhaseRow>
              <PhaseRow>
                <strong>3, shrink</strong>
                <span>
                  {resolution.iterations.length} pass
                  {resolution.iterations.length === 1 ? "" : "es"}
                </span>
                <span>
                  scaled flex-shrink redistributes remaining negative free space after any clamp
                </span>
              </PhaseRow>
            </PhaseList>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>item</TableHead>
                  <TableHead>basis</TableHead>
                  <TableHead>minimum</TableHead>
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
                      <TableCell>
                        {item.label === "B"
                          ? `${minimum.source}, ${formatPx(item.minSize)}`
                          : "0px"}
                      </TableCell>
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
              Scope: one row flex line, definite flex bases, a non-scroll B item, no specified
              main-size suggestion, no aspect-ratio transfer, and no replaced elements. Intrinsic
              text measurement stays browser-owned; the deterministic model starts from that
              measured evidence.
            </TraceNote>
          </Trace>
        </Result>
        <Controls>
          <RangeField
            label="line width"
            value={frameWidth}
            min={300}
            max={680}
            step={10}
            unit="px"
            onChange={setFrameWidth}
          />
          <RangeField label="gap" value={gap} min={0} max={28} unit="px" onChange={setGap} />
          <SelectField
            label="B min-width"
            value={minimumMode}
            options={["auto", "zero"]}
            onChange={(value) => setMinimumMode(value as FlexMinimumMode)}
          />
          <SelectField
            label="overflow-wrap"
            value={wrapMode}
            options={["normal", "anywhere"]}
            onChange={setWrapMode}
          />
          <RuleList
            rules={[
              `width: ${frameWidth}px;`,
              `gap: ${gap}px;`,
              ".A { flex: 0 1 110px; min-width: 0; }",
              `.B { flex: 0 1 280px; min-width: ${minimumMode === "auto" ? "auto" : "0"}; overflow-wrap: ${wrapMode}; }`,
              ".C { flex: 0 1 90px; min-width: 0; }",
            ]}
          />
        </Controls>
      </Experiment>
    </div>
  );
}
