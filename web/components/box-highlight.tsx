"use client";

import { TableCell, TableRow } from "@moritzbrantner/ui/components/stable/table";
import { useEffect, useState, type ReactNode, type RefObject } from "react";

export type BoxHighlight = { lit: string | null; light: (label: string | null) => void };

/**
 * The box a visitor points at, shared by a stage and the rows with its numbers.
 * A mouse lights a box while it is over it. A tap switches it on and off.
 */
export function useBoxHighlight(stage: RefObject<HTMLElement | null>): BoxHighlight {
  const [lit, light] = useState<string | null>(null);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const label = (event: Event) =>
      (event.target as Element).closest<HTMLElement>("[data-geometry-item]")?.dataset
        .geometryItem ?? null;
    const over = (event: PointerEvent) => {
      if (event.pointerType === "mouse") light(label(event));
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === "mouse") light(null);
    };
    const click = (event: MouseEvent) => {
      if (isMouse(event)) return;
      const next = label(event);
      light((current) => (current === next ? null : next));
    };
    element.addEventListener("pointerover", over);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("click", click);
    return () => {
      element.removeEventListener("pointerover", over);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("click", click);
    };
  }, [stage]);

  useEffect(() => {
    for (const item of stage.current?.querySelectorAll<HTMLElement>("[data-geometry-item]") ?? [])
      item.toggleAttribute("data-lit", item.dataset.geometryItem === lit);
  }, [stage, lit]);

  return { lit, light };
}

const isMouse = (event: MouseEvent) => (event as PointerEvent).pointerType === "mouse";

/** A table row about one box. The first cell names the box and takes the keyboard focus. */
export function BoxRow({
  label,
  highlight: { lit, light },
  children,
}: {
  label: string;
  highlight: BoxHighlight;
  children: ReactNode;
}) {
  return (
    <TableRow
      data-lit={lit === label || undefined}
      className="data-lit:bg-primary/20"
      onPointerEnter={(event) => event.pointerType === "mouse" && light(label)}
      onPointerLeave={(event) => event.pointerType === "mouse" && light(null)}
      onClick={(event) => {
        if (!isMouse(event.nativeEvent)) light(lit === label ? null : label);
      }}
    >
      <TableCell>
        <button
          type="button"
          aria-label={`Show box ${label}`}
          aria-pressed={lit === label}
          className="inline-flex items-center gap-2 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-10"
          onFocus={(event) => event.currentTarget.matches(":focus-visible") && light(label)}
          onBlur={() => light(null)}
        >
          {/^[A-E]$/.test(label) ? (
            <span
              aria-hidden="true"
              className="size-3 rounded-xs"
              style={{ background: `var(--series-${label.toLowerCase()})` }}
            />
          ) : null}
          {label}
        </button>
      </TableCell>
      {children}
    </TableRow>
  );
}
