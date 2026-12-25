"use client";

import { Textarea } from "@moritzbrantner/ui/components/stable/textarea";
import { Board, Controls, Metric, Metrics, Pick, Result, ToolButton } from "./lab";
import { PrecisionRange } from "./PrecisionRange";
import { useMemo, useState, type KeyboardEvent } from "react";
import { Grid3DThreeViewer } from "@/components/Grid3DThreeViewer";
import {
  addGrid3DItem,
  moveGrid3DItem,
  removeGrid3DItem,
  serializeGrid3DDefinition,
  updateGrid3DGap,
  updateGrid3DItemPlacement,
  updateGrid3DTrack,
  type Grid3DAxis,
} from "@/lib/grid-3d-controls";
import {
  HOUSE_GRID_3D_SOURCE,
  parseGrid3DSource,
  resolveGrid3D,
  type Grid3DDefinition,
  type Grid3DItem,
  type ResolvedGrid3DBox,
  type ResolvedGrid3DScene,
} from "@/lib/grid-3d-model";
import {
  arrowDirection,
  DEFAULT_GRID3D_VIEW,
  normalizeGrid3DView,
  type Grid3DRendererMode,
  type Grid3DView,
} from "@/lib/grid-3d-renderer";

type Point3D = { x: number; y: number; z: number };
type ProjectedPoint = { x: number; y: number; depth: number };
type ProjectedFace = {
  boxId: string;
  points: string;
  depth: number;
  fill: string;
};
type GridLine = {
  key: string;
  start: ProjectedPoint;
  end: ProjectedPoint;
};
type AxisDescriptor = {
  axis: Grid3DAxis;
  label: string;
  trackLabel: string;
};

const VIEWBOX_WIDTH = 900;
const VIEWBOX_HEIGHT = 560;
const BOX_FILLS = [
  "var(--series-a)",
  "var(--series-b)",
  "var(--series-c)",
  "var(--series-d)",
  "var(--series-e)",
];
const AXES: AxisDescriptor[] = [
  { axis: "column", label: "Columns, x", trackLabel: "Column" },
  { axis: "row", label: "Rows, z", trackLabel: "Row" },
  { axis: "layer", label: "Layers, y", trackLabel: "Layer" },
];

const INITIAL_DEFINITION = parseGrid3DSource(HOUSE_GRID_3D_SOURCE);
const INITIAL_SCENE = resolveGrid3D(INITIAL_DEFINITION);

function sceneScale(scene: ResolvedGrid3DScene): number {
  const floorFootprint = Math.max(scene.width + scene.depth, 1);
  const verticalFootprint = Math.max(scene.height + floorFootprint * 0.35, 1);
  return Math.min(64, 610 / floorFootprint, 340 / verticalFootprint);
}

function projectPoint(
  point: Point3D,
  scene: ResolvedGrid3DScene,
  yaw: number,
  pitch: number,
  scale: number,
): ProjectedPoint {
  const x = point.x - scene.width / 2;
  const y = point.y - scene.height / 2;
  const z = point.z - scene.depth / 2;
  const yawRadians = (yaw * Math.PI) / 180;
  const pitchRadians = (pitch * Math.PI) / 180;
  const cosYaw = Math.cos(yawRadians);
  const sinYaw = Math.sin(yawRadians);
  const cosPitch = Math.cos(pitchRadians);
  const sinPitch = Math.sin(pitchRadians);

  const yawX = cosYaw * x + sinYaw * z;
  const yawZ = -sinYaw * x + cosYaw * z;
  const pitchY = cosPitch * y - sinPitch * yawZ;
  const pitchZ = sinPitch * y + cosPitch * yawZ;

  return {
    x: VIEWBOX_WIDTH / 2 + yawX * scale,
    y: VIEWBOX_HEIGHT / 2 - pitchY * scale,
    depth: pitchZ,
  };
}

