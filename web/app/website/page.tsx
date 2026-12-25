import type { Metadata } from "next";
import { LabPage } from "@/components/lab";
import { WebsiteRearranger } from "@/components/WebsiteRearranger";

export const metadata: Metadata = {
  title: "Website",
  description: "Drag the elements of a web page to new places in a copy that runs no scripts.",
};

export default function Page() {
  return (
    <LabPage
      title="Website"
      description="Load a snapshot of a page, then drag its elements to new places. The original page does not change."
    >
      <WebsiteRearranger />
    </LabPage>
  );
}
