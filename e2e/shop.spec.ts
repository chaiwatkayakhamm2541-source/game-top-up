import { expect, test } from "@playwright/test";
import { localOnly, open, snap, watchErrors } from "./helpers";

/** First game on the home page that has packs ("พร้อมเติม"), by its /game/… link. */
async function firstGameLink(page: import("@playwright/test").Page) {
  const links = page.locator('#games a[href^="/game/"]');
  await expect(links.first()).toBeVisible();
  return links;
}

test.describe("หน้าร้าน (ดูอย่างเดียว ไม่เขียนข้อมูล)", () => {
  test("หน้าแรกโหลดได้และมีรายชื่อเกม", async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, "/");
    await expect(page).toHaveTitle(/.+/);
    const links = await firstGameLink(page);
    expect(await links.count()).toBeGreaterThan(0);
    await expect(page.locator('a[href="/cart"]').first()).toBeAttached();
    await snap(page, "home");
    expect(errors).toEqual([]);
  });

  test("เปิดหน้าเกมจากหน้าแรกแล้วเห็นแพ็ก", async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, "/");
    const links = await firstGameLink(page);
    await links.first().click();
    await expect(page).toHaveURL(/\/game\//);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator(".package").first()).toBeVisible();
    await snap(page, "game");
    expect(errors).toEqual([]);
  });

  test("เกม UID: เลือกแพ็ก → กรอก UID → ขั้นจ่ายเงินจ่ายได้เลยโดยไม่ต้องสมัคร (guest)", async ({ page }) => {
    // Reaching the pay step makes a guest session (and, with PlernPay on, an order): local only.
    localOnly();
    const errors = watchErrors(page);
    await open(page, "/game/rov");
    await page.locator(".package").first().click();
    // Picking a pack moves on to step 2 by itself.
    const uid = page.locator(".order-form .field input").first();
    await expect(uid).toBeVisible();
    await uid.fill("123456789012");
    await page.locator(".confirm-check input").check();
    const closed = page.locator(".order-form").getByText("ร้านปิด").first();
    test.skip(await closed.isVisible(), "shop is closed right now (23:00-02:00 Bangkok)");
    await page.getByRole("button", { name: /ถัดไป: ชำระเงิน/ }).click();
    // No sign-in wall: the pay step shows the payment choice, and a quiet guest note with sign-in.
    await expect(page.getByText("เลือกช่องทางชำระเงิน")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".guest-note")).toBeVisible();
    await expect(page.locator('.guest-note a[href^="/login"]')).toBeVisible();
    const session = await page.evaluate(() => fetch("/api/auth/get-session").then((r) => r.json()));
    expect(session?.user?.isAnonymous).toBe(true);
    await snap(page, "uid-pay-guest");
    expect(errors).toEqual([]);
  });

  test("ใส่ตะกร้าแล้วเห็นในหน้าตะกร้า (เก็บในเบราว์เซอร์)", async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, "/game/rov");
    const firstPack = page.locator(".package-item").first();
    await firstPack.getByRole("button", { name: /ลงตะกร้า|เพิ่ม 1/ }).first().click();
    await expect(page.locator(".cart-count").first()).toHaveText("1");
    await expect(page.locator(".cart-bar")).toBeVisible();
    await page.locator(".cart-bar").click();
    await expect(page).toHaveURL(/\/cart/);
    await expect(page.getByText("ROV").first()).toBeVisible();
    await snap(page, "cart");
    expect(errors).toEqual([]);
  });

  test("หน้าล็อกอินแสดงฟอร์ม", async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, "/login");
    await expect(page.locator("#auth-email")).toBeVisible();
    await expect(page.locator("#auth-password")).toBeVisible();
    await expect(page.locator(".auth-submit")).toBeVisible();
    await snap(page, "login");
    expect(errors).toEqual([]);
  });

  test("ลิงก์ที่ไม่มีอยู่จริงขึ้นหน้า 404 ของร้าน", async ({ page }) => {
    await open(page, "/game/no-such-game-xyz");
    await expect(page.getByText(/ไม่พบ/).first()).toBeVisible();
  });

  test("มือถือ: มีแถบเมนูล่าง", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "phone only");
    await open(page, "/");
    await expect(page.locator(".tabbar")).toBeVisible();
    await expect(page.locator('.tabbar a[href="/profile"]')).toBeVisible();
  });
});

