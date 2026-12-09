// Export only unpruned architectural inputs; both reference models start here.
import {facadeFixture} from "../lib/facade-layout";
import {roomFixture, solveRooms} from "../lib/room-layout";
const fixtures = Array.from({length: 40}, (_, seed) => {
  const facade = facadeFixture(seed, 4 + seed % 7, seed % 5);
  const program = roomFixture(seed, 3 + seed % 5);
  return {seed, facade, program};
});
if (process.argv.includes("--witnesses")) {
  console.log(JSON.stringify(fixtures.map(({program}) => {
    const {rooms, doors} = solveRooms(program, "branch-and-bound", 100000);
    return {rooms, doors};
  })));
} else console.log(JSON.stringify(fixtures));
