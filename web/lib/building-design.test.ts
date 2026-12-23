import { expect, test } from "bun:test";
import {
  defaultDesign,
  designFile,
  designFromQuery,
  parseDesignFile,
  readDesign,
  replayQuery,
  roomProgram,
  type Design,
} from "./building-design";

test("a named, edited design reopens and replays all computational inputs", () => {
  const project = roomProgram(defaultDesign);
  const design: Design = {
    ...defaultDesign,
    custom: {
      ...project,
      name: "Timber & stone",
      roomNames: ["Shop / Entry", ...project.roomNames.slice(1)],
    },
    preset: "custom",
    mode: "backtracking",
    repair: true,
    pitch: 17,
    windowStart: 2,
    settings: { seed: 127, width: 8, bay: 7, count: 4, budget: 519 },
  };
  const restored = parseDesignFile(designFile(design));
  expect(restored).toEqual(design);
  expect(designFromQuery(replayQuery(restored))).toEqual(design);
  expect(design.custom).toEqual(roomProgram(restored));
});

test("old seed links select their original experiment and an empty URL opens the workshop", () => {
  expect(designFromQuery("").preset).toBe("workshop");
  const legacy = designFromQuery("?seed=1&width=4&bay=7&window=2");
  expect(legacy).toMatchObject({
    preset: "seeded",
    settings: { seed: 1, width: 4, bay: 7 },
    windowStart: 2,
  });
  for (const preset of ["pinwheel", "expanded", "courtyard"] as const) {
    const design = { ...defaultDesign, preset };
    expect(roomProgram(designFromQuery(replayQuery(design)))).toEqual(roomProgram(design));
  }
});

test("files reject unsupported versions and out-of-range or malformed designs before application", () => {
  expect(() =>
    parseDesignFile(
      JSON.stringify({ version: 2, format: "layout-lab.building-design", design: defaultDesign }),
    ),
  ).toThrow();
  for (const change of [
    { pitch: -1 },
    { pitch: 361 },
    { windowStart: 1.5 },
    { preset: "custom", custom: {} },
    { mode: "other" },
    { settings: { ...defaultDesign.settings, budget: -1 } },
  ]) {
    expect(() => readDesign({ ...defaultDesign, ...change })).toThrow();
  }
});

test("legacy designs retain their 0.5 m entry and reject unsupported widths", () => {
  const { doorWidth: _width, ...legacy } = defaultDesign;
  expect(
    parseDesignFile(
      JSON.stringify({ format: "layout-lab.building-design", version: 1, design: legacy }),
    ).doorWidth,
  ).toBe(2);
  expect(designFromQuery("?program=workshop").doorWidth).toBe(2);
  expect(designFromQuery("").doorWidth).toBe(4);
  for (const width of [0, 3, 5, 2.5, "4", null]) {
    expect(() => readDesign({ ...defaultDesign, doorWidth: width })).toThrow();
  }
});
