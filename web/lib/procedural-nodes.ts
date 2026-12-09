import { defaultDesign, methods, parameterRanges, roomProgram, type Preset } from "./building-design";
import { buildBuildingModel, type BuildingGeometry, type BuildingMaterial, type BuildingModel, type BuildingQuad, type BuildingTriangle, type BuildingVertex, type GeometryMaterial, type GeometryMesh } from "./building-model";
import { buildingProjectLimits, parseBuildingProject } from "./building-project";
import { solveFacade, type Facade, type Span } from "./facade-layout";
import type { SearchMode } from "./finite-layout-search";
import terrainFixture from "./fixtures/worldgen-terrain-patch.json";
import { solveGuillotine } from "./guillotine-layout";
import { pitchBuildingRoof } from "./pitched-roof";
import { maxTerrainPatchMetres, parseTerrainPatch, terrainPatchGeometry, terrainPatchSurface, type TerrainPatch } from "./procedural-terrain";
import { repairWestElevation, westFacade } from "./room-facade";
import { solveRooms, type Door, type Program, type Room } from "./room-layout";

export type ProceduralGeometry = BuildingGeometry;

type LayoutWitness = { program: Program; rooms: Room[]; doors: Door[] };
type FacadeWitness = { facade: Facade; openings: Span[]; doorWidth: number };
type RoomSpecification = Program["rooms"][number];

type ValueByType = {
  number: number;
  room: RoomSpecification;
  terrain: TerrainPatch;
  program: Program;
  layout: LayoutWitness;
  facade: FacadeWitness;
  shell: BuildingModel;
  geometry: ProceduralGeometry;
};

export type ProceduralPortType = keyof ValueByType;
export type ProceduralValue = {
  [Type in ProceduralPortType]: { readonly type: Type; readonly value: ValueByType[Type] }
}[ProceduralPortType];

export type ProceduralPort = {
  readonly id: string;
  readonly label: string;
  readonly type: ProceduralPortType;
  readonly optional?: boolean;
};

type NumberField = {
  readonly id: string;
  readonly label: string;
  readonly type: "number";
  readonly defaultValue: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
};

type SelectField = {
  readonly id: string;
  readonly label: string;
  readonly type: "select";
  readonly defaultValue: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
};

type TextField = {
  readonly id: string;
  readonly label: string;
  readonly type: "text";
  readonly defaultValue: string;
};

export type ProceduralField = NumberField | SelectField | TextField;
export type ProceduralNodeResult = {
  readonly outputs: Readonly<Record<string, ProceduralValue>>;
  readonly summary: string;
};

type NodeValues = Readonly<Record<string, unknown>>;

export type ProceduralNodeDefinition = {
  readonly label: string;
  readonly category: "Inputs" | "Building" | "Geometry" | "Output";
  readonly fields: readonly ProceduralField[];
  readonly inputs: readonly ProceduralPort[];
  readonly outputs: readonly ProceduralPort[];
  readonly run: (parameters: NodeValues, inputs: NodeValues) => ProceduralNodeResult;
};

function inputValue<Type extends ProceduralPortType>(inputs: NodeValues, id: string, type: Type): ValueByType[Type] {
  const entry = inputs[id];
  if (!entry || typeof entry !== "object" || !("type" in entry) || entry.type !== type || !("value" in entry)) {
    throw new TypeError(`Input ${id} requires a ${type} connection.`);
  }
  // The graph resolves these values from the declared outputs of this catalog.
  return entry.value as ValueByType[Type];
}

function numberField(id: string, label: string, defaultValue: number, min: number, max: number, step = 1): NumberField {
  return { id, label, type: "number", defaultValue, min, max, step };
}

function selectField(id: string, label: string, defaultValue: string, options: SelectField["options"]): SelectField {
  return { id, label, type: "select", defaultValue, options };
}

function readNumber(parameters: NodeValues, field: NumberField, inputs?: NodeValues) {
  const raw = inputs?.[field.id] === undefined
    ? parameters[field.id] ?? field.defaultValue
    : inputValue(inputs, field.id, "number");
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < field.min || raw > field.max ||
      (field.step === 1 && !Number.isInteger(raw))) {
    throw new RangeError(`${field.label} must be ${field.step === 1 ? "an integer " : ""}between ${field.min} and ${field.max}.`);
  }
  return raw;
}

