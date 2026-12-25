import type { Metadata } from "next";
import "../visual-fixtures.css";
import { LabPage } from "@/components/lab";
import { VisualRegressionFixtures } from "@/components/VisualRegressionFixtures";

export const metadata: Metadata = {
  title: "Fixtures",
  description: "Small layouts at a fixed size for screenshot comparison.",
};

export default function Page() {
  return (
    <LabPage
      title="Fixtures"
      description="Small layouts at a fixed size, without animation, for screenshot comparison."
    >
      <VisualRegressionFixtures />
    </LabPage>
  );
}
