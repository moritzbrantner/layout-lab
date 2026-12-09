"""External integer-coordinate models, exhaustive tiny instances and CP-SAT certificates."""

import itertools
import json
import subprocess
from pathlib import Path

import ortools
import shapely
from ortools.sat.python import cp_model

assert shapely.__version__ == "2.1.2"
assert ortools.__version__ == "9.14.6206"


def optimum(model):
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 145
    status = solver.solve(model)
    if status == cp_model.INFEASIBLE:
        return None
    if status != cp_model.OPTIMAL:
        raise ValueError(f"No certificate: {solver.status_name(status)}")
    return round(solver.objective_value)


def facade_ref(f):
    m = cp_model.CpModel()
    windows = f["windows"]
    door = f["door"]
    if any(p["start"] < door["end"] and door["start"] < p["end"] for p in f["posts"]):
        m.add(False)
    if not any(
        r["start"] <= door["start"] and door["end"] <= r["end"] for r in f["rooms"]
    ):
        m.add(False)
    intervals = []
    penalties = []
    for i, win in enumerate(windows):
        width = win["width"]
        x = m.new_int_var(0, f["width"] - width, f"x{i}")
        r = f["rooms"][win["room"]]
        m.add(x >= r["start"])
        m.add(x + width <= r["end"])
        gap = f["clearance"]
        for s in [door, *f["posts"]]:
            before = m.new_bool_var("before")
            m.add(x + width + gap <= s["start"]).only_enforce_if(before)
            m.add(x >= s["end"] + gap).only_enforce_if(~before)
        intervals.append(m.new_fixed_size_interval_var(x, width + gap, "occupied"))
        penalty = m.new_int_var(0, f["width"] * 2, "error")
        m.add_abs_equality(penalty, 2 * x + width - win["target"])
        penalties.append(penalty)
    m.add_no_overlap(intervals)
    m.minimize(sum(penalties))
    return optimum(m)


def room_ref(p):
    m = cp_model.CpModel()
    coords, x_intervals, y_intervals, penalties = [], [], [], []
    for i, r in enumerate(p["rooms"]):
        w, h = r["width"], r["depth"]
        if w > p["width"] or h > p["depth"]:
            m.add(False)
            return optimum(m)
        x = m.new_int_var(0, p["width"] - w, f"x{i}")
        y = m.new_int_var(0, p["depth"] - h, f"y{i}")
        coords.append((x, y, w, h))
        x_intervals.append(m.new_fixed_size_interval_var(x, w, "columns"))
        y_intervals.append(m.new_fixed_size_interval_var(y, h, "rows"))
        for var, key, upper in [(x, "x", p["width"] - w), (y, "y", p["depth"] - h)]:
            target = r["target"][key]
            delta = m.new_int_var(0, max(abs(target), abs(upper - target)), "distance")
            m.add_abs_equality(delta, var - r["target"][key])
            penalties.append(delta)
    m.add_no_overlap_2d(x_intervals, y_intervals)
    x, y, _, h = coords[0]
    m.add(x == 0)
    m.add(y <= p["entranceY"])
    m.add(y + h > p["entranceY"])
    for a, b in p["passages"]:
        x, y, w, h = coords[a]
        u, v, s, t = coords[b]
        directions = [m.new_bool_var("side") for _ in range(4)]
        m.add_bool_or(directions)
        for side, conditions in zip(
            directions,
            [
                [x + w == u, y < v + t, v < y + h],
                [u + s == x, y < v + t, v < y + h],
                [y + h == v, x < u + s, u < x + w],
                [v + t == y, x < u + s, u < x + w],
            ],
        ):
            for condition in conditions:
                m.add(condition).only_enforce_if(side)
    m.minimize(sum(penalties))
    return optimum(m)


def room_witnesses(p):
    choices = []
    for r in p["rooms"]:
        domain = []
        for x, y in itertools.product(
            range(p["width"] - r["width"] + 1), range(p["depth"] - r["depth"] + 1)
        ):
            cells = {
                (x + dx, y + dy) for dx in range(r["width"]) for dy in range(r["depth"])
            }
            neighbors = {
                (u + dx, v + dy)
                for u, v in cells
                for dx, dy in [(0, 1), (1, 0), (-1, 0), (0, -1)]
            }
            domain.append(
                (
                    cells,
                    neighbors,
                    abs(x - r["target"]["x"]) + abs(y - r["target"]["y"]),
                )
            )
        choices.append(domain)
    for layout in itertools.product(*choices):
        if (0, p["entranceY"]) not in layout[0][0]:
            continue
        if any(a[0] & b[0] for a, b in itertools.combinations(layout, 2)):
            continue
        if any(not (layout[a][1] & layout[b][0]) for a, b in p["passages"]):
            continue
        yield layout


def enumerate_rooms(p):
    return min(
        (sum(cost for _, _, cost in layout) for layout in room_witnesses(p)),
        default=None,
    )


