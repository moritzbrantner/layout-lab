"use client";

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
import {
  matchesMinInlineSize,
  resolveIntrinsicInlineContribution,
  type InlineContainmentMode,
} from "@/lib/container-queries-containment";
import { experiments } from "@/lib/experiments";

const QUERY_THRESHOLD = 320;
const CONTENT_INLINE_SIZE = 360;

type QueryMeasurement = {
  inlineSize: number;
  queryActive: boolean;
  gridTemplateColumns: string;
};

type ContainmentMeasurement = {
  wrapperInlineSize: number;
  contentInlineSize: number;
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number | null) {
  return value === null ? "none" : `${round(value)}px`;
}

function useQueryMeasurement(
  refreshKey: string,
): [RefObject<HTMLDivElement | null>, QueryMeasurement | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [measurement, setMeasurement] = useState<QueryMeasurement | null>(null);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const card = container.querySelector<HTMLElement>("[data-query-card]");
    if (!card) return;

    const read = () => {
      const rect = container.getBoundingClientRect();
      const style = getComputedStyle(card);
      setMeasurement({
        inlineSize: round(rect.width),
        queryActive: style.getPropertyValue("--query-active").trim() === "1",
        gridTemplateColumns: style.gridTemplateColumns,
      });
    };

    read();
    const observer = new ResizeObserver(read);
    observer.observe(container);
    observer.observe(card);
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, measurement];
}

function useContainmentMeasurement(
  refreshKey: string,
): [RefObject<HTMLDivElement | null>, ContainmentMeasurement | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [measurement, setMeasurement] = useState<ContainmentMeasurement | null>(null);

  useEffect(() => {
    const wrapper = ref.current;
    if (!wrapper) return;
    const content = wrapper.querySelector<HTMLElement>("[data-containment-content]");
    if (!content) return;

    const read = () =>
      setMeasurement({
        wrapperInlineSize: round(wrapper.getBoundingClientRect().width),
        contentInlineSize: round(content.getBoundingClientRect().width),
      });

    read();
    const observer = new ResizeObserver(read);
    observer.observe(wrapper);
    observer.observe(content);
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [refreshKey]);

  return [ref, measurement];
}

export function ContainerQueriesContainmentExperiment() {
  const [containerWidth, setContainerWidth] = useState(300);
  const [containment, setContainment] = useState<InlineContainmentMode>("inline-size");
  const [fallbackInlineSize, setFallbackInlineSize] = useState(180);

  const [queryRef, queryBrowser] = useQueryMeasurement(String(containerWidth));
  const queryModel = queryBrowser
    ? matchesMinInlineSize({
        containerInlineSize: queryBrowser.inlineSize,
        minimumInlineSize: QUERY_THRESHOLD,
      })
    : null;
  const queryMatches = queryBrowser !== null && queryModel === queryBrowser.queryActive;

  const [containmentRef, containmentBrowser] = useContainmentMeasurement(
    `${containment}:${fallbackInlineSize}`,
  );
  const containmentModel = containmentBrowser
    ? resolveIntrinsicInlineContribution({
        contentInlineSize: containmentBrowser.contentInlineSize,
        containment,
        fallbackInlineSize,
      })
    : null;
  const containmentMatches =
    containmentBrowser !== null &&
    containmentModel !== null &&
    Math.abs(containmentBrowser.wrapperInlineSize - containmentModel) <= 1;

  const containmentStyle = {
    "--contain-fallback": `${fallbackInlineSize}px`,
  } as CSSProperties;

  return (
    <div className="sizing-depth-shell container-queries-shell">
      <Experiment id="container-queries-containment">
        <Result>
          <div className="container-queries-demos">
            <Trace>
              <TraceHeading
                title="Named inline-size query container"
                note="the child layout switches only when the browser matches the named container threshold"
                code={<>min-width: {QUERY_THRESHOLD}px</>}
              />
              <Metrics>
                <Metric
                  label="measured inline size"
                  value={formatPx(queryBrowser?.inlineSize ?? null)}
                />
                <Metric
                  label="model match"
                  value={queryModel === null ? "none" : queryModel ? "yes" : "no"}
                />
                <Metric
                  label="browser match"
                  value={
                    queryBrowser
                      ? `${queryBrowser.queryActive ? "yes" : "no"}${queryMatches ? " ✓" : ""}`
                      : "none"
                  }
                />
                <Metric
                  label="computed tracks"
                  value={queryBrowser?.gridTemplateColumns ?? "none"}
                />
              </Metrics>
              <div className="container-query-stage">
                <div
                  ref={queryRef}
                  className="container-query-box"
                  style={{ width: containerWidth }}
                >
                  <div className="container-query-card" data-query-card>
                    <div>primary</div>
                    <div>secondary</div>
                  </div>
                </div>
              </div>
              <TraceNote>
                The deterministic helper evaluates only the measured numeric threshold. Container
                selection, query evaluation, style invalidation, query units, style queries, and
                nested-container rules stay browser-owned.
              </TraceNote>
            </Trace>

            <Trace>
              <TraceHeading
                title="Intrinsic inline-size containment"
                note="inline-size containment replaces descendant-driven intrinsic width with the explicit intrinsic fallback"
                code={<>contain: {containment}</>}
              />
              <Metrics>
                <Metric
                  label="child inline size"
                  value={formatPx(containmentBrowser?.contentInlineSize ?? null)}
                />
                <Metric label="model contribution" value={formatPx(containmentModel)} />
                <Metric
                  label="browser wrapper"
                  value={`${formatPx(containmentBrowser?.wrapperInlineSize ?? null)}${containmentMatches ? " ✓" : ""}`}
                />
                <Metric label="intrinsic fallback" value={formatPx(fallbackInlineSize)} />
              </Metrics>
              <div className="containment-stage">
                <div
                  ref={containmentRef}
                  className={`containment-probe${containment === "inline-size" ? " is-contained" : ""}`}
                  style={containmentStyle}
                >
                  <div
                    className="containment-content"
                    data-containment-content
                    style={{ width: CONTENT_INLINE_SIZE }}
                  >
                    {CONTENT_INLINE_SIZE}px descendant
                  </div>
                </div>
              </div>
              <TraceNote>
                Scope: one inline-block intrinsic-width probe using `contain: inline-size` and an
                explicit `contain-intrinsic-inline-size`. Full size/layout/style/paint containment,
                skipped-content behavior, and intrinsic sizing interactions remain browser-owned.
              </TraceNote>
            </Trace>
          </div>
        </Result>
        <Controls>
          <RangeField
            label="query container width"
            value={containerWidth}
            min={240}
            max={440}
            unit="px"
            onChange={setContainerWidth}
          />
          <SelectField
            label="containment"
            value={containment}
            options={["none", "inline-size"]}
            onChange={(value) => setContainment(value as InlineContainmentMode)}
          />
          <RangeField
            label="intrinsic fallback"
            value={fallbackInlineSize}
            min={120}
            max={280}
            unit="px"
            onChange={setFallbackInlineSize}
          />
          <RuleList
            rules={[
              "container-type: inline-size;",
              "container-name: lab-card;",
              `@container lab-card (min-width: ${QUERY_THRESHOLD}px) { … }`,
              `contain: ${containment};`,
              `contain-intrinsic-inline-size: ${fallbackInlineSize}px;`,
            ]}
          />
        </Controls>
      </Experiment>
    </div>
  );
}
