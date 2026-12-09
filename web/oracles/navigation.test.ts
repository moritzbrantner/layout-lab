import {beforeAll, expect, test} from "bun:test";
import {init, NavMeshQuery} from "recast-navigation";
import {generateSoloNavMesh} from "recast-navigation/generators";
import {roomFixture, solveRooms, type Room, type Door} from "../lib/room-layout";
import {pinwheelProgram, solveGuillotine} from "../lib/guillotine-layout";

beforeAll(async () => { await init(); });

// Turn a floor-plan witness into explicit horizontal floor triangles. The gaps
// between inset floors represent walls. Only a supplied doorway spans the gap.
function navigableRooms(rooms: Room[], entranceY: number, doors: Door[], openingMetres = 1) {
  const scale = 2, inset = 0.2, cellSize = 0.05;
  const vertices: number[] = [], indices: number[] = [];
  function floor(x0: number, z0: number, x1: number, z1: number) {
    const n = vertices.length / 3;
    vertices.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  for (const r of [...rooms, {x: -1, y: entranceY, width: 1, depth: 1}]) {
    floor(r.x * scale + inset, r.y * scale + inset,
      (r.x + r.width) * scale - inset, (r.y + r.depth) * scale - inset);
  }
  for (const {from, to} of doors) {
    if (Math.abs(to.x - from.x) + Math.abs(to.y - from.y) !== 1) throw Error("non-adjacent doorway");
    const x = (1 + from.x + to.x) * scale / 2, z = (1 + from.y + to.y) * scale / 2;
    const dx = from.x === to.x ? openingMetres / 2 : inset;
    const dz = from.y === to.y ? openingMetres / 2 : inset;
    floor(x - dx, z - dz, x + dx, z + dz);
  }
  const built = generateSoloNavMesh(vertices, indices, {
    cs: cellSize, ch: 0.05, walkableRadius: 3, walkableHeight: 36, walkableClimb: 0,
    minRegionArea: 0, mergeRegionArea: 0, maxSimplificationError: 0.5,
  });
  if (!built.success) throw Error(built.error);
  const query = new NavMeshQuery(built.navMesh);
  try {
    const start = {x: -scale / 2, y: 0, z: (entranceY + 0.5) * scale};
    return rooms.map(r => {
      const end = {x: (r.x + r.width / 2) * scale, y: 0, z: (r.y + r.depth / 2) * scale};
      const route = query.computePath(start, end, {halfExtents: {x: 0.06, y: 0.4, z: 0.06}});
      if (!route.success) throw Error(route.error?.name);
      // Detour returns a partial path for disconnected polygons. Require the destination.
      const last = route.path.at(-1);
      return !!last && Math.hypot(last.x - end.x, last.z - end.z) < cellSize;
    });
  } finally {
    query.destroy();
    built.navMesh.destroy();
  }
}

test("Detour reaches each room through the solved door openings", () => {
  for (let seed = 0; seed < 40; seed++) {
    const p = roomFixture(seed, 3 + seed % 5);
    for (const witness of [solveRooms(p, "branch-and-bound", 100000), solveGuillotine(p, 100000)]) {
      if (witness.rooms) expect(navigableRooms(witness.rooms, p.entranceY, witness.doors)).toEqual(p.rooms.map(() => true));
    }
  }
  const p = pinwheelProgram("pinwheel");
  const witness = solveRooms(p, "branch-and-bound", 100000);
  expect(navigableRooms(witness.rooms!, p.entranceY, witness.doors)).toEqual(p.rooms.map(() => true));
});

test("walls, a missing entrance and an undersized doorway block the cylinder", () => {
  const rooms = [{x: 0, y: 0, width: 1, depth: 1}, {x: 1, y: 0, width: 1, depth: 1}];
  const entry = {from: {x: -1, y: 0}, to: {x: 0, y: 0}};
  const passage = {from: {x: 0, y: 0}, to: {x: 1, y: 0}};
  expect(navigableRooms(rooms, 0, [entry, passage])).toEqual([true, true]);
  expect(navigableRooms(rooms, 0, [entry])).toEqual([true, false]);
  expect(navigableRooms(rooms, 0, [passage])).toEqual([false, false]);
  expect(navigableRooms(rooms, 0, [entry, passage], 0.1)).toEqual([false, false]);
});
