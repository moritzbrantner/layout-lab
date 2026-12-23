import { roomProgram, type Design } from "./building-design";
import { buildBuildingModel, type BuildingVertex } from "./building-model";
import { buildingProjectLimits, type BuildingProject } from "./building-project";
import { runBuildingSolver } from "./building-solver";
import { pitchBuildingRoof } from "./pitched-roof";
import { repairWestElevation } from "./room-facade";
import { solveRooms, type Program } from "./room-layout";
import { wallDimensions } from "./wall-assembly";

export type Cell = readonly [column: number, row: number];
export type Parcel = { min: Cell; max: Cell; door: Cell; road: Cell };
export type ParcelBuildingInput = BuildingProject | { design: Design };
export type SitePoint = readonly [x: number, z: number];
export type ParcelFrame = {
  origin: SitePoint;
  inward: SitePoint;
  along: SitePoint;
  width: number;
  frontage: number;
  doorOffset: number;
};

const roomStep = 2;

export function parcelFrame(parcel: Parcel, step: number): ParcelFrame {
  const { min, max, door, road } = parcel;
  const dx = door[0] - road[0],
    dz = door[1] - road[1];
  if (Math.abs(dx) + Math.abs(dz) !== 1)
    throw new Error("Road and door must be cardinal neighbors");
  if (
    door.some((value, axis) => value < min[axis] || value > max[axis]) ||
    (dx && door[0] !== (dx > 0 ? min[0] : max[0])) ||
    (dz && door[1] !== (dz > 0 ? min[1] : max[1]))
  ) {
    throw new Error("Door must lie on the road-facing parcel edge");
  }
  // The basis has determinant +1, preserving the model's face winding.
  const inward: SitePoint = [dx, dz],
    along: SitePoint = [-dz, dx];
  const corner: SitePoint = [
    (dx + along[0] > 0 ? min[0] - 0.5 : max[0] + 0.5) * step,
    (dz + along[1] > 0 ? min[1] - 0.5 : max[1] + 0.5) * step,
  ];
  const sizeX = (max[0] - min[0] + 1) * step,
    sizeZ = (max[1] - min[1] + 1) * step;
  return {
    origin: corner,
    inward,
    along,
    width: dx ? sizeX : sizeZ,
    frontage: dx ? sizeZ : sizeX,
    doorOffset: (door[0] * step - corner[0]) * along[0] + (door[1] * step - corner[1]) * along[1],
  };
}

function defaultProject(name: string, frame: ParcelFrame): BuildingProject {
  const width = Math.min(buildingProjectLimits.width, Math.floor(frame.width / roomStep));
  const before = Math.floor(frame.doorOffset / roomStep - 0.5);
  const after = Math.floor((frame.frontage - frame.doorOffset) / roomStep - 0.5);
  if (width < 1 || before < 0 || after < 0)
    throw new Error("Parcel cannot fit a road-aligned 2 m room cell");
  const depth = Math.min(buildingProjectLimits.depth, before + 1 + after);
  const entranceY = Math.min(before, depth - 1);
  const frontWidth = Math.ceil(width / 2);
  const rooms = [{ width: frontWidth, depth, target: { x: 0, y: 0 } }];
  if (frontWidth < width)
    rooms.push({ width: width - frontWidth, depth, target: { x: frontWidth, y: 0 } });
  return {
    name,
    roomNames: rooms.length === 2 ? ["Entry room", "Rear room"] : ["Entry room"],
    program: { width, depth, entranceY, rooms, passages: rooms.length === 2 ? [[0, 1]] : [] },
  };
}

