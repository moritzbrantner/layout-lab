import {useEffect, useMemo, useRef, useState} from "react";
import {BuildingProgramEditor} from "./BuildingProgramEditor";
import {BuildingViewport} from "./BuildingViewport";
import {useBuildingSolver} from "./useBuildingSolver";
import {buildingObj, prepareBuildingShell} from "@/lib/building-model";
import {buildingGlb} from "@/lib/building-three";
import {pitchBuildingRoof} from "@/lib/pitched-roof";
import {defaultDesign, designFile, designFromQuery, methods as modes, parameterRanges as ranges, parseDesignFile, replayQuery, roomProgram, type Design, type Parameter as Key, type Preset} from "@/lib/building-design";
import {inspectFacade, type Facade, type Span} from "@/lib/facade-layout";
import {inspectRooms, type Program, type Room, type Door} from "@/lib/room-layout";
import {assembleWall, wallDimensions, wallObj} from "@/lib/wall-assembly";
import type {BuildingSolverResponse} from "@/lib/building-solver";
import type {solveGuillotine} from "@/lib/guillotine-layout";


const palette = ["#467f77", "#5b70a1", "#996d4e", "#865c83", "#586e46"];
const keys: Key[] = ["seed","width","bay","count","budget"];
const labels = {seed: "Seed", width: "Plan width", bay: "Bay spacing", count: "Requested windows", budget: "Work budget per method"};
const coordinate = (n: number) => n * 40 + 10;

type Slicing = ReturnType<typeof solveGuillotine>;
type ElevationResult = Extract<BuildingSolverResponse, {kind: "elevation"}>["result"];
const noDoors: Door[] = [];

function FloorDrawing({p, rooms, doors, cuts = []}: {p: Program; rooms: Room[] | null; doors: Door[]; cuts?: Slicing["cuts"]}) {
  return <svg className="building-floor" role="img" aria-label="Room footprints with actual doors in white" viewBox={`-12 -2 ${p.width * 40 + 40} ${p.depth * 40 + 28}`}>
    <rect x={10} y={10} width={p.width*40} height={p.depth*40} fill="#222c35"/>
    {rooms?.map((r,i) => <g key={i}>
      <rect x={coordinate(r.x)} y={coordinate(r.y)} width={r.width*40} height={r.depth*40} fill={palette[i % palette.length]} stroke="#121722"/>
      <text x={coordinate(r.x+.25)} y={coordinate(r.y+.65)} fill="white">{i+1}</text></g>)}
    {cuts.map(({axis, position, start, end}, i) => <line key={i}
      x1={coordinate(axis === "x" ? position : start)} x2={coordinate(axis === "x" ? position : end)}
      y1={coordinate(axis === "y" ? position : start)} y2={coordinate(axis === "y" ? position : end)}
      stroke="#ffcb71" strokeWidth="2" strokeDasharray="4 3"/>)}
    {doors.map(({from,to},i) => {
      const x = coordinate((from.x+to.x+1)/2), y = coordinate((from.y+to.y+1)/2);
      const vertical = from.y === to.y;
      return <line key={i} x1={x-(vertical?0:12)} x2={x+(vertical?0:12)} y1={y-(vertical?12:0)} y2={y+(vertical?12:0)} stroke="white" strokeWidth="5"/>;
    })}
  </svg>;
}

const sectionColors = {post: "#986c4e", panel: "#56616b", sill: "#657580", lintel: "#79848f"};

