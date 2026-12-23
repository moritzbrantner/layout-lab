import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { editorCollections, experimentsIn } from "../../lib/editor-pages";
import { experiments } from "../../lib/experiments";
import Home from "../../app/page";
import { isActive, pages } from "../../components/site-frame";

describe("site navigation", () => {
  const active = (pathname: string) =>
    pages.filter(({ path }) => isActive(path, pathname)).map(({ path }) => path);

  test("marks exactly one page, also inside an experiment", () => {
    for (const { path } of pages) expect(active(path)).toEqual([path]);
    for (const { id } of experiments) expect(active(`/editors/${id}/`)).toEqual(["/"]);
    expect(active("/fixtures/")).toEqual([]);
  });

  test("the overview links every experiment and every other page once", () => {
    const links = [...renderToStaticMarkup(<Home />).matchAll(/<a[^>]*href="([^"]+)"/g)].map(
      (match) => match[1]!.replace(/([^/])$/, "$1/"),
    );
    const expected = [
      ...experiments.map(({ id }) => `/editors/${id}/`),
      ...pages.filter(({ path }) => path !== "/").map(({ path }) => path),
      "/fixtures/",
    ];
    expect(links.sort()).toEqual(expected.sort());
  });

  test("the picker offers every experiment in exactly one group", () => {
    const offered = editorCollections.flatMap(({ id }) => experimentsIn(id).map((item) => item.id));
    expect(offered.sort()).toEqual(experiments.map(({ id }) => id).sort());
  });
});
