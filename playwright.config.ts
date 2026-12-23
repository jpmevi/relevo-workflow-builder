import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const executablePath = process.env.CHROMIUM_PATH;
const base = { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" as const, ...(executablePath ? { launchOptions: { executablePath } } : {}) };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: base,
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...base }, testIgnore: /phone/ },
    { name: "phone", use: { ...devices["Pixel 7"], ...base }, testMatch: /phone/ },
  ],
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: `http://localhost:${port}/robots.txt`,
    reuseExistingServer: false,
    env: { DATABASE_URL: process.env.DATABASE_URL ?? "", APP_ORIGIN: `http://localhost:${port}` },
  },
});