function readOption(parameters: NodeValues, field: SelectField): string {
  const option = parameters[field.id] ?? field.defaultValue;
  if (typeof option !== "string" || !field.options.some(({ value }) => value === option)) {
    throw new RangeError(`Choose a valid ${field.label.toLowerCase()}.`);
  }
  return option;
}

const geometryPort = { id: "geometry", label: "Geometry", type: "geometry" } as const;
const roomPort = { id: "room", label: "Room", type: "room" } as const;
const terrainPort = { id: "terrain", label: "Terrain patch", type: "terrain" } as const;
const programPort = { id: "program", label: "Program", type: "program" } as const;
const layoutPort = { id: "layout", label: "Layout", type: "layout" } as const;
const facadePort = { id: "facade", label: "Elevation", type: "facade" } as const;
const shellPort = { id: "shell", label: "Flat shell", type: "shell" } as const;

function optionalNumberPort({ id, label }: NumberField): ProceduralPort {
  return { id, label, type: "number", optional: true };
}

const scalar = numberField("value", "Value", 32, -1000, 1000, 0.1);
const operandA = numberField("a", "A", 0, -1000, 1000, 0.1);
const operandB = numberField("b", "B", 1, -1000, 1000, 0.1);
const arithmetic = {
  add: (a: number, b: number) => a + b,
  subtract: (a: number, b: number) => a - b,
  multiply: (a: number, b: number) => a * b,
  divide: (a: number, b: number) => a / b,
};
const operation = selectField("operation", "Operation", "add", [
  { value: "add", label: "Add" }, { value: "subtract", label: "Subtract" },
  { value: "multiply", label: "Multiply" }, { value: "divide", label: "Divide" },
]);
const preset = selectField("preset", "Program", defaultDesign.preset, [
  { value: "workshop", label: "Workshop" }, { value: "courtyard", label: "Courtyard" },
  { value: "seeded", label: "Seeded house" }, { value: "pinwheel", label: "Pinwheel" },
  { value: "expanded", label: "Expanded pinwheel" }, { value: "custom", label: "Custom" },
]);
const projectText: TextField = { id: "project", label: "Building project JSON", type: "text", defaultValue: "" };
const roomWidth = numberField("width", "Room width (cells)", 2, 1, buildingProjectLimits.width);
const roomDepth = numberField("depth", "Room depth (cells)", 2, 1, buildingProjectLimits.depth);
const targetX = numberField("x", "Target X (cells)", 0, 0, buildingProjectLimits.width - 1);
const targetY = numberField("y", "Target Y (cells)", 0, 0, buildingProjectLimits.depth - 1);
const roomFields = [roomWidth, roomDepth, targetX, targetY];
const envelopeWidth = numberField("width", "Envelope width (cells)", 4, 1, buildingProjectLimits.width);
const envelopeDepth = numberField("depth", "Envelope depth (cells)", 4, 1, buildingProjectLimits.depth);
const entranceRow = numberField("entranceY", "West entrance row", 1, 0, buildingProjectLimits.depth - 1);
const envelopeFields = [envelopeWidth, envelopeDepth, entranceRow];
const connectTo = numberField("connectTo", "Passage to room", 1, 1, buildingProjectLimits.rooms - 1);
const alsoConnectTo = numberField("alsoConnectTo", "Extra passage (0 skips)", 0, 0, buildingProjectLimits.rooms - 1);
const seed = numberField("seed", "Seed", defaultDesign.settings.seed, ...parameterRanges.seed);
const programWidth = numberField("width", "Seeded width", defaultDesign.settings.width, ...parameterRanges.width);
const solverOptions = [
  { value: methods[0], label: "Branch and bound" },
  { value: methods[1], label: "Backtracking" },
  { value: methods[2], label: "Greedy" },
];
const layoutSolver = selectField("solver", "Solver", defaultDesign.mode, [
  ...solverOptions, { value: "guillotine", label: "Guillotine" },
]);
const facadeSolver = selectField("solver", "Solver", defaultDesign.mode, solverOptions);
const budget = numberField("budget", "Search budget", defaultDesign.settings.budget, ...parameterRanges.budget);
const bay = numberField("bay", "Bay spacing", defaultDesign.settings.bay, ...parameterRanges.bay);
const wideDoor = selectField("doorWidth", "Door width", String(defaultDesign.doorWidth), [
  { value: "2", label: "0.5 m" }, { value: "4", label: "1 m" },
]);
const windowStart = numberField("windowStart", "First window lock (−1 unlocks)", -1, -1, 64);
const repair = selectField("repair", "Repair infeasible elevation", "off", [
  { value: "off", label: "Off" }, { value: "on", label: "On" },
]);
const pitch = numberField("pitch", "Pitch (degrees)", defaultDesign.pitch, 0, 60, 0.1);
const boxDimensions = [
  numberField("width", "Width (m)", 2, 0.1, 1000, 0.1),
  numberField("height", "Height (m)", 1.5, 0.1, 1000, 0.1),
  numberField("depth", "Depth (m)", 2, 0.1, 1000, 0.1),
] as const;
const boxRoles: readonly BuildingMaterial[] = ["exterior-wall", "floor", "interior-wall", "post", "sill", "lintel", "roof"];
const boxRole = selectField("role", "Mesh role", "exterior-wall", boxRoles.map(value => ({ value, label: value.replaceAll("-", " ") })));
const terrainPatch: TextField = { id: "patch", label: "Terrain patch JSON", type: "text", defaultValue: JSON.stringify(terrainFixture) };
const terrainX = numberField("x", "Sample X (m)", 0, 0, maxTerrainPatchMetres, 0.1);
const terrainZ = numberField("z", "Sample Z (m)", 0, 0, maxTerrainPatchMetres, 0.1);
const maxTerrainElevationMetres = 2 ** 31 / 1000;
const translation = [
  numberField("x", "X offset (m)", 3, -maxTerrainPatchMetres, maxTerrainPatchMetres, 0.1),
  numberField("y", "Y offset (m)", 0, -maxTerrainElevationMetres, maxTerrainElevationMetres, 0.1),
  numberField("z", "Z offset (m)", 0, -maxTerrainPatchMetres, maxTerrainPatchMetres, 0.1),
] as const;
const repeatCount = numberField("count", "Copies", 4, 1, 64);
const repeatSpacing = numberField("spacing", "Spacing (m)", 2, -1000, 1000, 0.1);
const repeatAxis = selectField("axis", "Axis", "x", ["x", "y", "z"].map(value => ({ value, label: value.toUpperCase() })));

