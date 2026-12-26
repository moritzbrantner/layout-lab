import type { Metadata } from "next";
import { Benchmarks } from "@/components/benchmarks";
import { LabPage } from "@/components/lab";

export const metadata: Metadata = {
  title: "Benchmarks",
  description: "How much work the layout algorithms need, counted again in your browser.",
};

export default function Page() {
  return (
    <LabPage
      title="What a layout costs"
      description="The steps an algorithm takes, counted instead of timed, so they are the same on every computer. Run them here to check."
    >
      <Benchmarks />
    </LabPage>
  );
}
