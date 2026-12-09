# Build shells on Worldgen parcels

Use Bun and a Worldgen checkout that provides the parcel-capable `access_route`
example. Build it in Worldgen with `cargo build --release -p worldgen-core --example access_route`.

From the Layout Lab root, pass the persisted erosion directory containing
`eroded.json` and `eroded.bin`, and the guide exported by the Worldgen inspector.

```sh
bun web/scripts/parcel-buildings.ts \
  --access-route /absolute/worldgen/target/release/examples/access_route \
  --terrain /path/to/eroded-directory \
  --guide /path/to/guide.json \
  --out /path/to/new-output-directory
```

A guide supplies `routeRequest` and `parcelRequest`. You can supply the requests
individually with `--route-request REQUEST.json --parcel-request PARCELS.json` instead.
Worldgen opens the terrain against the requested digest, solves the route,
validates that route again during parcel allocation, and returns the parcel
witnesses. The CLI uses these fresh results on each run.

The default program fits an entry room and, where the depth allows, a rear
room. To use your own room dimensions and passage requirements, export a
Layout Lab room program and add `--program workshop=workshop.project.json`.
Repeat with distinct building IDs as needed. A custom program keeps its
envelope and west entrance row. It must fit after the entrance is centered
on the allocated parcel's road approach.

To place an exact design saved from the building workbench, pass
`--design workshop=workshop.design.json`. This replays its room program,
seed, solver method and budget, façade bay, opening lock, repair setting,
and roof pitch. The design must have a linked west elevation and fit
the assigned parcel with the entry centered on the road approach. Each
building accepts one input file. Default and room-program inputs use
flat roofs.

- `site.obj` contains the placed shells, their foundations and approaches, a
  crop of the eroded heightfield, road pads, and ribbons along dry route
  edges and bridge spans.
- `building-N.project.json` imports into the room program editor.
  `building-N.obj` is the corresponding local-space shell in metres. For an
  authored design, `building-N.design.json` reopens the full workbench state.
- `site.json` maps allocation IDs to reusable files, room and door witnesses,
  model-to-site transforms, foundation and path dimensions, and per-building
  failures. Each approach names its geometry and connecting road pad in the
  OBJ. The original requests and fresh Worldgen results are exported alongside it.

Site coordinates are metres, Y up. Add `worldOriginMetres` from `site.json`
to a site vertex to recover its Worldgen position. Each building's transform
maps local OBJ X and Z through `xAxis` and `zAxis`, then adds the site-space
`origin`. The parcel covers the allocated lattice samples out to half their
spacing. Room dimensions stay at 2 m per room cell even for 4 m terrain
spacing. Building west faces the actual road cell and the threshold lies on
the horizontal line between the road and parcel door sample.

Each foundation follows the slab footprint. Its top contacts the slab
underside 0.05 m above the highest terrain under the slab, and its bottom
extends 0.15 m below the lowest terrain under the slab. The CLI measures
those bounds against the same piecewise planar triangles it exports. The
older parcel sample range and road-to-door sample grade remain in the
manifest as terrain context.

A straight approach spans the gap from the road pad edge to the exterior
door threshold. Its width matches the modeled opening, 0.5 m by default
for room programs and 0.5 m or 1.0 m for saved designs.
The generator attempts a ramp up to an 8% longitudinal grade, then stairs
with equal risers up to 0.19 m and equal treads at least 0.24 m deep. It
provides a level threshold landing at least 0.30 m deep. Candidates must
clear the terrain along their full walking surface and meet the threshold
and road pad. If the corridor cannot fit either tested profile, the CLI
reports the reason for that building.

These dimensions describe the generated scene. Structural design,
accessibility, drainage, handrails, soil properties, and engineered roads
or bridges are outside this model.

Use a new output directory for each run. A partial set is exported with a
nonzero exit status if some parcels or shells could not be produced. Read
`unallocated` and `failures` in the manifest for details.

## Inspect and edit a placed building offline

Build the companion workbench and the site viewer into the same directory.

```sh
bun web/scripts/build-building-workbench.ts /path/to/building-workbench.html
bun web/scripts/view-building-site.ts SITE_DIR SCATTER_JSON /path/to/site-view.html GUIDE_JSON GUIDES_DIGEST \
  --workbench /path/to/building-workbench.html
```

Open `site-view.html` in a browser and select the building ID. The inspector
shows the generated approach and foundation measurements, and can hide the
roof or fit the camera around the building. Download any building’s room
program. For buildings placed with `--design`, download the saved design
or open it directly in the adjacent workbench. Omit `--workbench` to build a
viewer with downloads only.

To apply a saved design to a single building on an existing site, run:

```sh
bun web/scripts/parcel-buildings.ts --edit-site EXISTING_SITE_DIR \
  --design workshop=workshop.design.json --out NEW_OUTPUT_DIR
```

This checks the existing route and parcel evidence and the terrain crop
against the original erosion directory. Use `--terrain ERODED_DIR` if
that directory has moved. The CLI regenerates the selected
placement and retains the other building files and scene geometry. A design
that cannot fit exits with status 2 and leaves the source site untouched.
Build a viewer from the new output to inspect the result. To use a room
program or change the allocation or route, run the full parcel export.