function boxVertices(box: ResolvedGrid3DBox): Point3D[] {
  const x1 = box.x + box.width;
  const y1 = box.y + box.height;
  const z1 = box.z + box.depth;
  return [
    { x: box.x, y: box.y, z: box.z },
    { x: x1, y: box.y, z: box.z },
    { x: x1, y: y1, z: box.z },
    { x: box.x, y: y1, z: box.z },
    { x: box.x, y: box.y, z: z1 },
    { x: x1, y: box.y, z: z1 },
    { x: x1, y: y1, z: z1 },
    { x: box.x, y: y1, z: z1 },
  ];
}

const FACE_INDICES = [
  [0, 1, 2, 3],
  [5, 4, 7, 6],
  [4, 0, 3, 7],
  [1, 5, 6, 2],
  [4, 5, 1, 0],
  [3, 2, 6, 7],
] as const;

function projectedFaces(
  scene: ResolvedGrid3DScene,
  yaw: number,
  pitch: number,
  scale: number,
): ProjectedFace[] {
  return scene.boxes
    .flatMap((box, boxIndex) => {
      const projected = boxVertices(box).map((point) =>
        projectPoint(point, scene, yaw, pitch, scale),
      );
      return FACE_INDICES.map((indices) => {
        const points = indices.map((index) => projected[index]);
        return {
          boxId: box.id,
          points: points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" "),
          depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length,
          fill: BOX_FILLS[boxIndex % BOX_FILLS.length],
        };
      });
    })
    .sort((a, b) => a.depth - b.depth);
}

function axisEdges(tracks: number[], gap: number): number[] {
  const edges = new Set<number>([0]);
  let cursor = 0;
  tracks.forEach((track, index) => {
    edges.add(cursor);
    cursor += track;
    edges.add(cursor);
    if (index < tracks.length - 1) {
      cursor += gap;
      edges.add(cursor);
    }
  });
  return [...edges].sort((a, b) => a - b);
}

function projectedGridLines(
  definition: Grid3DDefinition,
  scene: ResolvedGrid3DScene,
  yaw: number,
  pitch: number,
  scale: number,
): GridLine[] {
  const columnEdges = axisEdges(definition.columns, definition.gaps.column);
  const rowEdges = axisEdges(definition.rows, definition.gaps.row);
  return [
    ...columnEdges.map((x) => ({
      key: `column-${x}`,
      start: projectPoint({ x, y: 0, z: 0 }, scene, yaw, pitch, scale),
      end: projectPoint({ x, y: 0, z: scene.depth }, scene, yaw, pitch, scale),
    })),
    ...rowEdges.map((z) => ({
      key: `row-${z}`,
      start: projectPoint({ x: 0, y: 0, z }, scene, yaw, pitch, scale),
      end: projectPoint({ x: scene.width, y: 0, z }, scene, yaw, pitch, scale),
    })),
  ];
}

function boxLabelPoint(
  box: ResolvedGrid3DBox,
  scene: ResolvedGrid3DScene,
  yaw: number,
  pitch: number,
  scale: number,
): ProjectedPoint {
  return projectPoint(
    {
      x: box.x + box.width / 2,
      y: box.y + box.height,
      z: box.z + box.depth / 2,
    },
    scene,
    yaw,
    pitch,
    scale,
  );
}

