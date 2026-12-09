"""Check the real Worldgen survey workflow and its OBJ without loading the graph runtime."""

import argparse
from collections import defaultdict
from copy import deepcopy
from dataclasses import dataclass
from hashlib import sha256
import json
from math import isclose, isfinite
from pathlib import Path
from struct import unpack_from

from shapely import LinearRing, Point, Polygon, box, union_all


CROP = (113, 211, 12, 12)
STEP = 4
QUERY = Point(33, 15)


@dataclass
class Mesh:
    vertices: list
    faces: dict


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_obj(source):
    vertices = []
    objects = {}
    faces = None
    for line in source.splitlines():
        terms = line.split()
        if not terms or terms[0].startswith("#"):
            continue
        command, *args = terms
        if command == "o":
            require(len(args) == 1 and args[0] not in objects, f"Unexpected OBJ object: {line}")
            faces = objects[args[0]] = []
        elif command == "v":
            vertex = tuple(map(float, args))
            require(len(vertex) == 3 and all(map(isfinite, vertex)), f"Invalid OBJ vertex: {line}")
            vertices.append(vertex)
        elif command == "f":
            face = tuple(int(index) - 1 for index in args)
            require(faces is not None and len(face) in (3, 4), f"Invalid OBJ face: {line}")
            require(len(set(face)) == len(face) and all(0 <= i < len(vertices) for i in face),
                    f"Invalid vertex reference: {line}")
            faces.append(face)
        else:
            raise ValueError(f"Unexpected OBJ record: {line}")
    return Mesh(vertices, objects)


