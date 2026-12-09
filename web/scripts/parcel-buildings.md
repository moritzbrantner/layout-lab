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

- `site.obj` contains the placed shells, a crop of the eroded heightfield, and
  narrow visual ribbons along the route edges and bridge bank pairs.
- `building-N.project.json` imports into the room program editor.
  `building-N.obj` is the corresponding local-space shell in metres.
- `site.json` maps allocation IDs to reusable files, room and door witnesses,
  model-to-site transforms, elevation evidence, and solver failures. The
  original requests and fresh Worldgen results are exported alongside it.

Site coordinates are metres, Y up. Add `worldOriginMetres` from `site.json`
to a site vertex to recover its Worldgen position. Each building's transform
maps local OBJ X and Z through `xAxis` and `zAxis`, then adds the site-space
`origin`. The parcel covers the allocated lattice samples out to half their
spacing. Room dimensions stay at 2 m per room cell even for 4 m terrain
spacing. Building west faces the actual road cell and the threshold lies on
the horizontal line between the road and parcel door sample.

The level floor uses the highest measured terrain sample in the parcel
plus a one-sample border. The resulting shell can sit above sloping ground.
The manifest records that sample range, the threshold rise above the door
sample, and the road-to-door sample grade. This is placement evidence.
Foundations, grading, stairs or ramps, and usable access remain design work.
Context ribbons show proposed alignments and carry no engineered road or
bridge dimensions.

Use a new output directory for each run. A partial set is exported with a
nonzero exit status if some parcels or shells could not be produced. Read
`unallocated` and `failures` in the manifest for details.
