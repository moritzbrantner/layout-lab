import { inspectFacade, type Facade, type Span } from "./facade-layout";

/** Door widths are assembly units (0.25 m). Even widths stay centered on room-cell entrances. */
export function doorSpan(center: number, width = 2): Span {
  if (width !== 2 && width !== 4) throw new RangeError("Door width must be 2 or 4 assembly units");
  return { start: center - width / 2, end: center + width / 2 };
}

export type WallSection = Span & {
  bottom: number;
  top: number;
  kind: "post" | "panel" | "sill" | "lintel";
};
export const wallDimensions = { height: 12, doorHead: 9, sill: 4, windowHead: 8, thickness: 1 };

// Sweep only across changes in material or opening, preserving gaps between rooms.
export function assembleWall(
  wall: Facade,
  windows: Span[],
  dimensions = wallDimensions,
): WallSection[] {
  const { height, doorHead, sill, windowHead, thickness } = dimensions;
  if (
    !Object.values(dimensions).every(Number.isSafeInteger) ||
    height <= doorHead ||
    doorHead <= 0 ||
    height <= windowHead ||
    windowHead <= sill ||
    sill <= 0 ||
    thickness <= 0
  )
    throw new RangeError("Invalid wall dimensions");
  const errors = inspectFacade(wall, windows).errors;
  if (errors.length) throw new RangeError(errors.join(", "));
  const openings = [wall.door, ...windows];
  const boundaries = [
    0,
    wall.width,
    ...[...wall.rooms, ...wall.posts, ...openings].flatMap((s) => [s.start, s.end]),
  ];
  const cuts = [...new Set(boundaries)].sort((a, b) => a - b);
  const sections: WallSection[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1],
      end = cuts[i];
    const covers = (span: Span) => span.start <= start && end <= span.end;
    if (!wall.rooms.some(covers)) continue;
    const opening = openings.findIndex(covers);
    if (opening < 0) {
      sections.push({
        start,
        end,
        bottom: 0,
        top: height,
        kind: wall.posts.some(covers) ? "post" : "panel",
      });
    } else {
      if (opening > 0) sections.push({ start, end, bottom: 0, top: sill, kind: "sill" });
      sections.push({
        start,
        end,
        bottom: opening === 0 ? doorHead : windowHead,
        top: height,
        kind: "lintel",
      });
    }
  }
  return sections;
}

// Y up, X along the wall, Z through its thickness. Each component is a closed box.
export function wallObj(sections: WallSection[], thickness: number, metresPerUnit: number) {
  if (!(
    Number.isFinite(thickness) &&
    thickness > 0 &&
    Number.isFinite(metresPerUnit) &&
    metresPerUnit > 0
  ))
    throw new RangeError("Positive wall thickness and unit scale required");
  const lines = ["# Layout Lab wall components in metres, Y up"];
  for (const [i, s] of sections.entries()) {
    lines.push(`o ${s.kind}_${s.start}_${s.end}_${s.bottom}`);
    for (const z of [0, thickness]) {
      for (const [x, y] of [
        [s.start, s.bottom],
        [s.end, s.bottom],
        [s.end, s.top],
        [s.start, s.top],
      ])
        lines.push(`v ${x * metresPerUnit} ${y * metresPerUnit} ${z * metresPerUnit}`);
    }
    for (const face of [
      [4, 3, 2, 1],
      [5, 6, 7, 8],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 4, 8, 7],
      [4, 1, 5, 8],
    ])
      lines.push("f " + face.map((v) => i * 8 + v).join(" "));
  }
  return lines.join("\n") + "\n";
}
