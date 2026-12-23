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
import { resolveAutoRepeat, type AutoRepeatMode } from "@/lib/grid-auto-repeat";
import { resolveMinMaxFractionTracks } from "@/lib/layout-analysis";
import { experiments } from "@/lib/experiments";

type GridMeasurement = {
  innerWidth: number;
  template: string;
  trackSizes: number[];
  boxes: { label: string; width: number }[];
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number) {
  return `${round(value)}px`;
}

function parseTrackSizes(template: string) {
  const values: number[] = [];
  for (const match of template.matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) values.push(value);
  }
  return values;
}

function useGridMeasurement<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, GridMeasurement] {
  const ref = useRef<T>(null);
  const [measurement, setMeasurement] = useState<GridMeasurement>({
    innerWidth: 0,
    template: "",
    trackSizes: [],
    boxes: [],
  });

  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;

    const read = () => {
      const computed = getComputedStyle(grid);
      const horizontalPadding =
        parseFloat(computed.paddingLeft) + parseFloat(computed.paddingRight);
      const template = computed.gridTemplateColumns;
      setMeasurement({
        innerWidth: round(Math.max(0, grid.clientWidth - horizontalPadding)),
        template,
        trackSizes: parseTrackSizes(template),
        boxes: Array.from(grid.querySelectorAll<HTMLElement>("[data-grid-depth]")).map(
          (element, index) => ({
            label: element.dataset.gridDepth ?? `item ${index + 1}`,
            width: round(element.getBoundingClientRect().width),
          }),
        ),
      });
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(grid);
    grid
      .querySelectorAll<HTMLElement>("[data-grid-depth]")
      .forEach((item) => observer.observe(item));
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, measurement];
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

export function GridIntrinsicExperiment() {
  const [frameWidth, setFrameWidth] = useState(480);
  const [gap, setGap] = useState(16);
  const [wrapMode, setWrapMode] = useState("normal");
  const text = "layoutalgorithmvisualizer preserves intrinsic constraints";
  const contentStyle: CSSProperties = { overflowWrap: wrapMode as CSSProperties["overflowWrap"] };
  const [probeRef, minContent] = useMeasuredWidth<HTMLDivElement>(wrapMode);
  const [gridRef, measurement] = useGridMeasurement<HTMLDivElement>(
    `${frameWidth}:${gap}:${wrapMode}`,
  );
  const resolution = resolveMinMaxFractionTracks({
    innerSize: measurement.innerWidth,
    gapSize: gap,
    tracks: [
      { label: "1", minSize: minContent, fr: 1 },
      { label: "2", minSize: 80, fr: 1 },
    ],
  });
  const template = "minmax(min-content, 1fr) minmax(80px, 1fr)";

  return (
    <Experiment id="grid-intrinsic">
      <Result>
        <div className="intrinsic-probe-strip">
          <span>browser min-content probe</span>
          <div
            ref={probeRef}
            className="intrinsic-grid-content probe"
            style={{ ...contentStyle, width: "min-content" }}
          >
            {text}
          </div>
        </div>
        <div
          ref={gridRef}
          className="demo-stage intrinsic-grid-stage"
          style={{ width: frameWidth, maxWidth: "100%", gap, gridTemplateColumns: template }}
        >
          <div className="intrinsic-grid-content box-a" style={contentStyle} data-grid-depth="1">
            {text}
          </div>
          <div className="intrinsic-grid-content box-b" data-grid-depth="2">
            flexible peer track
          </div>
        </div>
        <Trace>
          <TraceHeading
            title="Intrinsic contribution → flexible tracks"
            note="browser supplies min-content; deterministic model resolves the next phase"
            code="min-content → 1fr"
          />
          <Metrics>
            <Metric label="browser min-content" value={formatPx(minContent)} />
            <Metric label="track space" value={formatPx(resolution.availableForTracks)} />
            <Metric label="flex fraction" value={formatPx(resolution.flexFraction)} />
            <Metric label="overflow" value={formatPx(resolution.overflow)} />
          </Metrics>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>track</TableHead>
                <TableHead>minimum source</TableHead>
                <TableHead>base</TableHead>
                <TableHead>model</TableHead>
                <TableHead>browser</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resolution.tracks.map((track) => {
                const measured = measurement.boxes.find((box) => box.label === track.label)?.width;
                const matches =
                  measured !== undefined && Math.abs(measured - track.targetSize) <= 1.5;
                return (
                  <TableRow key={track.label}>
                    <TableCell>{track.label}</TableCell>
                    <TableCell>{track.label === "1" ? "measured min-content" : "80px"}</TableCell>
                    <TableCell>{formatPx(track.baseSize)}</TableCell>
                    <TableCell>{formatPx(track.targetSize)}</TableCell>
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
            Text measurement stays with the browser. The deterministic layer begins only after that
            intrinsic contribution is known, which keeps ownership honest while still making the
            track-sizing consequence visible.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <RangeField
          label="grid width"
          value={frameWidth}
          min={280}
          max={700}
          step={10}
          unit="px"
          onChange={setFrameWidth}
        />
        <RangeField label="gap" value={gap} min={0} max={32} unit="px" onChange={setGap} />
        <SelectField
          label="overflow-wrap"
          value={wrapMode}
          options={["normal", "anywhere"]}
          onChange={setWrapMode}
        />
        <RuleList
          rules={[
            `width: ${frameWidth}px;`,
            `grid-template-columns: ${template};`,
            `gap: ${gap}px;`,
            `.content { overflow-wrap: ${wrapMode}; }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}

export function GridAutoRepeatExperiment() {
  const [frameWidth, setFrameWidth] = useState(620);
  const [gap, setGap] = useState(14);
  const [minimum, setMinimum] = useState(140);
  const [itemCount, setItemCount] = useState(3);
  const [mode, setMode] = useState<AutoRepeatMode>("auto-fit");
  const refreshKey = `${frameWidth}:${gap}:${minimum}:${itemCount}:${mode}`;
  const [gridRef, measurement] = useGridMeasurement<HTMLDivElement>(refreshKey);
  const resolution = resolveAutoRepeat({
    innerSize: measurement.innerWidth,
    gapSize: gap,
    minTrackSize: minimum,
    itemCount,
    mode,
  });
  const template = `repeat(${mode}, minmax(${minimum}px, 1fr))`;
  const visibleBrowserTracks = measurement.trackSizes.filter((size) => size > 0.5);
  const collapsedBrowserTracks = measurement.trackSizes.filter((size) => size <= 0.5).length;
  const labels = ["A", "B", "C", "D", "E", "F", "G", "H"];

  return (
    <Experiment id="grid-auto-repeat">
      <Result>
        <div
          ref={gridRef}
          className="demo-stage auto-repeat-stage"
          style={{ width: frameWidth, maxWidth: "100%", gap, gridTemplateColumns: template }}
        >
          {Array.from({ length: itemCount }, (_, index) => (
            <div
              className={`demo-box box-${["a", "b", "c", "d", "e"][index % 5]}`}
              data-grid-depth={labels[index]}
              key={index}
            >
              {labels[index]}
            </div>
          ))}
        </div>
        <Trace>
          <TraceHeading
            title="Auto-repeat capacity trace"
            note="how many minimum tracks fit, then what happens to empty tracks"
            code={mode}
          />
          <Metrics>
            <Metric label="explicit capacity" value={String(resolution.explicitTrackCount)} />
            <Metric label="occupied" value={String(resolution.occupiedTrackCount)} />
            <Metric
              label={mode === "auto-fit" ? "collapsed" : "empty"}
              value={String(
                mode === "auto-fit" ? resolution.collapsedTrackCount : resolution.emptyTrackCount,
              )}
            />
            <Metric label="model track size" value={formatPx(resolution.trackSize)} />
          </Metrics>
          <PhaseList>
            <PhaseRow>
              <strong>capacity</strong>
              <span>floor((width + gap) / (min + gap))</span>
              <span>
                {resolution.explicitTrackCount} explicit track
                {resolution.explicitTrackCount === 1 ? "" : "s"}
              </span>
            </PhaseRow>
            <PhaseRow>
              <strong>empty tracks</strong>
              <span>{mode}</span>
              <span>
                {mode === "auto-fit"
                  ? "collapse before free-space distribution"
                  : "remain in the explicit grid and keep their share"}
              </span>
            </PhaseRow>
          </PhaseList>
          <TraceNote>
            browser template: <strong>{measurement.template || "none"}</strong>
          </TraceNote>
          <TraceNote>
            Browser observation: {measurement.trackSizes.length || 0} explicit computed track
            entries, {visibleBrowserTracks.length} non-zero, {collapsedBrowserTracks} collapsed. The
            deterministic model intentionally stops at the auto-repeat sizing arithmetic and leaves
            placement edge cases to the browser.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <RangeField
          label="grid width"
          value={frameWidth}
          min={280}
          max={760}
          step={10}
          unit="px"
          onChange={setFrameWidth}
        />
        <RangeField
          label="minimum track"
          value={minimum}
          min={90}
          max={210}
          step={10}
          unit="px"
          onChange={setMinimum}
        />
        <RangeField label="gap" value={gap} min={0} max={30} unit="px" onChange={setGap} />
        <RangeField label="items" value={itemCount} min={0} max={8} onChange={setItemCount} />
        <SelectField
          label="repeat mode"
          value={mode}
          options={["auto-fit", "auto-fill"]}
          onChange={(value) => setMode(value as AutoRepeatMode)}
        />
        <RuleList
          rules={[
            `width: ${frameWidth}px;`,
            `grid-template-columns: ${template};`,
            `gap: ${gap}px;`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
