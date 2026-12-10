import { describe, expect, test } from "bun:test";
import { defaultDesign, roomProgram } from "./building-design";
import { serializeBuildingProject } from "./building-project";
import { buildBuildingModel } from "./building-model";
import { solveFacade } from "./facade-layout";
import { pitchBuildingRoof } from "./pitched-roof";
import { westFacade } from "./room-facade";
import { solveRooms } from "./room-layout";
import { type ProceduralNodeResult, type ProceduralValue, runProceduralNode } from "./procedural-nodes";

function output<Type extends ProceduralValue["type"]>(result: ProceduralNodeResult, port: string, type: Type) {
  const value = result.outputs[port];
  if (!value || value.type !== type) {
    throw new TypeError(`Expected ${type} on ${port}`);
  }
  return value as Extract<ProceduralValue, { type: Type }>;
}

function layout(preset = "workshop", solver = "branch-and-bound") {
  const program = runProceduralNode("program", { preset }, {}).outputs.program;
  return runProceduralNode("layout", { solver }, { program }).outputs.layout;
}

function workshop() {
  const floor = layout();
  const facade = runProceduralNode("facade", {}, { layout: floor }).outputs.facade;
  return runProceduralNode("shell", {}, { layout: floor, facade });
}

function box(parameters = {}) {
  return output(runProceduralNode("box", parameters, {}), "geometry", "geometry");
}

