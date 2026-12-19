import {replayLinear, type LinearCase} from "./linear-replay";

const cases: LinearCase[] = await Bun.stdin.json();
let pivots = 0;
for (const fixture of cases) {
  try {
    pivots += replayLinear(fixture);
  } catch (error) {
    console.error(`seed ${fixture.seed}\n${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
console.log(JSON.stringify({cases: cases.length, operations: cases.reduce((n, c) => n + c.trace.length, 0), pivots}));
