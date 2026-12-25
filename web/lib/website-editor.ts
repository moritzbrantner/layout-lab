import { describeImportedElement } from "./website-rearranger";

/** What a visitor sees of the copy: the elements to choose from and the one that is selected. */
export type FrameState = {
  elements: string[];
  selected: { index: number; x: number; y: number } | null;
  canUndo: boolean;
  moved: boolean;
};

export type FrameEditor = {
  select(index: number): void;
  move(x: number, y: number): void;
  undo(): void;
  reset(): void;
  dispose(): void;
};

type Offset = { element: HTMLElement; x: number; y: number };
type Drag = Offset & { pointerId: number; startX: number; startY: number; ghost: HTMLElement };

/** The list stays usable. A larger page can still be edited with the pointer. */
const maxListed = 300;
/** Pixels a finger may shake during a tap. */
const tapTolerance = 6;

function offsetOf(element: Element): { x: number; y: number } {
  return {
    x: Number(element.getAttribute("data-layout-lab-x")) || 0,
    y: Number(element.getAttribute("data-layout-lab-y")) || 0,
  };
}

function setOffset({ element, x, y }: Offset) {
  if (x === 0 && y === 0) {
    for (const name of ["moved", "inline", "x", "y"])
      element.removeAttribute(`data-layout-lab-${name}`);
    element.style.removeProperty("--layout-lab-x");
    element.style.removeProperty("--layout-lab-y");
    return;
  }
  // translate has no effect on inline boxes such as links in a sentence.
  if (!element.hasAttribute("data-layout-lab-moved")) {
    const view = element.ownerDocument.defaultView;
    const inline = view?.getComputedStyle(element).display === "inline";
    element.toggleAttribute(
      "data-layout-lab-inline",
      inline && !element.matches("img, svg, video"),
    );
  }
  element.setAttribute("data-layout-lab-moved", "true");
  element.setAttribute("data-layout-lab-x", String(x));
  element.setAttribute("data-layout-lab-y", String(y));
  element.style.setProperty("--layout-lab-x", `${x}px`);
  element.style.setProperty("--layout-lab-y", `${y}px`);
}

function label(element: Element) {
  const text = element.textContent?.trim().replace(/\s+/g, " ") ?? "";
  const excerpt = text.length > 32 ? `${text.slice(0, 32)}…` : text;
  return `${describeImportedElement(element)} ${excerpt}`.trim();
}

