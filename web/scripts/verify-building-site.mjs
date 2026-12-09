// Run with the Playwright installation used by the browser conformance suite.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const [htmlPath, manifestDir, buildingId, screenshotPath] = process.argv.slice(2);
if (!htmlPath || !manifestDir || !buildingId) {
  throw new Error("Usage: node scripts/verify-building-site.mjs SITE_HTML SITE_DIR AUTHORED_BUILDING_ID [SCREENSHOT_PNG]");
}
const site = JSON.parse(await readFile(resolve(manifestDir, "site.json"), "utf8"));
const building = site.buildings.find(item => item.building === buildingId);
assert.ok(building?.designFile, "Select a building with an authored design");

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 960 }, offline: true, acceptDownloads: true });
  const errors = [], network = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/^https?:/.test(request.url())) {
      network.push(request.url());
    }
  });
  const canvas = page.locator("#view canvas");
  await page.goto(pathToFileURL(resolve(htmlPath)).href);
  await canvas.waitFor();
  const select = page.getByLabel("Building", { exact: true });
  assert.deepEqual(await select.locator("option").allTextContents(), ["Site overview", ...site.buildings.map(item => item.building)]);
  assert.equal(await select.inputValue(), "");
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath });
  }

  const programLink = page.getByRole("link", { name: "Download room program JSON" });
  const designLink = page.getByRole("link", { name: "Download design JSON" });
  const workbenchLink = page.getByRole("link", { name: "Open in workbench" });
  const download = async (control) => {
    const event = page.waitForEvent("download");
    await control.click();
    return readFile(await (await event).path(), "utf8");
  };
  const expectedFile = name => readFile(resolve(manifestDir, name), "utf8");
  const legacy = site.buildings.find(item => !item.designFile);
  if (legacy) {
    await select.selectOption(legacy.building);
    assert.ok(await programLink.isVisible());
    assert.equal(await designLink.isVisible(), false);
    assert.equal(await workbenchLink.isVisible(), false);
    assert.equal(await download(programLink), await expectedFile(legacy.projectFile));
  }

  await select.selectOption(buildingId);
  assert.equal(await page.getByRole("heading", { name: buildingId, exact: true }).textContent(), buildingId);
  assert.ok(await page.getByText(`${building.roof.pitchDegrees}° pitch`, { exact: true }).isVisible());
  if (building.access.kind === "stairs") {
    assert.ok(await page.getByText(`${building.access.risers} risers ×`, { exact: false }).isVisible());
  }
  await page.getByRole("button", { name: "Fit building" }).click();
  const roof = page.getByLabel("Show roof");
  const roofOn = await canvas.screenshot();
  await roof.uncheck();
  assert.equal(await roof.isChecked(), false);
  assert.notDeepEqual(await canvas.screenshot(), roofOn);
  assert.equal(await download(designLink), await expectedFile(building.designFile));
  assert.equal(await download(programLink), await expectedFile(building.projectFile));

  await workbenchLink.click();
  const assembly = page.locator(".model-bar h2");
  const original = JSON.parse(await expectedFile(building.designFile));
  assert.equal(await assembly.textContent(), original.design.custom.name);
  assert.equal(await page.getByRole("slider").inputValue(), String(building.roof.pitchDegrees));
  assert.equal(await download(page.getByRole("button", { name: "Export OBJ" })), await expectedFile(building.modelFile));
  // An older v1 file acquires its original 0.50 m doorway explicitly when re-saved.
  const reopened = JSON.parse(await download(page.getByRole("button", { name: "Save design" })));
  assert.deepEqual(reopened, {...original, design:{doorWidth:2,...original.design}});

  await page.getByRole("slider").press("ArrowRight");
  const edited = await download(page.getByRole("button", { name: "Export OBJ" }));
  assert.notEqual(edited, await expectedFile(building.modelFile));
  await page.getByRole("button", {name: "Compose this design"}).click();
  await page.waitForFunction(()=>document.querySelector(".pg-run-state")?.textContent === "Complete");
  assert.equal(await download(page.getByRole("button", {name: "Export OBJ", exact: true})), edited);
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  console.log(`Offline selection, roof controls, JSON downloads, exact authored OBJ and design replay, and local editing passed for ${buildingId}.`);
} finally {
  await browser.close();
}
