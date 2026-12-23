import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CompositingObservationsExperiment } from "../../components/CompositingObservationsExperiment";
import { renderedText } from "../rendered-text";

describe("CompositingObservationsExperiment", () => {
  const text = renderedText(<CompositingObservationsExperiment />);
  const markup = renderToStaticMarkup(<CompositingObservationsExperiment />);

  test("shows what the browser reports", () => {
    expect(markup).toContain('id="compositing-observations"');
    expect(text).toContain("|active animations|0|");
    expect(text).toContain("|overflow child at probe|hittable|");
    expect(text).toContain("|computed opacity|1|");
    expect(text).toContain("contain: paint");
  });

  test("never claims to know the compositor layers", () => {
    expect(text).toContain("|actual compositor layer|not exposed|");
    expect(text).toContain("no standard API says whether it did");
  });
});
