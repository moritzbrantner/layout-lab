import type { Metadata } from "next";
import "./globals.css";
import "./workbench.css";
import "./workbench-inline.css";
import "./editor-pages.css";
import "./website.css";
import "./grid-3d.css";
import "./grid-3d-controls.css";
import "./grid-3d-three.css";
import "./sizing.css";
import "./sizing-depth.css";
import "./flow-formatting.css";
import "./positioning-boundaries.css";
import "./aspect-overflow.css";
import "./logical-writing-modes.css";
import "./container-queries-containment.css";
import "./algorithm-pipeline.css";
import "./algorithm-evidence.css";
import "./layout-tree.css";
import "./browser-engine-comparison.css";
import "./algorithm-zoo.css";
import "./layout-invalidation.css";
import "./layout-workload.css";
import "./incremental-relayout-lesson.css";
import "./layout-complexity.css";
import "./grid-depth.css";
import "./three-d-depth.css";
import "./compositing-depth.css";
import "./compositing-observations.css";
import "./paint-order-visualization.css";
import "./visual-fixtures.css";

export const metadata: Metadata = {
  title: "layout-lab",
  description: "Interactive experiments for CSS layout, geometry, sizing algorithms, and 2D/3D transforms.",
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
