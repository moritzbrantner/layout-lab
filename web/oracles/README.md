# Layout solver references

The Building layout page runs the TypeScript algorithms locally. Python, Kiwi, OR-Tools, GEOS and MiniZinc are development dependencies. From `web/`, run:

```sh
python3 -m venv /tmp/layout-oracles
/tmp/layout-oracles/bin/pip install -r oracles/requirements.txt
/tmp/layout-oracles/bin/python oracles/linear.py --write oracles/linear-cases.json
/tmp/layout-oracles/bin/python oracles/spatial.py
bun test oracles
bun scripts/building-layout-benchmark.ts
```

The tests replay checked-in certificates without external executables. The CI smoke regenerates the continuous and spatial corpora. To increase continuous coverage, run `oracles/linear.py --seed 0 --count 128` with that Python environment. On a differential failure it tries deleting operations, regenerates the reference after every deletion and prints a smaller replay that retains the failure category.

## Continuous linear constraints

A row means `a*x + b*y op rhs`. Operations add a named row by index or remove a previously accepted row. Required weight 1001001000 enforces feasibility. Soft weights multiply the absolute equality residual or the positive part of an inequality violation. This scalar objective permits tradeoffs between tiers. Tests include contradictory insertions, removal and recovery, redundant and nearly parallel rows, ties, constant constraints, a translated corpus and an analytical weighted-median case. The candidate must retain its row count, operation count, pivots and values on rejection.

Each trace is checked three ways. Kiwi 1.4.9 replays constraints incrementally, reconstructing its accepted model after rejection. A second oracle intersects every pair of residual lines and the two coordinate axes using rational arithmetic. Each resulting closed cell is pointed, and on it the feasible objective is affine and bounded below. Consequently at least one optimal vertex is enumerated whenever the system is feasible. This argument applies to the two-variable fixture language. Bun checks required residuals to 1e-7 and objective error to 1e-6 plus 1e-10 times the reference magnitude. It measures the candidate's actual values, allowing different optimal points. Edit-variable suggestions are outside the current API. A minimized regression bounds x by both 1 and 999999999/1000000000. Rounding the two pivot ratios into a tie violated the scaled required row by 1. Regression traces exercise insertion and removal of a required equality. The larger sweep exercised 3,162 operations with 704 candidate pivots. [Cassowary technical report](https://constraints.cs.washington.edu/solvers/cassowary-tr.html) · [Kiwi strength semantics](https://kiwisolver.readthedocs.io/en/latest/basis/solver_internals.html) · [Modified BSD license](https://github.com/nucleic/kiwi/blob/main/LICENSE)

## Finite assignments, footprints and façades

