import { type SnapshotFrom, setup } from "xstate";

/**
 * What a visitor can do and what they must then see, written by hand. It imports
 * nothing from the site, so a wrong page cannot make its own expectation wrong.
 */

/** One change of a control and the declaration that must follow. */
type Change = {
  control: string;
  /** From the default to another value and back. Booleans are checkboxes. */
  value: [before: string, after: string] | [before: boolean, after: boolean];
  rule: [before: string, after: string];
  /** Written to the address, so that a link shows the same. */
  query?: string;
};
export type Page = {
  heading: string;
  experiment?: Change;
  /** Pressed workload and the start of the last table row. */
  benchmark?: [pressed: string, ...last: string[]];
  /** The page has something to try that is described with the browser steps. */
  tool?: true;
};

const experiments: Record<string, [title: string, change: Change]> = {
  flex: [
    "Flexbox",
    {
      control: "direction",
      value: ["row", "column-reverse"],
      rule: ["flex-direction: row;", "flex-direction: column-reverse;"],
      query: "flex.direction=column-reverse",
    },
  ],
  "intrinsic-sizing": [
    "Intrinsic sizing",
    {
      control: "containing block (px)",
      value: ["460", "312.5"],
      rule: [".frame { width: 460px; }", ".frame { width: 312.5px; }"],
      query: "intrinsic-sizing.width=312.5",
    },
  ],
  "flex-freezing": [
    "Flex freezing",
    {
      control: "line width (px)",
      value: ["620", "480"],
      rule: ["width: 620px;", "width: 480px;"],
    },
  ],
  "flex-auto-minimum": [
    "Flex automatic minimum",
    {
      control: "B min-width",
      value: ["auto", "zero"],
      rule: ["min-width: auto;", ".B { flex: 0 1 280px; min-width: 0;"],
    },
  ],
  "flow-formatting": [
    "Block and inline flow",
    {
      control: "vertical layout",
      value: ["collapse", "separate"],
      rule: [".blocks { display: block; }", ".blocks { display: flex; flex-direction: column; }"],
    },
  ],
  "aspect-overflow": [
    "Aspect ratio and overflow",
    {
      control: "aspect ratio",
      value: ["16 / 9", "1 / 1"],
      rule: ["aspect-ratio: 16 / 9;", "aspect-ratio: 1 / 1;"],
    },
  ],
  "logical-writing-modes": [
    "Logical properties and writing modes",
    {
      control: "writing-mode",
      value: ["horizontal-tb", "vertical-rl"],
      rule: ["writing-mode: horizontal-tb;", "writing-mode: vertical-rl;"],
    },
  ],
  "container-queries-containment": [
    "Container queries and containment",
    {
      control: "containment",
      value: ["inline-size", "none"],
      rule: ["contain: inline-size;", "contain: none;"],
    },
  ],
  grid: [
    "Grid",
    {
      control: "columns",
      value: ["3", "5"],
      rule: ["repeat(3, minmax(0, 1fr))", "repeat(5, minmax(0, 1fr))"],
      query: "grid.columns=5",
    },
  ],
  "grid-track-sizing": [
    "Grid track sizing",
    {
      control: "apply spanning minimum",
      value: [true, false],
      rule: ["min-width: 300px;", ".span { grid-column: 1 / span 2; min-width: 0px; }"],
    },
  ],
  "grid-intrinsic": [
    "Intrinsic Grid tracks",
    {
      control: "overflow-wrap",
      value: ["normal", "anywhere"],
      rule: ["overflow-wrap: normal;", "overflow-wrap: anywhere;"],
    },
  ],
  "grid-auto-repeat": [
    "Grid auto-repeat",
    {
      control: "repeat mode",
      value: ["auto-fit", "auto-fill"],
      rule: ["repeat(auto-fit,", "repeat(auto-fill,"],
    },
  ],
  positioning: [
    "2D positioning",
    {
      control: "rotate (°)",
      value: ["12", "-30"],
      rule: ["rotate(12deg)", "rotate(-30deg)"],
      query: "positioning.rotate=-30",
    },
  ],
  "positioning-boundaries": [
    "Positioning boundaries",
    {
      control: "position the inner absolute ancestor",
      value: [true, false],
      rule: [".absolute-inner { position: relative; }", ".absolute-inner { position: static; }"],
    },
  ],
  "transforms-3d": [
    "3D transforms",
    {
      control: "perspective (px)",
      value: ["700", "1200"],
      rule: ["perspective: 700px;", "perspective: 1200px;"],
      query: "transforms-3d.perspective=1200",
    },
  ],
  "origins-3d": [
    "3D transform origins",
    {
      control: "transform-origin Z (px)",
      value: ["0", "40"],
      rule: ["transform-origin: 50% 50% 0px;", "transform-origin: 50% 50% 40px;"],
    },
  ],
  "context-3d": [
    "Nested 3D contexts",
    {
      control: "preserve nested 3D",
      value: [true, false],
      rule: ["transform-style: preserve-3d;", "transform-style: flat;"],
    },
  ],
  "paint-order-visualization": [
    "Paint-order visualization",
    {
      control: "positive A z-index",
      value: ["1", "5"],
      rule: [
        ".positive-a { position: absolute; z-index: 1; }",
        ".positive-a { position: absolute; z-index: 5; }",
      ],
    },
  ],
  "stacking-contexts": [
    "Stacking contexts",
    {
      control: "context A z-index",
      value: ["1", "4"],
      rule: [".A { position: absolute; z-index: 1;", ".A { position: absolute; z-index: 4;"],
    },
  ],
  "hit-testing": [
    "Transformed hit-testing",
    {
      control: "translateX (px)",
      value: ["30", "0"],
      rule: ["translateX(30px)", "translateX(0px)"],
    },
  ],
  "compositing-observations": [
    "Compositing observations",
    {
      control: "will-change",
      value: ["auto", "opacity"],
      rule: ["will-change: auto;", "will-change: opacity;"],
    },
  ],
  "algorithm-pipeline": [
    "Layout algorithm pipeline",
    {
      control: "Container size (px)",
      value: ["520", "400"],
      // Bases 120, 132 and 112, two gaps of 16, and the rest shared 1 to 8 to 2. B stops at 184.
      rule: ["A: 144px, B: 184px, C: 160px", "A: 120.36px, B: 134.91px, C: 112.73px"],
      query: "algorithm-pipeline.width=400",
    },
  ],
};
const editor = (id: string) => `/editors/${id}/`;
const benchmarks = (...benchmark: [string, ...string[]]): Page => ({
  heading: "What a layout costs",
  benchmark,
});

