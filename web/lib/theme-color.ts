let context: CanvasRenderingContext2D | null = null;

/** A theme color as `rgb()`, because Three.js cannot read `oklch()`. */
export function themeColor(element: Element, variable: string): string {
  context ??= new OffscreenCanvas(1, 1).getContext("2d", {
    willReadFrequently: true,
  }) as unknown as CanvasRenderingContext2D;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = getComputedStyle(element).getPropertyValue(variable).trim();
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}
