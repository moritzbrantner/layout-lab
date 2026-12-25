export type Grid3DRendererMode = "three" | "svg";

export type Grid3DView = {
  yaw: number;
  pitch: number;
  zoom: number;
};

export const DEFAULT_GRID3D_VIEW: Grid3DView = {
  yaw: -38,
  pitch: 28,
  zoom: 100,
};

export function normalizeGrid3DView(view: Grid3DView): Grid3DView {
  return {
    yaw: Math.max(-180, Math.min(180, view.yaw)),
    pitch: Math.max(5, Math.min(85, view.pitch)),
    zoom: Math.max(45, Math.min(180, view.zoom)),
  };
}

/** The grid axis and direction that an arrow key points to on the screen, for the current yaw. */
export function arrowDirection(key: string, yaw: number) {
  const angle = (yaw * Math.PI) / 180;
  const sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  // Right on the screen is (cos, -sin) in x and z, and down is towards the viewer at (sin, cos).
  const [x, z] =
    key === "ArrowRight" || key === "ArrowLeft"
      ? [Math.cos(angle), -Math.sin(angle)]
      : [Math.sin(angle), Math.cos(angle)];
  return Math.abs(x) > Math.abs(z)
    ? ({ axis: "column", step: Math.sign(x) * sign } as const)
    : ({ axis: "row", step: Math.sign(z) * sign } as const);
}
