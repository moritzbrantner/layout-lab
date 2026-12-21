# /// script
# requires-python = ">=3.11"
# dependencies = ["trimesh==5.2.3", "numpy>=2,<3", "scipy>=1.14,<2"]
# ///
"""Load the two workbench downloads independently with Trimesh and compare them in metres."""
import argparse
from pathlib import Path

import numpy as np
import trimesh


def verify(glb_path: Path, obj_path: Path) -> None:
    glb = trimesh.load_scene(glb_path)
    obj = trimesh.load_scene(obj_path, split_objects=True, group_material=False)
    def placed_meshes(scene):
        result = {}
        for node in scene.graph.nodes_geometry:
            transform, geometry = scene.graph[node]
            mesh = scene.geometry[geometry].copy()
            mesh.apply_transform(transform)
            result[node] = mesh
        return result

    left_layers, right_layers = placed_meshes(glb), placed_meshes(obj)
    if not left_layers or left_layers.keys() != right_layers.keys():
        raise ValueError(f"Geometry layers differ: {list(left_layers)} / {list(right_layers)}")
    np.testing.assert_allclose(glb.bounds, obj.bounds, atol=1e-5)
    triangles = 0
    for name, left in left_layers.items():
        right = right_layers[name]
        if len(left.faces) != len(right.faces):
            raise ValueError(f"Triangle count differs on {name}")
        np.testing.assert_allclose(left.bounds, right.bounds, atol=1e-5)
        np.testing.assert_allclose(left.area, right.area, rtol=1e-6)
        triangles += len(left.faces)
    print(f"{len(glb.geometry)} matching layers, {triangles} triangles; metre bounds {glb.bounds.tolist()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glb", type=Path)
    parser.add_argument("obj", type=Path)
    args = parser.parse_args()
    verify(args.glb, args.obj)
