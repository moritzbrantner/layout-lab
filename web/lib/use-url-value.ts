"use client";

import { useCallback, useEffect, useState } from "react";
import {
  experimentUrlSchemas,
  readExperimentUrlState,
  writeExperimentUrlState,
} from "./experiment-url-state";
import type { Experiment } from "./experiments";

function replaceSearch(search: string) {
  const { pathname, hash } = window.location;
  if (search === window.location.search.replace(/^\?/, "")) return;
  window.history.replaceState(
    window.history.state,
    "",
    `${pathname}${search ? `?${search}` : ""}${hash}`,
  );
}

/** A control value that lives in the address, so a link reproduces the experiment. */
export function useUrlValue(id: Experiment["id"], key: string) {
  const schema = experimentUrlSchemas[id];
  const control = schema?.find((candidate) => candidate.key === key);
  if (!schema || !control) throw new Error(`${id}.${key} is not in the address schema.`);
  const [value, setValue] = useState(control.defaultValue);

  useEffect(() => {
    const read = () => {
      const values = readExperimentUrlState(window.location.search, id, schema);
      replaceSearch(writeExperimentUrlState(window.location.search, id, schema, values));
      setValue(values[key]!);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [id, key, schema]);

  const change = useCallback(
    (next: string) => {
      setValue(next);
      const values = readExperimentUrlState(window.location.search, id, schema);
      replaceSearch(
        writeExperimentUrlState(window.location.search, id, schema, { ...values, [key]: next }),
      );
    },
    [id, key, schema],
  );

  return [value, change] as const;
}

export function useUrlNumber(id: Experiment["id"], key: string) {
  const [value, change] = useUrlValue(id, key);
  return [Number(value), useCallback((next: number) => change(String(next)), [change])] as const;
}

export function useUrlFlag(id: Experiment["id"], key: string) {
  const [value, change] = useUrlValue(id, key);
  return [
    value === "1",
    useCallback((next: boolean) => change(next ? "1" : "0"), [change]),
  ] as const;
}
