"use client";

import { Surface } from "@moritzbrantner/ui/shell";
import { Metric, Metrics, SelectField, ToggleField, ToolButton } from "./lab";
import { PrecisionRange } from "./PrecisionRange";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
} from "react";
import {
  addWorkbenchChild,
  applyWorkbenchPreset,
  createWorkbenchState,
  findWorkbenchItem,
  itemIdForOrdinal,
  moveWorkbenchNode,
  removeWorkbenchItem,
  type WorkbenchItem,
  type WorkbenchItemId,
  type WorkbenchLayout,
  type WorkbenchParentId,
  type WorkbenchPreset,
  type WorkbenchState,
  updateWorkbenchItem,
  visibleWorkbenchItems,
} from "@/lib/layout-workbench-model";

type Selection = "layout" | WorkbenchItemId;

type ItemGeometry = {
  id: WorkbenchItemId;
  width: number;
  height: number;
};

function RangeControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  integer = false,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  integer?: boolean;
  onCommit: (value: number) => void;
}) {
  return (
    <PrecisionRange
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      unit={unit}
      integer={integer}
      coarseCommit="release"
      onChange={onCommit}
    />
  );
}

function SelectControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <SelectField
      label={label}
      value={value}
      options={options}
      onChange={(next) => onChange(next as T)}
    />
  );
}

function updateLayout(state: WorkbenchState, patch: Partial<WorkbenchLayout>): WorkbenchState {
  return { ...state, layout: { ...state.layout, ...patch } };
}

function InspectorHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="text-sm font-medium">{title}</h2>
      <p className="text-xs text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function LayoutControls({
  state,
  setState,
}: {
  state: WorkbenchState;
  setState: (state: WorkbenchState) => void;
}) {
  const layout = state.layout;
  return (
    <div className="grid gap-4">
      <InspectorHeading title="Layout root" subtitle="Container constraints" />
      <SelectControl
        label="layout mode"
        value={layout.mode}
        options={["flex", "grid"] as const}
        onChange={(mode) => setState(updateLayout(state, { mode }))}
      />
      {layout.mode === "flex" ? (
        <>
          <SelectControl
            label="direction"
            value={layout.direction}
            options={["row", "column"] as const}
            onChange={(direction) => setState(updateLayout(state, { direction }))}
          />
          <SelectControl
            label="justify-content"
            value={layout.justify}
            options={
              ["flex-start", "center", "space-between", "space-around", "space-evenly"] as const
            }
            onChange={(justify) => setState(updateLayout(state, { justify }))}
          />
          <SelectControl
            label="align-items"
            value={layout.align}
            options={["stretch", "flex-start", "center", "flex-end"] as const}
            onChange={(align) => setState(updateLayout(state, { align }))}
          />
          <ToggleField
            label="flex-wrap"
            checked={layout.wrap}
            onChange={(wrap) => setState(updateLayout(state, { wrap }))}
          />
        </>
      ) : (
        <RangeControl
          label="columns"
          integer
          value={layout.columns}
          min={1}
          max={4}
          onCommit={(columns) => setState(updateLayout(state, { columns }))}
        />
      )}
      <RangeControl
        label="gap"
        value={layout.gap}
        min={0}
        max={48}
        step={2}
        unit="px"
        onCommit={(gap) => setState(updateLayout(state, { gap }))}
      />
    </div>
  );
}

function ItemControls({
  item,
  state,
  setState,
}: {
  item: WorkbenchItem;
  state: WorkbenchState;
  setState: (state: WorkbenchState) => void;
}) {
  const update = (patch: Parameters<typeof updateWorkbenchItem>[2]) =>
    setState(updateWorkbenchItem(state, item.id, patch));

  return (
    <div className="grid gap-4">
      <InspectorHeading
        title={`${item.id}, ${item.name}`}
        subtitle={`${item.visible ? "Visible" : "Hidden"} object${item.children.length > 0 ? `, ${item.children.length} ${item.children.length === 1 ? "child" : "children"}` : ""}`}
      />
      {state.layout.mode === "flex" ? (
        <>
          <RangeControl
            label="flex-grow"
            value={item.grow}
            min={0}
            max={8}
            onCommit={(grow) => update({ grow })}
          />
          <RangeControl
            label="flex-basis"
            value={item.basis}
            min={64}
            max={240}
            step={4}
            unit="px"
            onCommit={(basis) => update({ basis })}
          />
          <RangeControl
            label="flex-shrink"
            value={item.shrink}
            min={0}
            max={4}
            onCommit={(shrink) => update({ shrink })}
          />
          <RangeControl
            label="min-width"
            value={item.minWidth}
            min={40}
            max={180}
            step={4}
            unit="px"
            onCommit={(minWidth) => update({ minWidth: Math.min(minWidth, item.maxWidth) })}
          />
          <RangeControl
            label="max-width"
            value={item.maxWidth}
            min={96}
            max={420}
            step={4}
            unit="px"
            onCommit={(maxWidth) => update({ maxWidth: Math.max(maxWidth, item.minWidth) })}
          />
        </>
      ) : (
        <RangeControl
          label="grid-column span"
          integer
          value={Math.min(item.gridSpan, Math.max(1, state.layout.columns))}
          min={1}
          max={Math.max(1, state.layout.columns)}
          onCommit={(gridSpan) => update({ gridSpan })}
        />
      )}
      <RangeControl
        label="Z depth"
        value={item.depth}
        min={-120}
        max={120}
        step={6}
        unit="px"
        onCommit={(depth) => update({ depth })}
      />
    </div>
  );
}

