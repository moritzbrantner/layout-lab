"use client";

import { Board, Hint, Metric, Metrics, SelectField, ToggleField, ToolButton } from "./lab";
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
  moveWorkbenchItem,
  moveWorkbenchNode,
  nestWorkbenchItem,
  previousWorkbenchSibling,
  removeWorkbenchItem,
  type WorkbenchItem,
  type WorkbenchItemId,
  type WorkbenchLayout,
  type WorkbenchParentId,
  type WorkbenchPreset,
  type WorkbenchState,
  unnestWorkbenchItem,
  updateWorkbenchItem,
  visibleWorkbenchItems,
  workbenchParent,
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
  hint,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  integer?: boolean;
  hint: string;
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
      hint={hint}
      coarseCommit="release"
      onChange={onCommit}
    />
  );
}

function SelectControl<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <SelectField
      label={label}
      hint={hint}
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
      <InspectorHeading title="All boxes" subtitle="The container around all boxes" />
      <SelectControl
        label="layout mode"
        hint="flex puts the boxes on a line and shares the free space. grid puts them into equal columns."
        value={layout.mode}
        options={["flex", "grid"] as const}
        onChange={(mode) => setState(updateLayout(state, { mode }))}
      />
      {layout.mode === "flex" ? (
        <>
          <SelectControl
            label="direction"
            hint="Boxes side by side (row) or below each other (column)."
            value={layout.direction}
            options={["row", "column"] as const}
            onChange={(direction) => setState(updateLayout(state, { direction }))}
          />
          <SelectControl
            label="justify-content"
            hint="Where free space along the line goes. It does nothing while boxes grow to fill the line."
            value={layout.justify}
            options={
              ["flex-start", "center", "space-between", "space-around", "space-evenly"] as const
            }
            onChange={(justify) => setState(updateLayout(state, { justify }))}
          />
          <SelectControl
            label="align-items"
            hint="Where boxes sit across the line. stretch makes them fill it."
            value={layout.align}
            options={["stretch", "flex-start", "center", "flex-end"] as const}
            onChange={(align) => setState(updateLayout(state, { align }))}
          />
          <ToggleField
            label="flex-wrap"
            checked={layout.wrap}
            onChange={(wrap) => setState(updateLayout(state, { wrap }))}
          />
          <Hint id="flex-wrap-hint">Boxes that do not fit go to a new line.</Hint>
        </>
      ) : (
        <RangeControl
          label="columns"
          hint="Number of equal columns."
          integer
          value={layout.columns}
          min={1}
          max={4}
          onCommit={(columns) => setState(updateLayout(state, { columns }))}
        />
      )}
      <RangeControl
        label="gap"
        hint="Space between two boxes."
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
            hint="How many shares of the free space the box takes. 0 takes none."
            value={item.grow}
            min={0}
            max={8}
            onCommit={(grow) => update({ grow })}
          />
          <RangeControl
            label="flex-basis"
            hint="The size the box asks for before free space is shared."
            value={item.basis}
            min={64}
            max={240}
            step={4}
            unit="px"
            onCommit={(basis) => update({ basis })}
          />
          <RangeControl
            label="flex-shrink"
            hint="How much the box gives up when the boxes do not fit."
            value={item.shrink}
            min={0}
            max={4}
            onCommit={(shrink) => update({ shrink })}
          />
          <RangeControl
            label="min-width"
            hint="The box never gets narrower than this."
            value={item.minWidth}
            min={40}
            max={180}
            step={4}
            unit="px"
            onCommit={(minWidth) => update({ minWidth: Math.min(minWidth, item.maxWidth) })}
          />
          <RangeControl
            label="max-width"
            hint="The box never gets wider than this, however much it grows."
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
          hint="How many columns the box covers."
          integer
          value={Math.min(item.gridSpan, Math.max(1, state.layout.columns))}
          min={1}
          max={Math.max(1, state.layout.columns)}
          onCommit={(gridSpan) => update({ gridSpan })}
        />
      )}
      <RangeControl
        label="Z depth"
        hint="How far the box floats above the page. You see it in the 3D view."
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
            <label className="tree-visibility-target">
              <input
                className="tree-visibility"
                type="checkbox"
                checked={item.visible}
                aria-label={`${item.visible ? "Hide" : "Show"} ${item.id}, ${item.name}`}
                onChange={(event) => onToggleVisibility(item.id, event.target.checked)}
              />
            </label>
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

type History = { past: WorkbenchState[]; state: WorkbenchState; future: WorkbenchState[] };