test.describe("สมัคร + ขั้นจ่ายเงิน (เฉพาะเครื่องทดสอบ ไม่แตะเว็บจริง)", () => {
  test("ล็อกอินผิดรหัสแล้วมีข้อความเตือน", async ({ page }) => {
    localOnly();
    await open(page, "/login");
    await page.locator("#auth-email").fill("nobody@example.com");
    await page.locator("#auth-password").fill("wrong-password-123");
    await page.locator(".auth-submit").click();
    await expect(page.locator('[role="alert"], .auth-error, .error').first()).toBeVisible();
  });

  test("สมัครใหม่แล้วเห็น QR ในขั้นจ่ายเงิน (ไม่ได้จ่ายจริง)", async ({ page }, info) => {
    localOnly();
    const errors = watchErrors(page);
    const email = `e2e-${info.project.name}-${Date.now()}@example.com`;
    await open(page, "/login");
    await page.getByRole("tab", { name: "สมัครสมาชิก" }).click();
    const name = page.locator("#auth-name");
    if (await name.count()) await name.fill("ทดสอบ E2E");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill("e2e-password-123");
    await page.locator(".auth-submit").click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });

    await open(page, "/game/rov");
    await page.locator(".package").first().click();
    await page.locator(".order-form .field input").first().fill("123456789012");
    await page.locator(".confirm-check input").check();
    test.skip(await page.locator(".order-form").getByText("ร้านปิด").first().isVisible(), "shop is closed right now");
    await page.getByRole("button", { name: /ถัดไป: ชำระเงิน/ }).click();
    // Pay step: the PromptPay QR for the pack price (made-up PromptPay number, nothing is paid).
    await expect(page.locator(".pay-qr-card img").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /โอนเงินแล้ว/ })).toBeEnabled();
    await expect(page.locator(".flow-summary .total")).toContainText("฿");
    await snap(page, "uid-pay-signed-in");
    expect(errors).toEqual([]);
  });

  test("สั่งแบบไม่สมัคร (guest) แล้วสมัครทีหลัง ออเดอร์ย้ายเข้าบัญชี", async ({ page }, info) => {
    localOnly();
    const errors = watchErrors(page);
    await open(page, "/game/conquest-nine-kingdoms");
    await page.locator(".package").first().click();
    const next = page.getByRole("button", { name: /ถัดไป: ชำระเงิน/ });
    // Picking a pack may already open step 2; otherwise press "next".
    await page.waitForTimeout(500);
    if (await next.isVisible()) await next.click();
    test.skip(await page.getByText("ร้านปิด").first().isVisible(), "shop is closed right now");
    // Pay step as a guest: pay (made-up PromptPay), attach a slip, paste the Razer link, send.
    await page.getByRole("button", { name: /โอนเงินแล้ว/ }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "slip.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await page.getByRole("button", { name: /ถัดไป: ส่งลิงค์/ }).click();
    await page.locator(".flow-card input:not([type=file])").last().fill("https://pay.gold.razer.com/e2e-test-link");
    await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
    await expect(page.getByText("ส่งออเดอร์แล้ว").first()).toBeVisible({ timeout: 20_000 });

    await open(page, "/orders");
    await expect(page.locator(".guest-note")).toBeVisible();
    const orderNo = (await page.getByText(/ORD-W-\d{4}-\d{5}/).first().textContent())?.match(/ORD-W-\d{4}-\d{5}/)?.[0];
    expect(orderNo).toBeTruthy();

    // Sign up in the same browser: the guest's order now belongs to the account.
    await open(page, "/login");
    await page.getByRole("tab", { name: "สมัครสมาชิก" }).click();
    const name = page.locator("#auth-name");
    if (await name.count()) await name.fill("ทดสอบ guest");
    await page.locator("#auth-email").fill(`e2e-guest-${info.project.name}-${Date.now()}@example.com`);
    await page.locator("#auth-password").fill("e2e-password-123");
    await page.locator(".auth-submit").click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
    const session = await page.evaluate(() => fetch("/api/auth/get-session").then((r) => r.json()));
    expect(session?.user?.isAnonymous).toBe(false);
    await open(page, "/orders");
    await expect(page.getByText(orderNo!).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".guest-note")).toHaveCount(0);
    await snap(page, "guest-orders-moved");
    expect(errors).toEqual([]);
  });

  test("ขั้นจ่ายเงินเลือกจ่ายด้วย R coin ได้ (ยอดไม่พอ = ปุ่มเติม R coin)", async ({ page }, info) => {
    localOnly();
    const errors = watchErrors(page);
    const email = `e2e-coin-${info.project.name}-${Date.now()}@example.com`;
    await open(page, "/login");
    await page.getByRole("tab", { name: "สมัครสมาชิก" }).click();
    const name = page.locator("#auth-name");
    if (await name.count()) await name.fill("ทดสอบ R coin");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill("e2e-password-123");
    await page.locator(".auth-submit").click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });

    await open(page, "/game/rov");
    await page.locator(".package").first().click();
    await page.locator(".order-form .field input").first().fill("123456789012");
    await page.locator(".confirm-check input").check();
    test.skip(await page.locator(".order-form").getByText("ร้านปิด").first().isVisible(), "shop is closed right now");
    await page.getByRole("button", { name: /ถัดไป: ชำระเงิน/ }).click();
    await page.getByRole("radio", { name: /R coin/ }).click();
    // A new account has 0 R: no pay button, a top-up link for the missing amount instead.
    await expect(page.locator(".coinpay-short")).toContainText("R coin ไม่พอ");
    await expect(page.getByRole("link", { name: /เติม R coin/ })).toHaveAttribute("href", /\/wallet\?amount=/);
    await expect(page.getByRole("button", { name: /จ่ายด้วย R coin/ })).toHaveCount(0);
    await snap(page, "rcoin-not-enough");
    expect(errors).toEqual([]);
  });

  test("เกมลิงก์ Razer: ขั้นที่ 3 มีวิธีสร้างลิงก์ใต้ช่องใส่ลิงก์ และขั้นที่ 4 คือเสร็จสิ้น", async ({ page }) => {
    await open(page, "/game/conquest-nine-kingdoms");
    await expect(page.locator(".flow-bar li").nth(2)).toContainText("ส่งลิงค์");
    await expect(page.locator(".flow-bar li").nth(3)).toContainText("เสร็จสิ้น");
    await expect(page.locator(".flow-bar li button").nth(3)).toBeDisabled();
  });
});
