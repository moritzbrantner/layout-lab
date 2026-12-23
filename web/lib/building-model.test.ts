import { expect, test } from "bun:test";
import {
  buildBuildingModel,
  buildingObj,
  prepareBuildingShell,
  type BuildingInput,
  type BuildingModel,
  type BuildingVertex,
} from "./building-model";
import { solveFacade } from "./facade-layout";
import { westFacade } from "./room-facade";
import { planDoors, roomFixture, solveRooms, type Program, type Room } from "./room-layout";

function inputFor(rooms: Room[], passages: Program["passages"], depth = 4): BuildingInput {
  const program: Program = {
    width: 4,
    depth,
    entranceY: 0,
    rooms: rooms.map(({ x, y, width, depth }) => ({ width, depth, target: { x, y } })),
    passages,
  };
  const facade = westFacade(program, rooms, 8);
  const { openings } = solveFacade(facade, "branch-and-bound", 1000);
  if (!openings) {
    throw new Error("Expected a solved west façade");
  }
  return { program, rooms, doors: planDoors(program, rooms), facade, openings };
}

const ell = () =>
  inputFor(
    [
      { x: 0, y: 0, width: 1, depth: 2 },
      { x: 1, y: 0, width: 1, depth: 1 },
    ],
    [[0, 1]],
  );

/** Ray cast from a point along positive X. Probes avoid mesh edges. Material
 * boundaries are irrelevant because the wall roles together form one shell. */
function crossings(
  model: BuildingModel,
  [x, y, z]: BuildingVertex,
  layer: "wall" | "floor" | "roof",
) {
  return model.meshes
    .filter(({ material }) =>
      layer === "wall" ? material !== "floor" && material !== "roof" : material === layer,
    )
    .flatMap(({ vertices, quads }) =>
      quads.flatMap((quad) => {
        const corners = quad.map((i) => vertices[i]);
        const plane = corners[0][0];
        if (plane <= x || corners.some((v) => v[0] !== plane)) {
          return [];
        }
        const ys = corners.map((v) => v[1]),
          zs = corners.map((v) => v[2]);
        return Math.min(...ys) < y &&
          y < Math.max(...ys) &&
          Math.min(...zs) < z &&
          z < Math.max(...zs)
          ? [plane]
          : [];
      }),
    )
    .sort((a, b) => a - b);
}

const contains = (model: BuildingModel, point: BuildingVertex, layer: "wall" | "floor" | "roof") =>
  crossings(model, point, layer).length % 2 === 1;