function itemMetricLabel(item: WorkbenchItem, mode: WorkbenchLayout["mode"]) {
  return mode === "flex" ? `grow ${item.grow}` : `span ${item.gridSpan}`;
}

function TreeDropZone({
  active,
  onDrop,
}: {
  active: boolean;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className={`tree-drop-zone ${active ? "is-active" : ""}`}
      aria-hidden="true"
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={onDrop}
    >
      <span />
    </div>
  );
}

function TreeBranch({
  items,
  parentId,
  depth,
  selection,
  layoutMode,
  draggedId,
  onSelect,
  onDelete,
  onMove,
  onToggleVisibility,
  onDragStart,
  onDragEnd,
}: {
  items: WorkbenchItem[];
  parentId: WorkbenchParentId;
  depth: number;
  selection: Selection;
  layoutMode: WorkbenchLayout["mode"];
  draggedId: WorkbenchItemId | null;
  onSelect: (selection: Selection) => void;
  onDelete: (id: WorkbenchItemId) => void;
  onMove: (id: WorkbenchItemId, parentId: WorkbenchParentId, index: number) => void;
  onToggleVisibility: (id: WorkbenchItemId, visible: boolean) => void;
  onDragStart: (id: WorkbenchItemId) => void;
  onDragEnd: () => void;
}) {
  return (
    <div className="tree-branch" role="group">
      {items.map((item, index) => (
        <Fragment key={item.id}>
          <TreeDropZone
            active={draggedId !== null}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (draggedId) onMove(draggedId, parentId, index);
              onDragEnd();
            }}
          />
          <div
            className={`tree-row ${selection === item.id ? "is-selected" : ""} ${item.visible ? "" : "is-hidden"}`}
            style={{ paddingLeft: `${depth * 0.72}rem` }}
          >
            <input
              className="tree-visibility"
              type="checkbox"
              checked={item.visible}
              aria-label={`${item.visible ? "Hide" : "Show"} ${item.id}, ${item.name}`}
              onChange={(event) => onToggleVisibility(item.id, event.target.checked)}
            />
            <button
              type="button"
              role="treeitem"
              aria-selected={selection === item.id}
              className="tree-select"
              draggable
              title="Drag to reorder. Drop on another object to make it a child."
              onClick={() => onSelect(item.id)}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", item.id);
                onDragStart(item.id);
              }}
              onDragEnd={onDragEnd}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (draggedId) onMove(draggedId, item.id, item.children.length);
                onDragEnd();
              }}
            >
              <span className="tree-label">
                <strong>
                  {item.id}, {item.name}
                </strong>
                <small>
                  {itemMetricLabel(item, layoutMode)}
                  {item.children.length > 0
                    ? `, ${item.children.length} ${item.children.length === 1 ? "child" : "children"}`
                    : ""}
                </small>
              </span>
            </button>
            <div className="tree-actions" aria-label={`Actions for ${item.id}, ${item.name}`}>
              <ToolButton
                type="button"
                variant="ghost"
                aria-label={`Delete ${item.id}, ${item.name}`}
                onClick={() => onDelete(item.id)}
              >
                ×
              </ToolButton>
            </div>
          </div>
          {item.children.length > 0 ? (
            <TreeBranch
              items={item.children}
              parentId={item.id}
              depth={depth + 1}
              selection={selection}
              layoutMode={layoutMode}
              draggedId={draggedId}
              onSelect={onSelect}
              onDelete={onDelete}
              onMove={onMove}
              onToggleVisibility={onToggleVisibility}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ) : null}
        </Fragment>
      ))}
      <TreeDropZone
        active={draggedId !== null}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (draggedId) onMove(draggedId, parentId, items.length);
          onDragEnd();
        }}
      />
    </div>
  );
}

