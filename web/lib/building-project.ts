import { roomNeighbors, type Program } from "./room-layout";

export type BuildingProject = { name: string; roomNames: string[]; program: Program };

export const buildingProjectLimits = {
  rooms: 6,
  width: 12,
  depth: 8,
  nameLength: 80,
  fileBytes: 32_768,
};

const fileKind = "layout-lab-room-program";
const fileVersion = 1;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a room program object.");
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

function name(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > buildingProjectLimits.nameLength
  ) {
    throw new Error(`${label} must contain 1–${buildingProjectLimits.nameLength} characters.`);
  }
  return value;
}

export function validateBuildingProject(value: unknown): BuildingProject {
  const input = record(value);
  const title = name(input.name, "Project name");
  const source = record(input.program);
  const width = integer(source.width, 1, buildingProjectLimits.width, "Envelope width");
  const depth = integer(source.depth, 1, buildingProjectLimits.depth, "Envelope depth");
  const entranceY = integer(source.entranceY, 0, depth - 1, "West entrance row");
  if (
    !Array.isArray(source.rooms) ||
    source.rooms.length < 1 ||
    source.rooms.length > buildingProjectLimits.rooms
  ) {
    throw new Error(`The program must contain 1–${buildingProjectLimits.rooms} rooms.`);
  }
  if (!Array.isArray(input.roomNames) || input.roomNames.length !== source.rooms.length) {
    throw new Error("Provide one name for each room.");
  }
  const roomNames = Array.from(input.roomNames, (value: unknown, index) =>
    name(value, `Room ${index + 1} name`),
  );
  const rooms = Array.from(source.rooms, (value: unknown, index) => {
    const room = record(value);
    const target = record(room.target);
    return {
      width: integer(room.width, 1, width, `Room ${index + 1} width`),
      depth: integer(room.depth, 1, depth, `Room ${index + 1} depth`),
      target: {
        x: integer(target.x, 0, width - 1, `Room ${index + 1} target X`),
        y: integer(target.y, 0, depth - 1, `Room ${index + 1} target Y`),
      },
    };
  });
  const maxDoors = (rooms.length * (rooms.length - 1)) / 2;
  if (!Array.isArray(source.passages) || source.passages.length > maxDoors) {
    throw new Error(`Provide a list of up to ${maxDoors} required doors.`);
  }
  const passages = Array.from(source.passages, (value: unknown, index): [number, number] => {
    if (!Array.isArray(value) || value.length !== 2) {
      throw new Error(`Door ${index + 1} must name two room indices.`);
    }
    const label = `Door ${index + 1} room index`;
    return [
      integer(value[0], 0, rooms.length - 1, label),
      integer(value[1], 0, rooms.length - 1, label),
    ];
  });
  const program = { width, depth, entranceY, rooms, passages };
  roomNeighbors(program);
  return { name: title, roomNames, program };
}

export function serializeBuildingProject(project: BuildingProject): string {
  return (
    JSON.stringify(
      { kind: fileKind, version: fileVersion, ...validateBuildingProject(project) },
      null,
      2,
    ) + "\n"
  );
}

export function parseBuildingProject(json: string): BuildingProject {
  if (new TextEncoder().encode(json).byteLength > buildingProjectLimits.fileBytes) {
    throw new Error("Room program files must be at most 32 KB.");
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("The file contains invalid JSON.");
  }
  const file = record(value);
  if (file.kind !== fileKind || file.version !== fileVersion) {
    throw new Error("Choose a supported Layout Lab room program file.");
  }
  return validateBuildingProject(file);
}
