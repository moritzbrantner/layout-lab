import {test, expect} from "bun:test";
import cases from "./linear-cases.json";
import {checkPoint, replayLinear} from "./linear-replay";

test("incremental Cassowary matches the Kiwi and rational arrangement corpus", () => {
  for (const fixture of cases) replayLinear(fixture);
});
test("the checker accepts a whole optimal face and rejects corruption", () => {
  const row = {a: 1, b: 1, op: "==", rhs: 3, weight: 1001001000};
  checkPoint([row], 1, 2, 0);
  checkPoint([row], -2, 5, 0);
  expect(() => checkPoint([row], 1, 3, 0)).toThrow("required residual");
  expect(() => checkPoint([{...row, weight: 1000}], 1, 3, 0)).toThrow("objective mismatch");
  expect(() => checkPoint([], NaN, 0, 0)).toThrow("nonfinite");
});

test("translating all linear constraints preserves acceptance and weighted optimal cost", () => {
  for (const c of cases) {
    replayLinear({...c, rows: c.rows.map(r => ({...r, rhs: r.rhs + 7*r.a - 3*r.b}))});
  }
});

test("weighted residuals can trade a medium preference for aggregate weak error", () => {
  // 1001 |x| + 1000 |x-1| is uniquely minimized at x=0, cost 1000.
  replayLinear({seed: 0, rows: [
    {a: 1001, b: 0, rhs: 0, op: "==", weight: 1},
    {a: 1, b: 0, rhs: 1, op: "==", weight: 1000},
  ], trace: [
    {action: "add", row: 0, accepted: true, optimum: 0},
    {action: "add", row: 1, accepted: true, optimum: 1000},
  ]});
});