export function LayoutWorkbench() {
  const [{ past, state, future }, setHistory] = useState<History>(() => ({
    past: [],
    state: createWorkbenchState(),
    future: [],
  }));
  const [selection, setSelection] = useState<Selection>("layout");
  const [geometry, setGeometry] = useState<ItemGeometry[]>([]);
  const [draggedId, setDraggedId] = useState<WorkbenchItemId | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const refreshKey = useMemo(() => JSON.stringify(state), [state]);
  const selectedItem = selection === "layout" ? null : findWorkbenchItem(state.items, selection);
  const visibleItems = visibleWorkbenchItems(state.items);
  const previous = selectedItem && previousWorkbenchSibling(state, selectedItem.id);
  const parent = selectedItem && workbenchParent(state, selectedItem.id);

  /** Every change of the tree or its rules can be undone. */
  const setState = (change: WorkbenchState | ((current: WorkbenchState) => WorkbenchState)) =>
    setHistory((history) => {
      const next = typeof change === "function" ? change(history.state) : change;
      if (next === history.state) return history;
      return { past: [...history.past.slice(-99), history.state], state: next, future: [] };
    });

  /** The view is not part of the history, so undo does not switch between 2D and 3D. */
  const setView = (view: WorkbenchState["view"]) =>
    setHistory((history) => ({ ...history, state: { ...history.state, view } }));

  const step = (direction: "undo" | "redo") =>
    setHistory(({ past, state, future }) => {
      const target = direction === "undo" ? past.at(-1) : future[0];
      if (!target) return { past, state, future };
      const next = { ...target, view: state.view };
      return direction === "undo"
        ? { past: past.slice(0, -1), state: next, future: [state, ...future] }
        : { past: [...past, state], state: next, future: future.slice(1) };
    });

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
          // Not getBoundingClientRect, which measures the tilted plane in 3D.
          width: element.offsetWidth,
          height: element.offsetHeight,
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
    setState({ ...createWorkbenchState(), view: state.view });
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
    <Board
      id="workbench"
      aria-label="Workbench"
      className="gap-4"
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
        if (event.target instanceof HTMLInputElement && event.target.type === "text") return;
        event.preventDefault();
        step(event.shiftKey ? "redo" : "undo");
      }}
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="View" className="flex gap-1.5">
          {(["2d", "3d"] as const).map((view) => (
            <ToolButton key={view} aria-pressed={state.view === view} onClick={() => setView(view)}>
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
        <div role="group" aria-label="History" className="flex gap-1.5">
          <ToolButton disabled={past.length === 0} onClick={() => step("undo")}>
            Undo
          </ToolButton>
          <ToolButton disabled={future.length === 0} onClick={() => step("redo")}>
            Redo
          </ToolButton>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_17rem]">
        <aside aria-label="Boxes" className="order-3 grid gap-3 lg:order-none">
          <h2 className="text-sm font-medium">Boxes</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            Select a box here or in the view. Drag it to reorder it, or onto another box to put it
            inside.
          </p>
          <div className="workbench-tree" role="tree" aria-label="Box tree">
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
                  <strong>All boxes</strong>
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
                transform:
                  state.view === "3d"
                    ? "scale(var(--tilt-scale)) rotateX(52deg) rotateZ(-24deg)"
                    : undefined,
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
          {state.view === "2d" ? (
            <p className="text-xs text-muted-foreground sm:hidden">
              Swipe the view sideways to see every box.
            </p>
          ) : null}
          <div
            role="group"
            aria-label="Change the tree"
            className="flex flex-wrap items-center gap-1.5 text-sm"
          >
            <span className="w-full text-muted-foreground sm:mr-2 sm:w-auto">
              Selected: {selectedItem ? `${selectedItem.id}, ${selectedItem.name}` : "all boxes"}
            </span>
            <ToolButton onClick={addChild}>
              {selectedItem ? `Add a box in ${selectedItem.id}` : "Add a box"}
            </ToolButton>
            {selectedItem ? (
              <>
                <ToolButton
                  disabled={!previous}
                  onClick={() => setState(moveWorkbenchItem(state, selectedItem.id, "up"))}
                >
                  Move earlier
                </ToolButton>
                <ToolButton
                  disabled={moveWorkbenchItem(state, selectedItem.id, "down") === state}
                  onClick={() => setState(moveWorkbenchItem(state, selectedItem.id, "down"))}
                >
                  Move later
                </ToolButton>
                {previous ? (
                  <ToolButton onClick={() => setState(nestWorkbenchItem(state, selectedItem.id))}>
                    Put into {previous.id}
                  </ToolButton>
                ) : null}
                {parent ? (
                  <ToolButton onClick={() => setState(unnestWorkbenchItem(state, selectedItem.id))}>
                    Take out of {parent.id}
                  </ToolButton>
                ) : null}
                <ToolButton variant="ghost" onClick={() => deleteItem(selectedItem.id)}>
                  Delete {selectedItem.id}
                </ToolButton>
              </>
            ) : null}
          </div>
          <code className="font-mono text-xs text-muted-foreground">
            {state.layout.mode === "flex"
              ? `display: flex; flex-direction: ${state.layout.direction}; gap: ${state.layout.gap}px`
              : `display: grid; columns: ${state.layout.columns}; gap: ${state.layout.gap}px`}
          </code>
          {state.items.length === 0 ? (
            <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
              No boxes left.
              <ToolButton onClick={reset}>Load the example</ToolButton>
            </div>
          ) : visibleItems.length === 0 ? (
            <p className="text-sm">All boxes are hidden. Tick one in the list to show it again.</p>
          ) : (
            <Metrics aria-live="polite" aria-label="Measured sizes">
              {visibleItems.map((item) => {
                const measured = geometry.find((candidate) => candidate.id === item.id);
                return (
                  <Metric
                    key={item.id}
                    label={
                      <button
                        type="button"
                        aria-pressed={selection === item.id}
                        className="rounded-sm text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:text-foreground pointer-coarse:min-h-10"
                        onClick={() => setSelection(item.id)}
                      >
                        {item.id}, {itemMetricLabel(item, state.layout.mode)}
                        {state.layout.mode === "flex" ? `, max ${item.maxWidth}px` : ""}
                      </button>
                    }
                    value={measured ? `${measured.width} × ${measured.height}px` : "measuring"}
                  />
                );
              })}
            </Metrics>
          )}
        </div>

        <aside aria-label="Selected box" className="order-2 lg:order-none">
          {selection === "layout" || !selectedItem ? (
            <LayoutControls state={state} setState={setState} />
          ) : (
            <ItemControls item={selectedItem} state={state} setState={setState} />
          )}
        </aside>
      </div>
    </Board>
  );
}
