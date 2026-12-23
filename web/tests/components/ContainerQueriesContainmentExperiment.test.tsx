import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ContainerQueriesContainmentExperiment } from "../../components/ContainerQueriesContainmentExperiment";
import { renderedText } from "../rendered-text";

describe("ContainerQueriesContainmentExperiment", () => {
  const text = renderedText(<ContainerQueriesContainmentExperiment />);
  const markup = renderToStaticMarkup(<ContainerQueriesContainmentExperiment />);

  test("shows the query and the containment", () => {
    expect(markup).toContain('id="container-queries-containment"');
    expect(text).toContain("|Container query|min-width: 320px|");
    expect(text).toContain("|Containment|contain: inline-size|");
    expect(text).toContain("container-type: inline-size");
    expect(text).toContain("contain-intrinsic-inline-size: 180px");
    expect(text).toContain("|intrinsic fallback|180px|");
  });

  test("says which part the browser does", () => {
    expect(text).toContain("Finding the container and applying the styles is done by the browser.");
  });
});
