import { runBuildingSolver, type BuildingSolverRequest } from "../lib/building-solver";

self.addEventListener("message", (event: MessageEvent<BuildingSolverRequest>) => {
  self.postMessage(runBuildingSolver(event.data));
});
