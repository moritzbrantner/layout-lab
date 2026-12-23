import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const web = resolve(import.meta.dir, "..");
const output = resolve(process.argv[2] ?? "out/building-workbench.html");
async function bundle(entry: string) {
  const result = await Bun.build({
    entrypoints: [resolve(web, entry)],
    target: "browser",
    format: "iife",
    minify: true,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
  });
  if (!result.success) throw new AggregateError(result.logs, "Workbench bundle failed.");
  return result.outputs;
}
const [app, worker] = await Promise.all([
  bundle("standalone/building.tsx"),
  bundle("workers/building-solver.ts"),
]);
const script = app.find((asset) => asset.path.endsWith(".js"));
const style = app.find((asset) => asset.path.endsWith(".css"));
if (!script || !style || app.length !== 2 || worker.length !== 1)
  throw Error("Unexpected browser bundle outputs.");
// The package manager may install the scheduler beside React DOM rather than at the workspace root.
const reactDom = dirname(Bun.resolveSync("react-dom", web));
const scheduler = dirname(Bun.resolveSync("scheduler", reactDom));
const licenses = await Promise.all(
  ["react", "react-dom", "scheduler", "three"].map(async (name) => {
    const dir = name === "scheduler" ? scheduler : resolve(web, "node_modules", name);
    return name + "\n" + (await Bun.file(resolve(dir, "LICENSE")).text());
  }),
);
const inline = (code: string) => code.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Building workbench · Layout Lab</title><style>${await style.text()}</style></head>
<body><div id="root"></div><script type="text/plain" id="building-solver">${inline(await worker[0].text())}</script>
<script type="module">${inline(await script.text())}</script>
<script type="text/plain" id="third-party-licenses">${licenses.join("\n\n")}</script></body></html>\n`;
await mkdir(dirname(output), { recursive: true });
await Bun.write(output, html);
console.log(output);
