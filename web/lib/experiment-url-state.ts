import type { Experiment } from "./experiments";

type SelectUrlControl = {
  key: string;
  kind: "select";
  defaultValue: string;
  options: readonly string[];
};

type NumberUrlControl = {
  key: string;
  kind: "number";
  defaultValue: string;
  min: number;
  max: number;
  integer?: boolean;
};

type BooleanUrlControl = {
  key: string;
  kind: "boolean";
  defaultValue: "0" | "1";
};

export type ExperimentUrlControl = SelectUrlControl | NumberUrlControl | BooleanUrlControl;
export type ExperimentUrlSchema = readonly ExperimentUrlControl[];

const flexSchema: ExperimentUrlSchema = [
  {
    key: "direction",
    kind: "select",
    defaultValue: "row",
    options: ["row", "row-reverse", "column", "column-reverse"],
  },
  {
    key: "justify",
    kind: "select",
    defaultValue: "space-between",
    options: ["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"],
  },
  {
    key: "align",
    kind: "select",
    defaultValue: "center",
    options: ["stretch", "flex-start", "center", "flex-end"],
  },
  { key: "gap", kind: "number", defaultValue: "16", min: 0, max: 40 },
  { key: "grow", kind: "boolean", defaultValue: "0" },
];

const gridSchema: ExperimentUrlSchema = [
  { key: "columns", kind: "number", defaultValue: "3", min: 2, max: 5, integer: true },
  { key: "gap", kind: "number", defaultValue: "14", min: 0, max: 32 },
  { key: "dense", kind: "boolean", defaultValue: "0" },
];

const intrinsicSizingSchema: ExperimentUrlSchema = [
  { key: "width", kind: "number", defaultValue: "460", min: 220, max: 620 },
  { key: "wrap", kind: "select", defaultValue: "normal", options: ["normal", "anywhere"] },
];

const positioningSchema: ExperimentUrlSchema = [
  { key: "x", kind: "number", defaultValue: "84", min: 0, max: 220 },
  { key: "y", kind: "number", defaultValue: "62", min: 0, max: 130 },
  { key: "rotate", kind: "number", defaultValue: "12", min: -45, max: 45 },
  { key: "scale", kind: "number", defaultValue: "1", min: 0.5, max: 1.5 },
];

const transforms3dSchema: ExperimentUrlSchema = [
  { key: "perspective", kind: "number", defaultValue: "700", min: 300, max: 1400 },
  { key: "rotateX", kind: "number", defaultValue: "-18", min: -60, max: 60 },
  { key: "rotateY", kind: "number", defaultValue: "28", min: -60, max: 60 },
  { key: "depth", kind: "number", defaultValue: "70", min: 20, max: 140 },
];

const algorithmPipelineSchema: ExperimentUrlSchema = [
  { key: "width", kind: "number", defaultValue: "520", min: 360, max: 760 },
  { key: "gap", kind: "number", defaultValue: "16", min: 0, max: 40 },
  {
    key: "algorithm",
    kind: "select",
    defaultValue: "block-flow",
    options: [
      "block-flow",
      "flex-row",
      "grid-row",
      "constraint-cassowary",
      "line-greedy",
      "line-knuth-plass",
      "packing-shortest-column",
      "packing-first-fit",
      "tree-tidy",
      "dag-sugiyama",
      "graph-force",
    ],
  },
  {
    key: "comparison",
    kind: "select",
    defaultValue: "line-breaking",
    options: ["line-breaking", "packing"],
  },
];

export const experimentUrlSchemas: Partial<Record<Experiment["id"], ExperimentUrlSchema>> = {
  flex: flexSchema,
  grid: gridSchema,
  "intrinsic-sizing": intrinsicSizingSchema,
  positioning: positioningSchema,
  "transforms-3d": transforms3dSchema,
  "algorithm-pipeline": algorithmPipelineSchema,
};

function parameterName(experimentId: Experiment["id"], control: ExperimentUrlControl): string {
  return `${experimentId}.${control.key}`;
}

export function normalizeExperimentUrlValue(
  control: ExperimentUrlControl,
  rawValue: string | null | undefined,
): string | undefined {
  if (rawValue === null || rawValue === undefined) return undefined;

  if (control.kind === "select") {
    return control.options.includes(rawValue) ? rawValue : undefined;
  }

  if (control.kind === "boolean") {
    if (rawValue === "1" || rawValue === "true") return "1";
    if (rawValue === "0" || rawValue === "false") return "0";
    return undefined;
  }

  const value = Number(rawValue);
  if (!Number.isFinite(value) || value < control.min || value > control.max) return undefined;
  if (control.integer && !Number.isInteger(value)) return undefined;
  return String(value);
}

export function readExperimentUrlState(
  search: string,
  experimentId: Experiment["id"],
  schema: ExperimentUrlSchema,
): Record<string, string> {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return Object.fromEntries(
    schema.map((control) => {
      const value = normalizeExperimentUrlValue(
        control,
        params.get(parameterName(experimentId, control)),
      );
      return [control.key, value ?? control.defaultValue];
    }),
  );
}

export function writeExperimentUrlState(
  search: string,
  experimentId: Experiment["id"],
  schema: ExperimentUrlSchema,
  values: Readonly<Record<string, string>>,
): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);

  for (const control of schema) {
    const name = parameterName(experimentId, control);
    params.delete(name);
    const normalized = normalizeExperimentUrlValue(control, values[control.key]);
    const value = normalized ?? control.defaultValue;
    if (value !== control.defaultValue) params.append(name, value);
  }

  return params.toString();
}
