import type { supportParcelShell } from "../../lib/parcel-site";

type Supported = ReturnType<typeof supportParcelShell>;

export type BuildingDetails = {
  id: string;
  meshPrefix: string;
  project: { name: string; json: string };
  design?: { name: string; json: string; workbenchUrl?: string };
  roof?: { kind: string; pitchDegrees: number };
  access?: Supported["access"]["evidence"];
  foundation?: Supported["foundation"]["evidence"];
};
