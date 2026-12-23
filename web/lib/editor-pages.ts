import { experiments, type Experiment } from "./experiments";

export type EditorCollection =
  | "foundation"
  | "sizing"
  | "grid"
  | "algorithms"
  | "rendering"
  | "three-d"
  | "compositing";

export const editorCollectionById: Record<Experiment["id"], EditorCollection> = {
  flex: "foundation",
  grid: "foundation",
  "intrinsic-sizing": "foundation",
  positioning: "foundation",
  "transforms-3d": "foundation",
  "flex-freezing": "sizing",
  "flex-auto-minimum": "sizing",
  "flow-formatting": "sizing",
  "positioning-boundaries": "sizing",
  "aspect-overflow": "sizing",
  "logical-writing-modes": "sizing",
  "container-queries-containment": "sizing",
  "grid-track-sizing": "sizing",
  "grid-intrinsic": "grid",
  "grid-auto-repeat": "grid",
  "algorithm-pipeline": "algorithms",
  "paint-order-visualization": "rendering",
  "origins-3d": "three-d",
  "context-3d": "three-d",
  "stacking-contexts": "compositing",
  "hit-testing": "compositing",
  "compositing-observations": "compositing",
};

/** Headings on the overview and in the experiment picker, in reading order. */
export const editorCollections: readonly { id: EditorCollection; title: string }[] = [
  { id: "foundation", title: "Basics" },
  { id: "sizing", title: "Sizing and flow" },
  { id: "grid", title: "Grid tracks" },
  { id: "algorithms", title: "Algorithms" },
  { id: "rendering", title: "Paint order" },
  { id: "three-d", title: "3D" },
  { id: "compositing", title: "Stacking and hit testing" },
];

export function experimentsIn(collection: EditorCollection): Experiment[] {
  return experiments.filter((experiment) => editorCollectionById[experiment.id] === collection);
}
