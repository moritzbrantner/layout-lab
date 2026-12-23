import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentType } from "react";
import { AlgorithmPipelineExperiment } from "@/components/AlgorithmPipelineExperiment";
import { AspectOverflowExperiment } from "@/components/AspectOverflowExperiment";
import { HitTestingExperiment, StackingContextExperiment } from "@/components/CompositingDepth";
import { CompositingObservationsExperiment } from "@/components/CompositingObservationsExperiment";
import { ContainerQueriesContainmentExperiment } from "@/components/ContainerQueriesContainmentExperiment";
import { ExperimentPicker } from "@/components/experiment-picker";
import { FlexAutomaticMinimumExperiment } from "@/components/FlexAutomaticMinimumExperiment";
import { FlowFormattingExperiment } from "@/components/FlowFormattingExperiment";
import {
  FlexExperiment,
  GridExperiment,
  IntrinsicSizingExperiment,
  PositioningExperiment,
  ThreeDExperiment,
} from "@/components/FoundationExperiments";
import { GridAutoRepeatExperiment, GridIntrinsicExperiment } from "@/components/GridDepth";
import { LabPage } from "@/components/lab";
import { LogicalWritingModesExperiment } from "@/components/LogicalWritingModesExperiment";
import { PaintOrderVisualizationExperiment } from "@/components/PaintOrderVisualizationExperiment";
import { PositioningBoundariesExperiment } from "@/components/PositioningBoundariesExperiment";
import { FlexFreezingExperiment, GridTrackSizingExperiment } from "@/components/SizingDepth";
import { ThreeDContextExperiment, ThreeDOriginsExperiment } from "@/components/ThreeDDepth";
import { experiments, type Experiment } from "@/lib/experiments";

export const dynamicParams = false;

const components: Record<Experiment["id"], ComponentType> = {
  flex: FlexExperiment,
  grid: GridExperiment,
  "intrinsic-sizing": IntrinsicSizingExperiment,
  positioning: PositioningExperiment,
  "transforms-3d": ThreeDExperiment,
  "flex-freezing": FlexFreezingExperiment,
  "flex-auto-minimum": FlexAutomaticMinimumExperiment,
  "flow-formatting": FlowFormattingExperiment,
  "positioning-boundaries": PositioningBoundariesExperiment,
  "aspect-overflow": AspectOverflowExperiment,
  "logical-writing-modes": LogicalWritingModesExperiment,
  "container-queries-containment": ContainerQueriesContainmentExperiment,
  "grid-track-sizing": GridTrackSizingExperiment,
  "grid-intrinsic": GridIntrinsicExperiment,
  "grid-auto-repeat": GridAutoRepeatExperiment,
  "algorithm-pipeline": AlgorithmPipelineExperiment,
  "paint-order-visualization": PaintOrderVisualizationExperiment,
  "origins-3d": ThreeDOriginsExperiment,
  "context-3d": ThreeDContextExperiment,
  "stacking-contexts": StackingContextExperiment,
  "hit-testing": HitTestingExperiment,
  "compositing-observations": CompositingObservationsExperiment,
};

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return experiments.map((experiment) => ({ id: experiment.id }));
}

async function findExperiment({ params }: Props) {
  const { id } = await params;
  return experiments.find((candidate) => candidate.id === id) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const experiment = await findExperiment(props);
  return { title: experiment.title, description: experiment.summary };
}

export default async function ExperimentPage(props: Props) {
  const experiment = await findExperiment(props);
  const Component = components[experiment.id];
  return (
    <LabPage
      title={experiment.title}
      description={experiment.summary}
      action={<ExperimentPicker current={experiment.id} />}
    >
      <Component />
    </LabPage>
  );
}
