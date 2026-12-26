import { describe, expect, test } from "bun:test";
import { arrowDirection, DEFAULT_GRID3D_VIEW, normalizeGrid3DView } from "./grid-3d-renderer";

describe("Grid3D renderer contract", () => {
  test("an arrow key follows the screen when the view is turned", () => {
    expect(arrowDirection("ArrowRight", -38)).toEqual({ axis: "column", step: 1 });
    expect(arrowDirection("ArrowDown", -38)).toEqual({ axis: "row", step: 1 });
    expect(arrowDirection("ArrowRight", 90)).toEqual({ axis: "row", step: -1 });
    expect(arrowDirection("ArrowUp", 180)).toEqual({ axis: "row", step: 1 });
  });

  test("keeps camera state inside usable orbit and zoom bounds", () => {
    expect(normalizeGrid3DView({ yaw: 260, pitch: -20, zoom: 999 })).toEqual({
      yaw: 180,
      pitch: 5,
      zoom: 180,
    });
    expect(normalizeGrid3DView(DEFAULT_GRID3D_VIEW)).toEqual(DEFAULT_GRID3D_VIEW);
  });
});
