import {expect, test} from "bun:test";
import {facadeFixture, solveFacade, type Facade, type Span} from "../lib/facade-layout";
import {assembleWall, wallDimensions, wallObj} from "../lib/wall-assembly";

test("extruded components cover exactly the independently rasterized solid wall", () => {
  let witnessed = 0;
  for (let seed = 0; seed < 40; seed++) {
    const f = facadeFixture(seed, 4 + seed % 7, seed % 5);
    const {openings} = solveFacade(f,"branch-and-bound",100000);
    if (!openings) continue;
    witnessed++;
    checkWall(f, openings);
  }
  expect(witnessed).toBeGreaterThan(10);
  checkWall({width: 10, rooms: [{start:0,end:4},{start:6,end:10}], posts: [{start:0,end:1}],
    door:{start:2,end:4}, clearance:0, windows:[]}, []);
});

function checkWall(f: Facade, windows: Span[]) {
  const dimensions = {height:16, doorHead:10, sill:5, windowHead:11, thickness:2};
  const sections = assembleWall(f, windows, dimensions);
  const occupied = new Map<number, string>();
  for (const s of sections) for (let x=s.start; x<s.end; x++) for (let y=s.bottom; y<s.top; y++) {
    const cell = y*f.width+x;
    if (occupied.has(cell)) throw Error("overlapping wall solids");
    occupied.set(cell,s.kind);
  }
  for (let x=0; x<f.width; x++) for (let y=0; y<dimensions.height; y++) {
    const inside = (s: Span) => s.start <= x && x < s.end;
    const solid = f.rooms.some(inside) && !(inside(f.door) && y<dimensions.doorHead)
      && !(windows.some(inside) && dimensions.sill<=y && y<dimensions.windowHead);
    expect(occupied.has(y*f.width+x)).toBe(solid);
    if (solid && f.posts.some(inside)) expect(occupied.get(y*f.width+x)).toBe("post");
  }
}

test("OBJ components encode closed outward-facing geometry with the specified volume", () => {
  const f = facadeFixture(1,8,0);
  const sections = assembleWall(f,[]);
  const obj = wallObj(sections,wallDimensions.thickness,0.25);
  const vertices: number[][] = [];
  let volume = 0;
  const edgeUse = new Map<string, number>();
  for (const line of obj.split("\n")) {
    const [op,...fields] = line.split(" ");
    if (op === "v") vertices.push(fields.map(Number));
    if (op !== "f") continue;
    const ids = fields.map(Number);
    for (let i=0; i<ids.length; i++) {
      const a=ids[i], b=ids[(i+1)%ids.length], key=[Math.min(a,b),Math.max(a,b)].join("/");
      edgeUse.set(key,(edgeUse.get(key) ?? 0)+(a<b?1:-1));
    }
    const [a,b,c,d] = ids.map(i => vertices[i-1]);
    for (const [p,q] of [[b,c],[c,d]]) {
      volume += (a[0]*(p[1]*q[2]-p[2]*q[1])+a[1]*(p[2]*q[0]-p[0]*q[2])+a[2]*(p[0]*q[1]-p[1]*q[0]))/6;
    }
  }
  expect(edgeUse.size).toBe(12*sections.length);
  expect([...edgeUse.values()].every(n=>n===0)).toBe(true);
  expect(volume).toBeCloseTo((f.width*12-(f.door.end-f.door.start)*9)*0.25**3,8);
});
