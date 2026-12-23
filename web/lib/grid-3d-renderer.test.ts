import { describe, expect, test } from "bun:test";
import { DEFAULT_GRID3D_VIEW, normalizeGrid3DView } from "./grid-3d-renderer";

describe("Grid3D renderer contract", () => {
  test("keeps camera state inside usable orbit and zoom bounds", () => {
    expect(normalizeGrid3DView({ yaw: 260, pitch: -20, zoom: 999 })).toEqual({
      yaw: 180,
      pitch: 5,
      zoom: 180,
    });
    expect(normalizeGrid3DView(DEFAULT_GRID3D_VIEW)).toEqual(DEFAULT_GRID3D_VIEW);
  });
});
