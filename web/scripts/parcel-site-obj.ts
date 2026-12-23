import type { BuildingVertex } from "../lib/building-model";
import type { SiteMesh } from "../lib/parcel-site";

export type SiteObject = SiteMesh & { name: string };

export function objWriter() {
  const lines = ["# Worldgen parcels and Layout Lab building shells, metres, Y up"];
  let offset = 1;
  return {
    add(name: string, vertices: readonly BuildingVertex[], faces: readonly (readonly number[])[]) {
      lines.push(`o ${name}`);
      for (const vertex of vertices) {
        lines.push(`v ${vertex.join(" ")}`);
      }
      for (const face of faces) {
        lines.push(`f ${face.map((i) => offset + i).join(" ")}`);
      }
      offset += vertices.length;
    },
    text: () => lines.join("\n") + "\n",
  };
}

/** The parcel exporter writes each named object with its own vertices. Retain
 * that topology while making its indices independent of adjacent objects. */
export function parseSiteObj(text: string) {
  const objects = new Map<string, SiteObject>();
  let object: SiteObject | undefined;
  let offset = 1;
  for (const line of text.split(/\r?\n/)) {
    const [record, ...fields] = line.trim().split(/\s+/);
    if (!record || record.startsWith("#")) {
      continue;
    }
    if (record === "o" && fields.length === 1 && !objects.has(fields[0])) {
      offset += object?.vertices.length ?? 0;
      object = { name: fields[0], vertices: [], faces: [] };
      objects.set(object.name, object);
      continue;
    }
    if (object && record === "v" && fields.length === 3) {
      const [x, y, z] = fields.map(Number);
      if ([x, y, z].every(Number.isFinite)) {
        object.vertices.push([x, y, z]);
        continue;
      }
    }
    if (object && record === "f" && fields.length >= 3) {
      const face = fields.map((field) => Number(field) - offset);
      const vertexCount = object.vertices.length;
      if (face.every((i) => Number.isSafeInteger(i) && i >= 0 && i < vertexCount)) {
        object.faces.push(face);
        continue;
      }
    }
    throw new Error(`Invalid exported site OBJ record: ${line}`);
  }
  return objects;
}

export function replaceSiteObjects(
  objects: ReadonlyMap<string, SiteObject>,
  prefix: string,
  addReplacement: (output: ReturnType<typeof objWriter>) => void,
) {
  const output = objWriter();
  let replaced = false;
  for (const [name, mesh] of objects) {
    if (name.startsWith(prefix)) {
      if (!replaced) {
        addReplacement(output);
        replaced = true;
      }
    } else {
      output.add(name, mesh.vertices, mesh.faces);
    }
  }
  if (!replaced) {
    throw new Error(`No site OBJ objects match ${prefix}`);
  }
  return output.text();
}
