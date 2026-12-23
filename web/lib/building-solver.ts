import { methods } from "./building-design";
import { facadeFixture, solveFacade, type Facade } from "./facade-layout";
import type { SearchMode } from "./finite-layout-search";
import { solveGuillotine } from "./guillotine-layout";
import { repairWestElevation, westFacade } from "./room-facade";
import { solveRooms, type Program, type Room } from "./room-layout";

type RoomRequest = {
  kind: "rooms";
  program: Program;
  mode: SearchMode;
  budget: number;
};

type FloorResult = ReturnType<typeof solveRooms>;

type ElevationRequest = {
  kind: "elevation";
  program: Program;
  rooms: Room[] | null;
  mode: SearchMode;
  budget: number;
  elevation:
    | { kind: "linked"; repair: boolean }
    | { kind: "independent"; seed: number; count: number };
  bay: number;
  windowStart: number | null;
  doorWidth?: number;
};

type CompareRequest = {
  kind: "compare";
  program: Program;
  facade: Facade | null;
  budget: number;
};

export type BuildingSolverRequest = RoomRequest | ElevationRequest | CompareRequest;

function solveElevation({
  program,
  rooms,
  mode,
  budget,
  elevation,
  bay,
  windowStart,
  doorWidth = 2,
}: ElevationRequest) {
  const frontage =
    elevation.kind === "linked"
      ? rooms && westFacade(program, rooms, bay, doorWidth)
      : facadeFixture(elevation.seed, bay, elevation.count);
  const facade =
    frontage && windowStart !== null
      ? {
          ...frontage,
          windows: frontage.windows.map((window, i) =>
            i === 0 ? { ...window, lockedStart: windowStart } : window,
          ),
        }
      : frontage;
  const wall = facade && solveFacade(facade, mode, budget);
  const repaired =
    elevation.kind === "linked" && elevation.repair && rooms && wall?.status === "infeasible"
      ? repairWestElevation(program, bay, windowStart, rooms, budget, doorWidth)
      : null;
  return { facade, wall, repaired };
}

type ComparisonRow = {
  method: SearchMode | "guillotine";
  stage: "Rooms" | "Elevation";
  status: string;
  cost: number | null;
  bound: number | null;
  units: number;
  ms: number;
};

function compareBuilding({ program, facade, budget }: CompareRequest) {
  const rows: ComparisonRow[] = [];
  for (const method of methods) {
    const floorStart = performance.now();
    const floor = solveRooms(program, method, budget);
    rows.push({
      method,
      stage: "Rooms",
      status: floor.status,
      cost: floor.cost,
      bound: floor.bound,
      units: floor.work.nodes,
      ms: performance.now() - floorStart,
    });
    if (facade) {
      const wallStart = performance.now();
      const wall = solveFacade(facade, method, budget);
      rows.push({
        method,
        stage: "Elevation",
        status: wall.status,
        cost: wall.cost,
        bound: wall.bound,
        units: wall.work.nodes,
        ms: performance.now() - wallStart,
      });
    }
  }
  const start = performance.now();
  const slicing = solveGuillotine(program, budget);
  rows.push({
    method: "guillotine",
    stage: "Rooms",
    status: slicing.status,
    cost: slicing.cost,
    bound: null,
    units: slicing.work.partitions + slicing.work.placements,
    ms: performance.now() - start,
  });
  return { rows, slicing };
}

export type BuildingSolverResponse =
  | { kind: "rooms"; program: Program; result: FloorResult }
  | { kind: "elevation"; result: ReturnType<typeof solveElevation> }
  | { kind: "compare"; result: ReturnType<typeof compareBuilding> }
  | { kind: "error"; message: string };

export function runBuildingSolver(request: BuildingSolverRequest): BuildingSolverResponse {
  try {
    switch (request.kind) {
      case "rooms":
        return {
          kind: "rooms",
          program: request.program,
          result: solveRooms(request.program, request.mode, request.budget),
        };
      case "elevation":
        return { kind: "elevation", result: solveElevation(request) };
      case "compare":
        return { kind: "compare", result: compareBuilding(request) };
    }
  } catch (error) {
    return {
      kind: "error",
      message: error instanceof Error ? error.message : "The building solver failed.",
    };
  }
}
