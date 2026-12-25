import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { LayoutWorkbench } from "@/components/LayoutWorkbench";

export const metadata: Metadata = {
  title: "Workbench",
  description: "Build a tree of flex and grid boxes and see its layout in 2D and 3D.",
};

export default function Page() {
  return (
    <LabPage
      title="Workbench"
      description="Add boxes, put them inside each other and change their rules."
    >
      <LayoutWorkbench />
    </LabPage>
  );
}
