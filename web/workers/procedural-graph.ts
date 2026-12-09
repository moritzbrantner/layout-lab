import { runProceduralGraph } from "../lib/procedural-graph-run";
import type { ProceduralGraph } from "../lib/procedural-graph";

self.addEventListener(
  "message",
  async ({ data }: MessageEvent<{ id: number; graph: ProceduralGraph }>) => {
    try {
      const result = await runProceduralGraph(data.graph);
      self.postMessage({ id: data.id, result });
    } catch (error) {
      self.postMessage({
        id: data.id,
        error: error instanceof Error ? error.message : "The graph run failed.",
      });
    }
  },
);
