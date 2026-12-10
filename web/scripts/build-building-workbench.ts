import { mkdir, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const web = resolve(import.meta.dir, "..");
const output = resolve(process.argv[2] ?? "out/building-workbench.html");
async function bundle(entry: string) {
  const result = await Bun.build({
    entrypoints: [resolve(web, entry)],
    target: "browser",
    format: "iife",
    minify: true,
    metafile: true,
    // Bundled CommonJS libraries see a virtual browser location in both the page and its workers.
    // Bun otherwise embeds their absolute install paths in the distributed HTML.
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __dirname: JSON.stringify("/workbench"),
      __filename: JSON.stringify("/workbench/index.js"),
    },
  });
  if (!result.success) throw new AggregateError(result.logs, "Workbench bundle failed.");
  return result;
}
const bundles = await Promise.all([
  bundle("standalone/building.tsx"),
  bundle("workers/building-solver.ts"),
  bundle("workers/procedural-graph.ts"),
]);
const [app, worker, graphWorker] = bundles.map((bundle) => bundle.outputs);
const script = app.find((asset) => asset.path.endsWith(".js"));
const style = app.find((asset) => asset.path.endsWith(".css"));
if (!script || !style || app.length !== 2 || worker.length !== 1 || graphWorker.length !== 1)
  throw Error("Unexpected browser bundle outputs.");
// Record notices for the packages that actually contributed code to an inline bundle.
const packageDirs = new Set<string>();
for (const bundle of bundles) {
  for (const input of Object.keys(bundle.metafile!.inputs)) {
    const path = resolve(web, input);
    const match = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path);
    if (match) packageDirs.add(match[1]);
  }
}
const licenses = await Promise.all(
  [...packageDirs].sort().map(async (dir) => {
    const { name, version } = await Bun.file(resolve(dir, "package.json")).json();
    const files = (await readdir(dir))
      .filter((f) => /^(?:license|copying|notice)(?:$|[.-])|^thirdpartynotice/i.test(f))
      .sort();
    const contents = await Promise.all(
      files.map(async (file) => file + "\n" + (await Bun.file(resolve(dir, file)).text())),
    );
    return [name + " " + version, ...contents].join("\n");
  }),
);
const inline = (code: string) => code.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Procedural composer · Layout Lab</title><style>${await style.text()}</style></head>
<body><div id="root"></div><script type="text/plain" id="building-solver">${inline(await worker[0].text())}</script>
<script type="text/plain" id="graph-worker">${inline(await graphWorker[0].text())}</script>
<script type="module">${inline(await script.text())}</script>
<script type="text/plain" id="third-party-licenses">${inline(licenses.join("\n\n"))}</script></body></html>\n`;
await mkdir(dirname(output), { recursive: true });
await Bun.write(output, html);
console.log(output);
