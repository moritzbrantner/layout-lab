import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EngineBaselines, LayoutTreeInspector } from "../../components/LayoutTreeInspector";
import { renderedText } from "../rendered-text";

const flex = { scenario: "flex", innerSize: 520, gapSize: 16 } as const;
const grid = { scenario: "grid", innerSize: 560, gapSize: 16 } as const;

describe("LayoutTreeInspector", () => {
  test("shows the typed tree of each layout", () => {
    const flexText = renderedText(<LayoutTreeInspector {...flex} />);
    const gridText = renderedText(<LayoutTreeInspector {...grid} />);

    expect(flexText).toContain("|Typed layout tree|Flex container|root|flex, 3 children|");
    expect(flexText).toContain("|B|item-b|block, 0 children|");
    expect(flexText).toContain("|3 flex items, 520px main size, 16px gap|");
    expect(gridText).toContain("|Grid container|");
    expect(gridText).toContain("span-ab");
    expect(gridText).toContain("3 grid tracks, 1 spanning contribution, 560px inline size");
  });

  test("draws the engine boxes on a canvas", () => {
    const flexMarkup = renderToStaticMarkup(<LayoutTreeInspector {...flex} />);

    expect(flexMarkup).toContain('data-layout-canvas-root="root"');
    expect(flexMarkup).toContain(
      'aria-label="Flex engine geometry: Flex engine root with 3 direct children"',
    );
    expect(renderToStaticMarkup(<LayoutTreeInspector {...grid} />)).toContain(
      'aria-label="Grid engine geometry: Grid engine root with 2 direct children"',
    );
  });
});

describe("EngineBaselines", () => {
  const flexText = renderedText(<EngineBaselines {...flex} />);
  const gridText = renderedText(<EngineBaselines {...grid} />);

  test("shows the block boxes and the collapsed margins", () => {
    expect(flexText).toContain("|derived root geometry|420px × 276px|");
    expect(flexText).toContain("|Content|content|0px|76px|360px|132px|");
    expect(flexText).toContain("|header → content|20px vs 12px → 20px collapsed gap|");
  });

  test("shows the flex boxes and the frozen item", () => {
    expect(flexText).toContain("|Flex engine root|root|0px|0px|520px|120px|");
    expect(flexText).toContain("|B|item-b|160px|0px|184px|104px|");
    expect(flexText).toContain("|pass 1|124px free, freeze B|pass 2|");
  });

  test("shows the grid boxes, the span and the frozen track", () => {
    expect(gridText).toContain("|resolved 1fr|117.33px|");
    expect(gridText).toContain("|A+B panel|span-ab|0px|0px|309.33px|80px|");
    expect(gridText).toContain("|A+B panel|span 2, grow bases by 24px|");
    expect(gridText).toContain("|track B|x 133.33px, width 176px, frozen at minimum|");
  });

  test("shows only the chosen layout", () => {
    expect(flexText).toContain("|Flexbox|");
    expect(flexText).not.toContain("|Grid|");
    expect(gridText).toContain("|Grid|");
    expect(gridText).not.toContain("|Flexbox|");
  });
});
