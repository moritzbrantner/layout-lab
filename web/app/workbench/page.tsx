import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { LayoutWorkbench } from "@/components/LayoutWorkbench";

export const metadata: Metadata = { title: "Workbench" };

export default function Page() {
  return (
    <LabPage
      title="Workbench"
      description="Build a tree of boxes, drag them to reorder or nest them, and see the result in 2D and 3D."
    >
      <LayoutWorkbench />
    </LabPage>
  );
}
