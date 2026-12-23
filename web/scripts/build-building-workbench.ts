import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const web = resolve(import.meta.dir, "..");
const output = resolve(process.argv[2] ?? "out/building-workbench.html");
async function bundle(entry: string) {
  const result = await Bun.build({
    entrypoints: [resolve(web, entry)],
    target: "browser",
    format: "iife",
    minify: true,
    metafile: true,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
  });
  if (!result.success) throw new AggregateError(result.logs, "Workbench bundle failed.");
  return result;
}
/** The style sheet of the site, compiled the way Next does it. */
async function styles() {
  const from = resolve(web, "app/building-workbench.css");
  const source = '@import "./globals.css"; @import "./stages.css";';
  const { css } = await postcss([tailwind({ base: web, optimize: true })]).process(source, {
    from,
  });
  // The file has to work without a network and without files next to it.
  const external = /url\((?!["']?(?:data:|#))[^)]*\)/.exec(css);
  if (external) throw Error(`The style sheet needs ${external[0]}.`);
  return css;
}
const [app, worker, style] = await Promise.all([
  bundle("standalone/building.tsx"),
  bundle("workers/building-solver.ts"),
  styles(),
]);
if (app.outputs.length !== 1 || worker.outputs.length !== 1)
  throw Error("Unexpected browser bundle outputs.");
const [script, solver] = [app.outputs[0]!, worker.outputs[0]!];
// The license of every package that ended up in the file, wherever the package manager put it.
const packages = new Set(
  Object.keys(app.metafile!.inputs).flatMap(
    (path) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path) ?? [],
  ),
);
const licenses = await Promise.all(
  [...packages].sort().map(async (path) => {
    const directory = resolve(path);
    const [file] = await Array.fromAsync(new Bun.Glob("LICEN[CS]E*").scan(directory));
    const { name, license } = await Bun.file(resolve(directory, "package.json")).json();
    return `${name}\n${file ? await Bun.file(resolve(directory, file)).text() : license}`;
  }),
);
const inline = (code: string) => code.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Building workbench, Layout Lab</title><style>${style.replace(/<\/style/gi, "<\\/style")}</style></head>
<body><div id="root"></div><script type="text/plain" id="building-solver">${inline(await solver.text())}</script>
<script type="module">${inline(await script.text())}</script>
<script type="text/plain" id="third-party-licenses">${licenses.join("\n\n")}</script></body></html>\n`;
await mkdir(dirname(output), { recursive: true });
await Bun.write(output, html);
console.log(output);