function searchMode(mode: string): SearchMode {
  const found = methods.find(method => method === mode);
  if (!found) {
    throw new RangeError("Choose a valid solver.");
  }
  return found;
}

function validateRoomAddition(program: Program, room: RoomSpecification) {
  if (room.width > program.width || room.depth > program.depth) {
    throw new RangeError("Room dimensions exceed the program envelope.");
  }
  if (room.target.x >= program.width || room.target.y >= program.depth) {
    throw new RangeError("Room target lies outside the program envelope.");
  }
  const occupiedArea = program.rooms.reduce((area, existing) => area + existing.width * existing.depth, 0);
  if (occupiedArea + room.width * room.depth > program.width * program.depth) {
    throw new RangeError("Combined room area exceeds the program envelope.");
  }
}

function programResult(value: Program): ProceduralNodeResult {
  return {
    outputs: { program: { type: "program", value } },
    summary: `${value.rooms.length} rooms · ${value.passages.length} interior passages · ${value.width} × ${value.depth} cells`,
  };
}

const boxQuads: readonly BuildingQuad[] = [
  [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5],
];

function boxGeometry([width, height, depth]: BuildingVertex, role: BuildingMaterial): ProceduralGeometry {
  const vertices: readonly BuildingVertex[] = [
    [0, 0, 0], [width, 0, 0], [width, height, 0], [0, height, 0],
    [0, 0, depth], [width, 0, depth], [width, height, depth], [0, height, depth],
  ];
  return {
    meshes: [{ id: role, material: role, vertices, quads: boxQuads }],
    metresPerUnit: 1,
    bounds: { min: [0, 0, 0], max: [width, height, depth] },
  };
}

