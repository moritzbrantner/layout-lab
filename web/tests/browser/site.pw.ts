import { type Page, expect, test } from "@playwright/test";
import { addresses } from "../journeys/model";

const problems = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    // Playwright's trace recorder runs a script in every frame. The copy of a page allows none.
    if (/^Blocked script execution in 'about:srcdoc'/.test(message.text())) return;
    if (message.type() === "error") found.push(message.text());
  });
});

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, page.url()).toBeLessThanOrEqual(0);
}

test.afterEach(async ({ page }) => {
  expect(problems.get(page)).toEqual([]);
  await expectNoOverflow(page);
});

test("every page opens without errors and fits the screen", async ({ page }) => {
  for (const [address, { heading }] of Object.entries(addresses)) {
    await page.goto(`.${address}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await page.waitForLoadState("networkidle");
    await expectNoOverflow(page);
  }
});

/** The value next to a term, as a number. */
async function measured(page: Page, term: string) {
  const value = page
    .getByRole("main")
    .locator("div:has(> dt)")
    .filter({ has: page.getByText(term, { exact: true }) })
    .locator("dd")
    .first();
  await expect(value).toHaveText(/^-?[\d.]+px/);
  return Number.parseFloat(await value.innerText());
}

for (const [id, pairs] of [
  ["flow-formatting", [["model gap", "browser gap"]]],
  [
    "logical-writing-modes",
    [
      ["model width", "browser width"],
      ["model left", "browser left"],
      ["model top", "browser top"],
    ],
  ],
  ["positioning-boundaries", [["model top", "browser top"]]],
] as const) {
  test(`${id}: the model and this browser measure the same`, async ({ page }) => {
    await page.goto(`editors/${id}/`);
    for (const [model, browser] of pairs)
      await expect
        .poll(async () => Math.abs((await measured(page, model)) - (await measured(page, browser))))
        .toBeLessThan(0.6);
  });
}

test("the engine and this browser agree at a narrow width", async ({ page }) => {
  await page.goto("editors/algorithm-pipeline/?algorithm-pipeline.width=410");
  const comparisons = page.locator("[data-browser-comparison-status]");
  await expect(comparisons).toHaveCount(2);
  for (const comparison of await comparisons.all())
    await expect(comparison).toHaveAttribute("data-browser-comparison-status", "match");
});

test("the overview changes a layout and connects numbers with boxes", async ({
  page,
  isMobile,
}) => {
  await page.goto("./");
  const lesson = page.getByRole("region", { name: "Try a layout rule" });
  const box = lesson.locator("[data-geometry-item=C]");
  const right = async () => (await box.boundingBox())!.x;
  const before = await right();
  await lesson.getByLabel("justify-content").selectOption("flex-start");
  await expect.poll(right).toBeLessThan(before);

  const row = lesson.getByRole("row", { name: /^Show box C/ });
  await (isMobile ? row.tap() : row.hover());
  await expect(box).toHaveAttribute("data-lit");
  await (isMobile ? box.tap() : box.hover());
  if (isMobile) await expect(row).not.toHaveAttribute("data-lit");
  else await expect(row).toHaveAttribute("data-lit");
});

test("a deleted child leaves the workbench and comes back with a reset", async ({ page }) => {
  await page.goto("workbench/");
  const child = page.getByRole("treeitem", { name: /^C, Inspector/ });
  await page.getByRole("button", { name: "Delete C, Inspector" }).click();
  await expect(child).toHaveCount(0);
  await page
    .getByRole("group", { name: "Examples" })
    .getByRole("button", { name: "Reset" })
    .click();
  await expect(child).toHaveCount(1);
});

test("a box moves into another one with buttons, and undo takes it back", async ({ page }) => {
  await page.goto("workbench/");
  const view = page.locator(".workbench-layout-plane");
  await view.getByRole("button", { name: /^C, Inspector/ }).click();
  await page.getByRole("button", { name: "Put into B" }).click();
  const nested = view.locator("[data-workbench-item=B] [data-workbench-item=C]");
  await expect(nested).toBeVisible();
  const sizes = page.getByLabel("Measured sizes");
  // A and D grow alike, so they keep one size when the view is tilted and D is farther away.
  await page.getByRole("button", { name: "3D", exact: true }).click();
  const size = (id: string) =>
    sizes
      .locator("div")
      .filter({ hasText: `${id}, grow 1` })
      .getByRole("definition")
      .innerText();
  await expect(view).toHaveCSS("transform", /matrix3d/);
  await expect.poll(async () => (await size("A")) === (await size("D"))).toBe(true);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(nested).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("the 3D grid can be drawn with WebGL and as SVG", async ({ page }) => {
  await page.goto("grid-3d/");
  const editor = page.getByRole("region", { name: "3D grid layout editor" });
  await expect(editor.locator("canvas")).toBeVisible();
  await editor.getByRole("button", { name: "SVG" }).click();
  await expect(editor.locator("canvas")).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "SVG" })).toHaveAttribute("aria-pressed", "true");
});

test("the arrow keys move the selected box, also without WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: any[]) {
      return String(args[0]).startsWith("webgl") ? null : (get as any).apply(this, args);
    } as typeof get;
  });
  await page.goto("grid-3d/");
  const editor = page.getByRole("region", { name: "3D grid layout editor" });
  await expect(editor.getByText("cannot draw with WebGL")).toBeVisible();
  // Three.js reports the missing context itself.
  problems.get(page)!.length = 0;
  const position = editor.getByRole("definition").nth(1);
  await expect(position).toHaveText("0, 0, 0");
  await editor.getByRole("group", { name: "View of the boxes" }).press("PageUp");
  await expect(position).toHaveText("0, 3.2, 0");
});

test("the building says why a floor plan is impossible", async ({ page }) => {
  await page.goto("building-layout/");
  await page.getByText("Edit room program", { exact: true }).click();
  await page.getByLabel("Envelope width").fill("3");
  await page.getByRole("button", { name: "Apply room program" }).click();
  await expect(page.getByRole("heading", { name: "No floor plan" })).toBeVisible();
  await expect(page.getByText("The rooms need 56 m²")).toBeVisible();
});

test("the wheel over the building scrolls the page", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no wheel");
  await page.goto("building-layout/");
  await page.locator(".model-stage canvas").hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});

test("a pasted page can be rearranged without running its scripts", async ({ page }) => {
  await page.goto("website/");
  await page
    .getByLabel("Or paste HTML")
    .fill(
      "<title>Notes</title><h1>Notes</h1><script>document.title='ran'</script><p>One line.</p>",
    );
  await page.getByRole("button", { name: "Load pasted HTML" }).click();
  const copy = page.frameLocator("main iframe");
  await expect(copy.getByText("One line.")).toBeVisible();
  await expect(copy.locator("script")).toHaveCount(0);
  await expect(page).toHaveTitle("Website · Layout Lab");
});

test("an element of the example moves by drag, by number and back", async ({ page, isMobile }) => {
  await page.goto("website/");
  const copy = page.frameLocator("main iframe");
  const button = copy.locator(".button");
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(page.getByLabel("Element", { exact: true })).toBeEnabled();
  if (!isMobile) {
    const { x, y } = (await button.boundingBox())!;
    await page.mouse.move(x + 20, y + 10);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 40, { steps: 4 });
    await expect(copy.locator("[data-layout-lab-ghost]")).toHaveCount(1);
    await page.mouse.up();
    await expect(page.getByRole("spinbutton", { name: "moved right" })).toHaveValue("40");
    await expect.poll(async () => (await button.boundingBox())!.y - y).toBeCloseTo(30, 0);
    await undo.click();
    await expect.poll(async () => (await button.boundingBox())!.y - y).toBeCloseTo(0, 0);
  } else await button.tap();

  const right = page.getByRole("spinbutton", { name: "moved right" });
  await right.fill("25");
  await right.press("Enter");
  await expect(button).toHaveCSS("translate", "25px");
  await page.getByRole("button", { name: "Reset positions" }).click();
  await expect(right).toHaveValue("0");
  await undo.click();
  await expect(right).toHaveValue("25");
});

test("a choice made before the scripts arrive is kept", async ({ page }) => {
  // As on a slow connection, the page is only its HTML until its scripts are let through.
  let deliver = () => {};
  const late = new Promise<void>((resolve) => (deliver = resolve));
  await page.route(/\.js$/, async (route) => {
    await late;
    await route.continue();
  });
  await page.goto("benchmarks/", { waitUntil: "commit" });
  const control = page
    .getByRole("main")
    .getByRole("button", { name: "Editing a flowing page", exact: true });
  // The visitor chooses at once. The control may make them wait for the scripts, but not forget.
  const chosen = control.click();
  await Promise.race([chosen, expect(control).toBeDisabled()]);
  deliver();
  await chosen;
  await expect(page).toHaveURL((url) => url.search === "?workload=flowing");
  await expect(control).toHaveAttribute("aria-pressed", "true");
});

test("the page links to the other labs", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Labs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Labs" }).getByRole("link", { name: /3D Lab/ }),
  ).toHaveAttribute("href", "https://moritzbrantner.github.io/3d-lab/");
});

test("the table of counts shows every column on a narrow phone", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a desktop window is wider");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("benchmarks/");
  const table = page.getByRole("table", { name: "All counts" });
  const last = table.getByRole("columnheader").last();

  await expect(last).toHaveText("Incremental layout");
  // The table scrolls inside its parent. Nothing to scroll means no column is hidden.
  const hidden = await table.evaluate(
    ({ parentElement }) => parentElement!.scrollWidth - parentElement!.clientWidth,
  );
  expect(hidden).toBeLessThanOrEqual(0);
  // The table is further down the page, so only the sides count here.
  const box = (await last.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("a benchmark chart reads out the numbers of the table", async ({ page }) => {
  await page.goto("benchmarks/?workload=packing");
  const chart = page.getByRole("region", { name: "Chart" });
  const legend = chart.locator("figcaption");

  await expect(chart.locator("polyline")).toHaveCount(2);
  for (const line of await chart.locator("polyline").all()) {
    await expect(line).not.toHaveCSS("stroke", "none");
  }
  await chart.getByRole("slider").press("Home");
  await expect(legend).toContainText("Boxes 25");
  await chart.getByRole("slider").press("End");
  await expect(legend).toContainText("Boxes 200");
  const counts = await page.getByRole("row").last().locator("td").allInnerTexts();
  expect(counts).toHaveLength(5);
  for (const count of counts.slice(3)) await expect(legend).toContainText(count);
});
