"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PageShell, ShowcaseShell, labCatalog } from "@moritzbrantner/ui/shell";

export const pages = [
  { label: "Experiments", path: "/" },
  { label: "Workbench", path: "/workbench/" },
  { label: "3D grid", path: "/grid-3d/" },
  { label: "Building", path: "/building-layout/" },
  { label: "Website", path: "/website/" },
  { label: "Benchmarks", path: "/benchmarks/" },
];

export function isActive(path: string, pathname: string) {
  return path === "/" ? pathname === "/" || pathname.startsWith("/editors/") : pathname === path;
}

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ShowcaseShell
      projects={labCatalog}
      currentId="layout-lab"
      homeHref="/"
      linkComponent={Link}
      familyLabel="Labs"
      nav={pages.map(({ label, path }) => ({
        label,
        href: path,
        active: isActive(path, pathname),
      }))}
      builtWith={[
        {
          label: "Layout engine",
          href: "https://github.com/moritzbrantner/layout-lab/blob/main/web/lib/layout-engine.ts",
          description: "Resolves the block, flex and grid trees on these pages.",
        },
        {
          label: "Rust core",
          href: "https://github.com/moritzbrantner/layout-lab/tree/main/engine-rs",
          description: "Runs the same contract fixtures as the engine above.",
        },
        {
          label: "ui",
          href: "https://github.com/moritzbrantner/ui",
          description: "Components, theme and this page frame.",
        },
        {
          label: "charts",
          href: "https://github.com/moritzbrantner/charts",
          description: "The charts of the benchmarks.",
        },
        {
          label: "tables",
          href: "https://github.com/moritzbrantner/tables",
          description: "The table of all counts.",
        },
      ]}
    >
      <PageShell background="none" maxWidth="wide" padding="compact">
        {children}
      </PageShell>
    </ShowcaseShell>
  );
}
