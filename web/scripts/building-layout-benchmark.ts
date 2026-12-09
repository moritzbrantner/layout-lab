import {facadeFixture, inspectFacade, solveFacade} from "../lib/facade-layout";
import type {SearchMode} from "../lib/finite-layout-search";

const modes: SearchMode[] = ["greedy", "backtracking", "branch-and-bound"];
for (const count of [2, 4, 6, 8]) {
  const cases = Array.from({length: 32}, (_, i) => facadeFixture(i, 12, count));
  for (const mode of modes) {
    const statuses: Record<string, number> = {};
    let nodes = 0, checks = 0, elapsedMs = 0, maxCertifiedGap = 0;
    for (const f of cases) {
      const start = performance.now();
      const result = solveFacade(f, mode, 10000);
      elapsedMs += performance.now() - start;
      statuses[result.status] = (statuses[result.status] ?? 0) + 1;
      nodes += result.work.nodes;
      checks += result.work.checks;
      if (result.openings) {
        const {errors, cost} = inspectFacade(f, result.openings);
        if (errors.length || cost !== result.cost) throw new Error("invalid benchmark incumbent");
        maxCertifiedGap = Math.max(maxCertifiedGap, cost - result.bound!);
      }
    }
    console.log(JSON.stringify({count, mode, cases: cases.length, statuses, nodes, checks, maxCertifiedGap, elapsedMs}));
  }
}