/** Lets a visitor move the elements of a loaded copy with a mouse, a finger or the keyboard. */
export function editFrame(document: Document, report: (state: FrameState) => void): FrameEditor {
  const listed = Array.from(document.body.querySelectorAll<HTMLElement>("*"))
    .filter((element) => "style" in element && !element.matches("style, link, br, template, svg *"))
    .slice(0, maxListed);
  const history: Offset[][] = [];
  let selected: HTMLElement | null = null;
  let drag: Drag | null = null;
  let tap: { element: HTMLElement; x: number; y: number } | null = null;
  /** Several presses of an arrow key are one step for undo. */
  let nudged: HTMLElement | null = null;

  const tell = () =>
    report({
      elements: listed.map(label),
      selected: selected && { index: listed.indexOf(selected), ...offsetOf(selected) },
      canUndo: history.length > 0,
      moved: document.querySelector("[data-layout-lab-moved]") !== null,
    });

  function select(element: HTMLElement | null) {
    selected?.removeAttribute("data-layout-lab-selected");
    selected = element;
    nudged = null;
    if (selected) {
      selected.setAttribute("data-layout-lab-selected", "true");
      if (!listed.includes(selected)) listed.push(selected);
    }
    tell();
  }

  function moveTo(element: HTMLElement, x: number, y: number) {
    history.push([{ element, ...offsetOf(element) }]);
    setOffset({ element, x, y });
    tell();
  }

  function undo() {
    for (const offset of history.pop() ?? []) setOffset(offset);
    nudged = null;
    tell();
  }

  function startDrag(element: HTMLElement, event: PointerEvent) {
    const from = element.getBoundingClientRect();
    const ghost = document.createElement("div");
    ghost.setAttribute("data-layout-lab-ghost", "");
    Object.assign(ghost.style, {
      left: `${from.left}px`,
      top: `${from.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
    });
    document.documentElement.append(ghost);
    drag = {
      element,
      ghost,
      ...offsetOf(element),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
    element.setAttribute("data-layout-lab-dragging", "true");
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // The listeners on the document follow the drag as well.
    }
  }

  function endDrag() {
    if (!drag) return;
    const { element, ghost, x, y } = drag;
    drag = null;
    ghost.remove();
    element.removeAttribute("data-layout-lab-dragging");
    const now = offsetOf(element);
    if (now.x !== x || now.y !== y) history.push([{ element, x, y }]);
    tell();
  }

  const pointerDown = (event: PointerEvent) => {
    const element = event.target as HTMLElement | null;
    if (!element || !("style" in element) || drag || event.button !== 0) return;
    if (element === document.documentElement || element === document.body) return;
    event.preventDefault();
    event.stopPropagation();
    document.defaultView?.focus();
    if (event.pointerType === "mouse") {
      select(element);
      startDrag(element, event);
      return;
    }
    // A finger first selects with a tap. Everywhere else it scrolls the page.
    tap = { element, x: event.clientX, y: event.clientY };
    if (selected?.contains(element)) startDrag(selected, event);
  };

  const pointerMove = (event: PointerEvent) => {
    if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > tapTolerance) tap = null;
    if (!drag || event.pointerId !== drag.pointerId || tap) return;
    event.preventDefault();
    event.stopPropagation();
    setOffset({
      element: drag.element,
      x: Math.round(drag.x + event.clientX - drag.startX),
      y: Math.round(drag.y + event.clientY - drag.startY),
    });
    tell();
  };

  const pointerUp = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.pointerId) endDrag();
    if (tap) select(tap.element);
    tap = null;
  };

  const pointerCancel = () => {
    tap = null;
    endDrag();
  };

  const keyDown = (event: KeyboardEvent) => {
    // These leave the copy or scroll it, which must stay possible.
    if (["Tab", "PageUp", "PageDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") return undo();
    if (event.key === "Escape") return select(null);
    const step = event.shiftKey ? 10 : 1;
    const [dx, dy] =
      {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key] ?? [];
    if (!selected || dx === undefined || dy === undefined) return;
    const { x, y } = offsetOf(selected);
    if (nudged === selected) {
      setOffset({ element: selected, x: x + dx, y: y + dy });
      tell();
    } else moveTo(selected, x + dx, y + dy);
    nudged = selected;
  };

  const block = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const listeners = new AbortController();
  const listen = (type: string, listener: (event: never) => void) =>
    document.addEventListener(type, listener as EventListener, {
      capture: true,
      signal: listeners.signal,
    });
  listen("pointerdown", pointerDown);
  listen("pointermove", pointerMove);
  listen("pointerup", pointerUp);
  listen("pointercancel", pointerCancel);
  listen("keydown", keyDown);
  for (const type of [
    "auxclick",
    "beforeinput",
    "change",
    "click",
    "contextmenu",
    "dblclick",
    "dragstart",
    "drop",
    "input",
    "submit",
  ])
    listen(type, block);

  tell();
  return {
    select(index) {
      const element = listed[index] ?? null;
      select(element);
      element?.scrollIntoView({ block: "nearest" });
    },
    move(x, y) {
      if (selected) moveTo(selected, x, y);
      nudged = null;
    },
    undo,
    reset() {
      const moved = Array.from(
        document.querySelectorAll<HTMLElement>("[data-layout-lab-moved]"),
        (element) => ({ element, ...offsetOf(element) }),
      );
      if (moved.length === 0) return;
      history.push(moved);
      for (const { element } of moved) setOffset({ element, x: 0, y: 0 });
      nudged = null;
      tell();
    },
    dispose: () => listeners.abort(),
  };
}
