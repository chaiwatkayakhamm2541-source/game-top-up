import { expect, test, type Page } from "@playwright/test";

/** True when testing a deployed site instead of the local dev server. */
export const isRemote = Boolean(process.env.E2E_BASE_URL);

/** Skip a test that writes data (accounts, orders) when pointed at a real site. */
export function localOnly() {
  test.skip(isRemote, "writes data: runs only against the local dev server");
}

/** Collect uncaught browser errors so a test can assert the page didn't crash. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** Full-page screenshot kept in e2e-results/screens (uploaded by CI). */
export async function snap(page: Page, name: string) {
  const project = test.info().project.name;
  await page.screenshot({ path: `e2e-results/screens/${project}-${name}.png`, fullPage: true, animations: "disabled" });
}

/** Open a page and wait for the app to be interactive. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("body")).toBeVisible();
  // Signed-in pages keep polling (chat, session), so "networkidle" may never come.
  await page.waitForLoadState("load");
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
}
