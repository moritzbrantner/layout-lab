import { defineConfig, devices } from "@playwright/test";

const port = process.env.PORT ?? "4188";
// The Pages build has a base path, the local build does not. See next.config.ts.
const url = `http://localhost:${port}${process.env.GITHUB_ACTIONS === "true" ? "/layout-lab/" : "/"}`;
const desktop = { ...devices["Desktop Chrome"] };
const phone = { ...devices["Pixel 7"] };

export default defineConfig({
  testDir: "tests/browser",
  // Not *.spec.ts, which `bun test` would run as well.
  testMatch: "*.pw.ts",
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  timeout: 60_000,
  use: { baseURL: url, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "engine", testMatch: "engine.pw.ts", use: desktop },
    { name: "desktop", testMatch: "site.pw.ts", use: desktop },
    { name: "phone", testMatch: "site.pw.ts", use: phone },
    { name: "journeys", testMatch: "journeys.pw.ts", use: desktop },
    { name: "journeys-phone", testMatch: "journeys.pw.ts", use: phone },
  ],
  webServer: {
    command: "bun run preview",
    env: { PORT: port },
    url,
    reuseExistingServer: false,
  },
});
