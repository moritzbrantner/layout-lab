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

Open **Procedural composer** in the lab, or build the same editor as a single offline HTML file.

```bash
cd web
bun install
bun run build:building-workbench
```

Open `web/out/building-workbench.html` in a browser. The **Node composer** opens with a timber arcade. Select **Frame span** and change **Value** from 3 to 5. The same number drives the spacing between posts and the arithmetic that sets beam length. Add **Rotate Geometry** to orient a mesh about its origin or **Scale Geometry** to resize or mirror it. Select **Assemble frame** and **Selected node** to inspect one frame before repetition.

Use **Add node** to search the catalog, then drag from an output port to a matching input. The input source menu in the inspector also connects and disconnects wires. Connected inputs take their value from the wire. Select a node to change its name, parameters, or algorithm. **Two-room studio** builds its program from individual rooms, adds a required passage, solves the plan and derives its west elevation. **Terrain survey** turns a measured Worldgen patch into triangles, samples the ground at the two coordinates and moves a stake to that height.

**Save graph** captures the typed graph, parameters, node positions and canvas view. **Save selected branch** includes the selected node and all its dependencies. **Insert graph** inserts an editable copy with fresh IDs. **Open graph** replaces the current graph and Undo restores it. The composer also restores its browser draft when storage is available. The lab uses the shared graph canvas, Workflow Editor compiler and Workflow Runner. The browser worker reuses unchanged values between runs. See the [headless replay command](web/scripts/procedural-graph.md) to generate OBJ from the same workflow.

In **Building solver**, choose a room program, open **Edit room program**, and apply room dimensions, target positions, required doors and a west entrance. Each plan cell is 2 m. Choose a clear doorway width in metres for the linked building. Existing designs and replay links keep their original 0.50 m opening. The floor plan, elevation and orbitable shell use the same solved rooms. Select a material layer to inspect its bounds. **Show roof** and **Roof pitch** expose the envelope and the interior.

**Compose this design** opens the applied building as an executable graph. **Save design** preserves the applied program, solver settings, opening lock, repair choice and roof pitch. **Download program JSON** saves the room editor draft for reuse on a parcel. **Export GLB** and **Export OBJ** include the full model in metres, including the roof when hidden for inspection. Run the offline browser check with the same Playwright installation as the browser conformance suite.

```bash
node scripts/verify-procedural-composer.mjs out/building-workbench.html
node scripts/verify-building-workbench.mjs out/building-workbench.html
```

For terrain-backed placement, see the [parcel building CLI](web/scripts/parcel-buildings.md).
