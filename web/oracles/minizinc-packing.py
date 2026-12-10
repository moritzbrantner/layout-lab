"""Reproduce the 2009 rectangle packing decision instance with upstream MiniZinc/Gecode."""

import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlretrieve

REVISION = "0b9cea5ab6040dbfda546cf665e00d0df4cd984f"
URL = f"https://raw.githubusercontent.com/MiniZinc/minizinc-benchmarks/{REVISION}/problems/rectangle-packing/"
parser = argparse.ArgumentParser()
parser.add_argument("--minizinc", default="minizinc")
args = parser.parse_args()
version = subprocess.check_output([args.minizinc, "--version"], text=True).splitlines()[0]
if "version 2.11.0," not in version:
    raise SystemExit(f"Expected MiniZinc 2.11.0, got {version}")
rows = []
with tempfile.TemporaryDirectory() as tmp:
    model = Path(tmp, "rect_packing.mzn")
    instance = Path(tmp, "rpp05_true.json")
    urlretrieve(URL + model.name, model)
    urlretrieve(URL + "data/" + instance.name, instance)
    assert json.loads(instance.read_text()) == {"n": 5, "Consider_Unit_Square": True}
    # All containers in the upstream model's domain for n=5.
    for width in range(8, 13):
        for height in range(5, 8):
            if not 55 <= width * height <= 60:
                continue
            result = subprocess.check_output(
                [
                    args.minizinc,
                    "--solver",
                    "gecode",
                    "--json-stream",
                    "-D",
                    f"Width={width}; Height={height};",
                    model,
                    instance,
                ],
                text=True,
            )
            events = [json.loads(line) for line in result.splitlines()]
            feasible = any(e["type"] == "solution" for e in events)
            if not feasible and not any(e.get("status") == "UNSATISFIABLE" for e in events):
                raise ValueError(f"No decision: {result}")
            rows.append(dict(width=width, height=height, feasible=feasible))
Path(__file__).with_name("rpp05-cases.json").write_text(
    json.dumps(
        dict(
            revision=REVISION, instance="rpp05_true", backend="MiniZinc 2.11.0 / Gecode", cases=rows
        ),
        indent=2,
    )
    + "\n"
)
