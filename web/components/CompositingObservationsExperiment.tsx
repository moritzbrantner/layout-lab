"use client";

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
  collectAnimatedStyleProperties,
  includesPaintContainment,
  STANDARD_COMPOSITOR_LAYER_EVIDENCE,
} from "@/lib/compositing-observations";

type AnimationMode = "none" | "transform" | "opacity" | "left";
type WillChangeMode = "auto" | "transform" | "opacity";

type CompositingEvidence = {
  transform: string;
  opacity: string;
  filter: string;
  willChange: string;
  contain: string;
  animationCount: number;
  animatedProperties: string[];
  overflowProbeHit: boolean;
  probeLeft: number;
  probeTop: number;
};

function animationKeyframes(mode: AnimationMode): Keyframe[] | null {
  if (mode === "transform")
    return [{ transform: "translateX(0px)" }, { transform: "translateX(28px)" }];
  if (mode === "opacity") return [{ opacity: 1 }, { opacity: 0.45 }];
  if (mode === "left") return [{ left: "0px" }, { left: "28px" }];
  return null;
}

function useCompositingEvidence(
  refreshKey: string,
  animationMode: AnimationMode,
): [RefObject<HTMLDivElement | null>, RefObject<HTMLDivElement | null>, CompositingEvidence] {
  const stageRef = useRef<HTMLDivElement>(null);
  const candidateRef = useRef<HTMLDivElement>(null);
  const [evidence, setEvidence] = useState<CompositingEvidence>({
    transform: "none",
    opacity: "1",
    filter: "none",
    willChange: "auto",
    contain: "none",
    animationCount: 0,
    animatedProperties: [],
    overflowProbeHit: true,
    probeLeft: 0,
    probeTop: 0,
  });

  useEffect(() => {
    const stage = stageRef.current;
    const candidate = candidateRef.current;
    if (!stage || !candidate) return;

    const keyframes = animationKeyframes(animationMode);
    const animation = keyframes
      ? candidate.animate(keyframes, {
          duration: 1200,
          iterations: Infinity,
          direction: "alternate",
          easing: "ease-in-out",
        })
      : null;

    const read = () => {
      const style = getComputedStyle(candidate);
      const stageRect = stage.getBoundingClientRect();
      const candidateRect = candidate.getBoundingClientRect();
      const probeX = candidateRect.right + 24;
      const probeY = candidateRect.top + candidateRect.height * 0.5;
      const hit = document.elementFromPoint(probeX, probeY);
      const animations = candidate.getAnimations();
      const animatedProperties = collectAnimatedStyleProperties(
        animations.flatMap((activeAnimation) => {
          const effect = activeAnimation.effect as KeyframeEffect | null;
          return effect?.getKeyframes() ?? [];
        }),
      );

      setEvidence({
        transform: style.transform,
        opacity: style.opacity,
        filter: style.filter,
        willChange: style.willChange,
        contain: style.contain,
        animationCount: animations.length,
        animatedProperties,
        overflowProbeHit: Boolean(hit?.closest("[data-compositing-overflow]")),
        probeLeft: probeX - stageRect.left,
        probeTop: probeY - stageRect.top,
      });
    };

    const frame = requestAnimationFrame(read);
    const observer = new ResizeObserver(read);
    observer.observe(stage);
    observer.observe(candidate);
    window.addEventListener("resize", read);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", read);
      animation?.cancel();
    };
  }, [refreshKey, animationMode]);

  return [stageRef, candidateRef, evidence];
}

