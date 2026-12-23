import type { Facade, Span } from "./facade-layout";
import { inspectRooms, roomNeighbors, type Door, type Program, type Room } from "./room-layout";
import { assembleWall, doorSpan, wallDimensions } from "./wall-assembly";

export type BuildingMaterial =
  | "floor"
  | "exterior-wall"
  | "interior-wall"
  | "post"
  | "sill"
  | "lintel"
  | "roof";
export type BuildingVertex = readonly [x: number, y: number, z: number];
export type BuildingQuad = readonly [number, number, number, number];
export type BuildingMesh = {
  readonly id: BuildingMaterial;
  readonly material: BuildingMaterial;
  readonly vertices: readonly BuildingVertex[];
  /** Zero-based local vertex indices, counterclockwise from the outside. */
  readonly quads: readonly BuildingQuad[];
};
/** Coordinates and bounds use wall assembly units. Multiply by metresPerUnit for metre-based renderers. */
export type BuildingModel = {
  readonly meshes: readonly BuildingMesh[];
  readonly metresPerUnit: number;
  readonly bounds: { readonly min: BuildingVertex; readonly max: BuildingVertex };
  readonly roof: { readonly kind: "flat" | "gable"; readonly bottom: number; readonly top: number };
};
export type BuildingInput = {
  program: Program;
  rooms: Room[];
  doors: Door[];
  /** The solved westFacade for these rooms, including any locked window requests. */
  facade: Facade;
  openings: Span[];
  doorWidth?: number;
};

type Solid = { min: BuildingVertex; max: BuildingVertex; material: BuildingMaterial };
type MeshBuilder = {
  vertices: BuildingVertex[];
  quads: BuildingQuad[];
  indices: Map<string, number>;
};
const axes = [0, 1, 2] as const;
const signs = [-1, 1] as const;
// The westFacade contract uses eight assembly units per room-grid cell.
const cellSize = 8;
const metresPerUnit = 0.25;
const { height, thickness, doorHead } = wallDimensions;
const roof = { kind: "flat", bottom: height, top: height + thickness } as const;

const pointKey = (x: number, z: number) => `${x},${z}`;
const edgeKey = (axis: 0 | 2, plane: number, start: number) => `${axis},${plane},${start}`;

function wallSolid(
  axis: 0 | 2,
  across: Span,
  along: Span,
  bottom: number,
  top: number,
  material: BuildingMaterial,
): Solid {
  if (axis === 0) {
    return {
      min: [across.start, bottom, along.start],
      max: [across.end, top, along.end],
      material,
    };
  }
  return { min: [along.start, bottom, across.start], max: [along.end, top, across.end], material };
}

/** Extract the outside of a box union on coordinate-compressed cuts. A solid
 * listed earlier owns the material at junctions. Adjacent solids share no faces. */