function WallDrawing({facade, openings}: {facade: Facade; openings: Span[] | null}) {
  const sections = openings && assembleWall(facade, openings);
  const height = wallDimensions.height;
  function band(span: Span, y: number, h: number, color: string, key: number | string) {
    return <rect key={key} x={span.start} width={span.end-span.start} y={y} height={h} fill={color}/>;
  }
  return <>
    <svg role="img" aria-label="Frontage, wall sections, entrance and windows" viewBox={`-1 -1 ${facade.width+2} ${height+4}`}>
      {sections ? sections.map((s,i) => band(s,height-s.top,s.top-s.bottom,sectionColors[s.kind],i)) :
        <>{facade.rooms.map((r,i) => band(r,0,height,"#40464e",i))}
          {facade.posts.map((s,i) => band(s,0,height,sectionColors.post,i))}</>}
      {facade.rooms.map((r,i) => band(r,height,1,palette[i%palette.length],i))}
      {band(facade.door,height-wallDimensions.doorHead,wallDimensions.doorHead,"#efbf70","door")}
      {openings?.map((s,i) => band(s,height-wallDimensions.windowHead,wallDimensions.windowHead-wallDimensions.sill,"#a4d8ff",i))}
    </svg>
    {sections && <a download="facade.obj" href={`data:text/plain;charset=utf-8,${encodeURIComponent(wallObj(sections,wallDimensions.thickness,0.25))}`}>
      Download wall components (.obj)
    </a>}
  </>;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}
function programKey({width, depth, entranceY, rooms, passages}: Program) {
  return JSON.stringify([width, depth, entranceY, rooms.map(({width, depth, target}) => [width, depth, target.x, target.y]), passages]);
}

