"use client";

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
import {
  clampScrollOffset,
  resolveAspectHeight,
  resolveOverflowExtent,
  type AspectRatio,
} from "@/lib/aspect-overflow";
import { experiments } from "@/lib/experiments";

type OverflowMode = "auto" | "hidden" | "clip" | "visible";
type BoxMeasurement = { width: number; height: number };
type ImageMeasurement = BoxMeasurement & { naturalWidth: number; naturalHeight: number };
type ScrollMeasurement = {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  scrollLeft: number;
};

const REPLACED_IMAGE_SRC =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='90' viewBox='0 0 160 90'%3E%3Crect width='160' height='90' fill='%2385a7ff'/%3E%3Ccircle cx='44' cy='42' r='22' fill='%2310151d'/%3E%3Crect x='82' y='24' width='54' height='42' rx='8' fill='%23e5b47a'/%3E%3C/svg%3E";

const ratios: Record<string, AspectRatio> = {
  "16 / 9": { width: 16, height: 9 },
  "4 / 3": { width: 4, height: 3 },
  "1 / 1": { width: 1, height: 1 },
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function formatPx(value: number | null) {
  return value === null ? "none" : `${round(value)}px`;
}

function useBoxMeasurement<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, BoxMeasurement | null] {
  const ref = useRef<T>(null);
  const [measurement, setMeasurement] = useState<BoxMeasurement | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const rect = element.getBoundingClientRect();
      setMeasurement({ width: round(rect.width), height: round(rect.height) });
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [refreshKey]);

  return [ref, measurement];
}

function useImageMeasurement(
  refreshKey: string,
): [RefObject<HTMLImageElement | null>, ImageMeasurement | null] {
  const ref = useRef<HTMLImageElement>(null);
  const [measurement, setMeasurement] = useState<ImageMeasurement | null>(null);

  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    const read = () => {
      const rect = image.getBoundingClientRect();
      setMeasurement({
        width: round(rect.width),
        height: round(rect.height),
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      });
    };
    image.addEventListener("load", read);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(image);
    return () => {
      image.removeEventListener("load", read);
      observer.disconnect();
    };
  }, [refreshKey]);

  return [ref, measurement];
}

function useScrollMeasurement(
  mode: OverflowMode,
  requestedScrollLeft: number,
): [RefObject<HTMLDivElement | null>, ScrollMeasurement | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [measurement, setMeasurement] = useState<ScrollMeasurement | null>(null);

  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    const read = () =>
      setMeasurement({
        clientWidth: scroller.clientWidth,
        clientHeight: scroller.clientHeight,
        scrollWidth: scroller.scrollWidth,
        scrollHeight: scroller.scrollHeight,
        scrollLeft: round(scroller.scrollLeft),
      });
    scroller.scrollLeft = requestedScrollLeft;
    read();
    scroller.addEventListener("scroll", read);
    const observer = new ResizeObserver(read);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", read);
      observer.disconnect();
    };
  }, [mode, requestedScrollLeft]);

  return [ref, measurement];
}