def read_patch(workflow, header, binary):
    nodes = json.loads(workflow.read_text())["document"]["nodes"]
    patch_node, = (node for node in nodes if node["kind"] == "terrain-patch")
    patch = json.loads(patch_node["data"]["parameters"]["patch"])

    require((patch["format"], patch["version"]) == ("layout-lab.terrain-patch", 1),
            "Unsupported embedded patch format")
    require((header["format"], header["version"], header["heightUnit"]) ==
            ("worldgen.eroded-terrain", 1, "mm"), "Unsupported Worldgen header")
    require(patch["source"] == {"digest": header["digest"], "lattice": header["lattice"]},
            "Workflow registration differs from the Worldgen header")
    col, row, cols, rows = (patch[key] for key in ("column", "row", "columns", "rows"))
    require((col, row, cols, rows) == CROP, "Unexpected survey crop")
    lattice = header["lattice"]
    require(lattice["step"] == STEP * 100, "Unexpected Worldgen survey sample spacing")
    stride = lattice["columns"]
    require(len(binary) == header["bodyBytes"] == 10 * stride * lattice["rows"],
            "Unexpected Worldgen payload length")
    # Read each row of the first band independently of the TypeScript importer.
    heights = [
        mm for j in range(row, row + rows)
        for mm in unpack_from(f"<{cols}i", binary, 4 * (j * stride + col))
    ]
    require(heights == patch["heightsMm"], "A saved height differs from the Worldgen binary")
    return {(STEP * (i % cols), STEP * (i // cols)): mm / 1000 for i, mm in enumerate(heights)}


def plane_height(triangle, x, z):
    a, b, c = triangle
    u = [right - left for left, right in zip(a, b)]
    v = [right - left for left, right in zip(a, c)]
    normal = [u[i - 2] * v[i - 1] - u[i - 1] * v[i - 2] for i in range(3)]
    return a[1] - (normal[0] * (x - a[0]) + normal[2] * (z - a[2])) / normal[1]


def verify(mesh, heights):
    require(set(mesh.faces) == {"terrain", "post"}, "Expected terrain and survey stake objects")
    terrain = mesh.faces["terrain"]
    terrain_vertices = {index for face in terrain for index in face}
    grid = {(mesh.vertices[i][0], mesh.vertices[i][2]): mesh.vertices[i][1] for i in terrain_vertices}
    require(len(terrain_vertices) == len(grid) and grid.keys() == heights.keys(),
            "Exported terrain vertices do not uniquely cover the expected grid")
    require(all(isclose(y, heights[point], abs_tol=1e-8, rel_tol=0) for point, y in grid.items()),
            "Exported terrain heights differ from the Worldgen samples")

    cells = defaultdict(list)
    hit = []
    for indices in terrain:
        require(len(indices) == 3, "Expected triangular terrain faces")
        face = [mesh.vertices[index] for index in indices]
        projected = [(x, z) for x, _, z in face]
        require(LinearRing([(z, x) for x, z in projected]).is_ccw,
                "Terrain face winding does not point up")
        polygon = Polygon(projected)
        x0, z0, x1, z1 = polygon.bounds
        require(x1 - x0 == z1 - z0 == STEP and polygon.area == STEP ** 2 / 2,
                "Terrain face is not half of one grid cell")
        cells[x0, z0].append((polygon, set(projected)))
        if polygon.covers(QUERY):
            hit.append(face)

    require(cells.keys() == {(x, z) for x, z in heights if (x + STEP, z + STEP) in heights},
            "Terrain has missing or extra cells")
    for (x, z), pieces in cells.items():
        require(len(pieces) == 2, f"Cell {(x, z)} must have two triangles")
        left, right = pieces
        require(union_all([left[0], right[0]]).equals(box(x, z, x + STEP, z + STEP)),
                f"Terrain triangles overlap or leave a hole in cell {(x, z)}")
        require(left[1] & right[1] == {(x, z), (x + STEP, z + STEP)},
                f"Unexpected diagonal in cell {(x, z)}")

    require(len(hit) == 1, "Survey ray should meet one triangle strictly inside the crop")
    elevation = plane_height(hit[0], QUERY.x, QUERY.y)
    stake = mesh.faces["post"]
    stake_vertices = {i for face in stake for i in face}
    require(not (terrain_vertices & stake_vertices) and terrain_vertices | stake_vertices == set(range(len(mesh.vertices))),
            "OBJ vertices do not belong exclusively to terrain or stake")
    require(len(stake) == 6 and all(len(face) == 4 for face in stake) and len(stake_vertices) == 8,
            "Expected six quadrilateral stake faces and eight distinct vertices")
    corners = {(x, y, z) for x in (QUERY.x, QUERY.x + 0.6) for y in (elevation, elevation + 4) for z in (QUERY.y, QUERY.y + 0.6)}
    for index in stake_vertices:
        vertex = mesh.vertices[index]
        matches = [corner for corner in corners if all(
            isclose(actual, expected, abs_tol=1e-8, rel_tol=0)
            for actual, expected in zip(vertex, corner)
        )]
        require(len(matches) == 1, "Survey stake does not match the terrain ray height or horizontal anchor")
        corners.remove(matches[0])
    x0 = int(QUERY.x // STEP) * STEP
    z0 = int(QUERY.y // STEP) * STEP
    u, v = (QUERY.x - x0) / STEP, (QUERY.y - z0) / STEP
    nw, ne, sw, se = (heights[point] for point in (
        (x0, z0), (x0 + STEP, z0), (x0, z0 + STEP), (x0 + STEP, z0 + STEP)
    ))
    bilinear = (1 - v) * ((1 - u) * nw + u * ne) + v * ((1 - u) * sw + u * se)
    # This fixture's query lies on the alternative NE-SW diagonal.
    require(u + v == 1, "Survey query must lie on the alternative diagonal")
    other_diagonal = ne * u + sw * v
    require(all(abs(wrong - elevation) >= 0.001 for wrong in (bilinear, other_diagonal)),
            "Survey fixture does not distinguish plane height from the alternative methods")
    return {"vertices": len(terrain_vertices), "cells": len(cells), "triangles": len(terrain),
            "queryXZMetres": [QUERY.x, QUERY.y], "heightMetres": elevation,
            "bilinearHeightMetres": bilinear, "oppositeDiagonalHeightMetres": other_diagonal}


def reject_faults(mesh, heights, bilinear_offset):
    def wrong_diagonal(candidate):
        vertices = {(x, z): i for i, (x, _, z) in enumerate(candidate.vertices)}
        nw, ne, sw, se = (vertices[point] for point in [(0, 0), (STEP, 0), (0, STEP), (STEP, STEP)])
        faces = candidate.faces["terrain"]
        original = {frozenset([nw, sw, se]), frozenset([nw, se, ne])}
        faces[:] = [face for face in faces if frozenset(face) not in original]
        faces.extend([(nw, sw, ne), (sw, se, ne)])

    def lift_vertex(candidate, index, offset=0.1):
        x, y, z = candidate.vertices[index]
        candidate.vertices[index] = (x, y + offset, z)

    def reverse_winding(candidate):
        face = candidate.faces["terrain"][0]
        candidate.faces["terrain"][0] = face[::-1]

    def bilinear_stake(candidate):
        for index in {vertex for face in candidate.faces["post"] for vertex in face}:
            lift_vertex(candidate, index, bilinear_offset)

    faults = {
        "missing triangle": lambda m: m.faces["terrain"].pop(),
        "reversed winding": reverse_winding,
        "different triangulation": wrong_diagonal,
        "changed terrain height": lambda m: lift_vertex(m, m.faces["terrain"][0][0]),
        "stake placed at bilinear height": bilinear_stake,
    }
    for name, corrupt in faults.items():
        candidate = deepcopy(mesh)
        corrupt(candidate)
        try:
            verify(candidate, heights)
        except ValueError:
            continue
        raise ValueError(f"Oracle accepted the negative control: {name}")
    return list(faults)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("erosion_directory", type=Path)
    parser.add_argument("workflow", type=Path)
    parser.add_argument("obj", type=Path)
    parser.add_argument("--browser-obj", type=Path)
    args = parser.parse_args()
    header = json.loads((args.erosion_directory / "eroded.json").read_text())
    binary = (args.erosion_directory / "eroded.bin").read_bytes()
    heights = read_patch(args.workflow, header, binary)
    raw_obj = args.obj.read_bytes()
    mesh = read_obj(raw_obj.decode())
    report = verify(mesh, heights)
    report["sourceDigest"] = header["digest"]
    report["sourceBinarySha256"] = sha256(binary).hexdigest()
    report["objSha256"] = sha256(raw_obj).hexdigest()
    report["rejectedCorruptions"] = reject_faults(
        mesh, heights, report["bilinearHeightMetres"] - report["heightMetres"]
    )
    if args.browser_obj:
        require(args.browser_obj.read_bytes() == raw_obj, "CLI and browser OBJ bytes differ")
        report["browserComparison"] = "byte-identical"
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