/** Every address in the site, without the query that a change adds. */
export const addresses: Record<string, Page> = {
  "/": { heading: "Layout Lab" },
  ...Object.fromEntries(
    Object.entries(experiments).map(([id, [heading, experiment]]) => [
      editor(id),
      { heading, experiment },
    ]),
  ),
  "/workbench/": { heading: "Workbench", tool: true },
  "/grid-3d/": { heading: "3D grid", tool: true },
  "/building-layout/": { heading: "Building", tool: true },
  "/website/": { heading: "Website", tool: true },
  "/fixtures/": { heading: "Fixtures" },
  "/benchmarks/": benchmarks("Editing a page", "4,096", "776", "409,700", "112,454"),
  "/benchmarks/?workload=flowing": benchmarks(
    "Editing a flowing page",
    "4,096",
    "184,928",
    "409,700",
    "1,435,552",
  ),
  "/benchmarks/?workload=flex": benchmarks("Flex rows", "64", "6,400", "14,123", "280", "1,609"),
  "/benchmarks/?workload=lines": benchmarks("Line breaking", "400", "45", "44", "399", "115,624"),
  "/benchmarks/?workload=graph": benchmarks(
    "Layered graphs",
    "160",
    "363",
    "1,762",
    "597",
    "336,340",
  ),
  "/benchmarks/?workload=packing": benchmarks(
    "Packing boxes",
    "200",
    "13,536",
    "12,657",
    "1,041",
    "95,688",
  ),
};

export type Event =
  /** A link in the page header, reachable from everywhere. */
  | { type: "OPEN"; link: string; to: string }
  /** A link on the overview. */
  | { type: "FOLLOW"; link: string; to: string }
  /** The list next to the title of an experiment. */
  | { type: "PICK"; title: string; to: string }
  /** An address from a bookmark or a friend, with or without a change in it. */
  | { type: "ENTER"; to: string; changed: boolean }
  | { type: "WORKLOAD"; button: string; to: string }
  | { type: "TRY" | "UNDO" | "BACK" | "FORWARD" | "RELOAD" };

