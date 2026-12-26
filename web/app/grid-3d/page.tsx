import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { Grid3DEditor } from "@/components/Grid3DEditor";

export const metadata: Metadata = {
  title: "3D grid",
  description: "Place boxes in the columns, rows and layers of a grid with three axes.",
};

export default function Page() {
  return (
    <LabPage
      title="3D grid"
      description="CSS grid with one more axis: place boxes in columns, rows and layers."
    >
      <Grid3DEditor />
    </LabPage>
  );
}
