import { expect, test } from "bun:test";
import { defaultDesign, roomProgram } from "./building-design";
import { createProceduralGraphRunner } from "./procedural-graph-run";
import { parseProceduralGraph, serializeProceduralGraph } from "./procedural-graph";
import { insertProceduralBranch, upstreamBranch } from "./procedural-fragments";
import {
  graphFromDesign,
  roomStudioGraph,
  terrainSurveyGraph,
  timberFrameGraph,
} from "./procedural-examples";

test("the frame uses one span to set beam length and post spacing while row spacing is independent", async () => {
  const graph = timberFrameGraph(),
    run = createProceduralGraphRunner();
  const first = await run(graph);
  expect(first.status).toBe("succeeded");
  expect(first.model?.meshes.find((mesh) => mesh.material === "post")?.quads).toHaveLength(8 * 6);
  expect(first.model?.meshes.find((mesh) => mesh.material === "lintel")?.quads).toHaveLength(4 * 6);
  expect(first.model?.bounds.max[0]).toBeCloseTo(3.24);
  expect(first.model?.bounds.max[1]).toBeCloseTo(3.08);
  expect(first.model?.bounds.max[2]).toBeCloseTo(7.44);
  const changed = await run({
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === "span" ? { ...n, data: { parameters: { value: 5 } } } : n)),
  });
  expect(changed.model?.bounds.max[0]).toBeCloseTo(5.24);
  expect(changed.model?.bounds.max[1]).toEqual(first.model?.bounds.max[1]);
  expect(changed.nodeResults.post).toMatchObject({ status: "succeeded", reused: true });
});

test("room nodes supply explicit target rectangles and adjacency to actual solvers", async () => {
  const run = await createProceduralGraphRunner()(roomStudioGraph());
  expect(run.status).toBe("succeeded");
  expect(run.nodeResults.add).toMatchObject({
    outputs: { program: { value: { width: 3, depth: 2, passages: [[0, 1]] } } },
  });
  expect(run.nodeResults.layout).toMatchObject({
    outputs: {
      layout: {
        value: {
          rooms: [
            { x: 0, y: 0, width: 2, depth: 2 },
            { x: 2, y: 0, width: 1, depth: 2 },
          ],
        },
      },
    },
  });
});

test("custom repaired design can cross from the solver to a saved executable graph", async () => {
  const project = roomProgram(defaultDesign);
  const graph = graphFromDesign({
    ...defaultDesign,
    preset: "custom",
    custom: project,
    pitch: 18,
    windowStart: 2,
    repair: true,
  });
  const result = await createProceduralGraphRunner()(
    parseProceduralGraph(serializeProceduralGraph(graph)),
  );
  expect(result.status).toBe("succeeded");
  expect(result.nodeResults.roof).toMatchObject({
    status: "succeeded",
    summary: expect.stringContaining("18°"),
  });
});

test("a saved upstream branch inserts with fresh IDs and all internal connections", async () => {
  const original = timberFrameGraph();
  const sub = upstreamBranch(original, "frame");
  expect(sub.nodes.map((n) => n.id).sort()).toEqual([
    "beam",
    "frame",
    "length",
    "pair",
    "post",
    "raise",
    "span",
  ]);
  const pasted = insertProceduralBranch(original, parseProceduralGraph(serializeProceduralGraph(sub)));
  expect(new Set(pasted.graph.nodes.map((n) => n.id)).size).toBe(
    original.nodes.length + sub.nodes.length,
  );
  const copied = pasted.graph.nodes.filter((n) => !original.nodes.some((o) => o.id === n.id));
  const copiedIds = new Set(copied.map((n) => n.id));
  const internal = pasted.graph.edges.filter(
    (e) => copiedIds.has(e.sourceNodeId) && copiedIds.has(e.targetNodeId),
  );
  expect(internal).toHaveLength(sub.edges.length);
  expect((await createProceduralGraphRunner()(pasted.graph)).model?.bounds).toEqual(
    (await createProceduralGraphRunner()(original)).model?.bounds,
  );
});

test("the survey places the stake origin on the cropped terrain and preserves its measured terrain triangles", async () => {
  const graph = terrainSurveyGraph();
  const run = createProceduralGraphRunner();
  const result = await run(parseProceduralGraph(serializeProceduralGraph(graph)));
  expect(result.status).toBe("succeeded");
  const terrain = result.model?.meshes.find((mesh) => mesh.material === "terrain");
  expect(terrain?.triangles).toHaveLength(2 * 11 * 11);
  const marker = result.model?.meshes.find((mesh) => mesh.material === "post");
  expect(marker?.vertices[0]?.[0]).toBe(33);
  expect(marker?.vertices[0]?.[2]).toBe(15);
  // Barycentric weights for the selected triangle's three registered millimetre readings.
  expect(marker?.vertices[0]?.[1]).toBeCloseTo((48720 + 2 * 48770 + 46680) / 4000, 10);
  const moved = await run({
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === "x" ? { ...n, data: { parameters: { value: 38 } } } : n)),
  });
  expect(moved.nodeResults.ground).toMatchObject({ status: "succeeded", reused: true });
  expect(moved.nodeResults.place).toMatchObject({ status: "succeeded", reused: false });
  expect(moved.model?.meshes.find((mesh) => mesh.material === "post")?.vertices[0]?.[1]).not.toBe(
    marker?.vertices[0]?.[1],
  );
});
