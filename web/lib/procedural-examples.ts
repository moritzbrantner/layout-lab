import { roomProgram, type Design } from "./building-design";
import { serializeBuildingProject } from "./building-project";
import {
  createProceduralGraphNode,
  createProceduralGraphPreset,
  type ProceduralGraph,
} from "./procedural-graph";
import type { ProceduralNodeKind } from "./procedural-nodes";

const wire = (
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
) => ({
  id: [sourceNodeId, sourcePortId, targetNodeId, targetPortId].join("."),
  sourceNodeId,
  sourcePortId,
  targetNodeId,
  targetPortId,
});

function node(
  kind: ProceduralNodeKind,
  id: string,
  label: string,
  x: number,
  y: number,
  parameters: Record<string, string | number> = {},
) {
  return { ...createProceduralGraphNode(kind, id, { x, y }, parameters), label };
}

export function timberFrameGraph(): ProceduralGraph {
  return {
    nodes: [
      node("number", "span", "Frame span", 0, 0, { value: 3 }),
      node("box", "post", "Timber post", 0, 288, {
        width: 0.24,
        height: 2.8,
        depth: 0.24,
        role: "post",
      }),
      node("math", "length", "Beam length", 260, 0, { operation: "add", b: 0.24 }),
      node("repeat", "pair", "Pair of posts", 260, 288, { axis: "x", count: 2 }),
      node("box", "beam", "Crossbeam", 520, 0, { height: 0.28, depth: 0.24, role: "lintel" }),
      node("transform", "raise", "Seat on posts", 780, 0, { x: 0, y: 2.8, z: 0 }),
      node("merge", "frame", "Assemble frame", 520, 385),
      node("repeat", "row", "Repeat frames", 780, 415, { count: 4, axis: "z", spacing: 2.4 }),
      node("output", "output", "Timber arcade", 1040, 415),
    ],
    edges: [
      wire("span", "value", "length", "a"),
      wire("span", "value", "pair", "spacing"),
      wire("post", "geometry", "pair", "geometry"),
      wire("length", "value", "beam", "width"),
      wire("beam", "geometry", "raise", "geometry"),
      wire("raise", "geometry", "frame", "b"),
      wire("pair", "geometry", "frame", "a"),
      wire("frame", "geometry", "row", "geometry"),
      wire("row", "geometry", "output", "geometry"),
    ],
  };
}

export function graphFromDesign(design: Design): ProceduralGraph {
  if (!design.linked) throw Error("Choose a linked building elevation to compose this design.");
  const graph = createProceduralGraphPreset("building");
  const parameters: Record<string, Record<string, string | number>> = {
    program: {
      preset: design.preset,
      seed: design.settings.seed,
      width: design.settings.width,
      project: design.custom ? serializeBuildingProject(roomProgram(design)) : "",
    },
    layout: { solver: design.mode, budget: design.settings.budget },
    facade: {
      solver: design.mode,
      budget: design.settings.budget,
      bay: design.settings.bay,
      doorWidth: String(design.doorWidth),
      windowStart: design.windowStart ?? -1,
      repair: design.repair ? "on" : "off",
    },
    roof: { pitch: design.pitch },
    number: { value: design.pitch },
  };
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      parameters[n.id]
        ? { ...n, data: { parameters: { ...n.data?.parameters, ...parameters[n.id] } } }
        : n,
    ),
    edges: graph.edges.map((edge) =>
      edge.targetNodeId === "shell" && edge.targetPortId === "layout"
        ? wire("facade", "layout", "shell", "layout")
        : edge,
    ),
  };
}

export function roomStudioGraph(): ProceduralGraph {
  return {
    nodes: [
      node("room", "entry", "Entry studio", 0, 0, { width: 2, depth: 2, x: 0, y: 0 }),
      node("room", "store", "Stores", 0, 423, { width: 1, depth: 2, x: 2, y: 0 }),
      node("program-start", "start", "Set envelope", 260, 0, { width: 3, depth: 2, entranceY: 0 }),
      node("program-append", "add", "Connect stores", 520, 0, { connectTo: 1 }),
      node("layout", "layout", "Solve rooms", 780, 0),
      node("facade", "facade", "Fit west windows", 1040, 0),
      node("shell", "shell", "Make walls", 260, 430),
      node("roof", "roof", "Pitch roof", 520, 430, { pitch: 24 }),
      node("output", "output", "Studio", 780, 430),
    ],
    edges: [
      wire("entry", "room", "start", "entry"),
      wire("start", "program", "add", "program"),
      wire("store", "room", "add", "room"),
      wire("add", "program", "layout", "program"),
      wire("layout", "layout", "facade", "layout"),
      wire("facade", "layout", "shell", "layout"),
      wire("facade", "facade", "shell", "facade"),
      wire("shell", "shell", "roof", "shell"),
      wire("roof", "geometry", "output", "geometry"),
    ],
  };
}

/** Sample and draw the same measured patch, then place the stake origin at the measured height. */
export function terrainSurveyGraph(): ProceduralGraph {
  return {
    nodes: [
      node("terrain-patch", "patch", "Delving Heights crop", 0, 15),
      node("number", "x", "Site X", 0, 215, { value: 33 }),
      node("number", "z", "Site Z", 0, 410, { value: 15 }),
      node("terrain-mesh", "ground", "Triangulate ground", 270, 0),
      node("terrain-height", "sample", "Sample elevation", 270, 215),
      node("box", "stake", "Survey stake", 540, 0, { width: 0.6, height: 4, depth: 0.6, role: "post" }),
      node("transform", "place", "Place stake", 540, 350, { x: 0, y: 0, z: 0 }),
      node("merge", "merge", "Ground and stake", 810, 15),
      node("output", "output", "Terrain survey", 1080, 15),
    ],
    edges: [
      wire("patch", "terrain", "ground", "terrain"),
      wire("patch", "terrain", "sample", "terrain"),
      wire("x", "value", "sample", "x"),
      wire("z", "value", "sample", "z"),
      wire("x", "value", "place", "x"),
      wire("z", "value", "place", "z"),
      wire("sample", "height", "place", "y"),
      wire("stake", "geometry", "place", "geometry"),
      wire("ground", "geometry", "merge", "a"),
      wire("place", "geometry", "merge", "b"),
      wire("merge", "geometry", "output", "geometry"),
    ],
  };
}
