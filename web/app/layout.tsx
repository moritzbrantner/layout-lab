import type { Metadata } from "next";
import type { ReactNode } from "react";
import { showcaseThemeScript } from "@moritzbrantner/ui/server";
import { SiteFrame } from "@/components/site-frame";
import "./globals.css";
import "./stages.css";

export const metadata: Metadata = {
  title: { default: "Layout Lab", template: "%s | Layout Lab" },
  description:
    "Interactive experiments with flexbox, grid, sizing, positioning, 3D transforms and layout algorithms.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: showcaseThemeScript }} />
      </head>
      <body>
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
