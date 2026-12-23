/** Validate the terrain, replayed site and scatter evidence before combining them. */
export function verifyRegistration(
  site: any,
  route: any,
  allocation: any,
  guide: any,
  scatter: any,
  expectedGuidesDigest: string,
) {
  const same = (a: unknown, b: unknown) => Bun.deepEquals(a, b);
  if (
    site.terrainDigest !== scatter.source.groundDigest ||
    route.terrainDigest !== site.terrainDigest ||
    allocation.terrainDigest !== site.terrainDigest
  )
    throw new Error("Terrain digests do not match");
  if (scatter.source.guidesDigest !== expectedGuidesDigest)
    throw new Error("Scatter guide digest does not match registered evidence");
  if (
    !same(guide.parcelResult, allocation) ||
    !same(route.cells, allocation.routeCells) ||
    !same(guide.routeRequest.start, route.cells[0]) ||
    !same(guide.routeRequest.end, route.cells.at(-1)) ||
    guide.routeRequest.terrainDigest !== site.terrainDigest
  )
    throw new Error("Site route or allocation differs from canonical guide");
  if (
    !same(
      site.buildings.map((b: any) => ({ building: b.building, plot: b.plot })),
      allocation.plots,
    )
  )
    throw new Error("Site buildings differ from allocation");
  if (
    scatter.checks.placements !== scatter.placements.length ||
    scatter.checks.protectedIntrusions !== 0 ||
    scatter.checks.corridorIntrusions !== 0 ||
    scatter.checks.acceptedChanged !== 0
  )
    throw new Error("Scatter evidence reports failed checks");
  const l = site.lattice;
  const rect = (min: number[], max: number[]) => ({
    min: [
      l.origin[0] + min[0] * l.step - Math.floor(l.step / 2),
      l.origin[1] + min[1] * l.step - Math.floor(l.step / 2),
    ],
    max: [
      l.origin[0] + max[0] * l.step + Math.ceil(l.step / 2),
      l.origin[1] + max[1] * l.step + Math.ceil(l.step / 2),
    ],
  });
  const occupied = allocation.plots.map((p: any) => rect(p.plot.min, p.plot.max));
  if (route.cells.length === 1) occupied.push(rect(route.cells[0], route.cells[0]));
  for (let i = 1; i < route.cells.length; i++)
    occupied.push(
      rect(
        route.cells[i].map((v: number, axis: number) => Math.min(v, route.cells[i - 1][axis])),
        route.cells[i].map((v: number, axis: number) => Math.max(v, route.cells[i - 1][axis])),
      ),
    );
  for (const p of scatter.placements)
    for (const r of occupied) {
      const [x, , z] = p.position;
      const dx = Math.max(r.min[0] - x, x - r.max[0], 0),
        dz = Math.max(r.min[1] - z, z - r.max[1], 0);
      if (
        (x >= r.min[0] && x < r.max[0] && z >= r.min[1] && z < r.max[1]) ||
        (dx < p.footprint && dz < p.footprint && dx * dx + dz * dz < p.footprint * p.footprint)
      )
        throw new Error(`Scatter placement ${p.id} intrudes into the site`);
    }
}
