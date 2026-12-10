"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ProceduralGraph } from "../lib/procedural-graph";
import type { ProceduralGraphRun } from "../lib/procedural-graph-run";

type Reply = { id: number; result: ProceduralGraphRun } | { id: number; error: string };
type Outcome = { result?: ProceduralGraphRun; error?: string; cancelled?: boolean };

export function useProceduralRun(graph: ProceduralGraph, createWorker: () => Worker) {
  const key = JSON.stringify([graph.nodes.map((n) => [n.id, n.kind, n.data?.parameters]), graph.edges]);
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const sequence = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [completion, finish] = useState<{ key: string; attempt: number; outcome: Outcome } | null>(
    null,
  );
  const getDocument = useEffectEvent(() => graph);
  useEffect(() => {
    const id = ++sequence.current;
    const complete = (outcome: Outcome) => {
      if (sequence.current !== id) return;
      busy.current = false;
      finish({ key, attempt, outcome });
    };
    const timer = setTimeout(() => {
      if (sequence.current !== id) return;
      try {
        const active = (worker.current ??= createWorker());
        active.onmessage = ({ data }: MessageEvent<Reply>) => {
          if (data.id === id)
            complete("error" in data ? { error: data.error } : { result: data.result });
        };
        active.onerror = (error) => {
          if (worker.current !== active || sequence.current !== id) return;
          active.terminate();
          worker.current = null;
          complete({ error: error.message || "Could not start the graph worker." });
        };
        busy.current = true;
        active.postMessage({ id, graph: getDocument() });
      } catch (error) {
        complete({ error: error instanceof Error ? error.message : "Could not run the graph." });
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      sequence.current++;
      if (busy.current) {
        worker.current?.terminate();
        worker.current = null;
        busy.current = false;
      }
    };
  }, [key, attempt, createWorker]);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  const outcome = completion?.key === key && completion.attempt === attempt ? completion.outcome : null;
  return {
    outcome,
    run: () => setAttempt((n) => n + 1),
    cancel: () => {
      sequence.current++;
      worker.current?.terminate();
      worker.current = null;
      busy.current = false;
      finish({ key, attempt, outcome: { cancelled: true } });
    },
  };
}
