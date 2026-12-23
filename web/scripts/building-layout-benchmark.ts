import { solveGuillotine } from "../lib/guillotine-layout";
import { inspectRooms, solveRooms, type Program } from "../lib/room-layout";
import { facadeFixture, inspectFacade, solveFacade } from "../lib/facade-layout";
import type { SearchMode } from "../lib/finite-layout-search";

const modes: SearchMode[] = ["greedy", "backtracking", "branch-and-bound"];
for (const count of [2, 4, 6, 8]) {
  const cases = Array.from({ length: 32 }, (_, i) => facadeFixture(i, 12, count));
  for (const mode of modes) {
    const statuses: Record<string, number> = {};
    let nodes = 0,
      checks = 0,
      elapsedMs = 0,
      maxCertifiedGap = 0;
    for (const f of cases) {
      const start = performance.now();
      const result = solveFacade(f, mode, 10000);
      elapsedMs += performance.now() - start;
      statuses[result.status] = (statuses[result.status] ?? 0) + 1;
      nodes += result.work.nodes;
      checks += result.work.checks;
      if (result.openings) {
        const { errors, cost } = inspectFacade(f, result.openings);
        if (errors.length || cost !== result.cost) throw new Error("invalid benchmark incumbent");
        maxCertifiedGap = Math.max(maxCertifiedGap, cost - result.bound!);
      }
    }
    console.log(
      JSON.stringify({
        count,
        mode,
        cases: cases.length,
        statuses,
        nodes,
        checks,
        maxCertifiedGap,
        elapsedMs,
      }),
    );
  }
}

// Compare both room solvers at increasing room counts with the same chain of
// required doors. One empty column and the second row allow unused space.
for (let count = 2; count <= 6; count++) {
  for (const method of ["branch-and-bound", "guillotine"] as const) {
    const statuses: Record<string, number> = {};
    let units = 0,
      elapsedMs = 0;
    for (let seed = 0; seed < 8; seed++) {
      const p: Program = {
        width: count + 1,
        depth: 2,
        entranceY: seed % 2,
        rooms: Array.from({ length: count }, (_, i) => ({
          width: 1,
          depth: 1,
          target: { x: (i + seed) % (count + 1), y: (i + seed) % 2 },
        })),
        passages: Array.from({ length: count - 1 }, (_, i) => [i, i + 1]),
      };
      const start = performance.now();
      const result =
        method === "guillotine" ? solveGuillotine(p, 10000) : solveRooms(p, method, 10000);
      elapsedMs += performance.now() - start;
      statuses[result.status] = (statuses[result.status] ?? 0) + 1;
      units +=
        "nodes" in result.work
          ? result.work.nodes
          : result.work.partitions + result.work.placements;
      if (result.rooms) {
        const check = inspectRooms(p, result.rooms, result.doors);
        if (check.errors.length || check.cost !== result.cost)
          throw new Error("invalid room benchmark incumbent");
      }
    }
    console.log(JSON.stringify({ rooms: count, method, cases: 8, statuses, units, elapsedMs }));
  }
}