function measuredLabel(geometry: ItemGeometry[], id: WorkbenchItemId) {
  const item = geometry.find((candidate) => candidate.id === id);
  return item ? `${item.width}px` : "none";
}

function layoutContainerStyle(state: WorkbenchState): CSSProperties {
  return state.layout.mode === "flex"
    ? {
        display: "flex",
        flexDirection: state.layout.direction,
        justifyContent: state.layout.justify,
        alignItems: state.layout.align,
        flexWrap: state.layout.wrap ? "wrap" : "nowrap",
        gap: state.layout.gap,
      }
    : {
        display: "grid",
        gridTemplateColumns: `repeat(${state.layout.columns}, minmax(0, 1fr))`,
        alignItems: state.layout.align,
        gap: state.layout.gap,
      };
}

function renderWorkbenchItems({
  items,
  selection,
  state,
  geometry,
  onSelect,
}: {
  items: WorkbenchItem[];
  selection: Selection;
  state: WorkbenchState;
  geometry: ItemGeometry[];
  onSelect: (selection: Selection) => void;
}) {
  return items
    .filter((item) => item.visible)
    .map((item) => {
      const style: CSSProperties =
        state.layout.mode === "flex"
          ? {
              flex: `${item.grow} ${item.shrink} ${item.basis}px`,
              minWidth: item.minWidth,
              maxWidth: item.maxWidth,
            }
          : {
              gridColumn: `span ${Math.min(item.gridSpan, state.layout.columns)}`,
            };

      if (state.view === "3d") style.transform = `translateZ(${item.depth}px)`;

      const hasVisibleChildren = item.children.some((child) => child.visible);

      return (
        <article
          key={item.id}
          data-workbench-item={item.id}
          className={`workbench-object object-${item.id.toLowerCase()} ${selection === item.id ? "is-selected" : ""} ${hasVisibleChildren ? "has-children" : ""}`}
          style={style}
        >
          <button
            type="button"
            className="workbench-object-select"
            aria-pressed={selection === item.id}
            onClick={() => onSelect(item.id)}
          >
            <strong>
              {item.id}, {item.name}
            </strong>
            <small>
              {itemMetricLabel(item, state.layout.mode)}, {measuredLabel(geometry, item.id)}
            </small>
            {state.view === "3d" ? (
              <em>
                {item.depth > 0 ? "+" : ""}
                {item.depth}px Z
              </em>
            ) : null}
          </button>
          {hasVisibleChildren ? (
            <div className="workbench-object-children" style={layoutContainerStyle(state)}>
              {renderWorkbenchItems({ items: item.children, selection, state, geometry, onSelect })}
            </div>
          ) : null}
        </article>
      );
    });
}

