# layout-lab

Interactive experiments with CSS layout, and a small layout engine whose steps can be inspected. The site is at <https://moritzbrantner.github.io/layout-lab/>.

- **Experiments** show one layout rule each: flexbox, grid, sizing, positioning, 3D transforms, stacking and the layout algorithms. Most put the numbers of a small model next to the ones the browser measures. The address keeps the settings of the first experiments, so a link shows the same.
- **Workbench**, **3D grid**, **Building** and **Website** are editors for trees of boxes, boxes in three dimensions, floor plans and imported pages.
- **Benchmarks** charts the counted work of the algorithms and counts it again in the visitor's browser.

[ARCHITECTURE.md](ARCHITECTURE.md) describes which part decides what. [ROADMAP.md](ROADMAP.md) lists what is done.

## Development

```bash
cd web
bun install
bun run dev
bun run check            # formatting, lint, types, tests and the static export in web/out
bun run test:browser     # every page, and random trees laid out by the engine and by Chromium
bun run test:journeys    # planned journeys through the site, after a build
```

The site uses the frame and components of [`ui`](https://github.com/moritzbrantner/ui). `components/lab.tsx` holds what several experiments share, and `app/stages.css` the CSS that the experiments demonstrate.

## Tests against independent answers

- `web/tests/property` checks random trees, edits, paragraphs, boxes and graphs with fixed seeds against short answers that share no code with the algorithms.
- `web/tests/browser/engine.pw.ts` lays 1,200 random trees out with real CSS. The [conformance workflow](.github/workflows/browser-conformance.yml) runs a fixed corpus in Chromium, Firefox and WebKit.
- `contracts/fixtures/random-trees.json` holds random trees that the Rust engine replays. `bun scripts/random-fixtures.ts` in `web` writes it again.
- `web/oracles` replays answers from Python solvers. See [solver references and reproduction commands](web/oracles/README.md).

## Counted work

`web/lib/workloads.ts` counts the work of incremental layout, flex rows, line breaking, layered graphs and packing. The counts are the same on every machine. CI compares them exactly with `.performance/results.json`.

```bash
bun scripts/performance.ts check
bun scripts/performance.ts update   # after an intended change, explained in the pull request
```

## Building

The **Building** page compares greedy, backtracking and AC-3 branch-and-bound on room programs and façade openings. A guillotine floor planner draws its cuts and exposes the effect of restricting the search on two five-room pinwheel programs. It derives a west elevation from a solved floor plan, supports local opening locks and exposes replayable settings and search evidence.

The same editor can be built as a single offline HTML file.

```bash
cd web
bun run build:building-workbench
```

Open `web/out/building-workbench.html` in a browser. Choose a room program, open **Edit room program**, and apply room dimensions, target positions, required doors and a west entrance. Each plan cell is 2 m. Choose a clear doorway width in metres for the linked building. Existing designs and replay links keep their original 0.50 m opening. The floor plan, elevation and orbitable shell use the same solved rooms. Select a material layer to inspect its bounds. **Show roof** and **Roof pitch** expose the envelope and the interior.

**Save design** preserves the applied program, solver settings, opening lock, repair choice and roof pitch. **Download program JSON** saves the room editor draft for reuse on a parcel. **Export GLB** and **Export OBJ** include the full model in metres, including the roof when hidden for inspection. `bun run verify:building-workbench` builds the file and tests it in a browser without a network.

For terrain-backed placement, see the [parcel building CLI](web/scripts/parcel-buildings.md).
