import { expect, test } from "@playwright/test";
import { localOnly, open, snap, watchErrors } from "./helpers";

/**
 * "Confirm with Google" in /profile must never sign the customer out (owner 2026-12-21: on
 * iPhone it dropped him on the sign-in page). Runs on the phone project too, and once with
 * the "ดูแบบเดสก์ท็อป" view on. The Google page itself is never opened: the test stops at the
 * redirect.
 */
for (const view of ["mobile", "desktop-view"] as const) {
  test(`ยืนยันด้วย Google ไม่ทำให้หลุดจากระบบ (${view})`, async ({ page }, info) => {
    localOnly();
    const errors = watchErrors(page);
    if (view === "desktop-view") {
      await page.addInitScript(() => localStorage.setItem("rts-view-v1", "desktop"));
    }
    await page.route(/accounts\.google\.com/, (r) =>
      r.fulfill({ status: 200, contentType: "text/html", body: "<h1>Google</h1>" }),
    );
    await open(page, "/login");
    const email = `e2e-google-${info.project.name}-${view}-${Date.now()}@example.com`;
    const signUp = await page.evaluate(
      (e) =>
        fetch("/api/auth/sign-up/email", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: e, password: "e2e-password-123", name: "Google test" }),
        }).then((r) => r.status),
      email,
    );
    expect(signUp).toBe(200);

    // Same calls the profile buttons make: start (bound to this session) → link Google.
    const result = await page.evaluate(async () => {
      const post = (path: string, body: unknown) =>
        fetch(`/api/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      const start = await post("/google-step-up/start", { purpose: "2fa" });
      const link = await post("/link-social", {
        provider: "google",
        callbackURL: "/profile?twofa=google",
        errorCallbackURL: "/profile?google=failed&card=2fa",
      });
      const linkJson = await link.json().catch(() => null);
      const session = await fetch("/api/auth/get-session").then((r) => r.json());
      return {
        start: start.status,
        link: link.status,
        url: String(linkJson?.url ?? ""),
        signedIn: Boolean(session?.user),
      };
    });
    expect(result.start).toBe(200);
    expect(result.link).toBe(200);
    expect(result.url).toContain("accounts.google.com");
    expect(result.signedIn).toBe(true);

    // Back from Google with an error (cancelled / other account): still signed in, told why.
    await open(page, "/profile?google=failed&card=2fa&error=email_doesn't_match");
    await expect(page.locator("#pf-2fa-card")).toContainText("อีเมล Google ไม่ตรงกับบัญชีนี้");
    await expect(page.locator("#pf-2fa-card")).toContainText("ยังเข้าสู่ระบบอยู่");
    const after = await page.evaluate(() => fetch("/api/auth/get-session").then((r) => r.json()));
    expect(Boolean(after?.user)).toBe(true);

    // Without Google confirming after the start, the setup is refused (no Google linked here).
    const refused = await page.evaluate(() =>
      fetch("/api/auth/two-factor/enable-google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }).then((r) => r.status),
    );
    expect([400, 403]).toContain(refused);
    await snap(page, `profile-google-${view}`);
    expect(errors).toEqual([]);
  });
}