export function BuildingLayoutLab({standalone = false, createSolverWorker}: {
  standalone?: boolean;
  createSolverWorker: () => Worker;
}) {
  const [design,setDesign] = useState<Design>(defaultDesign);
  const [feedback,setFeedback] = useState("");
  const [initialized, setInitialized] = useState(false);
  useEffect(()=>{
    try { setDesign(designFromQuery(location.search)); }
    catch (error) { setFeedback(error instanceof Error ? error.message : "Could not read replay."); }
    setInitialized(true);
  },[]);
  const {settings:config, preset:program, custom, linked, windowStart, mode, pitch, doorWidth} = design;
  const {seed,width,budget,bay,count} = config;
  const project = useMemo(()=>roomProgram({...defaultDesign,preset:program,custom,settings:{...defaultDesign.settings,seed,width}}),[program,custom,seed,width]);
  const p = project.program;
  const pendingImport = useRef(0);
  function edit(changes: Partial<Design>) {
    pendingImport.current++;
    setDesign(d => {
      const preserveRepair = changes.custom && programKey(changes.custom.program) === programKey(roomProgram(d).program);
      return {...d, repair: preserveRepair ? d.repair : false, ...changes};
    });
    setFeedback("");
  }
  async function openDesign(file?: File) {
    if (!file) return;
    const request = ++pendingImport.current;
    try {
      if (file.size>65536) throw Error("Building design exceeds 64 KB.");
      const restored = parseDesignFile(await file.text());
      if (request !== pendingImport.current) return;
      setDesign(restored); setFeedback("Design opened.");
    } catch (error) { if (request === pendingImport.current) setFeedback(error instanceof Error ? error.message : "Could not open design."); }
  }
  const roomKey = initialized ? JSON.stringify([programKey(p), mode, budget]) : null;
  const roomJob = useBuildingSolver(roomKey, () => ({kind: "rooms", program: p, mode, budget}), createSolverWorker);
  const roomResponse = roomJob.state.status === "complete" && roomJob.state.response.kind === "rooms" ? roomJob.state.response : null;
  const floor = roomResponse?.result;
  const solvedProgram = roomResponse?.program;
  const elevation = linked
    ? {kind: "linked" as const, repair: design.repair}
    : {kind: "independent" as const, seed, count};
  const elevationKey = floor ? JSON.stringify([roomKey, elevation, bay, windowStart, linked ? doorWidth : null]) : null;
  const elevationJob = useBuildingSolver(elevationKey, () => {
    if (!floor) {
      throw new Error("An elevation job requires a room result.");
    }
    return {kind: "elevation", program: p, mode, budget, rooms: floor.rooms, elevation, bay, windowStart, doorWidth};
  }, createSolverWorker);
  const solved = elevationJob.state.status === "complete" && elevationJob.state.response.kind === "elevation"
    ? elevationJob.state.response.result : null;
  const {facade, wall, repaired} = solved ?? {};
  const wallCheck = facade && wall?.openings && inspectFacade(facade, wall.openings);
  const [compareAgainst, setCompareAgainst] = useState<ElevationResult | null>(null);
  const compare = useBuildingSolver(solved && compareAgainst === solved ? elevationKey : null,
    () => ({kind: "compare", program: p, facade: facade ?? null, budget}), createSolverWorker);
  const comparison = compare.state.status === "complete" && compare.state.response.kind === "compare"
    ? compare.state.response.result : null;
  const query = replayQuery(design);
  const initialShell = useMemo(() => solvedProgram && floor?.rooms
    ? prepareBuildingShell({program: solvedProgram, rooms: floor.rooms, doors: floor.doors, doorWidth})
    : null, [solvedProgram, floor, doorWidth]);
  const repairedShell = useMemo(() => solvedProgram && repaired?.status === "feasible"
    ? prepareBuildingShell({program: solvedProgram, rooms: repaired.rooms, doors: repaired.doors, doorWidth})
    : null, [solvedProgram, repaired, doorWidth]);
  const baseModel = useMemo(() => {
    if (repairedShell && repaired?.status === "feasible") {
      return repairedShell.withWestElevation(repaired.facade, repaired.openings);
    }
    if (linked && initialShell && facade && wall?.openings) {
      return initialShell.withWestElevation(facade, wall.openings);
    }
    return null;
  }, [initialShell, repairedShell, repaired, linked, facade, wall]);
  const model = useMemo(()=>baseModel && pitchBuildingRoof(baseModel,pitch),[baseModel,pitch]);
  const shownRooms = repaired?.status === "feasible" ? repaired.rooms : floor?.rooms ?? null;
  const shownDoors = repaired?.status === "feasible" ? repaired.doors : floor?.doors ?? noDoors;
  const floorCheck = useMemo(() => shownRooms && inspectRooms(p, shownRooms, shownDoors), [p, shownRooms, shownDoors]);
  const activeJob = floor ? elevationJob : roomJob;
  let emptyPanel;
  switch (activeJob.state.status) {
    case "idle":
    case "running":
      emptyPanel = <>
        <h2 role="status">{design.repair ? "Searching alternate floor plans…" : "Solving building…"}</h2>
        {activeJob.state.status === "running" && <button onClick={activeJob.cancel}>Cancel search</button>}
      </>;
      break;
    case "cancelled":
    case "error":
      emptyPanel = <>
        <h2 role="status">{activeJob.state.status === "cancelled" ? "Search cancelled" : activeJob.state.message}</h2>
        <button onClick={activeJob.restart}>Retry search</button>
      </>;
      break;
    case "complete": {
      let explanation = "The wall experiment and its OBJ are available below.";
      if (linked) {
        explanation = floor?.rooms
          ? "The elevation has no feasible opening layout yet. Adjust the opening lock or bay spacing, or try an alternate floor plan."
          : "No feasible floor plan was returned. Inspect the room sizes, door requirements and solver budget.";
      }
      emptyPanel = <><h2>{linked ? "Building assembly unavailable" : "Independent façade"}</h2><p>{explanation}</p></>;
      break;
    }
  }
  const name = project.name.trim().replace(/[^a-z0-9._-]+/ig,"-") || "building";
  return <main className="building-lab">
    <header className="building-header">
      <div>{!standalone && <a className="building-back" href="../">Layout Lab</a>}
        <h1>Building workbench</h1></div>
      <div className="building-files"><label className="file-open">Open design<input aria-label="Open building design" type="file" accept=".json,application/json" onChange={e=>{
        const file=e.target.files?.[0]; e.target.value=""; void openDesign(file);
      }}/></label><button onClick={()=>download(new Blob([designFile(design)],{type:"application/json"}),name+".design.json")}>Save design</button></div>
    </header>
    {feedback && <p role="status">{feedback}</p>}
    <div className="building-workspace">
    <div className="building-controls">
      <h2>Design inputs</h2>
      <label>Room program<select aria-label="Room program" value={program} onChange={e=>edit({preset:e.target.value as Preset,custom:null})}>
        <option value="workshop">Greyhaven workshop</option><option value="courtyard">Courtyard house</option>
        <option value="seeded">Seeded three-room plan</option><option value="pinwheel">Five-room pinwheel</option>
        <option value="expanded">Expanded pinwheel</option>{program==="custom" && <option value="custom">{project.name}</option>}</select></label>
      {keys.filter(k=>(!linked || k!=="count") && (program==="seeded" || k!=="width") && (program==="seeded" || !linked || k!=="seed")).map(k=><label key={k}>{labels[k]}
        <input type="number" value={config[k]} min={ranges[k][0]} max={ranges[k][1]} onChange={event=>{
          const n=event.currentTarget.valueAsNumber;
          if(Number.isSafeInteger(n) && n>=ranges[k][0] && n<=ranges[k][1]) edit({settings:{...config,[k]:n}});
        }}/></label>)}
      {linked && <label>Clear doorway width<select aria-label="Clear doorway width" value={doorWidth}
        onChange={event=>edit({doorWidth:event.currentTarget.value === "4" ? 4 : 2})}>
        <option value="2">0.50 m</option><option value="4">1.00 m</option>
      </select></label>}
      <label>Window 1 start<input type="number" min={0} max={64} placeholder="Automatic"
        disabled={solved !== null && !facade?.windows.length} value={windowStart ?? ""} onChange={e=>{
          if (!e.target.value) edit({windowStart:null});
          else if (e.target.validity.valid) edit({windowStart:e.target.valueAsNumber});
        }}/></label>
      <label>Algorithm<select aria-label="Algorithm" value={mode} onChange={e=>edit({mode:modes.find(m=>m===e.target.value) ?? modes[0]})}>
        {modes.map(m=><option key={m}>{m}</option>)}</select></label>
      <label>Elevation<select aria-label="Elevation" value={linked?"linked":"independent"} onChange={e=>edit({linked:e.target.value==="linked"})}>
        <option value="linked">West wall of floor plan</option><option value="independent">Two-room façade experiment</option></select></label>
      {linked && <label>Roof pitch · {pitch}°<input type="range" min={0} max={60} value={pitch}
        onChange={e=>{ const pitch=e.currentTarget.valueAsNumber; pendingImport.current++; setDesign(d=>({...d,pitch})); }}/></label>}
    </div>
    <div className="building-model-panel">{model ? <>
      <BuildingViewport title={project.name} model={model}/>
      <div className="building-exports"><span>{p.rooms.length} rooms · {shownDoors.length} doors · {(shownRooms ?? []).reduce((a,r)=>a+4*r.width*r.depth,0)} m² floor</span>
      <button onClick={async()=>{try {download(await buildingGlb(model),name+".glb");}
        catch(error){setFeedback(error instanceof Error ? error.message : "GLB export failed.");}}}>Export GLB</button>
      <button onClick={()=>download(new Blob([buildingObj(model)],{type:"text/plain"}),name+".obj")}>Export OBJ</button></div>
    </> : <div className="building-empty">{emptyPanel}</div>}</div>
    </div>
    <details className="room-authoring"><summary>Edit room program</summary>
      <BuildingProgramEditor project={project} onApply={custom=>edit({preset:"custom",custom})}/>
    </details>
    <div className="building-views">
      <section><h2>Floor plan</h2>
        <FloorDrawing p={p} rooms={shownRooms} doors={shownDoors}/>
        {shownRooms && <ol className="building-room-legend">{shownRooms.map((r,i)=><li key={i}>
          <span style={{color:palette[i % palette.length]}}>●</span> {project.roomNames[i]} · {2*r.width} × {2*r.depth} m
        </li>)}</ol>}
        {floor && <p>{repaired?.status === "feasible" ? "Feasible after repair" : floor.status} · {floorCheck ? floorCheck.errors.join(", ") || "Door graph and footprint verified" : "No incumbent"}</p>}
      </section>
      <section><h2>{linked ? "West elevation" : "Façade"}</h2>
        {facade && wall ? <><WallDrawing facade={repaired?.status === "feasible" ? repaired.facade : facade} openings={repaired?.status === "feasible" ? repaired.openings : wall.openings}/><p>{repaired?.status === "feasible" ? "Repaired elevation · Room, support and clearance checks passed" : <>{wall.status} · {wallCheck ? wallCheck.errors.join(", ") || "Room, support and clearance checks passed" : "No incumbent"}</>}</p></> : floor && <p>A floor plan is required to derive the west wall.</p>}
      </section>
    </div>
    {linked && floor?.rooms && wall?.status === "infeasible" && <section>
      <button onClick={() => edit({repair:true})}>
        Try alternate floor plans
      </button>
      {repaired && <p aria-live="polite">Building repair · {repaired.status} · {repaired.proposals} façade proposals · {repaired.nodes} search nodes</p>}
      {repaired?.status === "feasible" && <details open><summary>Repaired floor plan and elevation</summary>
        <p>{[...inspectRooms(p, repaired.rooms, repaired.doors).errors, ...inspectFacade(repaired.facade, repaired.openings).errors].join(", ")
          || "Footprints, entrances, door graph and opening clearances verified."}</p>
        <WallDrawing facade={repaired.facade} openings={repaired.openings}/>
        <pre>{JSON.stringify({rooms: repaired.rooms, doors: repaired.doors, windows: repaired.openings}, null, 2)}</pre>
      </details>}
    </section>}
    <table><caption>{repaired ? "Search evidence before floor-plan repair" : "Search evidence for this run"}</caption><thead><tr>{["Stage","Cost","Lower bound","Nodes","Pair checks","Pruned values"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{[floor,wall].map((r,i) => r && <tr key={i}><th>{i ? "Elevation" : "Rooms"}</th><td>{r.cost ?? "—"}</td><td>{r.bound ?? "—"}</td><td>{r.work.nodes}</td><td>{r.work.checks}</td><td>{r.work.removed}</td></tr>)}</tbody>
    </table>
    <details><summary>Search trace</summary>{[floor,wall].map((r,i) => r && <section key={i}><h3>{i ? "Elevation" : "Rooms"}</h3>
      <ol>{r.trace.map((event,j) => <li key={j}>{event}</li>)}</ol></section>)}</details>
    <p><a href={`?${query}`}>Replay these settings</a> · <button disabled={!solved || compare.state.status === "running"} onClick={() => {
      setCompareAgainst(solved);
      compare.restart();
    }}>Compare algorithms on these inputs</button></p>
    {compare.state.status === "running" && <p><span role="status">Comparing algorithms…</span> <button onClick={compare.cancel}>Cancel comparison</button></p>}
    {compare.state.status === "cancelled" && <p role="status">Comparison cancelled</p>}
    {compare.state.status === "error" && <p role="status">{compare.state.message}</p>}
    {comparison && <><table><caption>Same room program and initial elevation</caption>
      <thead><tr>{["Method","Stage","Result","Cost","Gap to unrestricted bound","Work units","Solve time"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{comparison.rows.map(r => {
        const bound = comparison.rows.find(row => row.stage === r.stage && row.method === "branch-and-bound")?.bound;
        return <tr key={r.method+r.stage}><th>{r.method}</th><td>{r.stage}</td>
          <td>{r.status}</td><td>{r.cost ?? "—"}</td><td>{r.cost !== null && bound != null ? r.cost - bound : "—"}</td>
          <td>{r.units}</td><td>{r.ms.toFixed(2)} ms</td></tr>;
      })}</tbody></table>
      <section><h2>Guillotine floor plan</h2>
        <p>Each cut spans its region and separates two room groups. The search tried {comparison.slicing.work.partitions} cut assignments and {comparison.slicing.work.placements} room origins. Each attempt costs one work unit. The other methods count search nodes.</p>
        {comparison.slicing.rooms ? <><FloorDrawing p={p} rooms={comparison.slicing.rooms} doors={comparison.slicing.doors} cuts={comparison.slicing.cuts}/>
          <p>Dashed lines show partition cuts. {inspectRooms(p, comparison.slicing.rooms, comparison.slicing.doors).errors.join(", ") || "Door graph and footprint verified."}</p></>
        : <p>{comparison.slicing.status === "unknown" ? "The budget expired before a slicing layout was found." : "Every slicing partition was ruled out. The unrestricted solvers also consider rooms that interlock."}</p>}
      </section></>}
  </main>;
}