export function LayoutWorkbench() {
  const [state, setState] = useState<WorkbenchState>(() => createWorkbenchState());
  const [selection, setSelection] = useState<Selection>("layout");
  const [geometry, setGeometry] = useState<ItemGeometry[]>([]);
  const [draggedId, setDraggedId] = useState<WorkbenchItemId | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const refreshKey = useMemo(() => JSON.stringify(state), [state]);
  const selectedItem = selection === "layout" ? null : findWorkbenchItem(state.items, selection);
  const visibleItems = visibleWorkbenchItems(state.items);

  useEffect(() => {
    if (selection !== "layout" && !findWorkbenchItem(state.items, selection))
      setSelection("layout");
  }, [selection, state.items]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const next = Array.from(stage.querySelectorAll<HTMLElement>("[data-workbench-item]")).map(
        (element) => ({
          id: element.dataset.workbenchItem as WorkbenchItemId,
          width: Math.round(element.getBoundingClientRect().width),
          height: Math.round(element.getBoundingClientRect().height),
        }),
      );
      setGeometry(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    stage
      .querySelectorAll<HTMLElement>("[data-workbench-item]")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [refreshKey]);

  const applyPreset = (preset: WorkbenchPreset) => {
    setState(applyWorkbenchPreset(preset, state.view));
    setSelection(preset === "equal" ? "layout" : "B");
  };

  const reset = () => {
    setState(createWorkbenchState());
    setSelection("layout");
    setDraggedId(null);
  };

  const addChild = () => {
    const parentId: WorkbenchParentId = selection;
    const addedId = itemIdForOrdinal(state.nextItemOrdinal);
    const next = addWorkbenchChild(state, parentId);
    if (next === state) return;
    setState(next);
    setSelection(addedId);
  };

  const deleteItem = (id: WorkbenchItemId) => {
    setState((current) => removeWorkbenchItem(current, id));
  };

  const moveItem = (id: WorkbenchItemId, parentId: WorkbenchParentId, index: number) => {
    setState((current) => moveWorkbenchNode(current, id, parentId, index));
  };

  const toggleVisibility = (id: WorkbenchItemId, visible: boolean) => {
    setState((current) => updateWorkbenchItem(current, id, { visible }));
  };

  return (
    <Surface id="workbench" aria-label="Workbench" className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="View" className="flex gap-1.5">
          {(["2d", "3d"] as const).map((view) => (
            <ToolButton
              key={view}
              aria-pressed={state.view === view}
              onClick={() => setState({ ...state, view })}
            >
              {view.toUpperCase()}
            </ToolButton>
          ))}
        </div>
        <div role="group" aria-label="Examples" className="flex flex-wrap gap-1.5">
          <ToolButton onClick={() => applyPreset("equal")}>Equal growth</ToolButton>
          <ToolButton onClick={() => applyPreset("dominant-b")}>B grows ×5</ToolButton>
          <ToolButton onClick={() => applyPreset("max-clamp")}>B hits max-width</ToolButton>
          <ToolButton variant="ghost" onClick={reset}>
            Reset
          </ToolButton>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_17rem]">
        <aside aria-label="Objects" className="order-2 grid gap-3 lg:order-none">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium">Objects</h2>
            <ToolButton onClick={addChild}>Add child</ToolButton>
          </div>
          <div className="workbench-tree" role="tree" aria-label="Object tree">
            <div
              className={`tree-row workbench-tree-root ${selection === "layout" ? "is-selected" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (draggedId) moveItem(draggedId, "layout", state.items.length);
                setDraggedId(null);
              }}
            >
              <button
                type="button"
                role="treeitem"
                aria-selected={selection === "layout"}
                className="tree-select"
                onClick={() => setSelection("layout")}
              >
                <span className="tree-label">
                  <strong>Layout root</strong>
                  <small>{state.layout.mode}</small>
                </span>
              </button>
            </div>
            <TreeBranch
              items={state.items}
              parentId="layout"
              depth={1}
              selection={selection}
              layoutMode={state.layout.mode}
              draggedId={draggedId}
              onSelect={setSelection}
              onDelete={deleteItem}
              onMove={moveItem}
              onToggleVisibility={toggleVisibility}
              onDragStart={setDraggedId}
              onDragEnd={() => setDraggedId(null)}
            />
          </div>
        </aside>

        <div className="order-1 grid min-w-0 gap-3 lg:order-none">
          <div className={`workbench-viewport ${state.view === "3d" ? "is-3d" : "is-2d"}`}>
            <div
              ref={stageRef}
              className={`workbench-layout-plane ${selection === "layout" ? "is-selected" : ""}`}
              style={{
                ...layoutContainerStyle(state),
                transform: state.view === "3d" ? "rotateX(52deg) rotateZ(-24deg)" : undefined,
                transformStyle: state.view === "3d" ? "preserve-3d" : undefined,
              }}
            >
              <button
                type="button"
                className="workbench-root-badge"
                aria-pressed={selection === "layout"}
                onClick={() => setSelection("layout")}
              >
                root, {state.layout.mode}
              </button>
              {renderWorkbenchItems({
                items: state.items,
                selection,
                state,
                geometry,
                onSelect: setSelection,
              })}
            </div>
          </div>
          <code className="font-mono text-xs text-muted-foreground">
            {state.layout.mode === "flex"
              ? `display: flex; flex-direction: ${state.layout.direction}; gap: ${state.layout.gap}px`
              : `display: grid; columns: ${state.layout.columns}; gap: ${state.layout.gap}px`}
          </code>
          {visibleItems.length === 0 ? (
            <p className="text-sm">All objects are hidden. Show one again in the tree.</p>
          ) : (
            <Metrics aria-live="polite" aria-label="Measured sizes">
              {visibleItems.map((item) => {
                const measured = geometry.find((candidate) => candidate.id === item.id);
                return (
                  <Metric
                    key={item.id}
                    label={`${item.id}, ${itemMetricLabel(item, state.layout.mode)}, max ${item.maxWidth}px`}
                    value={measured ? `${measured.width} × ${measured.height}px` : "measuring"}
                  />
                );
              })}
            </Metrics>
          )}
        </div>

        <aside aria-label="Selected object" className="order-3 lg:order-none">
          {selection === "layout" || !selectedItem ? (
            <LayoutControls state={state} setState={setState} />
          ) : (
            <ItemControls item={selectedItem} state={state} setState={setState} />
          )}
        </aside>
      </div>
    </Surface>
  );
}
