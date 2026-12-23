import { basename, dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDesignFile, replayQuery } from "../lib/building-design";
import type { BuildingDetails } from "./site-view/building-details";
import { verifyRegistration } from "./site-view/registration";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { workbench: { type: "string" } },
});
const [siteDir, scatterPath, outputPath, guidePath, guidesDigest] = positionals;
if (
  !siteDir ||
  !scatterPath ||
  !outputPath ||
  !guidePath ||
  !guidesDigest ||
  positionals.length !== 5
) {
  throw new Error(
    "Usage: bun run scripts/view-building-site.ts SITE_DIR SCATTER_JSON OUTPUT_HTML GUIDE_JSON GUIDES_DIGEST [--workbench ADJACENT_HTML]",
  );
}
const workbench = values.workbench ? resolve(values.workbench) : undefined;
if (
  workbench &&
  (dirname(workbench) !== dirname(resolve(outputPath)) ||
    workbench === resolve(outputPath) ||
    !(await Bun.file(workbench).exists()))
) {
  throw new Error("The companion workbench must be an existing file adjacent to the site HTML");
}

type ManifestBuilding = Pick<BuildingDetails, "access" | "foundation" | "roof"> & {
  building: string;
  modelFile: string;
  projectFile: string;
  designFile?: string;
};

function artifactPath(name: string) {
  if (name !== basename(name) || name === "." || name === "..") {
    throw new Error(`Expected a filename in the site directory, got ${name}`);
  }
  return resolve(siteDir, name);
}

async function buildingDetails({
  building,
  modelFile,
  projectFile,
  designFile,
  access,
  foundation,
  roof,
}: ManifestBuilding): Promise<BuildingDetails> {
  const meshPrefix = basename(modelFile, ".obj") + "_";
  const project = { name: projectFile, json: await Bun.file(artifactPath(projectFile)).text() };
  if (!designFile) {
    return { id: building, meshPrefix, project, access, foundation, roof };
  }
  const json = await Bun.file(artifactPath(designFile)).text();
  const authored = parseDesignFile(json);
  const workbenchUrl = workbench
    ? `./${encodeURIComponent(basename(workbench))}?${replayQuery(authored)}`
    : undefined;
  return {
    id: building,
    meshPrefix,
    project,
    access,
    foundation,
    roof,
    design: { name: designFile, json, workbenchUrl },
  };
}

const site = await Bun.file(resolve(siteDir, "site.json")).json();
const obj = await Bun.file(resolve(siteDir, "site.obj")).text();
const scatter = await Bun.file(scatterPath).json();
const route = await Bun.file(resolve(siteDir, site.route)).json();
const allocation = await Bun.file(resolve(siteDir, site.allocation)).json();
const guide = await Bun.file(guidePath).json();
verifyRegistration(site, route, allocation, guide, scatter, guidesDigest);
// The terrain object is first in this export; its vertices end at the first face.
const terrainVertices = obj
  .split(/^f /m)[0]
  .split("\n")
  .filter((line: string) => line.startsWith("v "))
  .map((line: string) => line.split(/\s+/).slice(1).map(Number));
