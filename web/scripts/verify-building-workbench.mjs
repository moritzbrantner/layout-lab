// Run with the Playwright installation used by the browser conformance suite.
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright";

const input = path.resolve(process.argv[2] ?? "out/building-workbench.html");
const dir = process.argv[3]
  ? path.resolve(process.argv[3])
  : await fs.mkdtemp(path.join(tmpdir(), "building-workbench-"));
await fs.mkdir(dir, {recursive: true});
(async () => {
  const browser = await chromium.launch({args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]});
  try {
    const context = await browser.newContext({
      viewport: {width: 1250, height: 950},
      offline: true,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [];
    const network = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on("request", (req) => {
      if (/^https?:/.test(req.url())) network.push(req.url());
    });
    const url = pathToFileURL(input).href;
    page.setDefaultTimeout(10000);
    await page.goto(url+"#solver");
    const stage = page.locator(".model-stage canvas, .model-stage svg");
    await stage.waitFor({timeout: 8000});
    console.log("surface", await stage.evaluate((e) => e.tagName));
    const heading = page.locator(".model-bar h2");
    assert.equal(await heading.innerText(), "Greyhaven workshop");
    assert.match(await page.locator(".building-exports").innerText(), /4 rooms · 4 doors · 56 m²/);
    const capture = async (name) =>
      page.locator(".building-model-panel").screenshot({path: dir + "/" + name + ".png"});
    const width = page.getByLabel("Clear doorway width");
    assert.equal(await width.inputValue(), "4");
    await width.selectOption("2");
    await stage.waitFor();
    assert.equal(await width.inputValue(), "2");
    await width.selectOption("4");
    await stage.waitFor();
    await capture("workshop-cutaway");
    const roof = page.getByLabel("Show roof");
    await roof.check();
    await capture("workshop-roof");
    await page.getByLabel("Inspect model layer").selectOption("floor");
    const surfaceBefore = await stage.elementHandle();
    await page.getByLabel("Rotate right").click();
    const pitch = page.getByRole("slider");
    await pitch.focus();
    await pitch.press("ArrowRight");
    assert.equal(await pitch.inputValue(), "33");
    assert.equal(await page.getByLabel("Inspect model layer").inputValue(), "floor");
    assert.ok(await surfaceBefore.evaluate((el) => el.isConnected));
    await pitch.press("ArrowLeft");
    await page.getByLabel("Inspect model layer").selectOption("");
    await page.getByRole("button", {name: "Fit view"}).click();
    await page.getByLabel("Rotate right").click();
    await page.getByText("Fit view", {exact: true}).click();
    await stage.click({
      position: await stage.evaluate((e) => ({x: e.clientWidth / 2, y: e.clientHeight / 2})),
    });
    assert.match(await page.locator(".model-inspection").innerText(), /×/);
    const file = async (label, name) => {
      const promise = page.waitForEvent("download", {timeout: 8000});
      await page.getByRole("button", {name: label, exact: true}).click();
      const dl = await promise;
      await dl.saveAs(path.join(dir, name));
      return name;
    };
    await file("Save design", "greyhaven-workshop.design.json");
    await file("Export GLB", "greyhaven-workshop.glb");
    await file("Export OBJ", "greyhaven-workshop.obj");
    await page.getByText("Edit room program", {exact: true}).click();
    await page.getByLabel("Project name", {exact: true}).fill("Millwright shop");
    assert.equal(await heading.innerText(), "Greyhaven workshop");
    await page
      .getByLabel("Import program JSON")
      .setInputFiles({name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}")});
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByLabel("Project name", {exact: true}).inputValue(), "Millwright shop");
    await page.getByRole("button", {name: "Apply room program"}).click();
    await page.waitForFunction(
      () => document.querySelector(".model-bar h2")?.textContent === "Millwright shop",
    );
    await page.getByLabel("Open building design").setInputFiles(dir + "/greyhaven-workshop.design.json");
    await page.getByText("Design opened.", {exact: true}).waitFor();
    await page.waitForFunction(
      () => document.querySelector(".model-bar h2")?.textContent === "Greyhaven workshop",
    );
    await page.getByLabel("Room program", {exact: true}).selectOption("courtyard");
    await page.waitForFunction(
      () => document.querySelector(".model-bar h2")?.textContent === "Courtyard house",
    );
    // A replacement plan mounts its own viewport. Set each view explicitly before recording it.
    await roof.check();
    await capture("courtyard-roof");
    const roofPixels = await stage.screenshot();
    await roof.uncheck();
    await capture("courtyard-cutaway");
    assert.notDeepEqual(await stage.screenshot(), roofPixels, "Hiding the courtyard roof exposes the interior");
    const slider = page.getByRole("slider");
    await slider.focus();
    await slider.press("ArrowRight");
    assert.equal(await slider.inputValue(), "33");
    await page.getByRole("button", {name: "Compare algorithms on these inputs"}).click();
    await page.getByText("Guillotine floor plan", {exact: true}).waitFor();
    await page.goto(url + "?seed=1&width=4&bay=7&window=2");
    await page.getByText("Building assembly unavailable", {exact: true}).waitFor();
    assert.equal(await width.inputValue(), "2");
    await page.getByRole("button", {name: "Try alternate floor plans"}).click();
    await stage.waitFor();
    assert.match(await page.locator(".building-views").innerText(), /Feasible after repair/);
    const replay = await page.getByText("Replay these settings", {exact: true}).getAttribute("href");
    await page.goto(url + replay);
    await stage.waitFor();
    assert.match(await page.locator(".building-views").innerText(), /Feasible after repair/);
    await page.setViewportSize({width: 390, height: 850});
    await page.goto(url+"#solver");
    await stage.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(network, []);
    assert.deepEqual(errors, []);
    console.log(
      "Offline interactions, draft preservation, roof, file replay, exports, repair, algorithm comparison and mobile layout passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
