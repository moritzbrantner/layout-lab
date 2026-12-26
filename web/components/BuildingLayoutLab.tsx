"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { Board, InputField, Pick, ToolButton } from "./lab";
import { PrecisionRange } from "./PrecisionRange";
import { BuildingProgramEditor } from "./BuildingProgramEditor";
import { BuildingViewport } from "./BuildingViewport";
import { useBuildingSolver } from "./useBuildingSolver";
import { buildingObj, prepareBuildingShell } from "@/lib/building-model";
import { buildingGlb } from "@/lib/building-three";
import { pitchBuildingRoof } from "@/lib/pitched-roof";
import {
  defaultDesign,
  designFile,
  designFromQuery,
  methods as modes,
  parameterRanges as ranges,
  parseDesignFile,
  replayQuery,
  roomProgram,
  type Design,
  type Parameter as Key,
  type Preset,
} from "@/lib/building-design";
import {
  explainMissingPlan,
  explainMissingWindows,
  methodHints,
  searchOutcome,
} from "@/lib/building-explanations";
import { inspectFacade, type Facade, type Span } from "@/lib/facade-layout";
import { inspectRooms, type Program, type Room, type Door } from "@/lib/room-layout";
import { assembleWall, wallDimensions, wallObj } from "@/lib/wall-assembly";
import type { BuildingSolverResponse } from "@/lib/building-solver";
import type { solveGuillotine } from "@/lib/guillotine-layout";

const palette = ["#467f77", "#5b70a1", "#996d4e", "#865c83", "#586e46"];
const keys: Key[] = ["seed", "width", "bay", "count", "budget"];
const labels = {
  seed: "Seed",
  width: "Plan width",
  bay: "Bay spacing",
  count: "Windows",
  budget: "Work budget",
};
const fieldHints: Record<Key, string> = {
  seed: "Another number gives other rooms.",
  width: "In cells of 2 m.",
  bay: "Quarter metres between two posts.",
  count: "Windows to place.",
  budget: "The most steps a search may take.",
};
const coordinate = (n: number) => n * 40 + 10;

type Slicing = ReturnType<typeof solveGuillotine>;
type ElevationResult = Extract<BuildingSolverResponse, { kind: "elevation" }>["result"];
const noDoors: Door[] = [];

function FloorDrawing({
  p,
  rooms,
  doors,
  cuts = [],
}: {
  p: Program;
  rooms: Room[] | null;
  doors: Door[];
  cuts?: Slicing["cuts"];
}) {
  return (
    <svg
      className="max-h-72 w-full"
      role="img"
      aria-label="Room footprints with doors"
      viewBox={`-12 -2 ${p.width * 40 + 40} ${p.depth * 40 + 28}`}
    >
      <rect x={10} y={10} width={p.width * 40} height={p.depth * 40} fill="var(--muted)" />
      {rooms?.map((r, i) => (
        <g key={i}>
          <rect
            x={coordinate(r.x)}
            y={coordinate(r.y)}
            width={r.width * 40}
            height={r.depth * 40}
            fill={palette[i % palette.length]}
            stroke="var(--card)"
          />
          <text x={coordinate(r.x + 0.25)} y={coordinate(r.y + 0.65)} fill="white">
            {i + 1}
          </text>
        </g>
      ))}
      {cuts.map(({ axis, position, start, end }, i) => (
        <line
          key={i}
          x1={coordinate(axis === "x" ? position : start)}
          x2={coordinate(axis === "x" ? position : end)}
          y1={coordinate(axis === "y" ? position : start)}
          y2={coordinate(axis === "y" ? position : end)}
          stroke="var(--foreground)"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
      ))}
      {doors.map(({ from, to }, i) => {
        const x = coordinate((from.x + to.x + 1) / 2),
          y = coordinate((from.y + to.y + 1) / 2);
        const vertical = from.y === to.y;
        return (
          <line
            key={i}
            x1={x - (vertical ? 0 : 12)}
            x2={x + (vertical ? 0 : 12)}
            y1={y - (vertical ? 12 : 0)}
            y2={y + (vertical ? 12 : 0)}
            stroke="var(--card)"
            strokeWidth="6"
          />
        );
      })}
    </svg>
  );
}

const sectionColors = { post: "#986c4e", panel: "#56616b", sill: "#657580", lintel: "#79848f" };

