import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // One worker: the flows run against one server, often the live site, which shouldn't take them all at once.
  workers: 1,
  reporter: "html",

  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },

  projects: [
    {
      name: "chromium",
      // The installed Chrome rather than Playwright's own download.
      // PT_BROWSER=chromium: Playwright's own Chromium, where no Chrome is built (the deploy's ARM runner).
      use: { ...devices["Desktop Chrome"], channel: process.env.PT_BROWSER === "chromium" ? undefined : "chrome" },
    },
    // Safari's and Firefox's engines, by hand only: CI and the morning checks don't carry these browsers, so the
    // projects exist only when asked for. PT_ALL_BROWSERS=1 pnpm exec playwright test tests/e2e --project=webkit
    ...(process.env.PT_ALL_BROWSERS
      ? [
          { name: "webkit", use: { ...devices["Desktop Safari"] } },
          { name: "firefox", use: { ...devices["Desktop Firefox"] } },
        ]
      : []),
  ],

  // NOTE: webServer config removed - use ./run-e2e-tests.sh instead
  // The automatic server detection was unreliable with Convex + Next.js
  // Run tests with: ./run-e2e-tests.sh
});
