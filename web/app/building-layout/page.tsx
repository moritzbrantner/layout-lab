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
      description="A search tries room arrangements and shows the best one it finds. It stops when no better one is left, or after the number of steps you allow."
    >
      <BuildingWorkbench />
    </LabPage>
  );
}
