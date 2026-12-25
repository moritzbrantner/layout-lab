import type { Metadata } from "next";
import Link from "next/link";
import { FirstLayout } from "@/components/FirstLayout";
import { LabPage } from "@/components/lab";
import { editorCollections, experimentsIn } from "@/lib/editor-pages";

export const metadata: Metadata = {
  // Next.js does not apply the title template of the layout to this page.
  title: { absolute: "Experiments · Layout Lab" },
  description:
    "Interactive experiments with flexbox, grid, sizing, positioning, 3D transforms and layout algorithms.",
};

const tools = [
  {
    href: "/workbench/",
    title: "Workbench",
    summary: "Build a tree of boxes and see its layout in 2D and 3D.",
  },
  {
    href: "/grid-3d/",
    title: "3D grid",
    summary: "Place boxes in columns, rows and layers.",
  },
  {
    href: "/building-layout/",
    title: "Building",
    summary: "Let a search place rooms, doors and windows, and look at the house in 3D.",
  },
  {
    href: "/website/",
    title: "Website",
    summary: "Drag the elements of a page to new places.",
  },
  {
    href: "/benchmarks/",
    title: "Benchmarks",
    summary: "Counted work of the layout algorithms as the input grows.",
  },
  {
    href: "/fixtures/",
    title: "Fixtures",
    summary: "Small layouts at a fixed size for screenshot comparison.",
  },
];

const groups = [
  { id: "tools", title: "Tools", links: tools },
  ...editorCollections.map(({ id, title }) => ({
    id,
    title,
    links: experimentsIn(id).map((experiment) => ({
      href: `/editors/${experiment.id}/`,
      title: experiment.title,
      summary: experiment.summary,
    })),
  })),
];

export default function Home() {
  return (
    <LabPage
      title="Layout Lab"
      description="Change a layout rule and see the boxes the browser makes of it, next to a small model that explains the numbers."
    >
      <FirstLayout />
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={group.id} className="grid gap-3">
          <h2 id={group.id} className="text-lg font-semibold">
            {group.title}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="grid h-full content-start gap-1 rounded-lg border border-border bg-card p-4 outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="font-medium">{link.title}</span>
                  <span className="text-sm leading-6 text-muted-foreground">{link.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </LabPage>
  );
}