describe("procedural nodes", () => {
  test("building nodes reproduce the existing solved shell and pitch", () => {
    const { program } = roomProgram(defaultDesign);
    const solved = solveRooms(program, defaultDesign.mode, defaultDesign.settings.budget);
    expect(solved.rooms).not.toBeNull();
    const rooms = solved.rooms!;
    const facade = westFacade(program, rooms, defaultDesign.settings.bay, defaultDesign.doorWidth);
    const { openings } = solveFacade(facade, defaultDesign.mode, defaultDesign.settings.budget);
    expect(openings).not.toBeNull();
    const expected = buildBuildingModel({ program, rooms, doors: solved.doors, facade, openings: openings!, doorWidth: defaultDesign.doorWidth });
    const shell = output(workshop(), "shell", "shell");
    expect(shell.value).toEqual(expected);
    const pitch = runProceduralNode("number", { value: 18 }, {}).outputs.value;
    const pitched = runProceduralNode("roof", { pitch: 45 }, { shell, pitch });
    expect(output(pitched, "geometry", "geometry").value).toEqual(pitchBuildingRoof(expected, 18));
    expect(pitched.summary).toContain("18°");
    expect(pitched.summary).toContain("quads");
  });

  test("room layout runs the guillotine solver for a custom serialized program", () => {
    const project = roomProgram({ ...defaultDesign, preset: "expanded" });
    const custom = runProceduralNode("program", { preset: "custom", project: serializeBuildingProject(project) }, {});
    expect(output(custom, "program", "program").value).toEqual(project.program);
    const solved = runProceduralNode("layout", { solver: "guillotine", budget: 100000 }, { program: custom.outputs.program });
    expect(output(solved, "layout", "layout").value.rooms).toHaveLength(5);
    expect(solved.summary).toContain("slicing optimum");
  });

  test("authored rooms and passages feed the same layout, façade and geometry operations", () => {
    const width = runProceduralNode("number", { value: 2 }, {}).outputs.value;
    const entry = runProceduralNode("room", { width: 4, y: 1 }, { width }).outputs.room;
    const start = runProceduralNode("program-start", {}, { entry }).outputs.program;
    const office = runProceduralNode("room", { depth: 1 }, { width }).outputs.room;
    const stores = runProceduralNode("room", {}, { width, x: width }).outputs.room;
    const assembly = runProceduralNode("room", { x: 2, y: 2 }, { width }).outputs.room;
    const first = runProceduralNode("program-append", {}, { program: start, room: office }).outputs.program;
    const second = runProceduralNode("program-append", {}, { program: first, room: stores }).outputs.program;
    const third = runProceduralNode("program-append", { alsoConnectTo: 3 }, { program: second, room: assembly });
    expect(output(third, "program", "program").value.passages).toEqual([[0, 1], [0, 2], [0, 3], [2, 3]]);
    expect(start?.type === "program" && start.value.rooms).toHaveLength(1);
    const solved = runProceduralNode("layout", {}, { program: third.outputs.program });
    expect(output(solved, "layout", "layout").value.doors).toHaveLength(5);
    const wall = runProceduralNode("facade", {}, { layout: solved.outputs.layout });
    const model = runProceduralNode("shell", {}, { layout: wall.outputs.layout, facade: wall.outputs.facade });
    expect(output(model, "geometry", "geometry").value.bounds).toEqual({ min: [0, -1, 0], max: [32, 13, 32] });
  });

  test("authored programs reject invalid envelopes, room sizes and passage indexes", () => {
    const entry = runProceduralNode("room", {}, {}).outputs.room;
    expect(() => runProceduralNode("program-start", { entranceY: 4 }, { entry })).toThrow("West entrance row lies outside");
    const program = runProceduralNode("program-start", {}, { entry }).outputs.program;
    expect(() => runProceduralNode("program-append", { connectTo: 2 }, { program, room: entry })).toThrow("existing room from 1 to 1");
    expect(() => runProceduralNode("program-append", { alsoConnectTo: 1 }, { program, room: entry })).toThrow("must connect to different rooms");
    const tooWide = runProceduralNode("room", { width: 5 }, {}).outputs.room;
    expect(() => runProceduralNode("program-append", {}, { program, room: tooWide })).toThrow("Room dimensions exceed");
    const tooFar = runProceduralNode("room", { x: 4 }, {}).outputs.room;
    expect(() => runProceduralNode("program-append", {}, { program, room: tooFar })).toThrow("Room target lies outside");
    const tooMuchArea = runProceduralNode("room", { width: 4, depth: 4 }, {}).outputs.room;
    expect(() => runProceduralNode("program-append", {}, { program, room: tooMuchArea })).toThrow("Combined room area exceeds");
  });

  test("shell detects a façade witness wired from a different frontage", () => {
    const workshop = layout();
    const courtyard = layout("courtyard");
    const result = runProceduralNode("facade", {}, { layout: courtyard });
    expect(() => runProceduralNode("shell", {}, { layout: workshop, facade: result.outputs.facade }))
      .toThrow("West elevation does not match the room frontage and entrance");
  });

  test("elevation repair exposes the corrected layout for shell assembly", () => {
    const floor = layout();
    expect(() => runProceduralNode("facade", { windowStart: 2 }, { layout: floor })).toThrow("West elevation has no solution");
    const repaired = runProceduralNode("facade", { windowStart: 2, repair: "on" }, { layout: floor });
    expect(repaired.outputs.layout).not.toEqual(floor);
    expect(output(repaired, "facade", "facade").value.openings[0].start).toBe(2);
    expect(() => runProceduralNode("shell", {}, { layout: repaired.outputs.layout, facade: repaired.outputs.facade })).not.toThrow();
    expect(() => runProceduralNode("shell", {}, { layout: floor, facade: repaired.outputs.facade })).toThrow("does not match");
  });

  test("math combines a connected operand with a literal and drives box geometry", () => {
    const a = runProceduralNode("number", { value: 3 }, {}).outputs.value;
    const math = runProceduralNode("math", { a: 12, b: 2, operation: "multiply" }, { a });
    expect(output(math, "value", "number").value).toBe(6);
    const result = runProceduralNode("box", { width: 9 }, { width: math.outputs.value });
    expect(output(result, "geometry", "geometry").value.bounds.max[0]).toBe(6);
    expect(() => runProceduralNode("math", { operation: "divide", b: 0 }, { a })).toThrow("requires a finite result");
  });

  test("rewiring geometry changes bounds while repeated components keep a named mesh role", () => {
    const footing = box({ width: 7, height: 0.3, role: "floor" });
    const post = box({ width: 0.25, height: 3, depth: 0.25, role: "post" });
    const repeated = output(runProceduralNode("repeat", { count: 4, spacing: 2 }, { geometry: post }), "geometry", "geometry");
    const merged = output(runProceduralNode("merge", {}, { a: footing, b: repeated }), "geometry", "geometry");
    const rewired = output(runProceduralNode("merge", {}, { a: footing, b: post }), "geometry", "geometry");
    expect(repeated.value.bounds.max).toEqual([6.25, 3, 0.25]);
    expect(merged.value.meshes.map(mesh => [mesh.id, mesh.quads.length])).toEqual([["floor", 6], ["post", 24]]);
    expect(rewired.value.meshes.map(mesh => [mesh.id, mesh.quads.length])).toEqual([["floor", 6], ["post", 6]]);
    expect(repeated.value.meshes[0].quads.slice(18).flat().every(index => index >= 24 && index < 32)).toBe(true);
    expect(post.value.meshes[0].vertices).toHaveLength(8);
  });

  test("merge preserves building units and translated geometry without changing the source", () => {
    const node = workshop();
    const geometry = output(node, "geometry", "geometry");
    const offset = runProceduralNode("number", { value: 10 }, {}).outputs.value;
    const translated = output(runProceduralNode("transform", {}, { geometry, x: offset }), "geometry", "geometry");
    const merged = output(runProceduralNode("merge", {}, { a: translated, b: box() }), "geometry", "geometry").value;
    expect(merged.metresPerUnit).toBe(1);
    expect(merged.bounds.min).toEqual([0, -0.25, 0]);
    expect(merged.bounds.max).toEqual([18, 3.25, 8]);
    expect(geometry.value.bounds.max).toEqual([32, 13, 32]);
  });

  test("rejects incompatible ports, invalid controls and oversized repeat products", () => {
    const geometry = box();
    expect(() => runProceduralNode("roof", {}, { shell: geometry })).toThrow("Input shell requires a shell connection");
    const width = runProceduralNode("number", { value: 0 }, {}).outputs.value;
    expect(() => runProceduralNode("box", {}, { width })).toThrow("Width (m) must be between");
    const result = runProceduralNode("repeat", { count: 64 }, { geometry });
    const group = runProceduralNode("repeat", { count: 64 }, { geometry: result.outputs.geometry });
    expect(() => runProceduralNode("repeat", { count: 64 }, { geometry: group.outputs.geometry })).toThrow("Assembly exceeds the limit");
  });
});