The finite-domain model uses exact integer unary costs and oriented binary compatibility predicates. Greedy takes the first locally compatible value. Backtracking visits the Cartesian search tree and checks constraints as variables are fixed. Branch-and-bound removes unsupported values with AC-3, selects the smallest remaining domain and prunes when the sum of remaining minimum unary costs cannot beat the incumbent. A node limit can leave a feasible incumbent or an unknown outcome. The displayed lower bound on interrupted search is the root relaxation. The trace retains up to 48 events. Search can require exponentially many assignments and the node budget counts search nodes, so propagation time within a node varies. [Mackworth, *Consistency in Networks of Relations*](https://www.cs.ubc.ca/~mack/Publications/b2hd-AI77.html)

Room placements use fixed positive integer dimensions. The envelope may contain unused cells. The program supplies an exterior entrance and a connected set of required door pairs. Each door spans one unit between adjacent cells. The cost is summed Manhattan distance to requested room origins. The separate verifier paints cells and traces actual door endpoints from the entrance. The façade uses half-open room and support intervals, a fixed entry, opening widths and required clearances. Its integer score is absolute displacement of doubled window centres from targets. The linked experiment derives the west wall from rooms touching it. It reports an infeasible elevation when the selected floor plan cannot accommodate it. A changed window preference, bay spacing or locked opening can be re-solved locally. When the elevation is proved infeasible, **Try alternate floor plans** performs bounded repair. It excludes only frontages proved incompatible, keeps the entrance and window lock, and reports unknown if the shared search-node budget expires. These experiments cover one-storey orthogonal envelopes and wall projections. [Merrell et al., residential layouts](https://doi.org/10.1145/1882261.1866203) · [Müller et al., procedural modeling of buildings](https://doi.org/10.1145/1141911.1141931)

The elevation sweeps the solved room, post, door and window intervals into non-overlapping wall components. Each occupied slice becomes a full-height post or panel, or the solids above and below an opening. The OBJ download contains these closed boxes in metres with Y up, 0.25 metres per wall unit and a default height of 3 metres. A cell-occupancy oracle checks coverage and holes independently. The export tests check face winding, closed edges and signed volume. Footprint gaps remain open, and the same construction applies after bounded repair.

OR-Tools 9.14.6206 independently models integer origins, disjunctions and non-overlap directly from each architectural input. Only OPTIMAL or INFEASIBLE results enter the corpus. Forty seeds provide 80 bounded problems. A raw Cartesian cell-set checker enumerates every room fixture and the zero-, one- and two-window fixtures. Shapely 2.1.2 checks the candidate room witnesses for containment, overlapping interiors and shared edge lengths. Negative tests corrupt windows, dimensions, room occupancy and door locations. A separate suite exhausts all 256 pairs of binary tables on a three-variable chain. [CP-SAT statuses](https://developers.google.com/optimization/cp/cp_solver) · [OR-Tools Apache license](https://github.com/google/or-tools/blob/stable/LICENSE) · [Shapely](https://github.com/shapely/shapely) · [GEOS](https://libgeos.org/)

The guillotine comparison searches horizontal and vertical full-span cuts, assigning a nonempty labelled subset to each side. Each single-room leaf can contain unused space. Enumerating all in-leaf integer origins preserves the dimensions, entrance, passage pairs and target-displacement objective used by the unrestricted methods. Total unused area is constant for a fixed program and envelope. A slicing optimum is exact within that class. In the comparison table the gap is the candidate cost minus the unrestricted branch-and-bound lower bound. If that search finishes optimally, the gap is the exact excess cost. Slicing trees have a longer history in floorplanning. This experiment enumerates cuts and origins with fixed orientations and door requirements. [Stockmeyer, *Optimal orientations of cells in slicing floorplan designs*](https://research.ibm.com/publications/optimal-orientations-of-cells-in-slicing-floorplan-designs)

The five-room pinwheel tiles a 3 × 3 envelope with four dominoes around a unit room. CP-SAT certifies unrestricted cost zero. Cell-set enumeration finds exactly two placements satisfying the entrance and all eight required door pairs. Every internal horizontal and vertical grid line crosses a room in each placement. This proves that neither admits even a first cut. Expanding the width to four and requiring four doors permits slicing, with a restricted optimum of three and an unrestricted optimum of zero. A separate bottom-up checker tries every order of merging separable bounding boxes on completed placements to establish the restricted score. The 40 three-room seeds have the same slicing and unrestricted optima or both classes are empty. GEOS checks both sets of returned geometries.

The room benchmark runs eight door-chain programs at each size from two to six rooms. With 10,000 attempts per case, guillotine search proved the restricted optimum for all two-, three- and four-room programs (207, 2,738 and 54,021 total attempts respectively). It returned incumbents on all five- and six-room programs before the budget expired. Unrestricted branch-and-bound proved every optimum in this family (32, 48, 71, 103 and 125 search nodes respectively). A slicing attempt tries a cut assignment or a leaf origin. A branch-and-bound node can run multiple propagation checks. The benchmark reports advisory elapsed times separately for each method.

The MiniZinc Challenge 2009 instance `rpp05_true` packs squares of sides 1 through 5. All four container sizes admitted by the upstream model were decided with MiniZinc 2.11.0 / Gecode. Only 12 × 5 is feasible. The Bun replay checks the candidate's occupied cells independently. This benchmark exercises non-overlap, without door or window constraints. To regenerate, run `python3 oracles/minizinc-packing.py --minizinc /path/to/minizinc`. The adapter fetches the original model and instance at the recorded revision. [Upstream benchmark and provenance](https://github.com/MiniZinc/minizinc-benchmarks/tree/0b9cea5ab6040dbfda546cf665e00d0df4cd984f/problems/rectangle-packing)

At eight requested windows, 32 seeds and a 10,000-node limit per instance, branch-and-bound proved 16 optima and 16 infeasible cases using 23,254 nodes and 7,093,400 pair checks in aggregate. Plain backtracking consumed 320,000 nodes, found 16 incumbents and exhausted its budget on the other 16. Greedy found 16 placements. The benchmark emits wall time and deterministic counts separately.

## Exported site navigation

From `web`, run the Recast/Detour oracle against a generated site directory that contains `site.json` and `site.obj`.

```bash
bun oracles/site-navigation.ts /path/to/supported-site-authored /path/to/site-navigation.json
```

Recast rasterizes the exported OBJ collision faces around each building, including terrain, road pad, approach, foundation, exterior, partitions, slab and roof. The room-center probes and local coordinate transforms come from the scene JSON. The oracle measures each entrance from the exterior OBJ faces, starts from the center of the actual road pad, and requires Detour to reach the intended floor polygon through the approach and measured doorway. The JSON report records input digests, agent parameters, measured openings and path points.

All six room probes in the supported authored site pass with a 0.15 m radius, 1.80 m height, 0.20 m maximum climb and 0.025 m horizontal and vertical voxels. Each measured entrance is 0.50 m wide and 2.25 m high. Plugging an entrance or removing its exported approach disconnects both rooms while preserving the endpoint polygons. The oracle reports a second 0.30 m-radius query for each building. Its 0.60 m diameter blocks every route in the original site. In the edited export, the workshop's 1.00 m opening and approach admit that cylinder to both workshop rooms. The unchanged mill and cottage remain too narrow. These results cover the selected local routes and cylinder geometry. Gameplay controller behavior, other agent dimensions and accessibility standards require separate evidence.

## Ownership and reference choices

The lab owns these experiments. Asset Tooling owns kit dimensions, grown meshes and recipes. Worldgen owns terrain, ecological placement and road candidates. Rust Kernels already supplies noise, point processes and graph search. The MMORPG owns gameplay geometry, its offline world authoring and Production Studio approval. Workflow Editor compiles typed DAGs, Workflow Runner executes them, and Workflow Engine owns scheduling and history. No geometry promotion into a foundation package follows from passing bounded lab fixtures alone.

| Reference inspected | Fit and adoption decision |
| --- | --- |
| [Choco](https://github.com/chocoteam/choco-solver), [XCSP3 Java tools](https://github.com/xcsp3team/XCSP3-Java-Tools) | Maintained JVM projects (BSD-3-Clause and MIT respectively). Useful for discrete integer models and checking serialized assignments. No JVM adapter was needed for the CP-SAT, enumeration and MiniZinc checks here. |
| [CGAL](https://github.com/CGAL/cgal), [libigl](https://github.com/libigl/libigl) | Exact predicates, triangulations and mesh operators are candidates for polygonal buildings and roof junctions. CGAL licensing varies by package. libigl carries MPL2 and GPL licenses. Select the specific operator and license when that geometry becomes supported. |
| [Clipper2](https://github.com/PolyClipping/Clipper2) | Boost-licensed integer polygon clipping and offsetting. The original AngusJohnson repository is archived and points to PolyClipping for ongoing C++ development. Half-open intervals and lattice rectangles need neither polygon quantization nor offsets. |
| [Recast/Detour](https://github.com/recastnavigation/recastnavigation) | The development-only [Recast Navigation JS](https://github.com/isaac-mason/recast-navigation-js) 0.44.0 adapter builds a flat triangle mesh from inset room floors, an exterior landing and bridges through the declared doors. At two metres per room-grid unit and one metre per opening, a cylinder of radius 0.15 m reaches every room in all 65 feasible witnesses tested. Removing a door or narrowing the opening to 0.1 m breaks the expected paths. The test checks the final Detour path endpoint because a disconnected query can return a partial path. This tests single-storey floor accessibility at the specified scale and voxel resolution. Recast/Detour uses the zlib license and the JavaScript wrapper uses MIT. |
| [FastNoiseLite](https://github.com/Auburn/FastNoiseLite) | MIT-licensed noise families. Differential samples would require matching the precise algorithm, gradients, seed map and coordinates. Distributional tests are appropriate for differing noise families. Worldgen already consumes noise-kernels. |
| [RichDEM](https://github.com/r-barnes/richdem) | GPL-licensed external reference for D8 depression filling in Worldgen. Flow accumulation, incision and sediment models need separate mathematical checks. |
| [Self-organizing tree models](https://algorithmicbotany.org/papers/selforg.sig2009.html), [space colonization](https://algorithmicbotany.org/papers/colonization.egwnp2007.html) | Growth-model literature. Asset Tooling's seasonal simulation has real seed-dependent histories. Junction and pipe checks certify properties of those histories. Biological calibration needs measured trees and species-specific sampling. |

The cited upstream repositories were accessible at inspection. Production adoption, compatible numerical semantics and package-specific licenses need to be established for the operation being shipped. Local tile compatibility, including WFC-style adjacency, cannot by itself enforce reachability from an entrance or an optimal global placement.

For paired downloads from the building workbench, Trimesh checks the exported layer names, bounds, triangle counts and surface areas in metres.

```bash
uv run oracles/building-export.py greyhaven-workshop.glb greyhaven-workshop.obj
```

## Worldgen terrain survey

The terrain survey oracle checks the saved Delving Heights workflow and the actual OBJ export. It reads all 144 embedded elevations directly from the Worldgen `eroded.bin` height band at source column 113 and row 211. GEOS checks every projected OBJ triangle for upward winding and checks both halves of every 4 m cell for coverage and the prescribed diagonal. A vertical query at local X = 33 m and Z = 15 m hits the OBJ triangle. The oracle solves that triangle’s plane for Y and checks all eight stake corners against the intersection and the specified stake dimensions.

From `web/`, use the Python environment above and the saved survey files from the same Worldgen replay.

```sh
results=../../.work/procgen-results
bun scripts/run-procedural-graph.ts \
  "$results/composer/terrain-survey.workflow.json" /tmp/terrain-survey-cli.obj
/tmp/layout-oracles/bin/python oracles/terrain-survey.py \
  "$results/replay/erosion" "$results/composer/terrain-survey.workflow.json" \
  /tmp/terrain-survey-cli.obj --browser-obj "$results/composer/terrain-survey.obj"
```

Omit `--browser-obj` if you only have the CLI export. With both files the oracle requires byte equality. It also checks that removing a triangle, reversing its winding, changing a cell diagonal, changing an elevation, and placing the stake at the bilinear height each fail verification. The JSON report records the source binary and OBJ hashes, mesh counts, and independent intersection height.
