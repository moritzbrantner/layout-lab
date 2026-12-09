"use client";
import type { ProceduralValue } from "../lib/procedural-nodes";
import type { MeshGeometry } from "../lib/mesh-geometry";
import { FloorDrawing, WallDrawing } from "./BuildingDrawings";
import { BuildingViewport } from "./BuildingViewport";

export function GeometryPreview({ model, title }: { model: MeshGeometry; title: string }) {
  const dimensions = model.bounds.max.map(
    (max, i) => (max - model.bounds.min[i]) * model.metresPerUnit,
  );
  return (
    <>
      <BuildingViewport title={title} model={model} showRoofInitially />
      <div className="pg-dimensions" aria-label="Model dimensions">
        {["Width", "Height", "Depth"].map((axis, i) => (
          <div key={axis}>
            <span>{axis}</span>
            <b>{dimensions[i].toFixed(2)} m</b>
          </div>
        ))}
      </div>
    </>
  );
}

export function IntermediateValue({ values }: { values: Readonly<Record<string, ProceduralValue>> }) {
  const v = values.facade ?? values.layout ?? Object.values(values)[0];
  if (!v) return null;
  if (v.type === "number") return <output className="pg-scalar">{v.value}</output>;
  if (v.type === "terrain") {
    const patch = v.value;
    const min = Math.min(...patch.heightsMm),
      max = Math.max(...patch.heightsMm);
    return (
      <figure className="pg-heightfield">
        <svg
          viewBox={`0 0 ${patch.columns} ${patch.rows}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label="Elevation at each measured vertex, north at top"
        >
          {patch.heightsMm.map((value, i) => (
            <rect
              key={i}
              x={i % patch.columns}
              y={Math.floor(i / patch.columns)}
              width={1}
              height={1}
              fill={`hsl(105 22% ${24 + (54 * (value - min)) / (max - min || 1)}%)`}
            />
          ))}
        </svg>
        <figcaption>
          {patch.columns} × {patch.rows} vertices · {patch.source.lattice.step / 100} m spacing
          <br />
          {(min / 1000).toFixed(3)}–{(max / 1000).toFixed(3)} m elevation
          <br />
          Source cell ({patch.column}, {patch.row}) · <code>{patch.source.digest}</code>
        </figcaption>
      </figure>
    );
  }
  if (v.type === "room")
    return (
      <p>
        Room footprint {v.value.width * 2} × {v.value.depth * 2} m. Target cell ({v.value.target.x},{" "}
        {v.value.target.y}).
      </p>
    );
  if (v.type === "facade") return <WallDrawing facade={v.value.facade} openings={v.value.openings} />;
  if (v.type === "layout")
    return <FloorDrawing p={v.value.program} rooms={v.value.rooms} doors={v.value.doors} />;
  if (v.type === "program")
    return (
      <table className="pg-witness">
        <caption>Room requirements · 2 m grid</caption>
        <thead>
          <tr>
            <th>Room</th>
            <th>Width</th>
            <th>Depth</th>
          </tr>
        </thead>
        <tbody>
          {v.value.rooms.map((r, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{2 * r.width} m</td>
              <td>{2 * r.depth} m</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <details>
      <summary>Inspect value</summary>
      <pre>{JSON.stringify(v.value, null, 2)}</pre>
    </details>
  );
}