test("quarter turns around Y preserve metres, mesh topology and the input bounds", () => {
  const shape = box({width: 3, height: 2, depth: 4});
  const rotated = output(runProceduralNode("rotate", {axis:"y",angle:90}, {geometry:shape}), "geometry","geometry");
  expect(rotated.value.bounds.min[2]).toBeCloseTo(-3,12);
  expect(rotated.value.bounds.max[0]).toBeCloseTo(4,12);
  expect(rotated.value.bounds.max[1]).toBe(2);
  expect(rotated.value.meshes[0].quads).toEqual(shape.value.meshes[0].quads);
  const back=output(runProceduralNode("rotate",{axis:"y",angle:-90},{geometry:rotated}),"geometry","geometry");
  for (const [i,vertex] of shape.value.meshes[0].vertices.entries()) {
    for(let d=0;d<3;d++) expect(back.value.meshes[0].vertices[i][d]).toBeCloseTo(vertex[d],12);
  }
  expect(shape.value.bounds.min).toEqual([0,0,0]);
});

test("reflection reverses winding and keeps the original quad triangulation diagonal", () => {
  const shape=box({width:2,height:1,depth:3});
  const scaled=output(runProceduralNode("scale",{x:-2,y:3,z:1},{geometry:shape}),"geometry","geometry");
  expect(scaled.value.bounds.min).toEqual([-4,0,0]);
  expect(scaled.value.bounds.max).toEqual([0,3,3]);
  const [a,b,c,d]=shape.value.meshes[0].quads[0];
  expect(scaled.value.meshes[0].quads[0]).toEqual([a,d,c,b]);
  expect(()=>runProceduralNode("scale",{x:0},{geometry:shape})).toThrow(/nonzero/);
});
