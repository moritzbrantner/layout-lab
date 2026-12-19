"use client";
import {useEffect, useMemo, useState} from "react";
import Link from "next/link";
import {facadeFixture, inspectFacade, solveFacade, type Facade, type Span} from "@/lib/facade-layout";
import {roomFixture, inspectRooms, solveRooms, type Program, type Room, type Door} from "@/lib/room-layout";
import {assembleWall, wallDimensions, wallObj} from "@/lib/wall-assembly";
import {repairWestElevation, westFacade} from "@/lib/room-facade";
import {pinwheelProgram, solveGuillotine} from "@/lib/guillotine-layout";
import type {SearchMode} from "@/lib/finite-layout-search";

const modes: SearchMode[] = ["branch-and-bound", "backtracking", "greedy"];
const palette = ["#467f77", "#5b70a1", "#996d4e", "#865c83", "#586e46"];
const defaults = {seed: 5, width: 6, bay: 8, count: 3, budget: 10000};
const ranges = {seed: [0, 65535], width: [3,12], bay: [4,16], count: [0,8], budget: [0,100000]};
type Settings = typeof defaults;
type Key = keyof Settings;
const keys: Key[] = ["seed","width","bay","count","budget"];
const labels = {seed: "Seed", width: "Plan width", bay: "Bay spacing", count: "Requested windows", budget: "Work budget per method"};
const coordinate = (n: number) => n * 40 + 10;

type Slicing = ReturnType<typeof solveGuillotine>;
type ComparisonRow = {method: string; stage: string; status: string; cost: number | null; bound: number | null; units: number; ms: number};

