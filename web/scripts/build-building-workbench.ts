import {mkdir} from "node:fs/promises";
import {dirname, resolve} from "node:path";

const web = resolve(import.meta.dir, "..");
const output = resolve(process.argv[2] ?? "out/building-workbench.html");
const bundle = await Bun.build({
  entrypoints: [resolve(web, "standalone/building.tsx")],
  target: "browser",
  format: "iife",
  minify: true,
  define: {"process.env.NODE_ENV": JSON.stringify("production")},
});
if (!bundle.success) throw new AggregateError(bundle.logs, "Workbench bundle failed.");
const script = bundle.outputs.find(asset => asset.path.endsWith(".js"));
const style = bundle.outputs.find(asset => asset.path.endsWith(".css"));
if (!script || !style || bundle.outputs.length !== 2) throw Error("Expected one browser script and one stylesheet.");
const licenses = await Promise.all(["react","react-dom","scheduler","three"].map(async name =>
  name + "\n" + await Bun.file(name === "scheduler" ? resolve(dirname(Bun.resolveSync("scheduler", dirname(Bun.resolveSync("react-dom", web)))), "LICENSE") : resolve(web, "node_modules", name, "LICENSE")).text()));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Building workbench · Layout Lab</title><style>${await style.text()}</style></head>
<body><div id="root"></div><script>${(await script.text()).replace(/<\/script/gi,"<\\/script")}</script>
<script type="text/plain" id="third-party-licenses">${licenses.join("\n\n")}</script></body></html>\n`;
await mkdir(dirname(output), {recursive: true});
await Bun.write(output, html);
console.log(output);