function transformGeometry(geometry: ProceduralGeometry, offset: BuildingVertex): ProceduralGeometry {
  const unit = geometry.metresPerUnit;
  const move = ([x, y, z]: BuildingVertex): BuildingVertex => [x + offset[0] / unit, y + offset[1] / unit, z + offset[2] / unit];
  return {
    meshes: geometry.meshes.map(mesh => ({ ...mesh, vertices: mesh.vertices.map(move) })),
    metresPerUnit: unit,
    bounds: { min: move(geometry.bounds.min), max: move(geometry.bounds.max) },
  };
}

const geometryLimit = 200_000;

function geometrySize(geometry: ProceduralGeometry) {
  return geometry.meshes.reduce((size, mesh) => size + mesh.vertices.length + mesh.quads.length + (mesh.triangles?.length ?? 0), 0);
}

function checkGeometrySize(size: number) {
  if (size > geometryLimit) {
    throw new RangeError(`Assembly exceeds the limit of ${geometryLimit} combined vertices and faces.`);
  }
}

/** Group components by their existing named mesh roles, preserving their faces independently. */
function mergeGeometry(parts: readonly ProceduralGeometry[]): ProceduralGeometry {
  checkGeometrySize(parts.reduce((size, part) => size + geometrySize(part), 0));
  const groups = new Map<string, { material: GeometryMaterial; vertices: BuildingVertex[]; quads: BuildingQuad[]; triangles: BuildingTriangle[] }>();
  let min: BuildingVertex = [Infinity, Infinity, Infinity];
  let max: BuildingVertex = [-Infinity, -Infinity, -Infinity];
  for (const { meshes, metresPerUnit: unit, bounds } of parts) {
    min = [Math.min(min[0], bounds.min[0] * unit), Math.min(min[1], bounds.min[1] * unit), Math.min(min[2], bounds.min[2] * unit)];
    max = [Math.max(max[0], bounds.max[0] * unit), Math.max(max[1], bounds.max[1] * unit), Math.max(max[2], bounds.max[2] * unit)];
    for (const mesh of meshes) {
      let group = groups.get(mesh.id);
      if (!group) {
        group = { material: mesh.material, vertices: [], quads: [], triangles: [] };
        groups.set(mesh.id, group);
      }
      const offset = group.vertices.length;
      for (const [x, y, z] of mesh.vertices) {
        group.vertices.push([x * unit, y * unit, z * unit]);
      }
      for (const [a, b, c, d] of mesh.quads) {
        group.quads.push([a + offset, b + offset, c + offset, d + offset]);
      }
      for (const [a, b, c] of mesh.triangles ?? []) {
        group.triangles.push([a + offset, b + offset, c + offset]);
      }
    }
  }
  const meshes: GeometryMesh[] = [...groups].map(([id, { triangles, ...group }]) => ({
    id, ...group, ...(triangles.length ? { triangles } : {}),
  }));
  return { meshes, bounds: { min, max }, metresPerUnit: 1 };
}

function geometryResult(value: ProceduralGeometry): ProceduralNodeResult {
  const quads = value.meshes.reduce((count, mesh) => count + mesh.quads.length, 0);
  const triangles = value.meshes.reduce((count, mesh) => count + (mesh.triangles?.length ?? 0), 0);
  const summary = [`${value.meshes.length} mesh roles`];
  if (quads > 0) {
    summary.push(`${quads} quads`);
  }
  if (triangles > 0) {
    summary.push(`${triangles} triangles`);
  }
  return { outputs: { geometry: { type: "geometry", value } }, summary: summary.join(" · ") };
}

