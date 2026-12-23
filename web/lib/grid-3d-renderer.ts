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