function surface(solids: Solid[]): BuildingMesh[] {
  const cuts = axes.map((axis) =>
    [...new Set(solids.flatMap((s) => [s.min[axis], s.max[axis]]))].sort((a, b) => a - b),
  );
  const indices = cuts.map((values) => new Map(values.map((value, i) => [value, i])));
  const occupied = new Map<string, BuildingMaterial>();
  for (const { min, max, material } of solids) {
    for (let x = indices[0].get(min[0])!; x < indices[0].get(max[0])!; x++) {
      for (let y = indices[1].get(min[1])!; y < indices[1].get(max[1])!; y++) {
        for (let z = indices[2].get(min[2])!; z < indices[2].get(max[2])!; z++) {
          const key = `${x},${y},${z}`;
          if (!occupied.has(key)) {
            occupied.set(key, material);
          }
        }
      }
    }
  }

  const meshes = new Map<BuildingMaterial, MeshBuilder>();
  function vertexIndex(mesh: MeshBuilder, vertex: BuildingVertex) {
    const key = vertex.join(",");
    const existing = mesh.indices.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const index = mesh.vertices.length;
    mesh.vertices.push(vertex);
    mesh.indices.set(key, index);
    return index;
  }

  for (const [key, material] of occupied) {
    const [x, y, z] = key.split(",").map(Number);
    const cell: BuildingVertex = [x, y, z];
    let mesh = meshes.get(material);
    if (!mesh) {
      mesh = { vertices: [], quads: [], indices: new Map() };
      meshes.set(material, mesh);
    }
    for (const axis of axes) {
      const u = axes[(axis + 1) % 3],
        v = axes[(axis + 2) % 3];
      for (const sign of signs) {
        const neighbor = [...cell];
        neighbor[axis] += sign;
        if (occupied.has(neighbor.join(","))) {
          continue;
        }
        const corner = (du: number, dv: number): BuildingVertex => {
          const p: [number, number, number] = [0, 0, 0];
          p[axis] = cuts[axis][cell[axis] + (sign > 0 ? 1 : 0)];
          p[u] = cuts[u][cell[u] + du];
          p[v] = cuts[v][cell[v] + dv];
          return p;
        };
        const a = vertexIndex(mesh, corner(0, 0));
        const b = vertexIndex(mesh, corner(1, 0));
        const c = vertexIndex(mesh, corner(1, 1));
        const d = vertexIndex(mesh, corner(0, 1));
        mesh.quads.push(sign > 0 ? [a, b, c, d] : [a, d, c, b]);
      }
    }
  }
  return [...meshes].flatMap(([material, { vertices, quads }]) =>
    quads.length ? [{ id: material, material, vertices, quads }] : [],
  );
}

/**
 * Build from a bounded room solution and its solved linked west façade.
 * Plan X maps to world X, plan Y maps to world Z, and world Y=0 is the finished floor.
 * Each role has a stable mesh ID. Hide the roof mesh for an interior view.
 * Floor and roof are independent closed slabs with no overhang. They meet the
 * wall shell at its bottom and top planes. Openings are empty through the wall.
 */
