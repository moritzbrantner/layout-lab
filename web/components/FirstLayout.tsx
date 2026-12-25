"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { useState } from "react";
import { resolveFlexLine, type FlexItemInput } from "@/lib/layout-analysis";
import { BoxRow, useBoxHighlight } from "./box-highlight";
import { formatPx, useLayoutMeasurement } from "./FoundationExperiments";
import { Board, Controls, Result, SelectField, ToggleField, Trace, TraceNote } from "./lab";
import { PrecisionRange } from "./PrecisionRange";

const alignments = [
  "flex-start",
  "center",
  "flex-end",
  "space-between",
  "space-around",
  "space-evenly",
];

/** What happens with the space that the boxes do not ask for. */
function outcome(mode: string, justify: string) {
  if (mode === "grow")
    return "B takes one share of it and C takes two. Nothing is left for justify-content to place.";
  if (mode === "shrink") return "So every box gives up a part of its width.";
  return `No box grows, so justify-content: ${justify} decides where the free space goes.`;
}

/** The first thing to try in the lab: a row of three boxes and the arithmetic behind it. */
export function FirstLayout() {
  const [justify, setJustify] = useState("space-between");
  const [grow, setGrow] = useState(false);
  const [gap, setGap] = useState(16);
  const [stage, geometry, metrics] = useLayoutMeasurement<HTMLDivElement>(
    `${justify}:${grow}:${gap}`,
  );
  const highlight = useBoxHighlight(stage);
  const items: readonly FlexItemInput[] = [
    { label: "A", basis: 40, grow: 0, shrink: 1 },
    { label: "B", basis: 64, grow: grow ? 1 : 0, shrink: 1 },
    { label: "C", basis: 48, grow: grow ? 2 : 0, shrink: 1 },
  ];
  const line = resolveFlexLine({ innerSize: metrics.innerWidth, gapSize: gap, items });
  const missing = line.freeSpace < 0;

  return (
    <Board aria-label="Try a layout rule" className="lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Result>
        <div
          ref={stage}
          className="demo-stage flex-stage first-stage"
          style={{ justifyContent: justify, alignItems: "center", gap }}
        >
          {items.map((item) => (
            <div
              key={item.label}
              className={`demo-box box-${item.label.toLowerCase()}`}
              data-geometry-item={item.label}
              style={{ flex: `${item.grow} ${item.shrink} ${item.basis}px`, minWidth: 0 }}
            >
              {item.label}
            </div>
          ))}
        </div>
        <Trace>
          <TraceNote className="min-h-12" aria-live="polite">
            {metrics.innerWidth === 0
              ? "Measuring the boxes."
              : `The row is ${formatPx(line.innerSize)} wide. The boxes ask for ${formatPx(line.totalBasis)} and the gaps take ${formatPx(line.totalGap)}, which ${missing ? `is ${formatPx(-line.freeSpace)} too much` : `leaves ${formatPx(line.freeSpace)} free`}. ${outcome(line.mode, justify)}`}
          </TraceNote>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Box</TableHead>
                <TableHead>asks for</TableHead>
                <TableHead>{missing ? "gives up" : "gets extra"}</TableHead>
                <TableHead>model</TableHead>
                <TableHead>browser</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {line.items.map((item) => {
                const measured = geometry.find(({ label }) => label === item.label)?.width;
                return (
                  <BoxRow key={item.label} label={item.label} highlight={highlight}>
                    <TableCell>{formatPx(item.basis)}</TableCell>
                    <TableCell>{formatPx(Math.abs(item.delta))}</TableCell>
                    <TableCell>{formatPx(item.targetSize)}</TableCell>
                    <TableCell>
                      {measured === undefined
                        ? "none"
                        : `${formatPx(measured)}${Math.abs(measured - item.targetSize) <= 1.5 ? " ✓" : ""}`}
                    </TableCell>
                  </BoxRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">
            Point at a box or a row, or tap it, to see which belong together.
          </p>
        </Trace>
      </Result>
      <Controls>
        <SelectField
          label="justify-content"
          value={justify}
          options={alignments}
          onChange={setJustify}
        />
        <PrecisionRange label="gap" value={gap} min={0} max={40} unit="px" onChange={setGap} />
        <ToggleField label="let B and C grow (flex-grow)" checked={grow} onChange={setGrow} />
      </Controls>
    </Board>
  );
}
