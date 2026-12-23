// A variable chooses one index in its finite domain. Each edge predicate is
// oriented from left to right, regardless of which endpoint AC-3 revises.
export type Compatibility = {
  left: number;
  right: number;
  allows: (left: number, right: number) => boolean;
};
export type FiniteLayout = { costs: number[][]; edges: Compatibility[] };
export type SearchMode = "greedy" | "backtracking" | "branch-and-bound";
type SearchStatus = "optimal" | "infeasible" | "feasible" | "unknown" | "heuristic failure";

export function solveFiniteLayout(
  model: FiniteLayout,
  mode: SearchMode,
  budget: number,
  accept?: (assignment: number[]) => boolean,
) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError("Invalid search budget");
  let maxCost = 0;
  for (const costs of model.costs) {
    if (!costs.every(Number.isSafeInteger))
      throw new RangeError("Domain costs must be exact integers");
    maxCost += costs.reduce((max, c) => Math.max(max, Math.abs(c)), 0);
  }
  if (!Number.isSafeInteger(maxCost))
    throw new RangeError("Total cost exceeds the exact integer range");
  const incident = model.costs.map(() => [] as Compatibility[]);
  for (const edge of model.edges) {
    if (
      ![edge.left, edge.right].every(
        (i) => Number.isSafeInteger(i) && i >= 0 && i < incident.length,
      )
    )
      throw new RangeError("Unknown constraint endpoint");
    if (edge.left === edge.right)
      throw new RangeError("Binary constraints require distinct variables");
    incident[edge.left].push(edge);
    incident[edge.right].push(edge);
  }
  const work = { nodes: 0, checks: 0, removed: 0, bounds: 0 };
  const trace: string[] = [];
  const record = (event: string) => {
    if (trace.length < 48) trace.push(event);
  };
  const incumbent: { cost: number; values: number[] | null } = { cost: Infinity, values: null };
  let exhausted = false;
  const initial = model.costs.map((costs) =>
    costs.map((_, v) => v).sort((a, b) => costs[a] - costs[b]),
  );
  const lowerBound = (domains: number[][]) =>
    domains.reduce((sum, d, i) => sum + model.costs[i][d[0]], 0);

  function propagate(domains: number[][]) {
    const queue = model.edges.flatMap((edge) =>
      [edge.left, edge.right].map((from) => ({ edge, from })),
    );
    for (let i = 0; i < queue.length; i++) {
      const { edge, from } = queue[i];
      const forward = edge.left === from;
      const to = forward ? edge.right : edge.left;
      const kept = domains[from].filter((x) =>
        domains[to].some((y) => {
          work.checks++;
          return forward ? edge.allows(x, y) : edge.allows(y, x);
        }),
      );
      const removed = domains[from].length - kept.length;
      if (!removed) continue;
      work.removed += removed;
      record(
        `Constraint ${edge.left + 1}–${edge.right + 1} removed ${removed} choices from ${from + 1}.`,
      );
      domains[from] = kept;
      if (!kept.length) return false;
      for (const other of incident[from]) {
        if (other !== edge)
          queue.push({ edge: other, from: other.left === from ? other.right : other.left });
      }
    }
    return true;
  }

  function visit(domains: number[][], fixed: Set<number>) {
    if (work.nodes >= budget) {
      exhausted = true;
      return;
    }
    work.nodes++;
    const empty = domains.findIndex((d) => !d.length);
    if (empty >= 0) {
      record(`Variable ${empty + 1} has no admissible position.`);
      return;
    }
    if (mode === "branch-and-bound" && !propagate(domains)) return;
    const bound = lowerBound(domains);
    if (mode === "branch-and-bound" && bound >= incumbent.cost) {
      work.bounds++;
      return;
    }
    let next = -1;
    for (let i = 0; i < domains.length; i++) {
      if (fixed.has(i)) continue;
      if (next < 0 || (mode === "branch-and-bound" && domains[i].length < domains[next].length))
        next = i;
    }
    if (next < 0) {
      const values = domains.map((d) => d[0]);
      if (accept && !accept(values)) {
        record("Rejected a placement with a previously infeasible frontage.");
        return;
      }
      if (bound < incumbent.cost) {
        incumbent.cost = bound;
        incumbent.values = values;
        record(`Feasible assignment, cost ${incumbent.cost}.`);
      }
      return;
    }
    for (const value of domains[next]) {
      const compatible = incident[next].every((e) => {
        const to = e.left === next ? e.right : e.left;
        if (!fixed.has(to)) return true;
        work.checks++;
        return e.left === next ? e.allows(value, domains[to][0]) : e.allows(domains[to][0], value);
      });
      if (!compatible) continue;
      const child = domains.slice();
      child[next] = [value];
      fixed.add(next);
      visit(child, fixed);
      fixed.delete(next);
      if (exhausted || mode === "greedy") return;
    }
  }

  visit(initial, new Set());
  const { cost: best, values: found } = incumbent;
  let status: SearchStatus;
  if (exhausted) status = found ? "feasible" : "unknown";
  else if (mode === "greedy") status = found ? "feasible" : "heuristic failure";
  else status = found ? "optimal" : "infeasible";
  const bound =
    status === "optimal" ? best : initial.every((d) => d.length) ? lowerBound(initial) : null;
  return { assignment: found, cost: found ? best : null, status, bound, work, trace };
}