test("flat slab coverage matches occupied cells including a concave notch and a courtyard", () => {
  const courtyard = inputFor(
    [
      { x: 0, y: 0, width: 1, depth: 3 },
      { x: 1, y: 0, width: 2, depth: 1 },
      { x: 2, y: 1, width: 1, depth: 2 },
      { x: 1, y: 2, width: 1, depth: 1 },
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
  for (const input of [ell(), courtyard]) {
    const model = buildBuildingModel(input);
    expect(model.roof).toEqual({ kind: "flat", bottom: 12, top: 13 });
    for (let x = 0; x < input.program.width; x++) {
      for (let y = 0; y < input.program.depth; y++) {
        const occupied = input.rooms.some(
          (r) => r.x <= x && x < r.x + r.width && r.y <= y && y < r.y + r.depth,
        );
        expect(contains(model, [x * 8 + 4.25, -0.5, y * 8 + 4.25], "floor")).toBe(occupied);
        expect(contains(model, [x * 8 + 4.25, 12.5, y * 8 + 4.25], "roof")).toBe(occupied);
      }
    }
    for (const mesh of model.meshes.filter((m) => m.id === "floor" || m.id === "roof")) {
      const directedEdges = new Map<string, number>();
      for (const quad of mesh.quads) {
        for (const [i, start] of quad.entries()) {
          const key = `${start},${quad[(i + 1) % quad.length]}`;
          directedEdges.set(key, (directedEdges.get(key) ?? 0) + 1);
        }
      }
      for (const [key, count] of directedEdges) {
        expect(count).toBe(1);
        expect(directedEdges.get(key.split(",").reverse().join(","))).toBe(1);
      }
    }
  }
});

test("walls have a single partition, passable doors, and the original west window reveals", () => {
  const input = ell();
  const model = buildBuildingModel(input);
  // One crossing pair for each of the west wall, shared partition, and east wall.
  expect(crossings(model, [-1, 2, 1.25], "wall")).toEqual([0, 1, 7.5, 8.5, 15, 16]);
  // The paired door gaps align through both walls at the cell centre.
  expect(crossings(model, [-1, 2, 4.25], "wall")).toEqual([15, 16]);
  expect(crossings(model, [-1, 9.5, 4.25], "wall")).toEqual([0, 1, 7.5, 8.5, 15, 16]);
  // The notch is open and both exposed sides join through the reentrant corner.
  expect(crossings(model, [-1, 2, 10.25], "wall")).toEqual([0, 1, 7, 8]);
  for (const point of [
    [7.25, 2, 7.25],
    [7.25, 2, 8.25],
    [8.25, 2, 7.25],
  ] as const) {
    expect(contains(model, point, "wall")).toBe(true);
  }
  expect(contains(model, [8.25, 2, 8.25], "wall")).toBe(false);
  for (const span of input.openings) {
    const z = span.start + 0.25;
    expect(contains(model, [0.25, 3.75, z], "wall")).toBe(true);
    expect(contains(model, [0.25, 5.25, z], "wall")).toBe(false);
    expect(contains(model, [0.25, 8.25, z], "wall")).toBe(true);
  }
  expect(contains(model, [0.25, 2, 0.25], "wall")).toBe(true);
});

test("cuts a door through a partition parallel to the X axis, without opening adjacent cells", () => {
  const model = buildBuildingModel(
    inputFor(
      [
        { x: 0, y: 0, width: 2, depth: 2 },
        { x: 0, y: 2, width: 2, depth: 2 },
      ],
      [[0, 1]],
    ),
  );
  expect(contains(model, [4.25, 2, 15.75], "wall")).toBe(false);
  expect(contains(model, [4.25, 2, 16.25], "wall")).toBe(false);
  expect(contains(model, [4.25, 9.5, 16.25], "wall")).toBe(true);
  expect(contains(model, [12.25, 2, 16.25], "wall")).toBe(true);
});

test("preserves the west frontage gap when the rooms connect farther east", () => {
  const model = buildBuildingModel(
    inputFor(
      [
        { x: 0, y: 0, width: 1, depth: 2 },
        { x: 1, y: 0, width: 1, depth: 5 },
        { x: 0, y: 3, width: 1, depth: 2 },
      ],
      [
        [0, 1],
        [1, 2],
      ],
      5,
    ),
  );
  expect(crossings(model, [-1, 2, 20.25], "wall")).toEqual([8, 9, 15, 16]);
  expect(contains(model, [4.25, 12.5, 20.25], "roof")).toBe(false);
  expect(contains(model, [12.25, 12.5, 20.25], "roof")).toBe(true);
});

test("rejects mismatched façade and room witnesses", () => {
  const input = ell();
  expect(() =>
    buildBuildingModel({ ...input, facade: { ...input.facade, door: { start: 4, end: 6 } } }),
  ).toThrow("West elevation");
  expect(() => buildBuildingModel({ ...input, doors: input.doors.slice(0, 1) })).toThrow(
    "Missing door",
  );
});

test("exports repeatable named OBJ groups, outward winding and metre-scale vertices", () => {
  const input = ell();
  const model = buildBuildingModel(input);
  const obj = buildingObj(model);
  expect(buildingObj(buildBuildingModel({ ...input, doors: [...input.doors].reverse() }))).toBe(
    obj,
  );
  const vertices: number[][] = [];
  const names: string[] = [];
  let first = 1;
  for (const line of obj.trim().split("\n")) {
    const [command, ...args] = line.split(" ");
    if (command === "o") {
      names.push(args[0]);
      first = vertices.length + 1;
    } else if (command === "v") {
      vertices.push(args.map(Number));
    } else if (command === "f") {
      expect(new Set(args).size).toBe(4);
      for (const arg of args.map(Number)) {
        expect(arg).toBeGreaterThanOrEqual(first);
        expect(arg).toBeLessThanOrEqual(vertices.length);
      }
    }
  }
  expect(new Set(names)).toEqual(
    new Set(["floor", "exterior-wall", "interior-wall", "post", "sill", "lintel", "roof"]),
  );
  expect(names.length).toBe(new Set(names).size);
  expect(vertices).toContainEqual([4, 3.25, 0]);
  expect(model.bounds).toEqual({ min: [0, -1, 0], max: [16, 13, 16] });

  for (const mesh of model.meshes.filter((m) => m.id === "floor" || m.id === "roof")) {
    for (const face of mesh.quads) {
      const [a, b, c] = face.map((i) => mesh.vertices[i]);
      if (a[1] === b[1] && b[1] === c[1]) {
        const normalY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        expect(Math.sign(normalY)).toBe(a[1] === (mesh.id === "floor" ? 0 : 13) ? 1 : -1);
      }
    }
  }
});

test("builds from a solved seeded room and west façade witness", () => {
  const program = roomFixture(5, 6);
  const plan = solveRooms(program, "branch-and-bound", 10000);
  if (!plan.rooms) {
    throw new Error("Expected a solved floor plan");
  }
  const { rooms } = plan;
  const facade = westFacade(program, rooms, 8);
  const wall = solveFacade(facade, "branch-and-bound", 10000);
  if (!wall.openings) {
    throw new Error("Expected a solved west façade");
  }
  const model = buildBuildingModel({
    program,
    rooms,
    doors: plan.doors,
    facade,
    openings: wall.openings,
  });
  expect(model.meshes.some((mesh) => mesh.id === "roof")).toBe(true);
});

test("relocating a west window preserves the compiled shell substrates and matches full assembly", () => {
  const input = inputFor([{ x: 0, y: 0, width: 2, depth: 3 }], [], 3);
  const compiled = prepareBuildingShell(input);
  const first = compiled.withWestElevation(input.facade, input.openings);
  const alternative = {
    ...input.facade,
    windows: input.facade.windows.map((w) => ({ ...w, lockedStart: 18 })),
  };
  const { openings } = solveFacade(alternative, "branch-and-bound", 1000);
  if (!openings) throw Error("Reference case must admit an alternate window.");
  expect(openings).not.toEqual(input.openings);
  const second = compiled.withWestElevation(alternative, openings);
  expect(second).toEqual(buildBuildingModel({ ...input, facade: alternative, openings }));
  for (const role of ["floor", "roof"]) {
    const mesh = first.meshes.find((m) => m.id === role);
    expect(second.meshes.find((m) => m.id === role)).toBe(mesh);
  }
  expect(second.meshes.find((m) => m.id === "lintel")).not.toEqual(
    first.meshes.find((m) => m.id === "lintel"),
  );
});

test("1 m doorway opens both exterior and partition without moving slabs", () => {
  const input = ell();
  const facade = westFacade(input.program, input.rooms, 8, 4);
  const solved = solveFacade(facade, "branch-and-bound", 1000);
  if (!solved.openings) throw new Error("Expected 1 m door to fit");
  const openings = solved.openings;
  const narrow = buildBuildingModel(input);
  const wide = buildBuildingModel({ ...input, facade, openings, doorWidth: 4 });
  // 2.25 units lies inside the four-unit opening but outside the old two-unit opening.
  for (const x of [0.25, 8]) {
    expect(contains(narrow, [x, 2, 2.25], "wall")).toBe(true);
    expect(contains(wide, [x, 2, 2.25], "wall")).toBe(false);
    expect(contains(wide, [x, 2, 1.75], "wall")).toBe(true);
    expect(contains(wide, [x, 9.5, 2.25], "wall")).toBe(true);
  }
  expect(wide.meshes.filter((m) => m.id === "floor" || m.id === "roof")).toEqual(
    narrow.meshes.filter((m) => m.id === "floor" || m.id === "roof"),
  );
  expect(() => buildBuildingModel({ ...input, facade, openings })).toThrow("West elevation");
  expect(() => prepareBuildingShell({ ...input, doorWidth: 3 })).toThrow("Door width");
  expect(() =>
    buildBuildingModel({
      ...input,
      doorWidth: 4,
      facade: { ...facade, posts: [...facade.posts, { start: 3, end: 4 }] },
      openings,
    }),
  ).toThrow("post");
});
