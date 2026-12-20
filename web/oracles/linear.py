"""Generate two-variable reference traces. Run from web/, see oracles/README.md."""

import argparse
import itertools
import json
import math
import random
import subprocess
from fractions import Fraction
from pathlib import Path

import kiwisolver as kiwi

REQUIRED = 1001001000
assert kiwi.__version__ == "1.4.9" and kiwi.strength.required == REQUIRED


def violation(row, x, y):
    residual = row["a"] * x + row["b"] * y - row["rhs"]
    if row["op"] == "==":
        return abs(residual)
    return max(0, residual if row["op"] == "<=" else -residual)


def exact_optimum(rows):
    # Break the plane at each residual's zero line and at both coordinate axes.
    # Every closed cell is then pointed. A bounded-below affine objective on
    # a nonempty cell attains its minimum at a vertex (including line/point cells).
    lines = [(1, 0, 0), (0, 1, 0)] + [(r["a"], r["b"], r["rhs"]) for r in rows]
    best = None
    for (a, b, c), (d, e, f) in itertools.combinations(lines, 2):
        det = a * e - b * d
        if not det:
            continue
        x, y = Fraction(c * e - b * f, det), Fraction(a * f - c * d, det)
        if any(violation(r, x, y) for r in rows if r["weight"] == REQUIRED):
            continue
        score = sum(r["weight"] * violation(r, x, y) for r in rows if r["weight"] != REQUIRED)
        best = score if best is None else min(best, score)
    return best


def certify(rows, operations):
    solver = kiwi.Solver()
    x, y = kiwi.Variable("x"), kiwi.Variable("y")
    constraints = []
    for r in rows:
        lhs = r["a"] * x + r["b"] * y
        relation = {"==": lhs == r["rhs"], "<=": lhs <= r["rhs"], ">=": lhs >= r["rhs"]}[r["op"]]
        constraints.append(relation | r["weight"])
    active = []
    trace = []
    for action, i in operations:
        if action == "remove" and i not in active:
            continue
        proposed = active + [i] if action == "add" else [j for j in active if j != i]
        optimum = exact_optimum([rows[j] for j in proposed])
        try:
            if action == "add":
                solver.addConstraint(constraints[i])
            else:
                solver.removeConstraint(constraints[i])
        except kiwi.UnsatisfiableConstraint:
            assert optimum is None
            # Rebuild Kiwi after rejection. It does not promise atomic rollback.
            solver = kiwi.Solver()
            for j in active:
                solver.addConstraint(constraints[j])
            optimum = exact_optimum([rows[j] for j in active])
            accepted = False
        else:
            assert optimum is not None
            active = proposed
            accepted = True
        solver.updateVariables()
        score = 0.0
        for j in active:
            error = violation(rows[j], x.value(), y.value())
            if rows[j]["weight"] == REQUIRED:
                assert error < 1e-7
            else:
                score += rows[j]["weight"] * error
        assert math.isclose(score, float(optimum), abs_tol=1e-6, rel_tol=1e-10)
        trace.append(dict(action=action, row=i, accepted=accepted, optimum=float(optimum)))
    return dict(rows=rows, trace=trace)


def sample(seed):
    rng = random.Random(seed)
    t = rng.randrange(-8, 9)
    # A line of optima, equivalent scaled bounds, a contradictory insertion,
    # recovery, and a nearly parallel pair with determinant one.
    rows = [
        (1, 1, "==", t, REQUIRED),
        (2, 2, "<=", 2 * t, REQUIRED),
        (1, 1, ">=", t + 1, REQUIRED),
        (64, 63, "==", t + 2, REQUIRED),
        (1, 0, "==", t, 1000),
        (0, 1, ">=", 1, 1),
    ]
    for _ in range(7):
        a, b = rng.randint(-3, 3), rng.randint(-3, 3)
        rows.append(
            (
                a,
                b,
                rng.choice(["==", "<=", ">="]),
                rng.randint(-8, 8),
                rng.choice([1, 1, 1000, 1000000, REQUIRED]),
            )
        )
    operations = [("add", i) for i in range(6)] + [("remove", 3)]
    operations += [("add", i) for i in range(6, len(rows))]
    order = list(range(len(rows)))
    rng.shuffle(order)
    operations += [("remove", i) for i in order]
    return [dict(a=a, b=b, op=op, rhs=c, weight=w) for a, b, op, c, w in rows], operations


def replay(cases):
    return subprocess.run(
        ["bun", "oracles/replay-linear.ts"], input=json.dumps(cases), text=True, capture_output=True
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=143)
    parser.add_argument("--count", type=int, default=8)
    parser.add_argument("--write", type=Path)
    args = parser.parse_args()
    cases = []
    for seed in range(args.seed, args.seed + args.count):
        rows, ops = sample(seed)
        cases.append(dict(seed=seed, **certify(rows, ops)))
    # Lower bound, two nearly coincident upper bounds, then pull x past both.
    # Their ratio gap is tiny, but taking the looser pivot violates the other
    # constraint by one full unit at its original scale.
    scaled = [
        dict(a=1, b=0, op=">=", rhs=0, weight=REQUIRED),
        dict(a=1, b=0, op="<=", rhs=1, weight=REQUIRED),
        dict(a=1000000000, b=0, op="<=", rhs=999999999, weight=REQUIRED),
        dict(a=1, b=0, op="==", rhs=3, weight=1),
    ]
    cases.append(dict(seed=-1, **certify(scaled, [("add", i) for i in range(len(scaled))])))
    # Removing a required equality uses a separate marker-leaving pivot.
    pinned = [dict(scaled[0], op="=="), *scaled[1:]]
    cases.append(dict(seed=-2, **certify(pinned, [("add", i) for i in range(4)] + [("remove", 0)])))
    result = replay(cases)
    if result.returncode:
        # Keep a mismatch of the same kind while deleting operations. Recompute
        # evidence from both references after every deletion.
        for case in cases:
            failure = replay([case])
            if not failure.returncode:
                continue
            rows = case["rows"]
            ops = [(step["action"], step["row"]) for step in case["trace"]]
            for index in reversed(range(len(ops))):
                shorter = ops[:index] + ops[index + 1 :]
                trial = replay([dict(seed=case["seed"], **certify(rows, shorter))])
                if (
                    trial.returncode
                    and trial.stderr.splitlines()[-1:] == failure.stderr.splitlines()[-1:]
                ):
                    ops = shorter
            print(json.dumps(dict(seed=case["seed"], **certify(rows, ops))))
            raise SystemExit(failure.stderr)
        raise SystemExit(result.stderr)
    if args.write:
        args.write.write_text(
            "[\n" + ",\n".join(json.dumps(case, separators=(",", ":")) for case in cases) + "\n]\n"
        )
    print(result.stdout.strip())


if __name__ == "__main__":
    main()