export function AspectOverflowExperiment() {
  const [aspectWidth, setAspectWidth] = useState(320);
  const [ratioLabel, setRatioLabel] = useState("16 / 9");
  const [imageWidth, setImageWidth] = useState(320);
  const [overflowMode, setOverflowMode] = useState<OverflowMode>("auto");
  const [requestedScrollLeft, setRequestedScrollLeft] = useState(120);

  const ratio = ratios[ratioLabel]!;
  const aspectModelHeight = resolveAspectHeight({ width: aspectWidth, ratio });
  const [aspectRef, aspectBrowser] = useBoxMeasurement<HTMLDivElement>(
    `${aspectWidth}:${ratioLabel}`,
  );
  const aspectMatches =
    aspectBrowser !== null && Math.abs(aspectBrowser.height - aspectModelHeight) <= 1;

  const [imageRef, imageBrowser] = useImageMeasurement(String(imageWidth));
  const intrinsicRatio: AspectRatio | null =
    imageBrowser && imageBrowser.naturalWidth > 0 && imageBrowser.naturalHeight > 0
      ? { width: imageBrowser.naturalWidth, height: imageBrowser.naturalHeight }
      : null;
  const imageModelHeight = intrinsicRatio
    ? resolveAspectHeight({ width: imageWidth, ratio: intrinsicRatio })
    : null;
  const imageMatches =
    imageBrowser !== null &&
    imageModelHeight !== null &&
    Math.abs(imageBrowser.height - imageModelHeight) <= 1;

  const [scrollRef, scrollBrowser] = useScrollMeasurement(overflowMode, requestedScrollLeft);
  const horizontalExtent = scrollBrowser
    ? resolveOverflowExtent({
        clientSize: scrollBrowser.clientWidth,
        scrollSize: scrollBrowser.scrollWidth,
      })
    : 0;
  const verticalExtent = scrollBrowser
    ? resolveOverflowExtent({
        clientSize: scrollBrowser.clientHeight,
        scrollSize: scrollBrowser.scrollHeight,
      })
    : 0;
  const clampedRequest = clampScrollOffset({
    requested: requestedScrollLeft,
    maximum: horizontalExtent,
  });
  const overflowStyle: CSSProperties = { overflow: overflowMode };

  return (
    <div className="sizing-depth-shell aspect-overflow-shell">
      <Experiment id="aspect-overflow">
        <Result>
          <div className="aspect-overflow-demos">
            <Trace>
              <TraceHeading
                title="Non-replaced aspect ratio"
                note="one definite axis plus an explicit ratio determines the other axis"
                code={ratioLabel}
              />
              <Metrics>
                <Metric label="declared width" value={formatPx(aspectWidth)} />
                <Metric label="model height" value={formatPx(aspectModelHeight)} />
                <Metric
                  label="browser height"
                  value={`${formatPx(aspectBrowser?.height ?? null)}${aspectMatches ? " ✓" : ""}`}
                />
                <Metric label="browser width" value={formatPx(aspectBrowser?.width ?? null)} />
              </Metrics>
              <div className="aspect-stage">
                <div
                  ref={aspectRef}
                  className="aspect-demo-box"
                  style={{ width: aspectWidth, aspectRatio: ratioLabel }}
                >
                  aspect-ratio
                </div>
              </div>
              <TraceNote>
                The deterministic helper covers only the direct width-to-height ratio arithmetic.
                Min/max constraints, transferred sizes, flex/grid participation, and
                replaced-element rules remain separate concerns.
              </TraceNote>
            </Trace>

            <Trace>
              <TraceHeading
                title="Replaced-element intrinsic ratio"
                note={
                  <>
                    the browser decodes the embedded image&apos;s intrinsic dimensions and uses them
                    with `height: auto`
                  </>
                }
                code="browser intrinsic size"
              />
              <Metrics>
                <Metric
                  label="natural size"
                  value={
                    intrinsicRatio ? `${intrinsicRatio.width} × ${intrinsicRatio.height}` : "none"
                  }
                />
                <Metric label="rendered width" value={formatPx(imageBrowser?.width ?? null)} />
                <Metric label="model height" value={formatPx(imageModelHeight)} />
                <Metric
                  label="browser height"
                  value={`${formatPx(imageBrowser?.height ?? null)}${imageMatches ? " ✓" : ""}`}
                />
              </Metrics>
              <div className="aspect-stage replaced-stage">
                <img
                  ref={imageRef}
                  className="replaced-demo-image"
                  src={REPLACED_IMAGE_SRC}
                  alt="Intrinsic 16 by 9 replaced-element fixture"
                  style={{ width: imageWidth, height: "auto" }}
                />
              </div>
              <TraceNote>
                Intrinsic decoding stays browser-owned. The model begins only after the browser
                exposes `naturalWidth` and `naturalHeight`; it does not reproduce replaced-element
                sizing or object fitting.
              </TraceNote>
            </Trace>

            <Trace>
              <TraceHeading
                title="Overflow and scroll container"
                note="compare the scrollable extent with the scroll position the browser actually accepts for each overflow mode"
                code={<>overflow: {overflowMode}</>}
              />
              <Metrics>
                <Metric label="horizontal overflow" value={formatPx(horizontalExtent)} />
                <Metric label="vertical overflow" value={formatPx(verticalExtent)} />
                <Metric label="clamped request" value={formatPx(clampedRequest)} />
                <Metric
                  label="browser scrollLeft"
                  value={formatPx(scrollBrowser?.scrollLeft ?? null)}
                />
              </Metrics>
              <div
                ref={scrollRef}
                className="overflow-demo-box"
                style={overflowStyle}
                data-scroll-container
              >
                <div className="overflow-demo-content">
                  <span>560 × 260 overflow content</span>
                </div>
              </div>
              <PhaseList aria-label="Overflow geometry evidence">
                <PhaseRow>
                  <strong>client box</strong>
                  <span>
                    {scrollBrowser
                      ? `${scrollBrowser.clientWidth} × ${scrollBrowser.clientHeight}px`
                      : "none"}
                  </span>
                  <span>browser-owned viewport for the element&apos;s scrolling area</span>
                </PhaseRow>
                <PhaseRow>
                  <strong>scroll area</strong>
                  <span>
                    {scrollBrowser
                      ? `${scrollBrowser.scrollWidth} × ${scrollBrowser.scrollHeight}px`
                      : "none"}
                  </span>
                  <span>browser-owned overflow geometry</span>
                </PhaseRow>
              </PhaseList>
              <TraceNote>
                The deterministic layer computes only overflow extent and clamps a requested offset
                to that extent. Whether a given `overflow` value clips, exposes scrolling UI, or
                accepts programmatic scrolling remains browser-owned evidence.
              </TraceNote>
            </Trace>
          </div>
        </Result>
        <Controls>
          <RangeField
            label="aspect box width"
            value={aspectWidth}
            min={180}
            max={520}
            unit="px"
            onChange={setAspectWidth}
          />
          <SelectField
            label="aspect ratio"
            value={ratioLabel}
            options={Object.keys(ratios)}
            onChange={setRatioLabel}
          />
          <RangeField
            label="image width"
            value={imageWidth}
            min={160}
            max={520}
            unit="px"
            onChange={setImageWidth}
          />
          <SelectField
            label="overflow"
            value={overflowMode}
            options={["auto", "hidden", "clip", "visible"]}
            onChange={(value) => setOverflowMode(value as OverflowMode)}
          />
          <RangeField
            label="requested scrollLeft"
            value={requestedScrollLeft}
            min={0}
            max={260}
            unit="px"
            onChange={setRequestedScrollLeft}
          />
          <RuleList
            rules={[
              `.ratio-box { width: ${aspectWidth}px; aspect-ratio: ${ratioLabel}; }`,
              `.replaced-image { width: ${imageWidth}px; height: auto; }`,
              `.overflow-box { width: 320px; height: 160px; overflow: ${overflowMode}; }`,
              ".overflow-content { width: 560px; height: 260px; }",
            ]}
          />
        </Controls>
      </Experiment>
    </div>
  );
}
