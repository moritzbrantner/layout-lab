import { describe, expect, test } from "bun:test";

import {
  createProceduralGraphNode,
  createProceduralGraphPreset,
  parseProceduralGraph,
  serializeProceduralGraph,
  validateProceduralConnection,
} from "./procedural-graph";
import { createProceduralGraphRunner } from "./procedural-graph-run";

describe("procedural workflow", () => {
  test("bakes the building preset through its shared workflow and previews intermediate geometry", async () => {
    const graph = createProceduralGraphPreset("building");
    const result = await createProceduralGraphRunner()(graph, { outputNodeId: "shell" });

    expect(result.status).toBe("succeeded");
    expect(result.outputNodeId).toBe("shell");
    expect(result.nodeResults.program).toMatchObject({ status: "succeeded", outputs: { program: { type: "program" } } });
    expect(result.nodeResults.facade).toMatchObject({ status: "succeeded", outputs: { facade: { type: "facade" } } });
    expect(result.model?.meshes.some((mesh) => mesh.material === "roof")).toBe(true);
    const roof = result.nodeResults.roof;
    expect(roof.status).toBe("succeeded");
    if (roof.status !== "succeeded" || !roof.model || !result.model) throw new Error("Missing geometry");
    expect(roof.model.bounds.max[1]).toBeGreaterThan(result.model.bounds.max[1]);
  });

  test("reuses unchanged branches and recomputes affected geometry after an edit", async () => {
    const run = createProceduralGraphRunner();
    const graph = createProceduralGraphPreset("shapes");
    const first = await run(graph);
    expect(first.status).toBe("succeeded");
    expect(first.reusedNodeCount).toBe(0);
    expect(first.model?.meshes.flatMap((mesh) => mesh.quads)).toHaveLength(24);

    const graphMoved = { ...graph, nodes: graph.nodes.map((node) => ({ ...node, x: node.x + 14 })) };
    expect((await run(graphMoved)).reusedNodeCount).toBe(graph.nodes.length);

    const editedGraph = {
      ...graph,
      nodes: graph.nodes.map((node) => node.kind === "repeat"
        ? { ...node, data: { parameters: { ...node.data?.parameters, count: 2 } } }
        : node),
    };
    const edited = await run(editedGraph);
    expect(edited.status).toBe("succeeded");
    expect(edited.nodeResults.box).toMatchObject({ status: "succeeded", reused: true });
    expect(edited.nodeResults.transform).toMatchObject({ status: "succeeded", reused: true });
    expect(edited.nodeResults.repeat).toMatchObject({ status: "succeeded", reused: false });
    expect(edited.nodeResults.merge).toMatchObject({ status: "succeeded", reused: false });
    expect(edited.nodeResults.output).toMatchObject({ status: "succeeded", reused: false });
    expect(edited.model?.meshes.flatMap((mesh) => mesh.quads)).toHaveLength(18);
  });

  test("routes a computed number through a connection into geometry", async () => {
    const number = createProceduralGraphNode("number", "length-source", { x: 0, y: 0 }, { value: 3 });
    const math = createProceduralGraphNode("math", "length", { x: 280, y: 0 }, { operation: "add", b: 2 });
    const box = createProceduralGraphNode("box", "tile", { x: 560, y: 0 }, { width: 1 });
    const graph = {
      nodes: [number, math, box],
      edges: [
        { id: "number-to-math", sourceNodeId: number.id, sourcePortId: "value", targetNodeId: math.id, targetPortId: "a" },
        { id: "math-to-box", sourceNodeId: math.id, sourcePortId: "value", targetNodeId: box.id, targetPortId: "width" },
      ],
    };

    const result = await createProceduralGraphRunner()(graph, { outputNodeId: box.id });
    expect(result.status).toBe("succeeded");
    expect(result.model?.bounds.max[0]).toBe(5);
    expect(result.nodeResults.length).toMatchObject({ status: "succeeded", outputs: { value: { type: "number", value: 5 } } });
  });

  test("validates incompatible, occupied and cyclic connections and allows rewiring", () => {
    const graph = createProceduralGraphPreset("shapes");
    const occupied = { sourceNodeId: "box", sourcePortId: "geometry", targetNodeId: "merge", targetPortId: "b" };
    expect(validateProceduralConnection(graph, occupied).valid).toBe(false);
    const replacing = graph.edges.find((edge) => edge.targetNodeId === "merge" && edge.targetPortId === "b");
    expect(validateProceduralConnection(graph, occupied, replacing?.id)).toEqual({ valid: true });

    const cycle = { sourceNodeId: "output", sourcePortId: "geometry", targetNodeId: "transform", targetPortId: "geometry" };
    expect(validateProceduralConnection(graph, cycle).reason).toBe("cycle");

    const mismatch = { sourceNodeId: "box", sourcePortId: "geometry", targetNodeId: "repeat", targetPortId: "count" };
    expect(validateProceduralConnection(graph, mismatch).reason).toBe("type-mismatch");
    const imported = JSON.parse(serializeProceduralGraph(graph));
    imported.document.edges.push({ id: "mismatch", ...mismatch });
    expect(() => parseProceduralGraph(JSON.stringify(imported))).toThrow();
  });

  test("round-trips an unfinished draft with parameters, positions, and viewport", async () => {
    const tile = createProceduralGraphNode("box", "custom-box", { x: 148, y: -76 }, { width: 7 });
    const output = { ...createProceduralGraphNode("output", "custom-output", { x: 500, y: 180 }), minimized: true };
    const graph = { nodes: [tile, output], edges: [], viewport: { x: 20, y: 40, zoom: 0.9 } };
    const imported = parseProceduralGraph(serializeProceduralGraph(graph));
    expect(imported.nodes).toEqual(graph.nodes);
    expect(imported.viewport).toEqual(graph.viewport);

    const result = await createProceduralGraphRunner()(imported);
    expect(result.status).toBe("failed");
    expect(result.message).toMatch(/Geometry.*requires at least 1 connection/);
  });
});
