"use client";

import { useEffect, useRef } from "react";
import { useShowcaseTheme } from "@moritzbrantner/ui/shell";
import { createLayoutCanvasScene } from "@/lib/layout-canvas-renderer";
import type { LayoutBox } from "@/lib/layout-geometry";

const VIEWPORT_HEIGHT = 260;
const FALLBACK_WIDTH = 720;

export function LayoutCanvasRenderer({ root, title }: { root: LayoutBox; title: string }) {
  const theme = useShowcaseTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const cssWidth = canvas.clientWidth > 0 ? canvas.clientWidth : FALLBACK_WIDTH;
      const cssHeight = canvas.clientHeight || VIEWPORT_HEIGHT;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(cssWidth * ratio);
      canvas.height = Math.round(cssHeight * ratio);

      const context = canvas.getContext("2d");
      if (!context) return;

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, cssWidth, cssHeight);

      const style = getComputedStyle(canvas);
      const color = (name: string) => style.getPropertyValue(name).trim();
      const panel = color("--muted");
      const line = color("--border");
      const text = color("--foreground");
      const muted = color("--muted-foreground");
      const palette = ["a", "b", "c", "d", "e"].map((series) => color(`--series-${series}`));

      const scene = createLayoutCanvasScene(root, {
        width: cssWidth,
        height: cssHeight,
        padding: 24,
      });

      scene.commands.forEach((command, index) => {
        const stroke = command.depth === 0 ? muted : palette[(index - 1) % palette.length]!;
        const { x, y, width, height } = command.rect;

        context.globalAlpha = command.depth === 0 ? 0.25 : 0.16;
        context.fillStyle = command.depth === 0 ? panel : stroke;
        context.fillRect(x, y, width, height);
        context.globalAlpha = 1;
        context.strokeStyle = command.depth === 0 ? line : stroke;
        context.lineWidth = command.depth === 0 ? 1 : 2;
        context.strokeRect(x, y, width, height);

        if (command.depth > 0 && width >= 54 && height >= 24) {
          context.fillStyle = text;
          context.font = "600 12px ui-sans-serif, system-ui, sans-serif";
          context.textBaseline = "top";
          context.fillText(command.label, x + 8, y + 7, Math.max(0, width - 16));
        }

        if (command.depth > 0 && width >= 72 && height >= 42) {
          context.fillStyle = muted;
          context.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
          context.fillText(command.id, x + 8, y + 24, Math.max(0, width - 16));
        }
      });
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [root, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="block h-64 w-full rounded-md border border-border"
      role="img"
      aria-label={`${title}: ${root.label} with ${root.children.length} direct children`}
      data-layout-canvas-root={root.id}
    />
  );
}
