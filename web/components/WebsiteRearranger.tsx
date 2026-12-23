"use client";

import { Surface } from "@moritzbrantner/ui/shell";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { Label } from "@moritzbrantner/ui/components/stable/label";
import { Textarea } from "@moritzbrantner/ui/components/stable/textarea";
import { Controls, InputField, ToolButton } from "./lab";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  describeImportedElement,
  normalizeWebsiteUrl,
  prepareImportedHtml,
} from "@/lib/website-rearranger";

type SelectionState = {
  label: string;
  x: number;
  y: number;
};

type DragState = {
  element: Element;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
};

function numericAttribute(element: Element, name: string): number {
  const value = Number(element.getAttribute(name) ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function styleFor(element: Element): CSSStyleDeclaration {
  return (element as HTMLElement).style;
}

export function WebsiteRearranger() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const detachFrameListenersRef = useRef<(() => void) | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [pastedHtml, setPastedHtml] = useState("");
  const [snapshotHtml, setSnapshotHtml] = useState<string | null>(null);
  const [loadedFrom, setLoadedFrom] = useState("No page loaded");
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [status, setStatus] = useState(
    "Load a URL, HTML file, or pasted document to start rearranging it.",
  );
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => () => detachFrameListenersRef.current?.(), []);

  function attachFrameEditor() {
    detachFrameListenersRef.current?.();

    const document = frameRef.current?.contentDocument;
    if (!document) {
      return;
    }

    let selectedElement: Element | null = null;
    let drag: DragState | null = null;

    const updateSelection = (element: Element, x?: number, y?: number) => {
      selectedElement?.removeAttribute("data-layout-lab-selected");
      selectedElement = element;
      selectedElement.setAttribute("data-layout-lab-selected", "true");
      setSelection({
        label: describeImportedElement(element),
        x: x ?? numericAttribute(element, "data-layout-lab-x"),
        y: y ?? numericAttribute(element, "data-layout-lab-y"),
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const element = event.target as Element | null;
      if (
        !element ||
        element === document.documentElement ||
        element === document.body ||
        !("style" in element)
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const originX = numericAttribute(element, "data-layout-lab-x");
      const originY = numericAttribute(element, "data-layout-lab-y");
      drag = {
        element,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX,
        originY,
        currentX: originX,
        currentY: originY,
      };

      updateSelection(element, originX, originY);
      element.setAttribute("data-layout-lab-dragging", "true");
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is an enhancement; document-level listeners still handle the drag.
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const x = Math.round(drag.originX + event.clientX - drag.startX);
      const y = Math.round(drag.originY + event.clientY - drag.startY);
      drag.currentX = x;
      drag.currentY = y;
      drag.element.setAttribute("data-layout-lab-moved", "true");
      drag.element.setAttribute("data-layout-lab-x", String(x));
      drag.element.setAttribute("data-layout-lab-y", String(y));
      styleFor(drag.element).setProperty("--layout-lab-x", `${x}px`);
      styleFor(drag.element).setProperty("--layout-lab-y", `${y}px`);
    };

    const finishDrag = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      drag.element.removeAttribute("data-layout-lab-dragging");
      try {
        drag.element.releasePointerCapture(event.pointerId);
      } catch {
        // The pointer may already have been released by the browser.
      }
      updateSelection(drag.element, drag.currentX, drag.currentY);
      drag = null;
    };

    const blockInteraction = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };

    const blockedEvents = [
      "auxclick",
      "beforeinput",
      "change",
      "click",
      "contextmenu",
      "dblclick",
      "dragstart",
      "drop",
      "input",
      "keydown",
      "submit",
    ];

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("pointermove", handlePointerMove, true);
    document.addEventListener("pointerup", finishDrag, true);
    document.addEventListener("pointercancel", finishDrag, true);
    blockedEvents.forEach((eventName) =>
      document.addEventListener(eventName, blockInteraction, true),
    );

    detachFrameListenersRef.current = () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerup", finishDrag, true);
      document.removeEventListener("pointercancel", finishDrag, true);
      blockedEvents.forEach((eventName) =>
        document.removeEventListener(eventName, blockInteraction, true),
      );
    };
  }

  function loadSnapshot(html: string, label: string, sourceUrl?: string) {
    if (!html.trim()) {
      setStatus("The imported HTML is empty.");
      return;
    }

    setSnapshotHtml(prepareImportedHtml(html, sourceUrl));
    setLoadedFrom(label);
    setSelection(null);
    setStatus(
      "Snapshot loaded. Click and drag any visible element; links, forms, typing, and page scripts are blocked.",
    );
  }

  async function handleUrlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setSelection(null);

    try {
      const url = normalizeWebsiteUrl(urlInput);
      const response = await fetch(url, {
        credentials: "omit",
        mode: "cors",
        redirect: "follow",
      });
      if (!response.ok) {
        throw new Error(`The website returned HTTP ${response.status}.`);
      }

      const html = await response.text();
      const resolvedUrl = response.url || url;
      loadSnapshot(html, resolvedUrl, resolvedUrl);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The browser rejected the request.";
      setStatus(
        `${detail} Many websites block cross-origin HTML reads; paste the page HTML or load a saved HTML file instead.`,
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handlePastedHtmlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    loadSnapshot(pastedHtml, "Pasted HTML");
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const html = await file.text();
    loadSnapshot(html, file.name);
    event.target.value = "";
  }

  function resetPositions() {
    const document = frameRef.current?.contentDocument;
    if (!document) {
      return;
    }

    document
      .querySelectorAll(
        "[data-layout-lab-moved], [data-layout-lab-selected], [data-layout-lab-dragging]",
      )
      .forEach((element) => {
        element.removeAttribute("data-layout-lab-moved");
        element.removeAttribute("data-layout-lab-selected");
        element.removeAttribute("data-layout-lab-dragging");
        element.removeAttribute("data-layout-lab-x");
        element.removeAttribute("data-layout-lab-y");
        if ("style" in element) {
          styleFor(element).removeProperty("--layout-lab-x");
          styleFor(element).removeProperty("--layout-lab-y");
        }
      });
    setSelection(null);
    setStatus("All drag offsets were reset to the imported layout.");
  }

  return (
    <Surface
      aria-label="Website"
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
    >
      <section aria-label="Rearrange imported website" className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium">{loadedFrom}</span>
          <span className="mr-auto text-muted-foreground">
            {selection ? `${selection.label}, x ${selection.x}px, y ${selection.y}px` : ""}
          </span>
          <ToolButton onClick={resetPositions} disabled={!snapshotHtml}>
            Reset positions
          </ToolButton>
        </div>
        <div className="h-[60dvh] overflow-hidden rounded-md border border-border bg-muted/40 lg:h-[min(68dvh,42rem)]">
          {snapshotHtml ? (
            <iframe
              ref={frameRef}
              title="Imported website snapshot"
              className="h-full w-full bg-white"
              srcDoc={snapshotHtml}
              sandbox="allow-same-origin"
              referrerPolicy="no-referrer"
              onLoad={attachFrameEditor}
            />
          ) : (
            <p className="grid h-full place-content-center p-6 text-center text-sm text-muted-foreground">
              Load a page to start.
            </p>
          )}
        </div>
      </section>

      <Controls aria-label="Website import controls">
        <form className="flex items-end gap-2" onSubmit={handleUrlSubmit}>
          <InputField
            label="Website URL"
            className="flex-1"
            type="text"
            inputMode="url"
            value={urlInput}
            onChange={(event) => setUrlInput(event.target.value)}
            placeholder="https://example.com"
          />
          <Button type="submit" variant="outline" disabled={isLoading}>
            {isLoading ? "Loading…" : "Load"}
          </Button>
        </form>
        <InputField
          label="Saved HTML file"
          type="file"
          accept="text/html,.html,.htm"
          onChange={handleFileChange}
        />
        <form className="grid justify-items-start gap-2" onSubmit={handlePastedHtmlSubmit}>
          <Label htmlFor="website-html">Or paste HTML</Label>
          <Textarea
            id="website-html"
            className="font-mono text-xs"
            value={pastedHtml}
            onChange={(event) => setPastedHtml(event.target.value)}
            placeholder="<!doctype html>…"
            rows={8}
          />
          <ToolButton type="submit">Load pasted HTML</ToolButton>
        </form>
        <p className="text-sm" role="status">
          {status}
        </p>
        <p className="text-sm text-muted-foreground">
          Many sites do not allow other pages to read them. Save such a page as a file and open it
          here. Scripts, forms and links in the snapshot stay off.
        </p>
      </Controls>
    </Surface>
  );
}