export function CompositingObservationsExperiment() {
  const [transform3d, setTransform3d] = useState(true);
  const [opacity, setOpacity] = useState(0.85);
  const [blur, setBlur] = useState(0);
  const [willChange, setWillChange] = useState<WillChangeMode>("auto");
  const [paintContain, setPaintContain] = useState(false);
  const [animationMode, setAnimationMode] = useState<AnimationMode>("transform");
  const refreshKey = `${transform3d}:${opacity}:${blur}:${willChange}:${paintContain}:${animationMode}`;
  const [stageRef, candidateRef, evidence] = useCompositingEvidence(refreshKey, animationMode);
  const computedPaintContainment = includesPaintContainment(evidence.contain);

  const candidateStyle: CSSProperties = {
    transform: transform3d ? "translateZ(0)" : "none",
    opacity,
    filter: blur > 0 ? `blur(${blur}px)` : "none",
    willChange,
    contain: paintContain ? "paint" : "none",
  };

  return (
    <Experiment id="compositing-observations">
      <Result>
        <div ref={stageRef} className="demo-stage compositing-observation-stage">
          <div ref={candidateRef} className="compositing-candidate" style={candidateStyle}>
            <strong>candidate</strong>
            <span>portable rendering evidence</span>
            <div className="compositing-overflow-child" data-compositing-overflow>
              overflow child
            </div>
          </div>
          <div
            className="compositing-probe-marker"
            style={{ left: evidence.probeLeft, top: evidence.probeTop }}
            aria-hidden="true"
          >
            <span>overflow probe</span>
          </div>
        </div>

        <Trace>
          <TraceHeading
            title="What the browser reports"
            code={STANDARD_COMPOSITOR_LAYER_EVIDENCE}
          />
          <Metrics>
            <Metric label="actual compositor layer" value="not exposed" />
            <Metric label="active animations" value={String(evidence.animationCount)} />
            <Metric
              label="animated properties"
              value={evidence.animatedProperties.join(", ") || "none"}
            />
            <Metric
              label="overflow child at probe"
              value={evidence.overflowProbeHit ? "hittable" : "clipped"}
            />
          </Metrics>
          <Metrics className="sm:grid-cols-1">
            <Metric label="computed transform" value={<>{evidence.transform}</>} />
            <Metric label="computed opacity" value={<>{evidence.opacity}</>} />
            <Metric label="computed filter" value={<>{evidence.filter}</>} />
            <Metric label="computed will-change" value={<>{evidence.willChange}</>} />
            <Metric label="computed contain" value={<>{evidence.contain}</>} />
            <Metric
              label="paint containment"
              value={<>{computedPaintContainment ? "yes" : "no"}</>}
            />
          </Metrics>
          <TraceNote>
            These properties can make a browser use a separate compositor layer, but no standard API
            says whether it did. Paint containment can be observed: the overflowing child is
            clipped, and <code>{"elementFromPoint()"}</code> no longer finds it.
          </TraceNote>
        </Trace>
      </Result>
      <Controls>
        <ToggleField label="translateZ(0)" checked={transform3d} onChange={setTransform3d} />
        <RangeField
          label="opacity"
          value={opacity}
          min={0.4}
          max={1}
          step={0.05}
          onChange={setOpacity}
        />
        <RangeField label="filter blur" value={blur} min={0} max={8} unit="px" onChange={setBlur} />
        <SelectField
          label="will-change"
          value={willChange}
          options={["auto", "transform", "opacity"]}
          onChange={(value) => setWillChange(value as WillChangeMode)}
        />
        <ToggleField label="contain: paint" checked={paintContain} onChange={setPaintContain} />
        <SelectField
          label="active animation"
          value={animationMode}
          options={["none", "transform", "opacity", "left"]}
          onChange={(value) => setAnimationMode(value as AnimationMode)}
        />
        <RuleList
          rules={[
            `.candidate { transform: ${transform3d ? "translateZ(0)" : "none"}; }`,
            `.candidate { opacity: ${opacity}; filter: ${blur > 0 ? `blur(${blur}px)` : "none"}; }`,
            `.candidate { will-change: ${willChange}; contain: ${paintContain ? "paint" : "none"}; }`,
            `animation evidence: ${animationMode}`,
          ]}
        />
      </Controls>
    </Experiment>
  );
}
