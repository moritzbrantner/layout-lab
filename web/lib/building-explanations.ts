import type { SearchMode } from "./finite-layout-search";
import type { Program } from "./room-layout";

/** Square metres of one cell of the floor plan, which is 2 m by 2 m. */
const cellArea = 4;

export const methodHints: Record<SearchMode, string> = {
  "branch-and-bound": "Skips every arrangement that cannot beat the best one so far.",
  backtracking: "Tries the arrangements in order and takes choices back that do not work.",
  greedy: "Takes the closest free place for each room and never takes it back. It can get stuck.",
};

/** What the end of a search says about its result. */
export function searchOutcome(status: string): string {
  switch (status) {
    case "optimal":
      return "This is the best arrangement: no other one costs less.";
    case "feasible":
      return "This arrangement works, but a better one may exist.";
    case "infeasible":
      return "There is no arrangement: the search ruled out every one.";
    case "unknown":
      return "The work budget ran out before the search found an arrangement.";
    case "heuristic failure":
      return "The greedy method got stuck, because it never takes a choice back.";
    default:
      return status;
  }
}

/** Why a search returned no floor plan, and what a visitor can change. */
export function explainMissingPlan(program: Program, names: string[], status: string): string {
  if (status === "unknown")
    return "The work budget ran out before the search found a floor plan. Allow more steps to let it go on.";
  if (status === "heuristic failure")
    return "The greedy method got stuck, because it never takes a choice back. Another algorithm may still find a floor plan.";
  const tooLarge = program.rooms.findIndex(
    (room) => room.width > program.width || room.depth > program.depth,
  );
  if (tooLarge >= 0)
    return `${names[tooLarge]} is larger than the outline of the house. Make the room smaller or the outline larger.`;
  const rooms = program.rooms.reduce((sum, room) => sum + room.width * room.depth, 0);
  const outline = program.width * program.depth;
  if (rooms > outline)
    return `The rooms need ${rooms * cellArea} m², but the outline has only ${outline * cellArea} m². Make a room smaller or the outline larger.`;
  return "The rooms would fit by area, but in no arrangement do all rooms with a required door share a wall. Remove a door or change the size of a room.";
}

/** Why the west wall has no place for its windows. */
export function explainMissingWindows(status: string, windowStart: number | null): string {
  if (status === "unknown")
    return "The work budget ran out before the search found places for the windows. Allow more steps to let it go on.";
  if (status === "heuristic failure")
    return "The greedy method got stuck on the windows. Another algorithm may still find places for them.";
  return `The posts, the door and the gaps between them leave no place for every window.${
    windowStart === null ? "" : ` Window 1 is fixed at ${windowStart}; empty that field to free it.`
  } Change the bay spacing, or let the search try other floor plans.`;
}
