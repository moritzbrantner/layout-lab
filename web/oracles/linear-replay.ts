import {CassowarySolver, ConstraintVariable, LinearConstraint, expression} from "../lib/cassowary";

// JSON data is authored by linear.py. Validate operators at the adapter boundary.
type Row = {a: number; b: number; rhs: number; op: string; weight: number};
type Step = {action: string; row: number; accepted: boolean; optimum: number};
export type LinearCase = {seed: number; rows: Row[]; trace: Step[]};

export function checkPoint(rows: Row[], x: number, y: number, optimum: number) {
  let score = 0;
  if (![x, y, optimum].every(Number.isFinite)) throw new Error("nonfinite coordinate or objective");
  for (const r of rows) {
    const residual = r.a * x + r.b * y - r.rhs;
    const violation = r.op === "==" ? Math.abs(residual) : Math.max(0, r.op === "<=" ? residual : -residual);
    if (r.weight === 1001001000) {
      if (violation > 1e-7) throw new Error("required residual");
    } else score += r.weight * violation;
  }
  if (Math.abs(score - optimum) > 1e-6 + 1e-10 * Math.abs(optimum)) throw new Error("objective mismatch");
}

export function replayLinear({rows, trace}: LinearCase) {
  const x = new ConstraintVariable("x");
  const y = new ConstraintVariable("y");
  const solver = new CassowarySolver();
  const active = new Set<number>();
  const constraints = rows.map((r, i) => {
    if (r.op !== "==" && r.op !== "<=" && r.op !== ">=") throw new Error("invalid operator");
    return new LinearConstraint(String(i), expression(-r.rhs, [x, r.a], [y, r.b]), r.op, r.weight);
  });
  for (const step of trace) {
    const constraint = constraints[step.row];
    const before = [solver.pivotCount, solver.rowCount, solver.operations.length, x.value, y.value];
    let accepted = true;
    if (step.action === "add") {
      try {
        solver.addConstraint(constraint);
        active.add(step.row);
      } catch (error) {
        if (!(error instanceof Error && error.message.startsWith("unsatisfiable required constraint:"))) throw error;
        accepted = false;
      }
    } else if (step.action === "remove") {
      solver.removeConstraint(constraint);
      active.delete(step.row);
    } else throw new Error("unknown operation");
    solver.updateVariables();
    if (accepted !== step.accepted) throw new Error("acceptance mismatch");
    if (solver.constraintCount !== active.size) throw new Error("constraint count mismatch");
    const after = [solver.pivotCount, solver.rowCount, solver.operations.length, x.value, y.value];
    if (!accepted && after.some((value, i) => value !== before[i])) throw new Error("rollback mismatch");
    checkPoint(Array.from(active, i => rows[i]), x.value, y.value, step.optimum);
  }
  return solver.pivotCount;
}
