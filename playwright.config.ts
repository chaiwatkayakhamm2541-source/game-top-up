import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (Playwright). See e2e/README.md.
 *
 * - Default: starts `npm run dev` (in-memory PGlite database, no real keys) and
 *   tests http://localhost:8080. Safe: nothing touches the live shop.
 * - E2E_BASE_URL=https://… : tests a deployed site (e.g. a Vercel preview).
 *   Tests that create accounts or orders are skipped there (see `localOnly`).
 */
const remote = process.env.E2E_BASE_URL;
// E2E_LOCAL_URL=http://localhost:8787 : a server you started yourself with a
// throwaway database (e.g. `wrangler dev` of the Cloudflare build); all tests run.
const local = process.env.E2E_LOCAL_URL;
const baseURL = remote || local || "http://localhost:8080";
// Cloud sessions ship their own Chromium; CI installs one with `npx playwright install`.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e-results/artifacts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "e2e-results/report", open: "never" }]]
    : [["list"]],
  use: {
    baseURL,
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { executablePath },
    // Vercel previews behind Deployment Protection: pass the automation bypass secret.
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
      : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: remote || local
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:8080",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        // No DATABASE_URL: the app uses a throwaway in-memory database.
        // PROMPTPAY_ID is a made-up number so the pay step can draw a QR; nobody pays it.
        // Made-up Google keys: the Google page itself is never opened (tests stop at the redirect).
        env: {
          DATABASE_URL: "",
          PROMPTPAY_ID: "0800000000",
          GOOGLE_CLIENT_ID: "e2e-only.apps.googleusercontent.com",
          GOOGLE_CLIENT_SECRET: "e2e-only",
        },
      },
});
