import { expect, test } from "bun:test";
import { verifyRegistration } from "./registration";

test("rejects scatter from a different registered site on the same terrain", () => {
  const site = {
    terrainDigest: "same-terrain",
    lattice: { origin: [0, 0], step: 400 },
    buildings: [],
  };
  const route = { terrainDigest: "same-terrain", cells: [[0, 0]] };
  const allocation = { terrainDigest: "same-terrain", routeCells: [[0, 0]], plots: [] };
  const guide = {
    routeRequest: { terrainDigest: "same-terrain", start: [0, 0], end: [0, 0] },
    parcelResult: allocation,
  };
  const scatter = {
    source: { groundDigest: "same-terrain", guidesDigest: "other-site" },
    checks: { placements: 0, protectedIntrusions: 0, corridorIntrusions: 0, acceptedChanged: 0 },
    placements: [],
  };
  expect(() => verifyRegistration(site, route, allocation, guide, scatter, "this-site")).toThrow(
    "Scatter guide digest",
  );
  scatter.source.guidesDigest = "this-site";
  expect(() =>
    verifyRegistration(site, route, allocation, guide, scatter, "this-site"),
  ).not.toThrow();
  scatter.placements.push({ id: "intruder", position: [0, 0, 0], footprint: 10 } as never);
  scatter.checks.placements = 1;
  expect(() => verifyRegistration(site, route, allocation, guide, scatter, "this-site")).toThrow(
    "intrudes",
  );
});