function FloorDrawing({p, rooms, doors, cuts = []}: {p: Program; rooms: Room[] | null; doors: Door[]; cuts?: Slicing["cuts"]}) {
  return <svg className="building-floor" role="img" aria-label="Room footprints with actual doors in white" viewBox={`-12 -2 ${p.width * 40 + 40} ${p.depth * 40 + 28}`}>
    <rect x={10} y={10} width={p.width*40} height={p.depth*40} fill="#222c35"/>
    {rooms?.map((r,i) => <g key={i}>
      <rect x={coordinate(r.x)} y={coordinate(r.y)} width={r.width*40} height={r.depth*40} fill={palette[i]} stroke="#121722"/>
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

export function BuildingLayoutLab() {
  const [config, setConfig] = useState(defaults);
  const [windowStart, setWindowStart] = useState<number | null>(null);
  const [program, setProgram] = useState<"seeded" | "pinwheel" | "expanded">("seeded");
  const [linked, setLinked] = useState(true);
  const [mode, setMode] = useState<SearchMode>("branch-and-bound");
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const replay = {...defaults};
    for (const key of keys) {
      if (!query.has(key)) continue;
      const n = Number(query.get(key));
      if (Number.isSafeInteger(n) && n >= ranges[key][0] && n <= ranges[key][1]) replay[key] = n;
    }
    const start = Number(query.get("window"));
    if (query.has("window") && Number.isSafeInteger(start) && start >= 0 && start <= 64) setWindowStart(start);
    setConfig(replay);
    const preset = query.get("program");
    setProgram(preset === "pinwheel" || preset === "expanded" ? preset : "seeded");
    setLinked(query.get("wall") !== "independent");
    setMode(modes.find(m => m === query.get("mode")) ?? modes[0]);
  }, []);
  const {seed, width, budget, bay, count} = config;
  const p = useMemo(() => program === "seeded" ? roomFixture(seed, width) : pinwheelProgram(program), [program, seed, width]);
  const floor = useMemo(() => solveRooms(p, mode, budget), [p, mode, budget]);
  const frontage = useMemo(() => linked ? floor.rooms && westFacade(p, floor.rooms, bay)
    : facadeFixture(seed, bay, count), [linked, floor, p, bay, seed, count]);
  const facade = useMemo(() => {
    if (!frontage || windowStart === null) return frontage;
    return {...frontage, windows: frontage.windows.map((w, i) => i === 0 ? {...w, lockedStart: windowStart} : w)};
  }, [frontage, windowStart]);
  const wall = useMemo(() => facade && solveFacade(facade, mode, budget), [facade, mode, budget]);
  const floorCheck = useMemo(() => floor.rooms && inspectRooms(p, floor.rooms, floor.doors), [p, floor]);
  const wallCheck = facade && wall?.openings && inspectFacade(facade, wall.openings);
  const [comparison, setComparison] = useState<{key: string; rows: ComparisonRow[]; slicing: Slicing} | null>(null);
  const query = new URLSearchParams({...Object.fromEntries(keys.map(k => [k, String(config[k])])),
    ...(program === "seeded" ? {} : {program}), ...(windowStart === null ? {} : {window: String(windowStart)}), wall: linked ? "linked" : "independent", mode}).toString();
  const [repair, setRepair] = useState<{key: string; result: ReturnType<typeof repairWestElevation>} | null>(null);
  const repaired = repair?.key === query ? repair.result : null;
  return <main className="building-lab">
    <Link href="/">Layout Lab</Link>
    <h1>Building layout</h1>
    <div className="building-controls">
      <label>Room program<select value={program} onChange={event => {
        const preset = event.target.value;
        setProgram(preset === "pinwheel" || preset === "expanded" ? preset : "seeded");
      }}>
        <option value="seeded">Seeded three-room plan</option><option value="pinwheel">Five-room pinwheel</option>
        <option value="expanded">Pinwheel with extra space and four doors</option>
      </select></label>
      {keys.filter(k => (!linked || k !== "count") && (program === "seeded" || k !== "width")).map(k => <label key={k}>{labels[k]}
        <input type="number" value={config[k]} min={ranges[k][0]} max={ranges[k][1]} onChange={event => {
          const n = event.currentTarget.valueAsNumber;
          if (Number.isSafeInteger(n) && n >= ranges[k][0] && n <= ranges[k][1]) setConfig({...config, [k]: n});
        }}/></label>)}
      <label>Window 1 start<input type="number" min={0} max={64} placeholder="Automatic"
        disabled={!frontage?.windows.length} value={windowStart ?? ""} onChange={event => {
          if (!event.target.value) setWindowStart(null);
          else if (event.target.validity.valid) setWindowStart(event.target.valueAsNumber);
        }}/></label>
      <label>Algorithm<select value={mode} onChange={event => setMode(modes.find(m => m === event.target.value) ?? modes[0])}>
        {modes.map(m => <option key={m}>{m}</option>)}</select></label>
      <label>Elevation<select value={linked ? "linked" : "independent"} onChange={e => setLinked(e.target.value === "linked")}>
        <option value="linked">West wall of floor plan</option><option value="independent">Two-room façade experiment</option>
      </select></label>
    </div>
    <div className="building-views">
      <section><h2>Floor plan</h2>
        <FloorDrawing p={p} rooms={floor.rooms} doors={floor.doors}/><p>{floor.status} · {floorCheck ? floorCheck.errors.join(", ") || "Door graph and footprint verified" : "No incumbent"}</p>
      </section>
      <section><h2>{linked ? "West elevation" : "Façade"}</h2>
        {facade && wall ? <><WallDrawing facade={facade} openings={wall.openings}/><p>{wall.status} · {wallCheck ? wallCheck.errors.join(", ") || "Room, support and clearance checks passed" : "No incumbent"}</p></> : <p>A floor plan is required to derive the west wall.</p>}
      </section>
    </div>
    {linked && floor.rooms && wall?.status === "infeasible" && <section>
      <button onClick={() => setRepair({key: query, result: repairWestElevation(p, bay, windowStart, floor.rooms!, budget)})}>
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
    <table><caption>Search evidence for this run</caption><thead><tr>{["Stage","Cost","Lower bound","Nodes","Pair checks","Pruned values"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{[floor,wall].map((r,i) => r && <tr key={i}><th>{i ? "Elevation" : "Rooms"}</th><td>{r.cost ?? "—"}</td><td>{r.bound ?? "—"}</td><td>{r.work.nodes}</td><td>{r.work.checks}</td><td>{r.work.removed}</td></tr>)}</tbody>
    </table>
    <details><summary>Search trace</summary>{[floor,wall].map((r,i) => r && <section key={i}><h3>{i ? "Elevation" : "Rooms"}</h3>
      <ol>{r.trace.map((event,j) => <li key={j}>{event}</li>)}</ol></section>)}</details>
    <p><a href={`?${query}`}>Replay these settings</a> · <button onClick={() => {
      const rows: ComparisonRow[] = modes.flatMap(method => {
        let start = performance.now();
        const plan = solveRooms(p, method, budget);
        const first = {method, stage: "Rooms", status: plan.status, cost: plan.cost, bound: plan.bound, units: plan.work.nodes, ms: performance.now()-start};
        if (!facade) return [first];
        start = performance.now();
        const elevation = solveFacade(facade, method, budget);
        return [first, {method, stage: "Elevation", status: elevation.status, cost: elevation.cost, bound: elevation.bound,
          units: elevation.work.nodes, ms: performance.now()-start}];
      });
      const start = performance.now();
      const slicing = solveGuillotine(p, budget);
      rows.push({method: "guillotine", stage: "Rooms", status: slicing.status, cost: slicing.cost,
        bound: null, units: slicing.work.partitions + slicing.work.placements, ms: performance.now() - start});
      setComparison({key: query, rows, slicing});
    }}>Compare algorithms on these inputs</button></p>
    {comparison?.key === query && <><table><caption>Same room program and displayed elevation</caption>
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
