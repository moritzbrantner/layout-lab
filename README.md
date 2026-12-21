# layout-lab

Experimental browser laboratory for understanding layout engines, positioning, constraint resolution, and the path from declarative layout rules to rendered geometry.

The GitHub Pages site is the primary interactive surface: each experiment explains one layout concept and makes its inputs, computed geometry, and trade-offs visible.

## First slice

The first browser slice establishes four interactive experiments:

- **Flexbox** — direction, main-axis distribution, cross-axis alignment, and gap.
- **Grid** — explicit columns, gaps, spanning items, and dense auto-placement.
- **2D positioning** — relative containing blocks, absolute offsets, rotation, and scale.
- **3D transforms** — perspective, `preserve-3d`, X/Y rotation, and Z separation.

Flexbox and Grid also expose live child bounding boxes so the lab connects CSS declarations to measured geometry rather than stopping at screenshots.

## Development

```bash
cd web
bun install
bun run dev
```

Verification:

```bash
bun run typecheck
bun run build
```

The production build is a static export configured for `/layout-lab` on GitHub Pages.

## Direction

See [ROADMAP.md](ROADMAP.md) for sequencing and [ARCHITECTURE.md](ARCHITECTURE.md) for authority, invalidation, rendering, and portability boundaries. The lab starts with browser-native CSS layout and transforms, then grows toward constraint visualization, intrinsic sizing, containment, writing modes, and eventually small layout-engine implementations whose intermediate decisions can be inspected.

The **Building layout** experiment compares greedy, backtracking and AC-3 branch-and-bound on room programs and façade openings. A guillotine floor planner draws its cuts and exposes the effect of restricting the search on two five-room pinwheel programs. It derives a west elevation from a solved floor plan, supports local opening locks and exposes replayable settings and search evidence. See [solver references and reproduction commands](web/oracles/README.md).

## Building workbench

Open **Building layout** in the lab, or build the same editor as a single offline HTML file.

```bash
cd web
bun install
bun run build:building-workbench
```

Open `web/out/building-workbench.html` in a browser. Choose a room program, open **Edit room program**, and apply room dimensions, target positions, required doors and a west entrance. Each plan cell is 2 m. Choose a clear doorway width in metres for the linked building. Existing designs and replay links keep their original 0.50 m opening. The floor plan, elevation and orbitable shell use the same solved rooms. Select a material layer to inspect its bounds. **Show roof** and **Roof pitch** expose the envelope and the interior.

**Save design** preserves the applied program, solver settings, opening lock, repair choice and roof pitch. **Download program JSON** saves the room editor draft for reuse on a parcel. **Export GLB** and **Export OBJ** include the full model in metres, including the roof when hidden for inspection. Run the offline browser check with the same Playwright installation as the browser conformance suite.

```bash
node scripts/verify-building-workbench.mjs out/building-workbench.html
```

For terrain-backed placement, see the [parcel building CLI](web/scripts/parcel-buildings.md).
