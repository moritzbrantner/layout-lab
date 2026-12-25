import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { BuildingWorkbench } from "./BuildingWorkbench";

export const metadata: Metadata = {
  title: "Building",
  description:
    "Rooms, doors and windows arranged by a search, with the floor plan, the west wall and a 3D model.",
};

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
