import { roomFixture } from "./room-layout";
import { pinwheelProgram } from "./guillotine-layout";
import { validateBuildingProject, type BuildingProject } from "./building-project";
import type { SearchMode } from "./finite-layout-search";

export const methods: SearchMode[] = ["branch-and-bound", "backtracking", "greedy"];
export const parameterRanges = {
  seed: [0, 65535],
  width: [3, 12],
  bay: [4, 16],
  count: [0, 8],
  budget: [0, 100000],
} as const;
export type Parameter = keyof typeof parameterRanges;
export type Preset = "workshop" | "courtyard" | "seeded" | "pinwheel" | "expanded" | "custom";
export type Design = {
  preset: Preset;
  custom: BuildingProject | null;
  settings: Record<Parameter, number>;
  linked: boolean;
  mode: SearchMode;
  windowStart: number | null;
  pitch: number;
  repair: boolean;
  doorWidth: number;
};

export const defaultDesign: Design = {
  preset: "workshop",
  custom: null,
  settings: { seed: 5, width: 6, bay: 8, count: 3, budget: 10000 },
  doorWidth: 4,
  linked: true,
  mode: "branch-and-bound",
  windowStart: null,
  pitch: 32,
  repair: false,
};

export function roomProgram(d: Design): BuildingProject {
  if (d.preset === "custom" && d.custom) return d.custom;
  if (d.preset === "workshop")
    return {
      name: "Greyhaven workshop",
      roomNames: ["Workshop", "Office", "Stores", "Assembly"],
      program: {
        width: 4,
        depth: 4,
        entranceY: 1,
        rooms: [
          { width: 2, depth: 2, target: { x: 0, y: 1 } },
          { width: 2, depth: 1, target: { x: 0, y: 0 } },
          { width: 2, depth: 2, target: { x: 2, y: 0 } },
          { width: 2, depth: 2, target: { x: 2, y: 2 } },
        ],
        passages: [
          [0, 1],
          [0, 2],
          [0, 3],
        ],
      },
    };
  if (d.preset === "courtyard")
    return {
      name: "Courtyard house",
      roomNames: ["Gallery", "Kitchen", "Hall", "Common room"],
      program: {
        width: 4,
        depth: 4,
        entranceY: 1,
        rooms: [
          { width: 1, depth: 4, target: { x: 0, y: 0 } },
          { width: 3, depth: 1, target: { x: 1, y: 0 } },
          { width: 1, depth: 3, target: { x: 3, y: 1 } },
          { width: 2, depth: 1, target: { x: 1, y: 3 } },
        ],
        passages: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
        ],
      },
    };
  if (d.preset === "pinwheel" || d.preset === "expanded")
    return {
      name: d.preset === "pinwheel" ? "Pinwheel" : "Expanded pinwheel",
      roomNames: ["Entry", "East room", "South room", "West room", "Centre"],
      program: pinwheelProgram(d.preset),
    };
  return {
    name: "Seeded house",
    roomNames: ["Entry", "Common room", "Private room"],
    program: roomFixture(d.settings.seed, d.settings.width),
  };
}

function integer(n: unknown, min: number, max: number, name: string): number {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < min || n > max)
    throw Error(`Invalid ${name} (expected ${min}–${max}).`);
  return n;
}
export function readDesign(value: unknown): Design {
  if (!value || typeof value !== "object") throw Error("Invalid building design.");
  const d = value as Record<string, unknown>;
  const presets: Preset[] = ["workshop", "courtyard", "seeded", "pinwheel", "expanded", "custom"];
  const preset = presets.find((p) => p === d.preset),
    mode = methods.find((m) => m === d.mode);
  if (
    !preset ||
    !mode ||
    typeof d.linked !== "boolean" ||
    typeof d.repair !== "boolean" ||
    !d.settings ||
    typeof d.settings !== "object"
  )
    throw Error("Invalid program or solver settings.");
  const settings = { ...defaultDesign.settings };
  for (const key of Object.keys(settings) as Parameter[]) {
    const [min, max] = parameterRanges[key];
    settings[key] = integer((d.settings as Record<string, unknown>)[key], min, max, key);
  }
  const doorWidth = d.doorWidth === undefined ? 2 : integer(d.doorWidth, 2, 4, "door width");
  if (doorWidth !== 2 && doorWidth !== 4) throw Error("Invalid door width (expected 2 or 4).");
  return {
    doorWidth,
    preset,
    mode,
    linked: d.linked,
    settings,
    custom: preset === "custom" ? validateBuildingProject(d.custom) : null,
    pitch: integer(d.pitch, 0, 60, "roof pitch"),
    repair: d.repair,
    windowStart: d.windowStart === null ? null : integer(d.windowStart, 0, 64, "opening lock"),
  };
}
export function designFile(d: Design) {
  return JSON.stringify({ format: "layout-lab.building-design", version: 1, design: d }, null, 2);
}
export function parseDesignFile(text: string) {
  if (text.length > 65536) throw Error("Building design exceeds 64 KB.");
  const file = JSON.parse(text);
  if (file?.format !== "layout-lab.building-design" || file.version !== 1)
    throw Error("Unsupported building design file.");
  return readDesign(file.design);
}
export function replayQuery(d: Design): string {
  const q = new URLSearchParams(Object.entries(d.settings).map(([k, v]) => [k, String(v)]));
  q.set("program", d.preset);
  q.set("mode", d.mode);
  q.set("wall", d.linked ? "linked" : "independent");
  q.set("pitch", String(d.pitch));
  q.set("doorWidth", String(d.doorWidth));
  if (d.windowStart !== null) q.set("window", String(d.windowStart));
  if (d.repair) q.set("repair", "1");
  if (d.preset === "custom") q.set("custom", JSON.stringify(d.custom));
  return q.toString();
}
export function designFromQuery(search: string) {
  const q = new URLSearchParams(search);
  if (!q.size) return defaultDesign;
  const settings = { ...defaultDesign.settings };
  for (const key of Object.keys(settings) as Parameter[])
    if (q.has(key)) settings[key] = Number(q.get(key));
  return readDesign({
    ...defaultDesign,
    doorWidth: q.has("doorWidth") ? Number(q.get("doorWidth")) : 2,
    settings,
    preset: q.get("program") ?? "seeded",
    custom: q.has("custom") ? JSON.parse(q.get("custom")!) : null,
    linked: q.get("wall") !== "independent",
    mode: q.get("mode") ?? defaultDesign.mode,
    pitch: Number(q.get("pitch") ?? defaultDesign.pitch),
    windowStart: q.has("window") ? Number(q.get("window")) : null,
    repair: q.get("repair") === "1",
  });
}