if (!terrainVertices.length) throw new Error("Site OBJ contains no terrain vertices");
const xs = terrainVertices.map((v: number[]) => v[0]);
const zs = terrainVertices.map((v: number[]) => v[2]);
const bounds = {
  minX: Math.min(...xs),
  maxX: Math.max(...xs),
  minZ: Math.min(...zs),
  maxZ: Math.max(...zs),
};
const origin = site.worldOriginMetres;
const trees = scatter.placements.filter(
  (p: { layer: string; position: number[] }) =>
    ["tree", "shrub", "debris", "boulder"].includes(p.layer) &&
    p.position[0] / 100 - origin[0] >= bounds.minX &&
    p.position[0] / 100 - origin[0] <= bounds.maxX &&
    p.position[2] / 100 - origin[2] >= bounds.minZ &&
    p.position[2] / 100 - origin[2] <= bounds.maxZ,
);
const bundle = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "site-view/viewer.ts")],
  target: "browser",
  minify: true,
});
if (!bundle.success) throw new Error(bundle.logs.join("\n"));
const script = await bundle.outputs[0].text();
const buildings = await Promise.all(site.buildings.map(buildingDetails));
const data = JSON.stringify({
  obj,
  trees,
  origin,
  digest: site.terrainDigest,
  buildings,
}).replaceAll("<", "\\u003c");
const license = await Bun.file(resolve(import.meta.dir, "../node_modules/three/LICENSE")).text();
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Building site · 3D view</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;color:#243c34;background:#dce9e6}canvas{display:block}#view{position:fixed;inset:0}.panel{position:absolute;top:24px;left:24px;width:300px;padding:22px 24px;border:1px solid #ffffffa6;border-radius:16px;background:#f9fbf2e8;box-shadow:0 12px 40px #35524b24;backdrop-filter:blur(8px)}h1{font:600 26px/1.05 Georgia,serif;margin:9px 0 12px}p{margin:0 0 12px;color:#526b5d}.stats{border-top:1px solid #d5dfd0;padding-top:12px;font-weight:700;color:#354d3d}.legend{display:flex;flex-wrap:wrap;gap:8px 14px;margin:12px 0;font-size:12px}.legend span:before{content:'';display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;background:var(--c)}small{font-size:10px;color:#74867a}.hint{position:absolute;bottom:22px;right:24px;background:#f9fbf2df;border-radius:20px;padding:9px 15px;color:#536a5b;font-size:12px}.license{position:absolute;bottom:15px;left:24px;color:#526b5d;font-size:11px}.building-select{display:block;width:100%;margin:4px 0 0;padding:7px 8px;font:inherit;color:#243c34;background:#fff;border:1px solid #aebfb2;border-radius:6px}.inspector{margin-top:12px;padding-top:12px;border-top:1px solid #d5dfd0}.inspector h2{margin:0 0 8px;font-size:16px}.inspector dl{margin:0 0 10px}.inspector dt{font-weight:700}.inspector dd{margin:0 0 5px}.model-controls,.file-actions{display:flex;flex-wrap:wrap;gap:7px 12px;align-items:center;margin-bottom:8px}.file-actions a{color:#235842}.model-controls button{font:inherit;color:#243c34;border:1px solid #aebfb2;background:#fff;border-radius:6px;padding:4px 8px}.inspector p{font-size:12px;margin:6px 0 0}.panel{max-height:calc(100dvh - 76px);overflow:auto}.license pre{white-space:pre-wrap;max-width:480px;max-height:30vh;overflow:auto;background:#f9fbf2;padding:12px}@media(max-width:600px){.panel{top:10px;left:10px;right:10px;width:auto;padding:12px 15px}.panel h1{font-size:20px;margin:4px 0}.panel p{margin:0 0 5px}.legend{margin:5px 0}.panel small{display:none}.stats{padding-top:4px}.hint{bottom:10px;right:10px;font-size:10px}.license{bottom:50px;left:12px}}
</style></head><body><div id="view"></div><aside class="panel"><h1>Building site</h1><label for="building-select">Building</label><select class="building-select" id="building-select"><option value="">Site overview</option></select><section id="building-inspector" class="inspector" hidden><h2 id="building-heading"></h2><dl id="building-evidence"></dl><div class="model-controls"><button type="button" id="fit-building">Fit building</button><label><input id="show-building-roof" type="checkbox" checked> Show roof</label></div><div class="file-actions"><a id="open-workbench" hidden>Open in workbench</a><a id="download-design" hidden>Download design JSON</a><a id="download-program">Download room program JSON</a></div><p id="edit-note"></p></section><div id="site-overview"><div class="stats" id="extent"></div><div class="legend"><span style="--c:#b7bd8c">Terrain</span><span style="--c:#b59b73">Road</span><span style="--c:#8d5b48">Buildings</span><span style="--c:#43684c">Scatter symbols</span></div><small>Geometry in metres, with no vertical exaggeration. Vegetation and stones are schematic; positions come from the scatter data.<br><span id="digest"></span></small></div></aside><div class="hint">Drag to orbit · scroll to zoom · right-drag to pan</div><details class="license"><summary>Third-party license</summary><pre>${license.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</pre></details><script>const SITE_DATA=${data};</script><script type="module">${script.replaceAll("</script", "<\\/script")}</script></body></html>`;
await Bun.write(outputPath, html);
console.log(`Wrote ${outputPath}; ${trees.length} recorded scatter placements`);
