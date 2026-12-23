"use client";

import {
  Controls,
  Experiment,
  Metric,
  Metrics,
  Result,
  RuleList,
  ToggleField,
  Trace,
  TraceHeading,
  TraceNote,
} from "./lab";
import { PrecisionRange as RangeField } from "./PrecisionRange";
import { CSSProperties, RefObject, useEffect, useRef, useState } from "react";
import { experiments } from "@/lib/experiments";

type StyleSnapshot = {
  transform: string;
  transformOrigin: string;
  transformStyle: string;
  perspective: string;
  perspectiveOrigin: string;
  backfaceVisibility: string;
};

const emptySnapshot: StyleSnapshot = {
  transform: "none",
  transformOrigin: "none",
  transformStyle: "flat",
  perspective: "none",
  perspectiveOrigin: "none",
  backfaceVisibility: "visible",
};

function useStyleSnapshot<T extends HTMLElement>(
  refreshKey: string,
): [RefObject<T | null>, StyleSnapshot] {
  const ref = useRef<T>(null);
  const [snapshot, setSnapshot] = useState<StyleSnapshot>(emptySnapshot);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const frame = requestAnimationFrame(() => {
      const style = getComputedStyle(element);
      setSnapshot({
        transform: style.transform,
        transformOrigin: style.transformOrigin,
        transformStyle: style.transformStyle,
        perspective: style.perspective,
        perspectiveOrigin: style.perspectiveOrigin,
        backfaceVisibility: style.backfaceVisibility,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [refreshKey]);

  return [ref, snapshot];
}

function MatrixReadout({ label, value }: { label: string; value: string }) {
  return (
    <div className="matrix-readout">
      <span>{label}</span>
      <code>{value}</code>
    </div>
  );
}

export function ThreeDOriginsExperiment() {
  const [perspective, setPerspective] = useState(720);
  const [perspectiveX, setPerspectiveX] = useState(42);
  const [perspectiveY, setPerspectiveY] = useState(40);
  const [originX, setOriginX] = useState(50);
  const [originY, setOriginY] = useState(50);
  const [originZ, setOriginZ] = useState(0);
  const [rotateX, setRotateX] = useState(-22);
  const [rotateY, setRotateY] = useState(34);
  const refreshKey = `${perspective}:${perspectiveX}:${perspectiveY}:${originX}:${originY}:${originZ}:${rotateX}:${rotateY}`;
  const [sceneRef, sceneStyle] = useStyleSnapshot<HTMLDivElement>(refreshKey);
  const [objectRef, objectStyle] = useStyleSnapshot<HTMLDivElement>(refreshKey);

  return (
    <Experiment id="origins-3d">
      <Result>
        <div
          ref={sceneRef}
          className="demo-stage origin-3d-scene"
          style={{ perspective, perspectiveOrigin: `${perspectiveX}% ${perspectiveY}%` }}
        >
          <div
            className="perspective-origin-marker"
            style={{ left: `${perspectiveX}%`, top: `${perspectiveY}%` }}
          >
            <span>perspective origin</span>
          </div>
          <div
            ref={objectRef}
            className="origin-3d-object"
            style={{
              transformOrigin: `${originX}% ${originY}% ${originZ}px`,
              transform: `rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
            }}
          >
            <div className="origin-grid" aria-hidden="true" />
            <div
              className="transform-origin-marker"
              style={{ left: `${originX}%`, top: `${originY}%` }}
            >
              <span>transform origin</span>
            </div>
            <strong>transform plane</strong>
            <code>Z origin {originZ}px</code>
          </div>
        </div>
        <Trace>
          <TraceHeading
            title="Browser-resolved origins"
            note="move the camera origin separately from the object pivot"
            code="matrix3d"
          />
          <Metrics>
            <Metric label="perspective" value={sceneStyle.perspective} />
            <Metric label="perspective origin" value={sceneStyle.perspectiveOrigin} />
            <Metric label="transform origin" value={objectStyle.transformOrigin} />
            <Metric label="transform style" value={objectStyle.transformStyle} />
          </Metrics>
          <MatrixReadout label="resolved transform" value={objectStyle.transform} />
          <TraceNote>
            `perspective-origin` moves the viewer’s vanishing point on the scene; `transform-origin`
            moves the object’s pivot before the transform matrix is applied. The markers make those
            two coordinate choices independently visible.
          </TraceNote>
        </Trace>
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
          label="perspective-origin X"
          value={perspectiveX}
          min={0}
          max={100}
          unit="%"
          onChange={setPerspectiveX}
        />
        <RangeField
          label="perspective-origin Y"
          value={perspectiveY}
          min={0}
          max={100}
          unit="%"
          onChange={setPerspectiveY}
        />
        <RangeField
          label="transform-origin X"
          value={originX}
          min={0}
          max={100}
          unit="%"
          onChange={setOriginX}
        />
        <RangeField
          label="transform-origin Y"
          value={originY}
          min={0}
          max={100}
          unit="%"
          onChange={setOriginY}
        />
        <RangeField
          label="transform-origin Z"
          value={originZ}
          min={-120}
          max={120}
          step={10}
          unit="px"
          onChange={setOriginZ}
        />
        <RangeField
          label="rotateX"
          value={rotateX}
          min={-70}
          max={70}
          unit="°"
          onChange={setRotateX}
        />
        <RangeField
          label="rotateY"
          value={rotateY}
          min={-70}
          max={70}
          unit="°"
          onChange={setRotateY}
        />
        <RuleList
          rules={[
            `.scene { perspective: ${perspective}px;`,
            `  perspective-origin: ${perspectiveX}% ${perspectiveY}%; }`,
            `.object { transform-origin: ${originX}% ${originY}% ${originZ}px;`,
            `  transform: rotateX(${rotateX}deg) rotateY(${rotateY}deg); }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}

export function ThreeDContextExperiment() {
  const [preserve, setPreserve] = useState(true);
  const [hideBackface, setHideBackface] = useState(true);
  const [depth, setDepth] = useState(90);
  const [parentRotateY, setParentRotateY] = useState(26);
  const [cardRotateY, setCardRotateY] = useState(34);
  const refreshKey = `${preserve}:${hideBackface}:${depth}:${parentRotateY}:${cardRotateY}`;
  const [rootRef, rootStyle] = useStyleSnapshot<HTMLDivElement>(refreshKey);
  const [cardRef, cardStyle] = useStyleSnapshot<HTMLDivElement>(refreshKey);
  const [frontRef, frontStyle] = useStyleSnapshot<HTMLDivElement>(refreshKey);
  const backface = hideBackface ? "hidden" : "visible";

  return (
    <Experiment id="context-3d">
      <Result>
        <div className="demo-stage context-3d-scene">
          <div
            ref={rootRef}
            className="context-3d-root"
            style={{
              transformStyle: preserve ? "preserve-3d" : "flat",
              transform: `rotateX(-18deg) rotateY(${parentRotateY}deg)`,
            }}
          >
            <div
              className="context-depth-plane context-depth-back"
              style={{ transform: `translateZ(-${depth}px)` }}
            >
              back layer, −{depth}px
            </div>
            <div className="context-depth-plane context-depth-zero">parent plane, 0px</div>
            <div
              ref={cardRef}
              className="flip-card-3d"
              style={{ transform: `translateZ(${depth}px) rotateY(${cardRotateY}deg)` }}
            >
              <div
                ref={frontRef}
                className="flip-face flip-front"
                style={{ backfaceVisibility: backface }}
              >
                front face
              </div>
              <div className="flip-face flip-back" style={{ backfaceVisibility: backface }}>
                back face
              </div>
            </div>
          </div>
        </div>
        <Trace>
          <TraceHeading
            title="Nested context evidence"
            note="flattening changes descendant depth; backface visibility changes face painting"
            code={preserve ? "preserve-3d" : "flat"}
          />
          <Metrics>
            <Metric label="root transform-style" value={rootStyle.transformStyle} />
            <Metric label="front backface" value={frontStyle.backfaceVisibility} />
            <Metric label="Z separation" value={`${depth}px`} />
            <Metric label="card rotation" value={`${cardRotateY}°`} />
          </Metrics>
          <MatrixReadout label="parent transform" value={rootStyle.transform} />
          <MatrixReadout label="nested card transform" value={cardStyle.transform} />
          <TraceNote>
            Switch the parent to `flat` to see descendant Z positions projected into the parent
            plane. Rotate the card past 90° with hidden backfaces to see the browser stop painting
            the face that points away from the viewer.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <ToggleField label="preserve nested 3D" checked={preserve} onChange={setPreserve} />
        <ToggleField label="hide backfaces" checked={hideBackface} onChange={setHideBackface} />
        <RangeField
          label="Z separation"
          value={depth}
          min={20}
          max={150}
          step={10}
          unit="px"
          onChange={setDepth}
        />
        <RangeField
          label="parent rotateY"
          value={parentRotateY}
          min={-60}
          max={60}
          unit="°"
          onChange={setParentRotateY}
        />
        <RangeField
          label="card rotateY"
          value={cardRotateY}
          min={-180}
          max={180}
          step={5}
          unit="°"
          onChange={setCardRotateY}
        />
        <RuleList
          rules={[
            `.context { transform-style: ${preserve ? "preserve-3d" : "flat"};`,
            `  transform: rotateX(-18deg) rotateY(${parentRotateY}deg); }`,
            `.card { transform: translateZ(${depth}px) rotateY(${cardRotateY}deg); }`,
            `.face { backface-visibility: ${backface}; }`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
