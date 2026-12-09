import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial} from "three";
import type {GeometryMaterial, GeometryMesh, MeshGeometry} from "./mesh-geometry";

const palette: Record<GeometryMaterial, string> = {
  floor: "#b78b61", "exterior-wall": "#d2c4ad", "interior-wall": "#ede3ca",
  post: "#825b41", sill: "#b88c69", lintel: "#96694d", roof: "#688581", terrain: "#829369",
};

export function buildingMesh(layer: GeometryMesh, metresPerUnit: number) {
  const geometry = new BufferGeometry();
  const positions = layer.vertices.flatMap(v => v.map(n => n * metresPerUnit));
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const indices = layer.quads.flatMap(([a,b,c,d]) => [a,b,c,a,c,d]);
  if (layer.triangles) for (const [a,b,c] of layer.triangles) indices.push(a,b,c);
  geometry.setIndex(indices);
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  flat.name = layer.id;
  const material = new MeshStandardMaterial({color: palette[layer.material], roughness: .88});
  material.name = layer.material;
  const mesh = new Mesh(flat, material);
  mesh.name = layer.id;
  return mesh;
}

export function buildingGroup(model: MeshGeometry) {
  const group = new Group();
  for (const layer of model.meshes) group.add(buildingMesh(layer, model.metresPerUnit));
  return group;
}

export async function buildingGlb(model: MeshGeometry) {
  const {GLTFExporter} = await import("three/addons/exporters/GLTFExporter.js");
  const group = buildingGroup(model);
  try {
    const result = await new GLTFExporter().parseAsync(group,{binary:true});
    if (!(result instanceof ArrayBuffer)) throw Error("The exporter did not return a binary glTF.");
    return new Blob([result],{type:"model/gltf-binary"});
  } finally {
    for (const mesh of group.children) if (mesh instanceof Mesh) {
      mesh.geometry.dispose(); mesh.material.dispose();
    }
  }
}
