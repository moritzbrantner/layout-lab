"use client";

import { useRouter } from "next/navigation";
import { editorCollections, experimentsIn } from "@/lib/editor-pages";
import type { Experiment } from "@/lib/experiments";
import { Pick } from "./lab";

/** Moves between experiments without going back to the overview. */
export function ExperimentPicker({ current }: { current: Experiment["id"] }) {
  const router = useRouter();
  return (
    <Pick
      label="Experiment"
      className="w-full sm:w-64"
      value={current}
      onChange={(event) => router.push(`/editors/${event.target.value}/`)}
    >
      {editorCollections.map((collection) => (
        <optgroup key={collection.id} label={collection.title}>
          {experimentsIn(collection.id).map((experiment) => (
            <option key={experiment.id} value={experiment.id}>
              {experiment.title}
            </option>
          ))}
        </optgroup>
      ))}
    </Pick>
  );
}
