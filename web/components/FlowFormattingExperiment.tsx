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
  Result,
  RuleList,
  SelectField,
  Trace,
  TraceHeading,
  TraceNote,
} from "./lab";
import { PrecisionRange as RangeField } from "./PrecisionRange";
import { CSSProperties, RefObject, useEffect, useRef, useState } from "react";
import { resolveAdjacentPositiveMargins, type VerticalMarginMode } from "@/lib/flow-formatting";

type InlineMode = "inline" | "inline-block";

type InlineFragment = {
  left: number;
  top: number;
  width: number;
  height: number;
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number) {
  return `${round(value)}px`;
}

function useSiblingGap(refreshKey: string): [RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [gap, setGap] = useState<number | null>(null);

  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const read = () => {
      const blocks = stage.querySelectorAll<HTMLElement>("[data-flow-block]");
      const first = blocks[0]?.getBoundingClientRect();
      const second = blocks[1]?.getBoundingClientRect();
      setGap(first && second ? round(second.top - first.bottom) : null);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(stage);
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, gap];
}

function useInlineFragments(
  refreshKey: string,
): [RefObject<HTMLSpanElement | null>, InlineFragment[]] {
  const ref = useRef<HTMLSpanElement>(null);
  const [fragments, setFragments] = useState<InlineFragment[]>([]);

  useEffect(() => {
    const inline = ref.current;
    if (!inline) return;
    const read = () => {
      const origin = inline.parentElement?.getBoundingClientRect();
      if (!origin) return;
      setFragments(
        Array.from(inline.getClientRects())
          .filter((rect) => rect.width > 0 && rect.height > 0)
          .map((rect) => ({
            left: round(rect.left - origin.left),
            top: round(rect.top - origin.top),
            width: round(rect.width),
            height: round(rect.height),
          })),
      );
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [refreshKey]);

  return [ref, fragments];
}

export function FlowFormattingExperiment() {
  const [layoutMode, setLayoutMode] = useState<VerticalMarginMode>("collapse");
  const [marginAfterFirst, setMarginAfterFirst] = useState(36);
  const [marginBeforeSecond, setMarginBeforeSecond] = useState(20);
  const [inlineWidth, setInlineWidth] = useState(320);
  const [inlineMode, setInlineMode] = useState<InlineMode>("inline");
  const marginResolution = resolveAdjacentPositiveMargins({
    mode: layoutMode,
    before: marginAfterFirst,
    after: marginBeforeSecond,
  });
  const [marginStageRef, browserGap] = useSiblingGap(
    `${layoutMode}:${marginAfterFirst}:${marginBeforeSecond}`,
  );
  const [inlineRef, fragments] = useInlineFragments(`${inlineWidth}:${inlineMode}`);
  const gapMatches = browserGap !== null && Math.abs(browserGap - marginResolution.gap) <= 1;
  const marginStageStyle: CSSProperties =
    layoutMode === "collapse" ? { display: "block" } : { display: "flex", flexDirection: "column" };
  const inlineText =
    "one inline box can fragment across several browser line boxes when available inline space becomes narrow";

  return (
    <Experiment id="flow-formatting">
      <Result>
        <Trace>
          <TraceHeading
            title="Block margins"
            code={
              <>
                {marginResolution.rule}({marginAfterFirst}, {marginBeforeSecond})
              </>
            }
          />
          <div ref={marginStageRef} className="flow-margin-stage" style={marginStageStyle}>
            <div
              className="flow-block flow-block-a"
              data-flow-block="A"
              style={{ marginBottom: marginAfterFirst }}
            >
              A
            </div>
            <div
              className="flow-block flow-block-b"
              data-flow-block="B"
              style={{ marginTop: marginBeforeSecond }}
            >
              B
            </div>
          </div>
          <Metrics>
            <Metric label="model gap" value={formatPx(marginResolution.gap)} />
            <Metric
              label="browser gap"
              value={
                browserGap === null ? "none" : `${formatPx(browserGap)}${gapMatches ? " ✓" : ""}`
              }
            />
            <Metric label="A margin-bottom" value={formatPx(marginAfterFirst)} />
            <Metric label="B margin-top" value={formatPx(marginBeforeSecond)} />
          </Metrics>
          <TraceNote>
            Between blocks the larger margin wins. Between flex items both margins count. The model
            covers two positive margins, not negative ones or parent and child.
          </TraceNote>
        </Trace>

        <Trace>
          <TraceHeading title="Inline boxes" code={<>display: {inlineMode}</>} />
          <div className="flow-inline-stage" style={{ width: inlineWidth, maxWidth: "100%" }}>
            prefix{" "}
            <span ref={inlineRef} className="flow-inline-phrase" style={{ display: inlineMode }}>
              {inlineText}
            </span>{" "}
            suffix
          </div>
          <Metrics>
            <Metric label="outer display" value={inlineMode} />
            <Metric label="client rects" value={String(fragments.length)} />
            <Metric label="frame width" value={formatPx(inlineWidth)} />
            <Metric label="authority" value="browser" />
          </Metrics>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>fragment</TableHead>
                <TableHead>x</TableHead>
                <TableHead>y</TableHead>
                <TableHead>width</TableHead>
                <TableHead>height</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fragments.map((fragment, index) => (
                <TableRow key={`${fragment.left}:${fragment.top}:${index}`}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>{formatPx(fragment.left)}</TableCell>
                  <TableCell>{formatPx(fragment.top)}</TableCell>
                  <TableCell>{formatPx(fragment.width)}</TableCell>
                  <TableCell>{formatPx(fragment.height)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <TraceNote>
            One inline element becomes one box per line. <code>{"getClientRects()"}</code> returns
            all of them.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <SelectField
          label="vertical layout"
          value={layoutMode}
          options={["collapse", "separate"]}
          onChange={(value) => setLayoutMode(value as VerticalMarginMode)}
        />
        <RangeField
          label="A margin-bottom"
          value={marginAfterFirst}
          min={0}
          max={64}
          unit="px"
          onChange={setMarginAfterFirst}
        />
        <RangeField
          label="B margin-top"
          value={marginBeforeSecond}
          min={0}
          max={64}
          unit="px"
          onChange={setMarginBeforeSecond}
        />
        <RangeField
          label="inline frame width"
          value={inlineWidth}
          min={200}
          max={520}
          unit="px"
          onChange={setInlineWidth}
        />
        <SelectField
          label="inline display"
          value={inlineMode}
          options={["inline", "inline-block"]}
          onChange={(value) => setInlineMode(value as InlineMode)}
        />
        <RuleList
          rules={[
            `.blocks { display: ${layoutMode === "collapse" ? "block" : "flex; flex-direction: column"}; }`,
            `.A { margin-bottom: ${marginAfterFirst}px; }`,
            `.B { margin-top: ${marginBeforeSecond}px; }`,
            `.phrase { display: ${inlineMode}; }`,
            `.inline-frame { width: ${inlineWidth}px; }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
