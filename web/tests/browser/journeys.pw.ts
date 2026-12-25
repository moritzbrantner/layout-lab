import { type Page, expect, test } from "@playwright/test";
import { transition } from "xstate";

import {
  type Event,
  type State,
  addressOf,
  addresses,
  isChanged,
  machine,
  pageOf,
  urlOf,
} from "../journeys/model";
import { name, planJourneys, start } from "../journeys/plan";

const { journeys } = planJourneys();
const base = process.env.GITHUB_ACTIONS === "true" ? "/layout-lab" : "";
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, label: string) =>
  main(page).getByRole("button", { name: label, exact: true });

const box = (page: Page) => main(page).getByLabel("Box", { exact: true });
const program = (page: Page) => main(page).getByLabel("Room program", { exact: true });

/** The tools: how to use each one, and what shows before and after. */
const tools: Record<
  string,
  { use(page: Page): Promise<unknown>; expect(page: Page, used: boolean): Promise<unknown> }
> = {
  "/workbench/": {
    use: (page) => button(page, "B grows ×5").click(),
    // Five shares of 304 free pixels for B, one for each of the others.
    expect: (page, used) =>
      expect(main(page).getByRole("treeitem", { name: "B, Primary panel" })).toHaveAccessibleName(
        used ? /grow 5/ : /grow 1/,
      ),
  },
  "/grid-3d/": {
    use: (page) => box(page).selectOption("garage"),
    expect: (page, used) =>
      expect(main(page).getByRole("definition").first()).toHaveText(
        used ? "garage" : "living-room",
      ),
  },
  "/building-layout/": {
    use: (page) => program(page).selectOption({ label: "Courtyard house" }),
    expect: (page, used) =>
      expect(main(page).getByRole("heading", { level: 2 }).first()).toHaveText(
        used ? "Courtyard house" : "Greyhaven workshop",
      ),
  },
  "/website/": {
    async use(page) {
      await main(page)
        .getByLabel("Or paste HTML")
        .fill("<!doctype html><title>Notes</title><h1>Notes</h1><p>One line.</p>");
      await button(page, "Load pasted HTML").click();
    },
    expect: (page, used) =>
      expect(
        main(page).getByText(used ? "Pasted HTML" : "Example page", { exact: true }),
      ).toBeVisible(),
  },
};

async function setControl(page: Page, control: string, value: string | boolean) {
  if (typeof value === "boolean")
    return main(page).getByRole("checkbox", { name: control, exact: true }).click();
  const list = main(page).getByRole("combobox", { name: control, exact: true });
  if (await list.count()) return list.selectOption(value);
  const number = main(page).getByRole("spinbutton", { name: control, exact: true });
  await number.fill(value);
  await number.press("Enter");
}

async function act(page: Page, event: Event, state: State) {
  const { experiment, benchmark } = addresses[addressOf(state)]!;
  switch (event.type) {
    case "OPEN": {
      const menu = page.getByRole("button", { name: "Menu" });
      if (await menu.isVisible()) await menu.click();
      return page.getByRole("link", { name: event.link, exact: true }).first().click();
    }
    case "FOLLOW":
      return main(page).getByText(event.link, { exact: true }).click();
    case "PICK":
      return main(page).getByLabel("Experiment", { exact: true }).selectOption(event.title);
    case "ENTER":
      return page.goto(`.${urlOf(transition(machine, state, event)[0])}`);
    case "WORKLOAD":
      return button(page, event.button).click();
    case "TRY":
      if (experiment) return setControl(page, experiment.control, experiment.value[1]);
      if (benchmark) return button(page, "Run in this browser").click();
      return tools[pageOf(state)]!.use(page);
    case "UNDO":
      return setControl(page, experiment!.control, experiment!.value[0]);
    case "BACK":
      return page.goBack();
    case "FORWARD":
      return page.goForward();
    case "RELOAD":
      return page.reload();
  }
}

/** Before React runs, a page shows its text but does not answer to clicks or to Back. */
async function awake(page: Page) {
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

async function expectState(page: Page, state: State) {
  const { heading, experiment, benchmark } = addresses[addressOf(state)]!;
  const changed = isChanged(state);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading, { timeout: 20_000 });
  await awake(page);
  await expect(page).toHaveURL(({ pathname, search }) => pathname + search === base + urlOf(state));
  if (experiment) {
    await expect(main(page).getByLabel("Experiment", { exact: true })).toHaveValue(
      addressOf(state).split("/")[2]!,
    );
    const [before, after] = experiment.rule;
    const rules = main(page).getByLabel(
      heading === "Layout algorithm pipeline" ? "Controls" : "Active CSS rules",
      { exact: true },
    );
    await expect(rules).toContainText(changed ? after : before);
    await expect(rules).not.toContainText(changed ? before : after);
  } else if (benchmark) {
    const [pressed, ...cells] = benchmark;
    await expect(main(page).locator('[aria-pressed="true"]')).toHaveText(pressed);
    if (changed)
      await expect(main(page).getByRole("status")).toHaveText("Every count matches.", {
        timeout: 60_000,
      });
    const last = main(page).getByRole("row").last().getByRole("cell");
    for (const [index, text] of cells.entries())
      await expect(last.nth(index)).toHaveText(
        changed ? new RegExp(`^${text}([\\d,.]+ ms)?$`) : text,
      );
  } else await tools[pageOf(state)]?.expect(page, changed);
}

test.describe.configure({ mode: "parallel", timeout: 180_000 });

for (const [index, journey] of journeys.entries()) {
  test(`journey ${index + 1} of ${journeys.length}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("./");
    let state: State = start;
    await expectState(page, state);
    for (const event of journey) {
      const before = state;
      state = transition(machine, state, event)[0];
      await test.step(name(event), async () => {
        await act(page, event, before);
        await expectState(page, state);
      });
    }
    expect(problems).toEqual([]);
  });
}

test("a broken link shows the default instead of failing", async ({ page }) => {
  await page.goto("benchmarks/?workload=nope");
  await expect(main(page).locator('[aria-pressed="true"]')).toHaveText("Editing a page");
  await page.goto("editors/flex/?flex.direction=sideways&flex.gap=-4&from=mail");
  await expect(main(page).getByLabel("Active CSS rules")).toContainText("flex-direction: row;");
  await expect(main(page).getByLabel("Active CSS rules")).toContainText("gap: 16px;");
  // Only what the page does not understand is removed.
  await expect(page).toHaveURL(/\/editors\/flex\/\?from=mail$/);
});