export function prepareBuildingShell({
  program,
  rooms,
  doors,
  doorWidth = 2,
}: Pick<BuildingInput, "program" | "rooms" | "doors" | "doorWidth">) {
  const entryDoor = doorSpan((program.entranceY + 0.5) * cellSize, doorWidth);
  roomNeighbors(program);
  const { errors } = inspectRooms(program, rooms, doors);
  if (errors.length) {
    throw new RangeError(errors.join(", "));
  }

  const frontage = rooms.filter((r) => r.x === 0);
  const occupied = new Map<string, number>();
  for (const [i, room] of rooms.entries()) {
    for (let x = room.x; x < room.x + room.width; x++) {
      for (let z = room.y; z < room.y + room.depth; z++) {
        occupied.set(pointKey(x, z), i);
      }
    }
  }

  const doorEdges = new Set(
    doors.map(({ from, to }) =>
      from.x === to.x
        ? edgeKey(2, Math.max(from.y, to.y), from.x)
        : edgeKey(0, Math.max(from.x, to.x), from.y),
    ),
  );
  const exterior: Solid[] = [];
  const interior: Solid[] = [];
  const vertices = new Set<string>();
  for (const [key, owner] of occupied) {
    const [x, z] = key.split(",").map(Number);
    for (const axis of [0, 2] as const) {
      for (const sign of signs) {
        const neighbor =
          axis === 0 ? occupied.get(pointKey(x + sign, z)) : occupied.get(pointKey(x, z + sign));
        const cell = axis === 0 ? x : z;
        const along = axis === 0 ? z : x;
        const boundary = cell + (sign > 0 ? 1 : 0);
        const plane = boundary * cellSize;
        const start = along * cellSize;
        const end = start + cellSize;
        if (neighbor === undefined) {
          if (axis !== 0 || boundary !== 0) {
            const across =
              sign > 0
                ? { start: plane - thickness, end: plane }
                : { start: plane, end: plane + thickness };
            exterior.push(wallSolid(axis, across, { start, end }, 0, height, "exterior-wall"));
          }
        } else if (sign > 0 && neighbor !== owner) {
          const across = { start: plane - thickness / 2, end: plane + thickness / 2 };
          if (doorEdges.has(edgeKey(axis, boundary, along))) {
            const center = (start + end) / 2;
            const { start: left, end: right } = doorSpan(center, doorWidth);
            interior.push(
              wallSolid(axis, across, { start, end: left }, 0, height, "interior-wall"),
              wallSolid(axis, across, { start: left, end: right }, doorHead, height, "lintel"),
              wallSolid(axis, across, { start: right, end }, 0, height, "interior-wall"),
            );
          } else {
            interior.push(wallSolid(axis, across, { start, end }, 0, height, "interior-wall"));
          }
        }
      }
    }
    for (const dx of [0, 1]) {
      for (const dz of [0, 1]) {
        vertices.add(pointKey(x + dx, z + dz));
      }
    }
  }

  // At a reentrant corner the two inward strips meet across a square
  // in the occupied quadrant diagonally opposite the void.
  for (const key of vertices) {
    const [x, z] = key.split(",").map(Number);
    const quadrants = [
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
    ];
    const empty = quadrants.filter(([dx, dz]) => !occupied.has(pointKey(x + dx, z + dz)));
    if (empty.length === 1) {
      const [dx, dz] = empty[0];
      const minX = x * cellSize + (dx === 0 ? -thickness : 0);
      const minZ = z * cellSize + (dz === 0 ? -thickness : 0);
      exterior.push({
        min: [minX, 0, minZ],
        max: [minX + thickness, height, minZ + thickness],
        material: "exterior-wall",
      });
    }
  }

  function slab(bottom: number, top: number, material: "floor" | "roof") {
    return surface(
      rooms.map((r) => ({
        min: [r.x * cellSize, bottom, r.y * cellSize],
        max: [(r.x + r.width) * cellSize, top, (r.y + r.depth) * cellSize],
        material,
      })),
    );
  }

  const floorLayers = slab(-thickness, 0, "floor");
  const roofLayers = slab(roof.bottom, roof.top, "roof");
  const bounds: BuildingModel["bounds"] = {
    min: [
      Math.min(...rooms.map((r) => r.x)) * cellSize,
      -thickness,
      Math.min(...rooms.map((r) => r.y)) * cellSize,
    ],
    max: [
      Math.max(...rooms.map((r) => r.x + r.width)) * cellSize,
      roof.top,
      Math.max(...rooms.map((r) => r.y + r.depth)) * cellSize,
    ],
  };

  function withWestElevation(facade: Facade, openings: Span[]): BuildingModel {
    if (
      facade.width !== program.depth * cellSize ||
      facade.rooms.length !== frontage.length ||
      facade.rooms.some(
        (span, i) =>
          span.start !== frontage[i].y * cellSize ||
          span.end !== (frontage[i].y + frontage[i].depth) * cellSize,
      ) ||
      facade.door.start !== entryDoor.start ||
      facade.door.end !== entryDoor.end
    ) {
      throw new RangeError("West elevation does not match the room frontage and entrance");
    }

    const west = assembleWall(facade, openings).map((section) =>
      wallSolid(
        0,
        { start: 0, end: thickness },
        section,
        section.bottom,
        section.top,
        section.kind === "panel" ? "exterior-wall" : section.kind,
      ),
    );
    // Junction faces are shared by façade and partition solids and must be remeshed together.
    const walls = surface([...west, ...exterior, ...interior]);
    return { meshes: [...floorLayers, ...walls, ...roofLayers], metresPerUnit, bounds, roof };
  }
  return { withWestElevation };
}

export function buildBuildingModel(input: BuildingInput): BuildingModel {
  return prepareBuildingShell(input).withWestElevation(input.facade, input.openings);
}

/** Wavefront OBJ in metres, with outward quads and one named object per material role. */
export function buildingObj(model: BuildingModel): string {
  const lines = ["# Layout Lab building in metres, Y up"];
  let offset = 1;
  for (const { id, vertices, quads } of model.meshes) {
    lines.push(`o ${id}`);
    for (const vertex of vertices) {
      lines.push(`v ${vertex.map((value) => value * model.metresPerUnit).join(" ")}`);
    }
    for (const quad of quads) {
      lines.push(`f ${quad.map((index) => index + offset).join(" ")}`);
    }
    offset += vertices.length;
  }
  return lines.join("\n") + "\n";
}