function format(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function tracksFor(definition: Grid3DDefinition, axis: Grid3DAxis): number[] {
  if (axis === "column") return definition.columns;
  if (axis === "row") return definition.rows;
  return definition.layers;
}

function LiveRange({
  label,
  value,
  min,
  max,
  step,
  integer = false,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <PrecisionRange
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      integer={integer}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

function PlacementControls({
  item,
  definition,
  disabled,
  onChange,
}: {
  item: Grid3DItem;
  definition: Grid3DDefinition;
  disabled: boolean;
  onChange: (axis: Grid3DAxis, patch: { start?: number; span?: number }) => void;
}) {
  return (
    <div className="grid gap-4">
      {AXES.map(({ axis, label }) => {
        const placement = item[axis];
        const trackCount = tracksFor(definition, axis).length;
        const maximumSpan = trackCount - placement.start + 1;
        return (
          <fieldset key={axis} className="grid min-w-0 gap-3">
            <legend className="mb-2 text-sm font-medium">{label}</legend>
            <LiveRange
              label="Start"
              integer
              value={placement.start}
              min={1}
              max={trackCount}
              step={1}
              disabled={disabled}
              onChange={(value) => onChange(axis, { start: value })}
            />
            <LiveRange
              label="Span"
              integer
              value={placement.span}
              min={1}
              max={maximumSpan}
              step={1}
              disabled={disabled}
              onChange={(value) => onChange(axis, { span: value })}
            />
          </fieldset>
        );
      })}
    </div>
  );
}

export function Grid3DEditor() {
  const [source, setSource] = useState(HOUSE_GRID_3D_SOURCE);
  const [sourceDirty, setSourceDirty] = useState(false);
  const [definition, setDefinition] = useState<Grid3DDefinition>(INITIAL_DEFINITION);
  const scene = useMemo(() => resolveGrid3D(definition), [definition]);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_SCENE.boxes[0]?.id ?? "");
  const [rendererMode, setRendererMode] = useState<Grid3DRendererMode>("three");
  const [view, setView] = useState<Grid3DView>(DEFAULT_GRID3D_VIEW);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const scale = (sceneScale(scene) * view.zoom) / 100;

  const faces = useMemo(
    () => projectedFaces(scene, view.yaw, view.pitch, scale),
    [scene, view.yaw, view.pitch, scale],
  );
  const gridLines = useMemo(
    () => projectedGridLines(definition, scene, view.yaw, view.pitch, scale),
    [definition, scene, view.yaw, view.pitch, scale],
  );
  const labels = useMemo(
    () =>
      scene.boxes.map((box) => ({
        box,
        point: boxLabelPoint(box, scene, view.yaw, view.pitch, scale),
      })),
    [scene, view.yaw, view.pitch, scale],
  );
  const selected = scene.boxes.find((box) => box.id === selectedId) ?? null;
  const selectedItem = definition.items.find((item) => item.id === selectedId) ?? null;

  function updateView(patch: Partial<Grid3DView>) {
    setView((current) => normalizeGrid3DView({ ...current, ...patch }));
  }

  function commitDefinition(nextDefinition: Grid3DDefinition, preferredSelection = selectedId) {
    try {
      const nextScene = resolveGrid3D(nextDefinition);
      setDefinition(nextDefinition);
      setSource(serializeGrid3DDefinition(nextDefinition));
      setSourceDirty(false);
      setSelectedId(
        nextScene.boxes.some((box) => box.id === preferredSelection)
          ? preferredSelection
          : (nextScene.boxes[0]?.id ?? ""),
      );
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The Grid3D definition could not be resolved.",
      );
    }
  }

  function applySource() {
    try {
      const nextDefinition = parseGrid3DSource(source);
      const nextScene = resolveGrid3D(nextDefinition);
      setDefinition(nextDefinition);
      setSelectedId((current) =>
        nextScene.boxes.some((box) => box.id === current)
          ? current
          : (nextScene.boxes[0]?.id ?? ""),
      );
      setSourceDirty(false);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The Grid3D source could not be parsed.");
    }
  }

  function restoreExample() {
    setSource(HOUSE_GRID_3D_SOURCE);
    setSourceDirty(false);
    setDefinition(INITIAL_DEFINITION);
    setSelectedId(INITIAL_SCENE.boxes[0]?.id ?? "");
    setView(DEFAULT_GRID3D_VIEW);
    setError(null);
  }

  function addBox() {
    const nextDefinition = addGrid3DItem(definition);
    const newId = nextDefinition.items.at(-1)?.id ?? selectedId;
    commitDefinition(nextDefinition, newId);
  }

  function removeSelectedBox() {
    if (!selectedItem) return;
    const nextDefinition = removeGrid3DItem(definition, selectedItem.id);
    commitDefinition(nextDefinition, nextDefinition.items[0]?.id ?? "");
  }

  function moveWithKeys(event: KeyboardEvent) {
    if (event.target !== event.currentTarget || !selectedItem || sourceDirty) return;
    let move: { axis: Grid3DAxis; step: number };
    if (event.key.startsWith("Arrow")) move = arrowDirection(event.key, view.yaw);
    else if (event.key === "PageUp") move = { axis: "layer", step: 1 };
    else if (event.key === "PageDown") move = { axis: "layer", step: -1 };
    else return;
    event.preventDefault();
    commitDefinition(moveGrid3DItem(definition, selectedItem.id, move.axis, move.step));
  }

  function discardSource() {
    setSource(serializeGrid3DDefinition(definition));
    setSourceDirty(false);
    setError(null);
  }

  function draw(mode: Grid3DRendererMode) {
    setFallback(false);
    setRendererMode(mode);
  }

  const liveControlsDisabled = sourceDirty;

  return (
    <Board
      aria-label="3D grid layout editor"
      className="max-lg:flex max-lg:flex-col max-lg:overflow-visible lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <Result>
        <div
          className="h-[40dvh] overflow-hidden rounded-md border border-border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:sticky max-lg:top-2 max-lg:z-10 sm:h-[min(58dvh,34rem)]"
          role="group"
          aria-label="View of the boxes"
          tabIndex={0}
          onKeyDown={moveWithKeys}
          data-renderer={rendererMode}
        >
          {rendererMode === "three" ? (
            <Grid3DThreeViewer
              definition={definition}
              scene={scene}
              selectedId={selectedId}
              view={view}
              onSelect={setSelectedId}
              onViewChange={setView}
              onUnavailable={() => {
                setRendererMode("svg");
                setFallback(true);
              }}
            />
          ) : (
            <svg
              viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
              role="img"
              aria-label="Resolved three-dimensional grid layout"
              className="h-full w-full"
            >
              <g className="stroke-border" aria-hidden="true">
                {gridLines.map((line) => (
                  <line
                    key={line.key}
                    x1={line.start.x}
                    y1={line.start.y}
                    x2={line.end.x}
                    y2={line.end.y}
                  />
                ))}
              </g>
              <g fillOpacity={0.72}>
                {faces.map((face, index) => (
                  <polygon
                    key={`${face.boxId}-${index}`}
                    points={face.points}
                    fill={face.fill}
                    className={
                      face.boxId === selectedId
                        ? "cursor-pointer stroke-foreground stroke-2"
                        : "cursor-pointer stroke-background"
                    }
                    onClick={() => setSelectedId(face.boxId)}
                  />
                ))}
              </g>
              <g
                className="fill-foreground text-sm font-medium"
                textAnchor="middle"
                aria-hidden="true"
              >
                {labels.map(({ box, point }) => (
                  <text key={box.id} x={point.x} y={point.y - 8}>
                    {box.id}
                  </text>
                ))}
              </g>
            </svg>
          )}
        </div>
        <div className="grid gap-1 text-xs leading-5 text-muted-foreground max-lg:order-0!">
          {fallback ? (
            <p role="status" className="text-sm text-foreground">
              This browser cannot draw with WebGL right now, so the boxes are drawn as SVG.
            </p>
          ) : null}
          <p>
            {rendererMode === "svg" ? (
              "Yaw and pitch turn this view. Click or tap a box to select it."
            ) : (
              <>
                <span className="pointer-coarse:hidden">
                  Drag to turn the view. Click a box to select it.
                </span>
                <span className="hidden pointer-coarse:inline">
                  Swipe sideways to turn the view. Tap a box to select it.
                </span>
              </>
            )}{" "}
            <span className="pointer-coarse:hidden">
              With the view focused, the arrow keys move the selected box, and Page Up and Page Down
              change its layer.
            </span>
          </p>
        </div>
        <Metrics aria-live="polite" aria-label="Selected box">
          {selected ? (
            <>
              <Metric label="Box" value={selected.id} />
              <Metric
                label="Position"
                value={`${format(selected.x)}, ${format(selected.y)}, ${format(selected.z)}`}
              />
              <Metric
                label="Size"
                value={`${format(selected.width)} × ${format(selected.height)} × ${format(selected.depth)}`}
              />
            </>
          ) : (
            <Metric label="Box" value="none" />
          )}
        </Metrics>
        <h2 className="border-t border-border pt-4 text-sm font-medium">Size of the grid tracks</h2>
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-3">
          {AXES.map(({ axis, label, trackLabel }) => (
            <fieldset key={axis} className="grid min-w-0 content-start gap-3">
              <legend className="mb-2 text-sm font-medium">{label}</legend>
              {tracksFor(definition, axis).map((track, index) => (
                <LiveRange
                  key={`${axis}-${index}`}
                  label={`${trackLabel} ${index + 1}`}
                  value={track}
                  min={0.5}
                  max={10}
                  step={0.1}
                  disabled={liveControlsDisabled}
                  onChange={(value) =>
                    commitDefinition(updateGrid3DTrack(definition, axis, index, value))
                  }
                />
              ))}
              <LiveRange
                label="Gap"
                value={definition.gaps[axis]}
                min={0}
                max={2}
                step={0.05}
                disabled={liveControlsDisabled}
                onChange={(value) => commitDefinition(updateGrid3DGap(definition, axis, value))}
              />
            </fieldset>
          ))}
        </div>
      </Result>

      <Controls>
        {sourceDirty ? (
          <p className="text-sm" role="status">
            The source has edits. Apply or discard them to use the controls again.
          </p>
        ) : null}
        <Pick
          label="Box"
          value={selectedId}
          disabled={definition.items.length === 0}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {definition.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.id}
            </option>
          ))}
        </Pick>
        {selectedItem ? (
          <>
            <h2 className="text-sm font-medium">Place of {selectedItem.id}</h2>
            <p className="text-xs leading-5 text-muted-foreground">
              Start is the first track the box is in. Span is how many it covers.
            </p>
            <PlacementControls
              item={selectedItem}
              definition={definition}
              disabled={liveControlsDisabled}
              onChange={(axis, patch) =>
                commitDefinition(
                  updateGrid3DItemPlacement(definition, selectedItem.id, axis, patch),
                  selectedItem.id,
                )
              }
            />
          </>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          <ToolButton disabled={liveControlsDisabled} onClick={addBox}>
            Add box
          </ToolButton>
          <ToolButton disabled={liveControlsDisabled || !selectedItem} onClick={removeSelectedBox}>
            Remove box
          </ToolButton>
          <ToolButton variant="ghost" onClick={restoreExample}>
            Restore house
          </ToolButton>
        </div>
        <div className="grid gap-3 border-t border-border pt-4">
          <h2 className="text-sm font-medium">View</h2>
          <PrecisionRange
            label="Yaw"
            hint="Turns the view around the grid."
            value={view.yaw}
            min={-180}
            max={180}
            unit="°"
            onChange={(yaw) => updateView({ yaw })}
          />
          <PrecisionRange
            label="Pitch"
            hint="Looks more from the side or more from above."
            value={view.pitch}
            min={5}
            max={85}
            unit="°"
            onChange={(pitch) => updateView({ pitch })}
          />
          <PrecisionRange
            label="Zoom"
            value={view.zoom}
            min={45}
            max={180}
            unit="%"
            onChange={(zoom) => updateView({ zoom })}
          />
          <div role="group" aria-label="3D renderer" className="flex gap-1.5">
            <ToolButton aria-pressed={rendererMode === "three"} onClick={() => draw("three")}>
              Three.js
            </ToolButton>
            <ToolButton aria-pressed={rendererMode === "svg"} onClick={() => draw("svg")}>
              SVG
            </ToolButton>
          </div>
        </div>
        <details className="border-t border-border pt-4 text-sm">
          <summary className="cursor-pointer py-2 font-medium pointer-coarse:py-3">
            Edit as text
          </summary>
          <div className="grid gap-3 pt-3">
            <Textarea
              className="h-72 font-mono text-xs"
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
                setSourceDirty(true);
                setError(null);
              }}
              spellCheck={false}
              aria-label="Grid3D source"
            />
            {error ? (
              <p className="text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex gap-1.5">
              <ToolButton onClick={applySource}>Apply source</ToolButton>
              <ToolButton variant="ghost" onClick={discardSource}>
                Discard edits
              </ToolButton>
            </div>
          </div>
        </details>
      </Controls>
    </Board>
  );
}
