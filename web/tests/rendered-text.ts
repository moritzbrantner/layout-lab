import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** The visible text of a component, one `|` between elements, so tests do not depend on tags. */
export function renderedText(element: ReactElement) {
  return renderToStaticMarkup(element)
    .replace(/<[^>]+>/g, "|")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/\s*\|[\s|]*/g, "|");
}
