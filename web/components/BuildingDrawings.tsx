import type {Facade, Span} from "../lib/facade-layout";
import type {Program, Room, Door} from "../lib/room-layout";
import type {solveGuillotine} from "../lib/guillotine-layout";
import {assembleWall, wallDimensions, wallObj} from "../lib/wall-assembly";

export const palette = ["#467f77", "#5b70a1", "#996d4e", "#865c83", "#586e46"];
const coordinate = (n: number) => n * 40 + 10;
type Slicing = ReturnType<typeof solveGuillotine>;

export function FloorDrawing({p, rooms, doors, cuts = []}: {p: Program; rooms: Room[] | null; doors: Door[]; cuts?: Slicing["cuts"]}) {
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

export function WallDrawing({facade, openings}: {facade: Facade; openings: Span[] | null}) {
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