function WallDrawing({ facade, openings }: { facade: Facade; openings: Span[] | null }) {
  const sections = openings && assembleWall(facade, openings);
  const height = wallDimensions.height;
  function band(span: Span, y: number, h: number, color: string, key: number | string) {
    return (
      <rect key={key} x={span.start} width={span.end - span.start} y={y} height={h} fill={color} />
    );
  }
  return (
    <>
      <svg
        className="max-h-72 w-full"
        role="img"
        aria-label="Frontage, wall sections, entrance and windows"
        viewBox={`-1 -1 ${facade.width + 2} ${height + 4}`}
      >
        {sections ? (
          sections.map((s, i) =>
            band(s, height - s.top, s.top - s.bottom, sectionColors[s.kind], i),
          )
        ) : (
          <>
            {facade.rooms.map((r, i) => band(r, 0, height, "var(--muted)", i))}
            {facade.posts.map((s, i) => band(s, 0, height, sectionColors.post, i))}
          </>
        )}
        {facade.rooms.map((r, i) => band(r, height, 1, palette[i % palette.length], i))}
        {band(
          facade.door,
          height - wallDimensions.doorHead,
          wallDimensions.doorHead,
          "#efbf70",
          "door",
        )}
        {openings?.map((s, i) =>
          band(
            s,
            height - wallDimensions.windowHead,
            wallDimensions.windowHead - wallDimensions.sill,
            "#a4d8ff",
            i,
          ),
        )}
      </svg>
      {sections && (
        <a
          className="text-sm underline underline-offset-4"
          download="facade.obj"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(wallObj(sections, wallDimensions.thickness, 0.25))}`}
        >
          Download wall components (.obj)
        </a>
      )}
    </>
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function programKey({ width, depth, entranceY, rooms, passages }: Program) {
  return JSON.stringify([
    width,
    depth,
    entranceY,
    rooms.map(({ width, depth, target }) => [width, depth, target.x, target.y]),
    passages,
  ]);
}

export function BuildingLayoutLab({ createSolverWorker }: { createSolverWorker: () => Worker }) {
  const [design, setDesign] = useState<Design>(defaultDesign);
  const [feedback, setFeedback] = useState("");
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    try {
      setDesign(designFromQuery(location.search));
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not read replay.");
    }
    setInitialized(true);
  }, []);
  const {
    settings: config,
    preset: program,
    custom,
    linked,
    windowStart,
    mode,
    pitch,
    doorWidth,
  } = design;
  const { seed, width, budget, bay, count } = config;
  const project = useMemo(
    () =>
      roomProgram({
        ...defaultDesign,
        preset: program,
        custom,
        settings: { ...defaultDesign.settings, seed, width },
      }),
    [program, custom, seed, width],
  );
  const p = project.program;
  const pendingImport = useRef(0);
  function edit(changes: Partial<Design>) {
    pendingImport.current++;
    setDesign((d) => {
      const preserveRepair =
        changes.custom && programKey(changes.custom.program) === programKey(roomProgram(d).program);
      return { ...d, repair: preserveRepair ? d.repair : false, ...changes };
    });
    setFeedback("");
  }
  async function openDesign(file?: File) {
    if (!file) return;
    const request = ++pendingImport.current;
    try {
      if (file.size > 65536) throw Error("Building design exceeds 64 KB.");
      const restored = parseDesignFile(await file.text());
      if (request !== pendingImport.current) return;
      setDesign(restored);
      setFeedback("Design opened.");
    } catch (error) {
      if (request === pendingImport.current)
        setFeedback(error instanceof Error ? error.message : "Could not open design.");
    }
  }
  const roomKey = initialized ? JSON.stringify([programKey(p), mode, budget]) : null;
  const roomJob = useBuildingSolver(
    roomKey,
    () => ({ kind: "rooms", program: p, mode, budget }),
    createSolverWorker,
  );
  const roomResponse =
    roomJob.state.status === "complete" && roomJob.state.response.kind === "rooms"
      ? roomJob.state.response
      : null;
  const floor = roomResponse?.result;
  const solvedProgram = roomResponse?.program;
  const elevation = linked
    ? { kind: "linked" as const, repair: design.repair }
    : { kind: "independent" as const, seed, count };
  const elevationKey = floor
    ? JSON.stringify([roomKey, elevation, bay, windowStart, linked ? doorWidth : null])
    : null;
  const elevationJob = useBuildingSolver(
    elevationKey,
    () => {
      if (!floor) {
        throw new Error("An elevation job requires a room result.");
      }
      return {
        kind: "elevation",
        program: p,
        mode,
        budget,
        rooms: floor.rooms,
        elevation,
        bay,
        windowStart,
        doorWidth,
      };
    },
    createSolverWorker,
  );
  const solved =
    elevationJob.state.status === "complete" && elevationJob.state.response.kind === "elevation"
      ? elevationJob.state.response.result
      : null;
  const { facade, wall, repaired } = solved ?? {};
  const wallCheck = facade && wall?.openings && inspectFacade(facade, wall.openings);
  const [compareAgainst, setCompareAgainst] = useState<ElevationResult | null>(null);
  const compare = useBuildingSolver(
    solved && compareAgainst === solved ? elevationKey : null,
    () => ({ kind: "compare", program: p, facade: facade ?? null, budget }),
    createSolverWorker,
  );
  const comparison =
    compare.state.status === "complete" && compare.state.response.kind === "compare"
      ? compare.state.response.result
      : null;
  const query = replayQuery(design);
  const initialShell = useMemo(
    () =>
      solvedProgram && floor?.rooms
        ? prepareBuildingShell({
            program: solvedProgram,
            rooms: floor.rooms,
            doors: floor.doors,
            doorWidth,
          })
        : null,
    [solvedProgram, floor, doorWidth],
  );
  const repairedShell = useMemo(
    () =>
      solvedProgram && repaired?.status === "feasible"
        ? prepareBuildingShell({
            program: solvedProgram,
            rooms: repaired.rooms,
            doors: repaired.doors,
            doorWidth,
          })
        : null,
    [solvedProgram, repaired, doorWidth],
  );
  const baseModel = useMemo(() => {
    if (repairedShell && repaired?.status === "feasible") {
      return repairedShell.withWestElevation(repaired.facade, repaired.openings);
    }
    if (linked && initialShell && facade && wall?.openings) {
      return initialShell.withWestElevation(facade, wall.openings);
    }
    return null;
  }, [initialShell, repairedShell, repaired, linked, facade, wall]);
  const model = useMemo(() => baseModel && pitchBuildingRoof(baseModel, pitch), [baseModel, pitch]);
  const shownRooms = repaired?.status === "feasible" ? repaired.rooms : (floor?.rooms ?? null);
  const shownDoors = repaired?.status === "feasible" ? repaired.doors : (floor?.doors ?? noDoors);
  const floorCheck = useMemo(
    () => shownRooms && inspectRooms(p, shownRooms, shownDoors),
    [p, shownRooms, shownDoors],
  );
  const activeJob = floor ? elevationJob : roomJob;
  let emptyPanel;
  switch (activeJob.state.status) {
    case "idle":
    case "running":
      emptyPanel = (
        <>
          <h2 role="status" className="text-base font-semibold">
            {design.repair ? "Searching other floor plans…" : "Searching for an arrangement…"}
          </h2>
          <p className="text-muted-foreground">
            It stops after {budget.toLocaleString("en-US")} steps at the latest.
          </p>
          {activeJob.state.status === "running" && (
            <ToolButton onClick={activeJob.cancel}>Cancel search</ToolButton>
          )}
        </>
      );
      break;
    case "cancelled":
    case "error":
      emptyPanel = (
        <>
          <h2 role="status" className="text-base font-semibold">
            {activeJob.state.status === "cancelled" ? "Search cancelled" : activeJob.state.message}
          </h2>
          <ToolButton onClick={activeJob.restart}>Retry search</ToolButton>
        </>
      );
      break;
    case "complete":
      emptyPanel = (
        <>
          <h2 className="text-base font-semibold">
            {!linked
              ? "Independent façade"
              : floor?.rooms
                ? "Building assembly unavailable"
                : "No floor plan"}
          </h2>
          <p className="max-w-prose text-muted-foreground">
            {!linked
              ? "This experiment is only about a wall. Its drawing and its OBJ file are below."
              : floor?.rooms
                ? explainMissingWindows(wall?.status ?? "infeasible", windowStart)
                : explainMissingPlan(p, project.roomNames, floor?.status ?? "infeasible")}
          </p>
        </>
      );
      break;
  }
  const name = project.name.trim().replace(/[^a-z0-9._-]+/gi, "-") || "building";
  const showRepair = repaired?.status === "feasible" ? repaired : null;
  // The last building stays in view, with its camera, while the next one is searched.
  const [lastModel, setLastModel] = useState(model);
  if (model && model !== lastModel) setLastModel(model);
  const searching = ["idle", "running"].includes(activeJob.state.status);
  const shown = model ?? (searching ? lastModel : null);

  return (
    <>
      <Board aria-label="Building workbench" className="lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="building-model-panel grid min-w-0 content-start gap-4">
          {shown ? (
            <>
              <div className="relative">
                <BuildingViewport title={project.name} model={shown} />
                {model ? null : (
                  <div className="appears-late absolute inset-x-3 top-12 grid justify-items-start gap-2 rounded-md border border-border bg-card p-3 text-sm">
                    {emptyPanel}
                  </div>
                )}
              </div>
              <div
                className={`building-exports flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm ${model ? "" : "invisible"}`}
              >
                <span className="mr-auto">
                  {p.rooms.length} rooms, {shownDoors.length} doors,{" "}
                  {(shownRooms ?? []).reduce((area, room) => area + 4 * room.width * room.depth, 0)}{" "}
                  m² floor
                </span>
                <ToolButton
                  onClick={async () => {
                    try {
                      download(await buildingGlb(shown), name + ".glb");
                    } catch (error) {
                      setFeedback(error instanceof Error ? error.message : "GLB export failed.");
                    }
                  }}
                >
                  Export GLB
                </ToolButton>
                <ToolButton
                  onClick={() =>
                    download(new Blob([buildingObj(shown)], { type: "text/plain" }), name + ".obj")
                  }
                >
                  Export OBJ
                </ToolButton>
              </div>
            </>
          ) : (
            <div className="grid min-h-[45dvh] sm:min-h-[min(56dvh,32rem)] content-center justify-items-start gap-3 text-sm">
              {emptyPanel}
            </div>
          )}
        </div>
        <aside aria-label="Design inputs" className="grid min-w-0 content-start gap-4">
          <Pick
            label="Room program"
            hint="The rooms, their sizes and the doors between them. Change them under Edit room program."
            value={program}
            onChange={(event) => edit({ preset: event.target.value as Preset, custom: null })}
          >
            <option value="workshop">Greyhaven workshop</option>
            <option value="courtyard">Courtyard house</option>
            <option value="seeded">Seeded three-room plan</option>
            <option value="pinwheel">Five-room pinwheel</option>
            <option value="expanded">Expanded pinwheel</option>
            {program === "custom" && <option value="custom">{project.name}</option>}
          </Pick>
          {linked && (
            <PrecisionRange
              label="Roof pitch"
              unit="°"
              integer
              min={0}
              max={60}
              value={pitch}
              onChange={(next) => {
                pendingImport.current++;
                setDesign((current) => ({ ...current, pitch: next }));
              }}
            />
          )}
          <Pick
            label="Algorithm"
            hint={methodHints[mode]}
            value={mode}
            onChange={(event) =>
              edit({
                mode: modes.find((candidate) => candidate === event.target.value) ?? modes[0],
              })
            }
          >
            {modes.map((candidate) => (
              <option key={candidate}>{candidate}</option>
            ))}
          </Pick>
          <Pick
            label="Elevation"
            hint="The wall that gets windows."
            value={linked ? "linked" : "independent"}
            onChange={(event) => edit({ linked: event.target.value === "linked" })}
          >
            <option value="linked">West wall of floor plan</option>
            <option value="independent">Two-room façade experiment</option>
          </Pick>
          {linked && (
            <Pick
              label="Clear doorway width"
              value={doorWidth}
              onChange={(event) => edit({ doorWidth: event.currentTarget.value === "4" ? 4 : 2 })}
            >
              <option value="2">0.50 m</option>
              <option value="4">1.00 m</option>
            </Pick>
          )}
          <div className="grid grid-cols-2 items-start gap-4">
            {keys
              .filter(
                (key) =>
                  (!linked || key !== "count") &&
                  (program === "seeded" || key !== "width") &&
                  (program === "seeded" || !linked || key !== "seed"),
              )
              .map((key) => (
                <InputField
                  key={key}
                  label={labels[key]}
                  hint={fieldHints[key]}
                  type="number"
                  value={config[key]}
                  min={ranges[key][0]}
                  max={ranges[key][1]}
                  onChange={(event) => {
                    const next = event.currentTarget.valueAsNumber;
                    if (
                      Number.isSafeInteger(next) &&
                      next >= ranges[key][0] &&
                      next <= ranges[key][1]
                    )
                      edit({ settings: { ...config, [key]: next } });
                  }}
                />
              ))}
            <InputField
              label="Window 1 start"
              hint="Quarter metres from the left end of the wall. Empty lets the search choose."
              type="number"
              min={0}
              max={64}
              placeholder="Automatic"
              disabled={solved !== null && !facade?.windows.length}
              value={windowStart ?? ""}
              onChange={(event) => {
                if (!event.target.value) edit({ windowStart: null });
                else if (event.target.validity.valid)
                  edit({ windowStart: event.target.valueAsNumber });
              }}
            />
          </div>
          <div className="grid gap-3 border-t border-border pt-4">
            <InputField
              label="Open building design"
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void openDesign(file);
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <ToolButton
                onClick={() =>
                  download(
                    new Blob([designFile(design)], { type: "application/json" }),
                    name + ".design.json",
                  )
                }
              >
                Save design
              </ToolButton>
              <a href={`?${query}`} className="text-sm underline underline-offset-4">
                Replay these settings
              </a>
            </div>
            {feedback && (
              <p role="status" className="text-sm">
                {feedback}
              </p>
            )}
          </div>
        </aside>
      </Board>

      <Board className="building-views gap-8 md:grid-cols-2">
        <section className="grid min-w-0 content-start gap-3">
          <h2 className="text-base font-semibold">Floor plan</h2>
          <FloorDrawing p={p} rooms={shownRooms} doors={shownDoors} />
          {shownRooms && (
            <ol className="grid gap-1 text-sm sm:grid-cols-2">
              {shownRooms.map((room, index) => (
                <li key={index} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-xs"
                    style={{ background: palette[index % palette.length] }}
                  />
                  {index + 1}. {project.roomNames[index]}, {2 * room.width} × {2 * room.depth} m
                </li>
              ))}
            </ol>
          )}
          {floor && (
            <p className="text-sm text-muted-foreground">
              {showRepair ? "Feasible after repair." : searchOutcome(floor.status)}{" "}
              {floorCheck ? floorCheck.errors.join(", ") || "Doors and outline checked." : ""}
            </p>
          )}
        </section>
        <section className="grid min-w-0 content-start gap-3">
          <h2 className="text-base font-semibold">{linked ? "West elevation" : "Façade"}</h2>
          {facade && wall ? (
            <>
              <WallDrawing
                facade={showRepair ? showRepair.facade : facade}
                openings={showRepair ? showRepair.openings : wall.openings}
              />
              <p className="text-sm text-muted-foreground">
                {showRepair ? "Feasible after repair." : searchOutcome(wall.status)}{" "}
                {showRepair
                  ? "Rooms, supports and clearances checked."
                  : wallCheck
                    ? wallCheck.errors.join(", ") || "Rooms, supports and clearances checked."
                    : ""}
              </p>
            </>
          ) : (
            floor && <p className="text-sm">The west wall needs a floor plan first.</p>
          )}
        </section>
      </Board>

      {linked && floor?.rooms && wall?.status === "infeasible" && (
        <Board className="justify-items-start gap-3 text-sm">
          <ToolButton variant="default" onClick={() => edit({ repair: true })}>
            Try alternate floor plans
          </ToolButton>
          {repaired && (
            <p aria-live="polite">
              Repair {repaired.status} after {repaired.proposals} façade proposals and{" "}
              {repaired.nodes} search nodes.
            </p>
          )}
          {showRepair && (
            <details open className="w-full">
              <summary className="cursor-pointer py-2">Repaired floor plan and elevation</summary>
              <div className="grid gap-3">
                <p>
                  {[
                    ...inspectRooms(p, showRepair.rooms, showRepair.doors).errors,
                    ...inspectFacade(showRepair.facade, showRepair.openings).errors,
                  ].join(", ") || "Outlines, entrances, doors and opening clearances checked."}
                </p>
                <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                  {JSON.stringify(
                    {
                      rooms: showRepair.rooms,
                      doors: showRepair.doors,
                      windows: showRepair.openings,
                    },
                    null,
                    2,
                  )}
                </pre>
              </div>
            </details>
          )}
        </Board>
      )}

      <Board>
        <details>
          <summary className="cursor-pointer pointer-coarse:py-2.5 font-semibold">
            Edit room program
          </summary>
          <div className="pt-5">
            <BuildingProgramEditor
              project={project}
              onApply={(next) => edit({ preset: "custom", custom: next })}
            />
          </div>
        </details>
      </Board>

      <Board className="gap-4">
        <h2 className="text-base font-semibold">
          {repaired ? "Search before the repair" : "Search"}
        </h2>
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          The cost is how far the rooms and windows are from the places you want. No arrangement can
          cost less than the lower bound, so a cost equal to it is the best. A node is one step of
          the search. A pair check compares the places of two rooms or windows, and a pruned value
          is a place that was ruled out early.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              {["Stage", "Cost", "Lower bound", "Nodes", "Pair checks", "Pruned values"].map(
                (heading) => (
                  <TableHead key={heading}>{heading}</TableHead>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {[floor, wall].map(
              (result, index) =>
                result && (
                  <TableRow key={index}>
                    <TableHead scope="row">{index ? "Elevation" : "Rooms"}</TableHead>
                    <TableCell>{result.cost ?? "none"}</TableCell>
                    <TableCell>{result.bound ?? "none"}</TableCell>
                    <TableCell>{result.work.nodes}</TableCell>
                    <TableCell>{result.work.checks}</TableCell>
                    <TableCell>{result.work.removed}</TableCell>
                  </TableRow>
                ),
            )}
          </TableBody>
        </Table>
        <details className="text-sm">
          <summary className="cursor-pointer py-2 pointer-coarse:py-3">Search trace</summary>
          <div className="grid gap-6 pt-3 md:grid-cols-2">
            {[floor, wall].map(
              (result, index) =>
                result && (
                  <section key={index}>
                    <h3 className="font-medium">{index ? "Elevation" : "Rooms"}</h3>
                    <ol className="max-h-80 list-decimal overflow-auto pl-8 text-muted-foreground">
                      {result.trace.map((event, line) => (
                        <li key={line}>{event}</li>
                      ))}
                    </ol>
                  </section>
                ),
            )}
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <ToolButton
            disabled={!solved || compare.state.status === "running"}
            onClick={() => {
              setCompareAgainst(solved);
              compare.restart();
            }}
          >
            Compare algorithms on these inputs
          </ToolButton>
          {compare.state.status === "running" && (
            <>
              <span role="status">Comparing algorithms…</span>
              <ToolButton onClick={compare.cancel}>Cancel comparison</ToolButton>
            </>
          )}
          {compare.state.status === "cancelled" && <p role="status">Comparison cancelled</p>}
          {compare.state.status === "error" && <p role="status">{compare.state.message}</p>}
        </div>
        {comparison && (
          <>
            <Table>
              <TableCaption>
                Same rooms and first elevation. Time measured in this browser.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  {[
                    "Method",
                    "Stage",
                    "Result",
                    "Cost",
                    "Gap to unrestricted bound",
                    "Work units",
                    "Solve time",
                  ].map((heading) => (
                    <TableHead key={heading}>{heading}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {comparison.rows.map((row) => {
                  const bound = comparison.rows.find(
                    (other) => other.stage === row.stage && other.method === "branch-and-bound",
                  )?.bound;
                  return (
                    <TableRow key={row.method + row.stage}>
                      <TableHead scope="row">{row.method}</TableHead>
                      <TableCell>{row.stage}</TableCell>
                      <TableCell>{row.status}</TableCell>
                      <TableCell>{row.cost ?? "none"}</TableCell>
                      <TableCell>
                        {row.cost !== null && bound != null ? row.cost - bound : "none"}
                      </TableCell>
                      <TableCell>{row.units}</TableCell>
                      <TableCell>{row.ms.toFixed(2)} ms</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <section className="grid gap-3 text-sm">
              <h3 className="font-medium">Guillotine floor plan</h3>
              <p className="max-w-prose text-muted-foreground">
                Every cut runs through its whole region and separates two groups of rooms. The
                search tried {comparison.slicing.work.partitions} cut assignments and{" "}
                {comparison.slicing.work.placements} room positions. Each attempt counts as one work
                unit; the other methods count search nodes.
              </p>
              {comparison.slicing.rooms ? (
                <>
                  <FloorDrawing
                    p={p}
                    rooms={comparison.slicing.rooms}
                    doors={comparison.slicing.doors}
                    cuts={comparison.slicing.cuts}
                  />
                  <p className="text-muted-foreground">
                    Dashed lines show the cuts.{" "}
                    {inspectRooms(
                      p,
                      comparison.slicing.rooms,
                      comparison.slicing.doors,
                    ).errors.join(", ") || "Doors and outline checked."}
                  </p>
                </>
              ) : (
                <p>
                  {comparison.slicing.status === "unknown"
                    ? "The budget ran out before a guillotine layout was found."
                    : "No guillotine layout exists. The other methods also consider rooms that interlock."}
                </p>
              )}
            </section>
          </>
        )}
      </Board>
    </>
  );
}
