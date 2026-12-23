import type { AlgorithmTraceStep } from "@/lib/algorithm-zoo";
import { ToolButton } from "./lab";

export function AlgorithmTraceStepper({
  trace,
  activeStep,
  onStepChange,
}: {
  trace: readonly AlgorithmTraceStep[];
  activeStep: number;
  onStepChange: (step: number) => void;
}) {
  if (trace.length === 0) {
    return (
      <section aria-label="Algorithm trace step-through" className="text-sm">
        No intermediate trace steps for this fixture.
      </section>
    );
  }

  const index = Math.max(0, Math.min(activeStep, trace.length - 1));
  const step = trace[index]!;

  return (
    <section
      aria-label="Algorithm trace step-through"
      className="grid min-w-0 content-start gap-3 text-sm"
    >
      <h3 className="font-medium">
        Step {index + 1} of {trace.length}
      </h3>
      <div
        role="group"
        aria-label="Algorithm intermediate states"
        className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto"
      >
        {trace.map((candidate, candidateIndex) => (
          <ToolButton
            key={candidate.id}
            aria-pressed={candidateIndex === index}
            onClick={() => onStepChange(candidateIndex)}
          >
            {candidateIndex + 1}. {candidate.label}
          </ToolButton>
        ))}
      </div>
      <p aria-live="polite" className="leading-6">
        <strong className="font-medium">{step.label}</strong>
        <br />
        <span className="text-muted-foreground">{step.summary}</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <ToolButton disabled={index === 0} onClick={() => onStepChange(index - 1)}>
          Previous step
        </ToolButton>
        <ToolButton disabled={index === trace.length - 1} onClick={() => onStepChange(index + 1)}>
          Next step
        </ToolButton>
      </div>
    </section>
  );
}
