import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type { BuildingSolverRequest, BuildingSolverResponse } from "@/lib/building-solver";

type JobToken = { key: string | null };
type JobState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "cancelled" }
  | { status: "complete"; response: Exclude<BuildingSolverResponse, { kind: "error" }> }
  | { status: "error"; message: string };

export function useBuildingSolver(
  key: string | null,
  getRequest: () => BuildingSolverRequest,
  createWorker: () => Worker,
) {
  const [attempt, setAttempt] = useState(0);
  const token = useMemo<JobToken>(() => ({ key }), [key, attempt]);
  const [current, setCurrent] = useState<{ token: JobToken; state: JobState } | null>(null);
  const [cancelled, setCancelled] = useState<JobToken | null>(null);
  const readRequest = useEffectEvent(getRequest);

  useEffect(() => {
    if (token.key === null || cancelled === token) {
      return;
    }
    let worker: Worker | undefined;
    let active = true;
    const finish = (state: JobState) => {
      if (active) {
        setCurrent({ token, state });
        worker?.terminate();
        active = false;
      }
    };
    try {
      worker = createWorker();
      worker.onmessage = ({ data }: MessageEvent<BuildingSolverResponse>) => {
        if (data.kind === "error") {
          finish({ status: "error", message: data.message });
        } else {
          finish({ status: "complete", response: data });
        }
      };
      worker.onerror = (event) => {
        event.preventDefault();
        finish({
          status: "error",
          message: event.message || "The building solver worker could not start.",
        });
      };
      worker.postMessage(readRequest());
    } catch (error) {
      finish({
        status: "error",
        message:
          error instanceof Error ? error.message : "The building solver worker could not start.",
      });
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [token, cancelled, createWorker]);

  let state: JobState = { status: key === null ? "idle" : "running" };
  if (cancelled === token) {
    state = { status: "cancelled" };
  } else if (current?.token === token) {
    state = current.state;
  }
  return { state, cancel: () => setCancelled(token), restart: () => setAttempt((n) => n + 1) };
}
