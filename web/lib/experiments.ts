export type ExperimentArea = "2D" | "3D";

export type Experiment = {
  id:
    | "flex"
    | "grid"
    | "intrinsic-sizing"
    | "positioning"
    | "transforms-3d"
    | "flex-freezing"
    | "flex-auto-minimum"
    | "flow-formatting"
    | "positioning-boundaries"
    | "aspect-overflow"
    | "logical-writing-modes"
    | "container-queries-containment"
    | "grid-track-sizing"
    | "grid-intrinsic"
    | "grid-auto-repeat"
    | "algorithm-pipeline"
    | "paint-order-visualization"
    | "origins-3d"
    | "context-3d"
    | "stacking-contexts"
    | "hit-testing"
    | "compositing-observations";
  title: string;
  area: ExperimentArea;
  summary: string;
  properties: readonly string[];
};

export const experiments: readonly Experiment[] = [
  {
    id: "flex",
    title: "Flexbox",
    area: "2D",
    summary: "See how a row or column shares its free space between the items.",
    properties: [
      "display",
      "flex-basis",
      "flex-grow",
      "flex-shrink",
      "justify-content",
      "align-items",
      "gap",
    ],
  },
  {
    id: "grid",
    title: "Grid",
    area: "2D",
    summary: "Place items into equal tracks and see how the track size is computed.",
    properties: ["display", "grid-template-columns", "grid-auto-flow", "grid-column", "gap", "fr"],
  },
  {
    id: "intrinsic-sizing",
    title: "Intrinsic sizing",
    area: "2D",
    summary: "Compare min-content, max-content and fit-content while the available width changes.",
    properties: ["width", "min-content", "max-content", "fit-content", "overflow-wrap"],
  },
  {
    id: "positioning",
    title: "2D positioning",
    area: "2D",
    summary: "Move a box inside its containing block, then rotate and scale it.",
    properties: ["position", "left", "top", "rotate", "scale"],
  },
  {
    id: "transforms-3d",
    title: "3D transforms",
    area: "3D",
    summary: "Turn three stacked planes and change how strong the perspective is.",
    properties: ["perspective", "transform-style", "rotateX", "rotateY", "translateZ"],
  },
  {
    id: "flex-freezing",
    title: "Flex freezing",
    area: "2D",
    summary:
      "Follow the passes that freeze items at their min or max width and share the space again.",
    properties: ["flex-basis", "flex-grow", "flex-shrink", "min-width", "max-width"],
  },
  {
    id: "flex-auto-minimum",
    title: "Flex automatic minimum",
    area: "2D",
    summary: "A flex item does not shrink below its content. Compare that with min-width: 0.",
    properties: ["min-width", "auto", "min-content", "flex-basis", "flex-shrink", "overflow-wrap"],
  },
  {
    id: "flow-formatting",
    title: "Block and inline flow",
    area: "2D",
    summary:
      "See margins between blocks collapse, and one inline element break into several boxes.",
    properties: [
      "display",
      "margin-block",
      "block formatting",
      "inline",
      "inline-block",
      "line boxes",
    ],
  },
  {
    id: "positioning-boundaries",
    title: "Positioning boundaries",
    area: "2D",
    summary: "Find out what absolute, fixed and sticky boxes are placed relative to.",
    properties: ["position", "absolute", "fixed", "sticky", "transform", "overflow", "top", "left"],
  },
  {
    id: "aspect-overflow",
    title: "Aspect ratio and overflow",
    area: "2D",
    summary: "Size a box and an image by their ratio, then scroll content that is too large.",
    properties: ["aspect-ratio", "width", "height", "img", "overflow", "scrollWidth", "scrollLeft"],
  },
  {
    id: "logical-writing-modes",
    title: "Logical properties and writing modes",
    area: "2D",
    summary: "Switch the writing mode and see which physical side each logical property lands on.",
    properties: [
      "writing-mode",
      "direction",
      "inline-size",
      "block-size",
      "inset-inline-start",
      "inset-block-start",
    ],
  },
  {
    id: "container-queries-containment",
    title: "Container queries and containment",
    area: "2D",
    summary:
      "Change a layout by the width of its container, and cut the link between content and size.",
    properties: [
      "container-type",
      "container-name",
      "@container",
      "contain",
      "contain-intrinsic-inline-size",
    ],
  },
  {
    id: "grid-track-sizing",
    title: "Grid track sizing",
    area: "2D",
    summary: "Follow tracks from their minimum through a spanning item to the shared rest.",
    properties: ["minmax", "fr", "grid-column", "min-width", "gap"],
  },
  {
    id: "grid-intrinsic",
    title: "Intrinsic Grid tracks",
    area: "2D",
    summary: "Let the text of one item set the minimum of its track.",
    properties: ["min-content", "minmax", "fr", "overflow-wrap", "grid-template-columns"],
  },
  {
    id: "grid-auto-repeat",
    title: "Grid auto-repeat",
    area: "2D",
    summary: "Compare auto-fit and auto-fill when there are fewer items than tracks.",
    properties: ["repeat", "auto-fit", "auto-fill", "minmax", "fr", "gap"],
  },
  {
    id: "algorithm-pipeline",
    title: "Layout algorithm pipeline",
    area: "2D",
    summary:
      "Lay out the same boxes with the engine and the browser, step through the phases, and compare other algorithms.",
    properties: ["dependency graph", "free space", "freezing", "minmax", "fr", "resolved geometry"],
  },
  {
    id: "paint-order-visualization",
    title: "Paint-order visualization",
    area: "2D",
    summary:
      "See in which order the browser paints overlapping boxes, checked at the marked point.",
    properties: ["paint order", "z-index", "position", "inline", "isolation", "elementsFromPoint"],
  },
  {
    id: "origins-3d",
    title: "3D transform origins",
    area: "3D",
    summary: "Move the vanishing point and the pivot of a turned plane separately.",
    properties: ["perspective", "perspective-origin", "transform-origin", "rotateX", "rotateY"],
  },
  {
    id: "context-3d",
    title: "Nested 3D contexts",
    area: "3D",
    summary: "Compare nested layers in real depth with the same layers flattened.",
    properties: ["transform-style", "preserve-3d", "flat", "translateZ", "backface-visibility"],
  },
  {
    id: "stacking-contexts",
    title: "Stacking contexts",
    area: "3D",
    summary: "A high z-index only counts inside its own parent. Move the parents to see it.",
    properties: ["z-index", "position", "transform", "stacking context", "paint order"],
  },
  {
    id: "hit-testing",
    title: "Transformed hit-testing",
    area: "3D",
    summary: "Point at a rotated box and compare it with its bounding rectangle.",
    properties: ["transform", "getBoundingClientRect", "elementFromPoint", "pointer events"],
  },
  {
    id: "compositing-observations",
    title: "Compositing observations",
    area: "3D",
    summary:
      "Change properties that can affect compositing and see what the browser lets a page observe.",
    properties: [
      "transform",
      "opacity",
      "filter",
      "will-change",
      "contain",
      "getAnimations",
      "elementFromPoint",
    ],
  },
] as const;

export function experimentById(id: Experiment["id"]): Experiment {
  return experiments.find((candidate) => candidate.id === id)!;
}