def can_merge_to_one(boxes):
    # Bottom-up recognition on a finished layout. Two sets of rooms may be
    # siblings if an axis separates their bounding boxes. Trying every merge
    # order covers every possible slicing tree without constructing any cuts.
    if len(boxes) == 1:
        return True
    for i, j in itertools.combinations(range(len(boxes)), 2):
        a, b = boxes[i], boxes[j]
        if all(a[k] < b[k + 2] and b[k] < a[k + 2] for k in (0, 1)):
            continue
        union = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
        others = [box for k, box in enumerate(boxes) if k != i and k != j]
        if can_merge_to_one([*others, union]):
            return True
    return False


def check_pinwheel():
    p = json.loads(
        subprocess.check_output(["bun", "oracles/export-spatial.ts", "--pinwheel"])
    )
    assert room_ref(p) == enumerate_rooms(p) == 0
    count = 0
    for layout in room_witnesses(p):
        count += 1
        # A first cut would cross a grid line without splitting any occupied room.
        for axis, extent in enumerate([p["width"], p["depth"]]):
            for line in range(1, extent):
                assert any(
                    any(q[axis] < line for q in cells)
                    and any(q[axis] >= line for q in cells)
                    for cells, _, _ in layout
                )
    assert count == 2
    print(f"Pinwheel: {count} unrestricted witnesses, each blocks every first cut.")
    expanded = json.loads(
        subprocess.check_output(
            ["bun", "oracles/export-spatial.ts", "--pinwheel", "--expanded"]
        )
    )
    assert room_ref(expanded) == enumerate_rooms(expanded) == 0
    slicing_costs = []
    for layout in room_witnesses(expanded):
        boxes = []
        for cells, _, _ in layout:
            xs, ys = zip(*cells, strict=True)
            boxes.append((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
        if can_merge_to_one(boxes):
            slicing_costs.append(sum(cost for _, _, cost in layout))
    assert min(slicing_costs) == 3


def enumerate_facade(f):
    # Enumerate raw integer left edges and compare occupied unit cells. This
    # checker never subtracts blocked intervals or uses the candidate's slots.
    occupied = lambda r: set(range(r["start"], r["end"]))
    door = occupied(f["door"])
    posts = set().union(*(occupied(p) for p in f["posts"]))
    if door & posts or not any(door <= occupied(r) for r in f["rooms"]):
        return None
    gap = f["clearance"]
    span = range(f["width"])
    best = None
    for starts in itertools.product(span, repeat=len(f["windows"])):
        taken = posts | door
        score = 0
        for x, w in zip(starts, f["windows"]):
            cells = set(range(x, x + w["width"]))
            padded = set(range(x - gap, x + w["width"] + gap))
            if padded & taken or not cells <= occupied(f["rooms"][w["room"]]):
                break
            taken = taken | cells
            score += abs(2 * x + w["width"] - w["target"])
        else:
            best = score if best is None else min(best, score)
    return best


def check_polygons(program, witness):
    # GEOS predicates operate directly on the candidate's exported rectangles.
    envelope = shapely.box(0, 0, program["width"], program["depth"])
    polygons = [
        shapely.box(r["x"], r["y"], r["x"] + r["width"], r["y"] + r["depth"])
        for r in witness["rooms"]
    ]
    assert all(envelope.covers(poly) for poly in polygons)
    assert all(
        a.intersection(b).area == 0 for a, b in itertools.combinations(polygons, 2)
    )
    for a, b in program["passages"]:
        assert polygons[a].boundary.intersection(polygons[b].boundary).length >= 1


def main():
    cases = json.loads(subprocess.check_output(["bun", "oracles/export-spatial.ts"]))
    witnesses = json.loads(
        subprocess.check_output(["bun", "oracles/export-spatial.ts", "--witnesses"])
    )
    slicing = json.loads(
        subprocess.check_output(["bun", "oracles/export-spatial.ts", "--slicing"])
    )
    check_pinwheel()
    scores = []
    for case, witness, sliced in zip(cases, witnesses, slicing, strict=True):
        p = case["program"]
        floor = room_ref(p)
        assert enumerate_rooms(p) == floor
        wall = facade_ref(case["facade"])
        if len(case["facade"]["windows"]) <= 2:
            assert enumerate_facade(case["facade"]) == wall
        for solution in [witness, sliced]:
            assert (solution["rooms"] is None) == (floor is None)
            if solution["rooms"] is not None:
                check_polygons(p, solution)
        scores.append(
            {
                "seed": case["seed"],
                "facade": case["facade"],
                "program": p,
                "facadeCost": wall,
                "roomCost": floor,
            }
        )
    path = Path(__file__).with_name("spatial-cases.json")
    path.write_text(
        "[\n"
        + ",\n".join(json.dumps(case, separators=(",", ":")) for case in scores)
        + "\n]\n"
    )


if __name__ == "__main__":
    main()