const nodeDefinitions = {
  number: {
    label: "Number", category: "Inputs", fields: [scalar], inputs: [],
    outputs: [{ id: "value", label: "Value", type: "number" }],
    run(parameters) {
      const value = readNumber(parameters, scalar);
      return { outputs: { value: { type: "number", value } }, summary: String(value) };
    },
  },
  math: {
    label: "Math", category: "Inputs", fields: [operation, operandA, operandB],
    inputs: [optionalNumberPort(operandA), optionalNumberPort(operandB)],
    outputs: [{ id: "value", label: "Value", type: "number" }],
    run(parameters, inputs) {
      const operator = readOption(parameters, operation) as keyof typeof arithmetic;
      const a = readNumber(parameters, operandA, inputs);
      const b = readNumber(parameters, operandB, inputs);
      const value = arithmetic[operator](a, b);
      if (!Number.isFinite(value)) {
        throw new RangeError("Math operation requires a finite result.");
      }
      return { outputs: { value: { type: "number", value } }, summary: String(value) };
    },
  },
  room: {
    label: "Room Specification", category: "Building", fields: roomFields, inputs: roomFields.map(optionalNumberPort), outputs: [roomPort],
    run(parameters, inputs) {
      const width = readNumber(parameters, roomWidth, inputs);
      const depth = readNumber(parameters, roomDepth, inputs);
      const x = readNumber(parameters, targetX, inputs);
      const y = readNumber(parameters, targetY, inputs);
      return {
        outputs: { room: { type: "room", value: { width, depth, target: { x, y } } } },
        summary: `${width} × ${depth} cells · target (${x}, ${y})`,
      };
    },
  },
  "program-start": {
    label: "Start Room Program", category: "Building", fields: envelopeFields,
    inputs: [{ ...roomPort, id: "entry", label: "Entry room" }, ...envelopeFields.map(optionalNumberPort)], outputs: [programPort],
    run(parameters, inputs) {
      const entry = inputValue(inputs, "entry", "room");
      const width = readNumber(parameters, envelopeWidth, inputs);
      const depth = readNumber(parameters, envelopeDepth, inputs);
      const entranceY = readNumber(parameters, entranceRow, inputs);
      if (entranceY >= depth) {
        throw new RangeError("West entrance row lies outside the program envelope.");
      }
      const program: Program = { width, depth, entranceY, rooms: [], passages: [] };
      validateRoomAddition(program, entry);
      return programResult({ ...program, rooms: [entry] });
    },
  },
  "program-append": {
    label: "Add Room to Program", category: "Building", fields: [connectTo, alsoConnectTo],
    inputs: [programPort, roomPort, optionalNumberPort(connectTo), optionalNumberPort(alsoConnectTo)], outputs: [programPort],
    run(parameters, inputs) {
      const program = inputValue(inputs, "program", "program");
      const room = inputValue(inputs, "room", "room");
      const next = program.rooms.length;
      if (next >= buildingProjectLimits.rooms) {
        throw new RangeError(`The program already contains ${buildingProjectLimits.rooms} rooms.`);
      }
      const primary = readNumber(parameters, connectTo, inputs);
      const extra = readNumber(parameters, alsoConnectTo, inputs);
      if (primary > next || extra > next) {
        throw new RangeError(`Passages must name an existing room from 1 to ${next}.`);
      }
      if (primary === extra) {
        throw new RangeError("The two passages must connect to different rooms.");
      }
      validateRoomAddition(program, room);
      const passages: Program["passages"] = [...program.passages, [primary - 1, next]];
      if (extra !== 0) {
        passages.push([extra - 1, next]);
      }
      return programResult({ ...program, rooms: [...program.rooms, room], passages });
    },
  },
  program: {
    label: "Building Program", category: "Building", fields: [preset, projectText, seed, programWidth],
    inputs: [optionalNumberPort(seed), optionalNumberPort(programWidth)], outputs: [programPort],
    run(parameters, inputs) {
      const selectedPreset = readOption(parameters, preset) as Preset;
      const json = parameters[projectText.id];
      if (selectedPreset === "custom" && typeof json !== "string") {
        throw new RangeError("Provide the serialized building project for the custom program.");
      }
      const project = selectedPreset === "custom" && typeof json === "string" ? parseBuildingProject(json) : roomProgram({
        ...defaultDesign,
        preset: selectedPreset,
        settings: { ...defaultDesign.settings, seed: readNumber(parameters, seed, inputs), width: readNumber(parameters, programWidth, inputs) },
      });
      return {
        outputs: { program: { type: "program", value: project.program } },
        summary: `${project.name} · ${project.roomNames.length} rooms · ${project.program.width} × ${project.program.depth} cells`,
      };
    },
  },
  layout: {
    label: "Room Layout", category: "Building", fields: [layoutSolver, budget], inputs: [programPort], outputs: [layoutPort],
    run(parameters, inputs) {
      const program = inputValue(inputs, "program", "program");
      const mode = readOption(parameters, layoutSolver);
      const searchBudget = readNumber(parameters, budget);
      const result = mode === "guillotine"
        ? solveGuillotine(program, searchBudget)
        : solveRooms(program, searchMode(mode), searchBudget);
      if (!result.rooms) {
        throw new RangeError(`Room layout has no solution (${result.status}).`);
      }
      return {
        outputs: { layout: { type: "layout", value: { program, rooms: result.rooms, doors: result.doors } } },
        summary: `${result.rooms.length} rooms · ${result.doors.length} doors · ${result.status}`,
      };
    },
  },
  facade: {
    label: "West Elevation", category: "Building", fields: [bay, wideDoor, windowStart, facadeSolver, budget, repair],
    inputs: [layoutPort], outputs: [facadePort, layoutPort],
    run(parameters, inputs) {
      const layout = inputValue(inputs, "layout", "layout");
      const doorWidth = Number(readOption(parameters, wideDoor));
      const spacing = readNumber(parameters, bay);
      const frontage = westFacade(layout.program, layout.rooms, spacing, doorWidth);
      const lock = readNumber(parameters, windowStart);
      const facade = lock < 0 ? frontage : {
        ...frontage, windows: frontage.windows.map((window, index) => index === 0 ? { ...window, lockedStart: lock } : window),
      };
      const mode = readOption(parameters, facadeSolver);
      const searchBudget = readNumber(parameters, budget);
      const allowRepair = readOption(parameters, repair) === "on";
      const result = solveFacade(facade, searchMode(mode), searchBudget);
      if (result.status === "infeasible" && allowRepair) {
        const repaired = repairWestElevation(layout.program, spacing, lock < 0 ? null : lock, layout.rooms, searchBudget, doorWidth);
        if (repaired.status !== "feasible") {
          throw new RangeError(`West elevation could not be repaired (${repaired.status}).`);
        }
        return {
          outputs: {
            facade: { type: "facade", value: { facade: repaired.facade, openings: repaired.openings, doorWidth } },
            layout: { type: "layout", value: { program: layout.program, rooms: repaired.rooms, doors: repaired.doors } },
          },
          summary: `${repaired.openings.length} windows · layout repaired after ${repaired.proposals} proposals`,
        };
      }
      if (!result.openings) {
        throw new RangeError(`West elevation has no solution (${result.status}).`);
      }
      return {
        outputs: {
          facade: { type: "facade", value: { facade, openings: result.openings, doorWidth } },
          layout: { type: "layout", value: layout },
        },
        summary: `${result.openings.length} windows · one entrance · ${result.status}`,
      };
    },
  },
  shell: {
    label: "Building Shell", category: "Building", fields: [], inputs: [layoutPort, facadePort], outputs: [shellPort, geometryPort],
    run(_parameters, inputs) {
      const layout = inputValue(inputs, "layout", "layout");
      const facade = inputValue(inputs, "facade", "facade");
      const shell = buildBuildingModel({ ...layout, ...facade });
      const geometry = geometryResult(shell);
      return { ...geometry, outputs: { ...geometry.outputs, shell: { type: "shell", value: shell } } };
    },
  },
  roof: {
    label: "Pitched Roof", category: "Building", fields: [pitch], inputs: [shellPort, optionalNumberPort(pitch)], outputs: [geometryPort],
    run(parameters, inputs) {
      const angle = readNumber(parameters, pitch, inputs);
      const result = geometryResult(pitchBuildingRoof(inputValue(inputs, "shell", "shell"), angle));
      return { ...result, summary: `${angle}° pitch · ${result.summary}` };
    },
  },
  box: {
    label: "Box", category: "Geometry", fields: [...boxDimensions, boxRole], inputs: boxDimensions.map(optionalNumberPort), outputs: [geometryPort],
    run(parameters, inputs) {
      const [width, height, depth] = boxDimensions;
      const size: BuildingVertex = [readNumber(parameters, width, inputs), readNumber(parameters, height, inputs), readNumber(parameters, depth, inputs)];
      return geometryResult(boxGeometry(size, readOption(parameters, boxRole) as BuildingMaterial));
    },
  },
  "terrain-patch": {
    label: "Worldgen Terrain Patch", category: "Inputs", fields: [terrainPatch], inputs: [], outputs: [terrainPort],
    run(parameters) {
      const text = parameters[terrainPatch.id] ?? terrainPatch.defaultValue;
      if (typeof text !== "string") {
        throw new TypeError("Provide a terrain patch as JSON.");
      }
      const value = parseTerrainPatch(text);
      return {
        outputs: { terrain: { type: "terrain", value } },
        summary: `${value.columns} × ${value.rows} measured vertices · ${value.source.lattice.step / 100} m spacing`,
      };
    },
  },
  "terrain-mesh": {
    label: "Terrain Mesh", category: "Geometry", fields: [], inputs: [terrainPort], outputs: [geometryPort],
    run(_parameters, inputs) {
      return geometryResult(terrainPatchGeometry(inputValue(inputs, "terrain", "terrain")));
    },
  },
  "terrain-height": {
    label: "Terrain Height", category: "Geometry", fields: [terrainX, terrainZ],
    inputs: [terrainPort, optionalNumberPort(terrainX), optionalNumberPort(terrainZ)],
    outputs: [{ id: "height", label: "Height (m)", type: "number" }],
    run(parameters, inputs) {
      const terrain = terrainPatchSurface(inputValue(inputs, "terrain", "terrain"));
      const x = readNumber(parameters, terrainX, inputs);
      const z = readNumber(parameters, terrainZ, inputs);
      const value = terrain.sample(x, z);
      return { outputs: { height: { type: "number", value } }, summary: `${value.toFixed(3)} m` };
    },
  },
  transform: {
    label: "Translate", category: "Geometry", fields: translation, inputs: [geometryPort, ...translation.map(optionalNumberPort)], outputs: [geometryPort],
    run(parameters, inputs) {
      const geometry = inputValue(inputs, "geometry", "geometry");
      const [x, y, z] = translation;
      const offset: BuildingVertex = [readNumber(parameters, x, inputs), readNumber(parameters, y, inputs), readNumber(parameters, z, inputs)];
      return geometryResult(transformGeometry(geometry, offset));
    },
  },
  repeat: {
    label: "Repeat Geometry", category: "Geometry", fields: [repeatCount, repeatSpacing, repeatAxis],
    inputs: [geometryPort, optionalNumberPort(repeatCount), optionalNumberPort(repeatSpacing)], outputs: [geometryPort],
    run(parameters, inputs) {
      const geometry = inputValue(inputs, "geometry", "geometry");
      const count = readNumber(parameters, repeatCount, inputs);
      const spacing = readNumber(parameters, repeatSpacing, inputs);
      const axis = readOption(parameters, repeatAxis);
      checkGeometrySize(geometrySize(geometry) * count);
      const parts = Array.from({ length: count }, (_, index) => {
        const distance = index * spacing;
        const offset: BuildingVertex = [axis === "x" ? distance : 0, axis === "y" ? distance : 0, axis === "z" ? distance : 0];
        return transformGeometry(geometry, offset);
      });
      return geometryResult(mergeGeometry(parts));
    },
  },
  merge: {
    label: "Merge Geometry", category: "Geometry", fields: [],
    inputs: [{ ...geometryPort, id: "a", label: "Geometry A" }, { ...geometryPort, id: "b", label: "Geometry B" }], outputs: [geometryPort],
    run(_parameters, inputs) {
      return geometryResult(mergeGeometry([inputValue(inputs, "a", "geometry"), inputValue(inputs, "b", "geometry")]));
    },
  },
  output: {
    label: "Geometry Output", category: "Output", fields: [], inputs: [geometryPort], outputs: [geometryPort],
    run(_parameters, inputs) {
      return geometryResult(inputValue(inputs, "geometry", "geometry"));
    },
  },
} satisfies Record<string, ProceduralNodeDefinition>;

export type ProceduralNodeKind = keyof typeof nodeDefinitions;
export const proceduralNodeCatalog: Readonly<Record<ProceduralNodeKind, ProceduralNodeDefinition>> = nodeDefinitions;

export function runProceduralNode(kind: ProceduralNodeKind, parameters: NodeValues, inputs: NodeValues): ProceduralNodeResult {
  return proceduralNodeCatalog[kind].run(parameters, inputs);
}
