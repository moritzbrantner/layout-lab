import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { BuildingWorkbench } from "./BuildingWorkbench";

export const metadata: Metadata = { title: "Building" };

export default function Page() {
  return (
    <LabPage
      title="Building"
      description="Rooms, doors and windows placed by a bounded search. Compare the floor plan, the elevation and the 3D shell."
    >
      <BuildingWorkbench />
    </LabPage>
  );
}
