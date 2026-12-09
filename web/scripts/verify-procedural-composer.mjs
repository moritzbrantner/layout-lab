// Run with the Playwright installation used by the browser conformance suite.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const input = resolve(process.argv[2] ?? "out/building-workbench.html");
const results = process.argv[3]
  ? resolve(process.argv[3])
  : await mkdtemp(join(tmpdir(), "procedural-composer-"));
await mkdir(results, { recursive: true });

const url = pathToFileURL(input).href;
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const errors = [];
const network = [];

function observe(page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) {
      network.push(request.url());
    }
  });
}

async function download(page, label, name) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label, exact: true }).click();
  const file = await pending;
  const path = join(results, name);
  await file.saveAs(path);
  return path;
}

async function drag(page, source, target) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  assert.ok(from && to, "Both drag endpoints are visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 14 });
  await page.mouse.up();
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    offline: true,
    acceptDownloads: true,
  });
  observe(page);
  page.setDefaultTimeout(10_000);
  await page.goto(url);

  const graph = page.getByRole("region", { name: "Procedural graph editor" });
  const inspector = graph.getByRole("region", { name: "Node inspector" });
  const preview = page.getByRole("complementary", { name: "Execution and output" });
  const graphButton = (name) => graph.getByRole("button", { name, exact: true });
  const edges = graph.locator('[data-slot="workflow-builder-edge"]');
  const fit = () => graphButton("Fit view").click();
  const addNode = async (query) => {
    await graphButton("Add node").click();
    const search = graph.getByRole("searchbox", { name: "Search nodes" });
    await search.fill(query);
    await search.press("Enter");
    await fit();
  };
  const waitForModel = async () => {
    await preview
      .getByRole("status")
      .filter({ hasText: /^Complete$/ })
      .waitFor();
    await preview.getByLabel("Model dimensions").waitFor();
  };

  const recipe = page.getByLabel("Recipe");
  await recipe.selectOption({ label: "Workshop" });
  await graphButton("Pitched Roof").waitFor();
  await waitForModel();
  await page.screenshot({ path: join(results, "workshop-composer.png"), fullPage: true });

  await graphButton("Pitched Roof").click();
  const pitch = inspector.getByRole("textbox", { name: "Pitch (degrees)", exact: true });
  await pitch.fill("27.5");
  await pitch.press("Enter");
  assert.equal(await pitch.inputValue(), "27.5");
  await pitch.fill("");
  await pitch.press("Enter");
  await inspector.getByText("Enter a number from 0 to 60.").waitFor();
  await pitch.press("Escape");
  assert.equal(await pitch.inputValue(), "27.5");

  await addNode("Math");
  await addNode("Number");
  await addNode("Repeat");
  await addNode("Box");
  await addNode("Room specification");

  const roofPitch = graphButton("Connect to Pitched Roof Pitch (degrees)");
  const initialEdges = await edges.count();
  await drag(page, graphButton("Start Number Value"), roofPitch);
  assert.equal(
    await edges.count(),
    initialEdges + 1,
    "Dragging between matching ports adds a wire",
  );
  await drag(page, graphButton("Start Math Value"), roofPitch);
  assert.equal(
    await edges.count(),
    initialEdges + 1,
    "An occupied input keeps one wire after replacement",
  );

  await graphButton("Pitched Roof").click();
  const pitchSource = inspector.getByLabel("Pitch (degrees) input source");
  const selectedSource = pitchSource.locator("option:checked");
  assert.equal(await selectedSource.innerText(), "Math · Value");
  await drag(page, graphButton("Start Box Geometry"), roofPitch);
  await graph
    .getByText("These ports have different types. Connect ports with matching types.")
    .waitFor();
  await graphButton("Pitched Roof").click();
  assert.equal(
    await selectedSource.innerText(),
    "Math · Value",
    "An incompatible wire cannot displace the current source",
  );
  await pitchSource.selectOption({ label: "Number · Value" });
  assert.equal(await selectedSource.innerText(), "Number · Value");
  await pitchSource.selectOption("");
  assert.equal(await edges.count(), initialEdges, "The inspector can disconnect an input");
  await drag(
    page,
    graphButton("Start Box Geometry"),
    graphButton("Connect to Repeat Geometry Geometry"),
  );
  assert.equal(
    await edges.count(),
    initialEdges + 1,
    "A geometry wire completes the separate branch",
  );

  // Use the header background to start the drag, keeping the title and collapse controls separate.
  const roofNode = graph.locator('[data-node-id="roof"]');
  const roofHeader = await roofNode.locator('[data-slot="workflow-node-header"]').boundingBox();
  assert.ok(roofHeader);
  const leftBefore = await roofNode.evaluate((node) => node.style.left);
  const dragStart = {
    x: roofHeader.x + roofHeader.width / 2,
    y: roofHeader.y + roofHeader.height - 5,
  };
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 24, dragStart.y + 22, { steps: 10 });
  await page.mouse.up();
  assert.notEqual(await roofNode.evaluate((node) => node.style.left), leftBefore);

  await graphButton("Number").click();
  await graphButton("Delete selected").click();
  assert.equal(await graphButton("Number").count(), 0);
  await fit();

  await graphButton("Box").click();
  const nodeName = inspector.getByRole("textbox", { name: "Node name" });
  await nodeName.fill("Discarded name");
  await nodeName.press("Escape");
  assert.equal(await nodeName.inputValue(), "Box");
  await nodeName.fill("Blank stock");
  await nodeName.blur();
  await graphButton("Blank stock").waitFor();
  await nodeName.fill("  Cutting stock  ");
  await nodeName.press("Enter");
  await graphButton("Cutting stock").waitFor();

  await waitForModel();
  const glb = await readFile(await download(page, "Export GLB", "workshop.glb"));
  const obj = await readFile(await download(page, "Export OBJ", "workshop.obj"), "utf8");
  assert.equal(glb.subarray(0, 4).toString("ascii"), "glTF");
  assert.match(obj, /^v /m);
  assert.match(obj, /^f /m);

  await graph.getByRole("button",{name:"Fit view"}).click();
  const viewportStyle = () => graph.locator('[data-slot="workflow-builder-viewport"]').evaluate(node=>node.style.transform);
  const savedViewport = await viewportStyle();
  const fullGraph = await download(page, "Save graph", "workshop.workflow.json");
  await graphButton("Geometry Output").click();
  const branch = await download(page, "Save selected branch", "output-branch.workflow.json");
  await recipe.selectOption({ label: "Empty graph" });
  await graph.getByText("Select a node to edit its parameters and inputs.").waitFor();
  await page.getByLabel("Insert graph", { exact: true }).setInputFiles(branch);
  await page.getByText("Inserted output-branch.workflow.json", { exact: true }).waitFor();
  await graphButton("Geometry Output").waitFor();
  await waitForModel();
  assert.equal(
    await graphButton("Cutting stock").count(),
    0,
    "The selected branch excludes unrelated nodes",
  );

  await page.getByLabel("Open graph", { exact: true }).setInputFiles(fullGraph);
  await page.getByText("Opened workshop.workflow.json", { exact: true }).waitFor();
  assert.equal(await viewportStyle(),savedViewport,"Reopening the graph restores the saved canvas view");
  await graphButton("Cutting stock").waitFor();
  await waitForModel();

  await recipe.selectOption({ label: "Timber arcade" });
  await graphButton("Repeat frames").waitFor();
  await waitForModel();
  await page.screenshot({ path: join(results, "timber-composer.png"), fullPage: true });

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 850 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    offline: true,
  });
  const mobilePage = await mobile.newPage();
  mobilePage.setDefaultTimeout(10_000);
  observe(mobilePage);
  await mobilePage.goto(url);
  await mobilePage.getByLabel("Recipe").selectOption({ label: "Workshop" });
  await mobilePage.getByLabel("Model dimensions").waitFor();
  const surface = mobilePage.locator('[data-slot="workflow-builder-surface"]');
  const viewport = mobilePage.locator('[data-slot="workflow-builder-viewport"]');
  const box = await surface.boundingBox();
  assert.ok(box);
  assert.equal(
    await mobilePage.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  const initialTransform = await viewport.evaluate((node) => node.style.transform);
  await mobilePage
    .getByRole("region", { name: "Procedural graph editor" })
    .getByRole("button", { name: "Fit view" })
    .tap();
  await mobilePage.waitForFunction(
    (previous) =>
      document.querySelector('[data-slot="workflow-builder-viewport"]')?.style.transform !==
      previous,
    initialTransform,
  );
  const transformBefore = await viewport.evaluate((node) => node.style.transform);
  const touch = await mobile.newCDPSession(mobilePage);
  const start = { x: box.x + box.width - 10, y: box.y + box.height - 10 };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: start.x - 80, y: start.y - 30 }],
  });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const panned = await viewport.evaluate((node) => node.style.transform);
  assert.notEqual(panned, transformBefore, "Dragging with touch pans the canvas");
  await mobilePage.screenshot({ path: join(results, "mobile-composer.png"), fullPage: true });

  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  console.log(
    `Offline composer interactions, branches, exports, and touch passed. Results saved to ${results}`,
  );
} finally {
  await browser.close();
}