function solveLayout(program: Program, design: Design | undefined) {
  if (design) {
    const { budget, bay } = design.settings;
    const floorResult = runBuildingSolver({ kind: "rooms", program, mode: design.mode, budget });
    if (floorResult.kind === "error") {
      throw new Error(floorResult.message);
    }
    if (floorResult.kind !== "rooms") {
      throw new Error("Workbench solver returned an unexpected floor result");
    }
    const floor = floorResult.result;
    if (!floor.rooms) {
      throw new Error(`Authored room solve returned ${floor.status}`);
    }
    const wallResult = runBuildingSolver({
      kind: "elevation",
      program,
      rooms: floor.rooms,
      mode: design.mode,
      budget,
      bay,
      elevation: { kind: "linked", repair: design.repair },
      windowStart: design.windowStart,
      doorWidth: design.doorWidth,
    });
    if (wallResult.kind === "error") {
      throw new Error(wallResult.message);
    }
    if (wallResult.kind !== "elevation") {
      throw new Error("Workbench solver returned an unexpected elevation result");
    }
    const { facade, wall, repaired } = wallResult.result;
    if (repaired?.status === "feasible") {
      return repaired;
    }
    if (!facade || !wall?.openings) {
      throw new Error(
        `Authored elevation returned ${repaired?.status ?? wall?.status ?? "no façade"}`,
      );
    }
    return { rooms: floor.rooms, doors: floor.doors, facade, openings: wall.openings };
  }
  const floor = solveRooms(program, "branch-and-bound", 100_000);
  if (!floor.rooms) {
    throw new Error(`Room solve returned ${floor.status}`);
  }
  const wall = repairWestElevation(program, program.depth * 8, null, floor.rooms, 100_000);
  if (wall.status !== "feasible") {
    throw new Error(`Linked elevation solve returned ${wall.status}`);
  }
  return wall;
}

export function solveParcelBuilding(
  name: string,
  frame: ParcelFrame,
  floorY: number,
  supplied?: ParcelBuildingInput,
) {
  const design = supplied && "design" in supplied ? supplied.design : undefined;
  if (design && !design.linked) {
    throw new Error("Authored design must use a linked west elevation to place its road entrance");
  }
  const legacyProject = supplied && "program" in supplied ? supplied : undefined;
  const project = design ? roomProgram(design) : (legacyProject ?? defaultProject(name, frame));
  const { program } = project;
  const offset = frame.doorOffset - (program.entranceY + 0.5) * roomStep;
  if (
    offset < 0 ||
    offset + program.depth * roomStep > frame.frontage ||
    program.width * roomStep > frame.width
  ) {
    throw new Error(
      "Room program envelope does not fit with its west entry centered on the road cell",
    );
  }
  const wall = solveLayout(program, design);
  const pitch = design?.pitch ?? 0;
  const model = pitchBuildingRoof(
    buildBuildingModel({ ...wall, program, doorWidth: design?.doorWidth }),
    pitch,
  );
  const origin: BuildingVertex = [
    frame.origin[0] + frame.along[0] * offset,
    floorY,
    frame.origin[1] + frame.along[1] * offset,
  ];
  const transform = {
    origin,
    xAxis: frame.inward,
    zAxis: frame.along,
  };
  const entry = placeBuildingVertex(transform, [
    0,
    0,
    ((wall.facade.door.start + wall.facade.door.end) / 2) * model.metresPerUnit,
  ]);
  const entryOpening = {
    width: (wall.facade.door.end - wall.facade.door.start) * model.metresPerUnit,
    height: wallDimensions.doorHead * model.metresPerUnit,
  };
  return {
    project,
    model,
    pitch,
    transform,
    entry,
    entryOpening,
    rooms: wall.rooms,
    doors: wall.doors,
    openings: wall.openings,
  };
}

export function placeBuildingVertex(
  { origin, xAxis, zAxis }: { origin: BuildingVertex; xAxis: SitePoint; zAxis: SitePoint },
  [x, y, z]: BuildingVertex,
): BuildingVertex {
  return [
    origin[0] + x * xAxis[0] + z * zAxis[0],
    origin[1] + y,
    origin[2] + x * xAxis[1] + z * zAxis[1],
  ];
}