const titles = Object.entries(experiments).map(([id, [title]]) => ({ title, to: editor(id) }));
export const events: Event[] = [
  { type: "TRY" },
  { type: "UNDO" },
  ...titles.map(({ title, to }): Event => ({ type: "PICK", title, to })),
  ...titles.map(({ title, to }): Event => ({ type: "FOLLOW", link: title, to })),
  { type: "FOLLOW", link: "Workbench", to: "/workbench/" },
  { type: "FOLLOW", link: "3D grid", to: "/grid-3d/" },
  { type: "FOLLOW", link: "Building", to: "/building-layout/" },
  { type: "FOLLOW", link: "Website", to: "/website/" },
  { type: "FOLLOW", link: "Benchmarks", to: "/benchmarks/" },
  { type: "FOLLOW", link: "Fixtures", to: "/fixtures/" },
  ...Object.entries(addresses).flatMap(([to, { benchmark }]): Event[] =>
    benchmark ? [{ type: "WORKLOAD", button: benchmark[0], to }] : [],
  ),
  { type: "OPEN", link: "Experiments", to: "/" },
  { type: "OPEN", link: "Workbench", to: "/workbench/" },
  { type: "OPEN", link: "3D grid", to: "/grid-3d/" },
  { type: "OPEN", link: "Building", to: "/building-layout/" },
  { type: "OPEN", link: "Website", to: "/website/" },
  { type: "OPEN", link: "Benchmarks", to: "/benchmarks/" },
  ...Object.entries(experiments).flatMap(([id, [, { query }]]): Event[] =>
    query ? [{ type: "ENTER", to: editor(id), changed: true }] : [],
  ),
  { type: "ENTER", to: editor("hit-testing"), changed: false },
  { type: "ENTER", to: "/benchmarks/?workload=graph", changed: false },
  { type: "BACK" },
  { type: "FORWARD" },
  { type: "RELOAD" },
];

/** Longest history the model follows. */
export const depth = 4;

type Entry = {
  address: string;
  /** The experiment differs from its default. */
  changed: boolean;
};
type Context = { history: Entry[]; at: number };
const here = ({ history, at }: Context) => history[at]!;
const shown = (context: Context) => addresses[here(context).address]!;
const page = (to: string) => to.split("?")[0]!;
export const isExperiment = (address: string) => !!addresses[address]!.experiment;

/** A change lasts only where the address carries it. Everything else starts fresh. */
function arrive({ history }: Context, at: number): Context {
  const kept = history.map((entry) => ({
    ...entry,
    changed: entry.changed && !!addresses[entry.address]!.experiment?.query,
  }));
  return { history: kept, at };
}

function visit(context: Context, to: string, changed: boolean): Context {
  const history = [...context.history.slice(0, context.at + 1), { address: to, changed }];
  return arrive({ ...context, history }, history.length - 1);
}
function change(context: Context, changed: boolean): Context {
  const history = context.history.with(context.at, { ...here(context), changed });
  return { ...context, history };
}

const site = setup({ types: { context: {} as Context, events: {} as Event } });
const move = (next: (context: Context, event: Event) => Context) =>
  site.assign(({ context, event }) => next(context, event));
const follow = move((context, event) =>
  "to" in event ? visit(context, event.to, event.type === "ENTER" && event.changed) : context,
);
const room = (context: Context) => context.at + 1 < depth;
const elsewhere = (context: Context, to: string) => to !== here(context).address && room(context);

export const machine = site.createMachine({
  context: { history: [{ address: "/", changed: false }], at: 0 },
  on: {
    OPEN: { guard: ({ context, event }) => elsewhere(context, event.to), actions: follow },
    ENTER: { guard: ({ context, event }) => elsewhere(context, event.to), actions: follow },
    FOLLOW: {
      guard: ({ context }) => here(context).address === "/" && room(context),
      actions: follow,
    },
    PICK: {
      guard: ({ context, event }) => !!shown(context).experiment && elsewhere(context, event.to),
      actions: follow,
    },
    WORKLOAD: {
      guard: ({ context, event }) => !!shown(context).benchmark && elsewhere(context, event.to),
      actions: follow,
    },
    TRY: {
      guard: ({ context }) => {
        const { experiment, benchmark, tool } = shown(context);
        return !!(experiment ?? benchmark ?? tool) && !here(context).changed;
      },
      actions: move((context) => change(context, true)),
    },
    UNDO: {
      guard: ({ context }) => !!shown(context).experiment && here(context).changed,
      actions: move((context) => change(context, false)),
    },
    BACK: {
      guard: ({ context }) => context.at > 0,
      actions: move((context) => arrive(context, context.at - 1)),
    },
    FORWARD: {
      guard: ({ context }) => context.at + 1 < context.history.length,
      actions: move((context) => arrive(context, context.at + 1)),
    },
    RELOAD: { actions: move((context) => arrive(context, context.at)) },
  },
});

export type State = SnapshotFrom<typeof machine>;
export const addressOf = (state: State) => here(state.context).address;
export const isChanged = (state: State) => here(state.context).changed;
export const pageOf = (state: State) => page(addressOf(state));
/** What the visitor sees, without the history behind it. */
export const screenOf = (state: State) => addressOf(state) + (isChanged(state) ? " changed" : "");
/** The address in the browser. */
export function urlOf(state: State) {
  const query = isChanged(state) && addresses[addressOf(state)]!.experiment?.query;
  return addressOf(state) + (query ? `?${query}` : "");
}
/** The link leads to the page the visitor is on, without the query it has now. */
export const dropsQuery = ({ context }: State, to: string) =>
  here(context).address !== to && page(here(context).address) === page(to);
