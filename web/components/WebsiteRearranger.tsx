"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { Label } from "@moritzbrantner/ui/components/stable/label";
import { Textarea } from "@moritzbrantner/ui/components/stable/textarea";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { editFrame, type FrameEditor, type FrameState } from "@/lib/website-editor";
import { exampleWebsite } from "@/lib/website-example";
import { normalizeWebsiteUrl, prepareImportedHtml } from "@/lib/website-rearranger";
import { Board, Controls, InputField, Pick, ToolButton } from "./lab";
import { PrecisionRange } from "./PrecisionRange";

const exampleName = "Example page";
const nothingLoaded: FrameState = { elements: [], selected: null, canUndo: false, moved: false };
const requestTimeout = 15_000;

/** The reason a browser gives is the same for a blocked and for an unreachable site. */
function loadError(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError")
    return "The site did not answer within 15 seconds.";
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message))
    return "This site cannot be reached, or it does not let other pages read it.";
  return error instanceof Error ? error.message : "The page could not be loaded.";
}

export function WebsiteRearranger() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const editorRef = useRef<FrameEditor | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [pastedHtml, setPastedHtml] = useState("");
  const [page, setPage] = useState<{ html: string; name: string } | null>(null);
  const [frame, setFrame] = useState(nothingLoaded);
  const [status, setStatus] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { selected } = frame;

  // Preparing a page needs the parser of the browser, so the example loads after the first render.
  useEffect(() => {
    setPage({ html: prepareImportedHtml(exampleWebsite), name: exampleName });
    return () => editorRef.current?.dispose();
  }, []);

  function startEditing() {
    editorRef.current?.dispose();
    const document = frameRef.current?.contentDocument;
    if (document?.body) editorRef.current = editFrame(document, setFrame);
  }

  function load(html: string, name: string, sourceUrl?: string) {
    if (!html.trim()) {
      setStatus("There is no HTML to load.");
      return;
    }
    setFrame(nothingLoaded);
    setPage({ html: prepareImportedHtml(html, sourceUrl), name });
    setStatus(`Loaded: ${name}`);
  }

  async function handleUrlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setStatus("");
    try {
      const url = normalizeWebsiteUrl(urlInput);
      const response = await fetch(url, {
        credentials: "omit",
        mode: "cors",
        redirect: "follow",
        signal: AbortSignal.timeout(requestTimeout),
      });
      if (!response.ok) throw new Error(`The website returned HTTP ${response.status}.`);
      const source = response.url || url;
      load(await response.text(), source, source);
    } catch (error) {
      setStatus(`${loadError(error)} Save the page as an HTML file and open that file here.`);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    load(await file.text(), file.name);
    input.value = "";
  }

  return (
    <Board aria-label="Website" className="lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Copy of the page" className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="mr-auto min-w-0 font-medium break-all">
            {page?.name ?? "Loading the example…"}
          </span>
          <ToolButton onClick={() => editorRef.current?.undo()} disabled={!frame.canUndo}>
            Undo
          </ToolButton>
          <ToolButton onClick={() => editorRef.current?.reset()} disabled={!frame.moved}>
            Reset positions
          </ToolButton>
        </div>
        <div className="h-[50dvh] overflow-hidden rounded-md border border-border bg-muted/40 focus-within:ring-3 focus-within:ring-ring/50 lg:h-[min(68dvh,42rem)]">
          {page ? (
            <iframe
              ref={frameRef}
              title={`Copy of: ${page.name}`}
              className="h-full w-full bg-white"
              srcDoc={page.html}
              sandbox="allow-same-origin"
              referrerPolicy="no-referrer"
              onLoad={startEditing}
            />
          ) : null}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          <span className="pointer-coarse:hidden">
            Drag an element to a new place. A dashed frame shows where it came from. The arrow keys
            move the selected element by 1 px, with Shift by 10 px.
          </span>
          <span className="hidden pointer-coarse:inline">
            Tap an element to select it, then drag it to a new place. A dashed frame shows where it
            came from.
          </span>
        </p>
      </section>

      <Controls aria-label="Website controls">
        <Pick
          label="Element"
          hint="Choose an element here if you cannot point at it."
          value={selected ? String(selected.index) : ""}
          disabled={frame.elements.length === 0}
          onChange={(event) =>
            editorRef.current?.select(event.target.value === "" ? -1 : Number(event.target.value))
          }
        >
          <option value="">None selected</option>
          {frame.elements.map((element, index) => (
            <option key={index} value={index}>
              {element}
            </option>
          ))}
        </Pick>
        {(["x", "y"] as const).map((axis) => (
          <PrecisionRange
            key={axis}
            label={axis === "x" ? "moved right" : "moved down"}
            unit="px"
            integer
            min={-1000}
            max={1000}
            step={10}
            coarseCommit="release"
            value={selected?.[axis] ?? 0}
            disabled={!selected}
            onChange={(value) => {
              if (!selected) return;
              const next = { ...selected, [axis]: value };
              editorRef.current?.move(next.x, next.y);
            }}
          />
        ))}
        <div className="grid gap-4 border-t border-border pt-4">
          <h2 className="text-sm font-medium">Load another page</h2>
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
          <form
            className="grid justify-items-start gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              load(pastedHtml, "Pasted HTML");
            }}
          >
            <Label htmlFor="website-html">Or paste HTML</Label>
            <Textarea
              id="website-html"
              className="font-mono text-xs"
              value={pastedHtml}
              onChange={(event) => setPastedHtml(event.target.value)}
              placeholder="<!doctype html>…"
              rows={4}
            />
            <ToolButton type="submit">Load pasted HTML</ToolButton>
          </form>
          {page && page.name !== exampleName ? (
            <ToolButton
              className="justify-self-start"
              variant="ghost"
              onClick={() => load(exampleWebsite, exampleName)}
            >
              Back to the example
            </ToolButton>
          ) : null}
          <p className="text-sm" role="status">
            {status}
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            Many sites do not let other pages read them. Save such a page as a file and open it
            here. Scripts, forms and links are off in the copy.
          </p>
        </div>
      </Controls>
    </Board>
  );
}
