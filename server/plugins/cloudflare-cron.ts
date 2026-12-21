/**
 * Cloudflare Cron Triggers (wrangler.jsonc → triggers.crons) run the same
 * /api/cron/* jobs Vercel Cron and GitHub Actions used to call over the
 * internet. The request never leaves the Worker: it goes straight to the app
 * with a token that only exists in this Worker's memory (cron-auth.server.ts).
 *
 *   "37 * * * *" every hour  → unpaid PlernPay QRs that expired unwatched, asked once more (orders + R coin)
 *   "7 * * * *"  every hour  → SuperSix rate, automatic top-up status (+ old game passwords),
 *                             shop health (stuck paid orders / slips / R coin, no game for sale → Discord)
 *   "0 1 * * *"  08:00 BKK   → morning Discord report (+ old game passwords)
 */
import { definePlugin } from "nitro";
import { useNitroApp as getNitroApp, useNitroHooks as getNitroHooks } from "nitro/app";
import { internalCronToken } from "../../src/lib/cron-auth.server";

export const CRON_JOBS: Record<string, string[]> = {
  "37 * * * *": ["/api/cron/payments"],
  "7 * * * *": ["/api/cron/supplier-rate", "/api/cron/supplier-orders", "/api/cron/shop-health"],
  "0 1 * * *": ["/api/cron/daily-report"],
};

type ScheduledEvent = { controller: { cron: string } };

export default definePlugin(() => {
  const hooks = getNitroHooks() as unknown as {
    hook: (name: string, fn: (event: ScheduledEvent) => Promise<void>) => void;
  };
  hooks.hook("cloudflare:scheduled", async ({ controller }) => {
    const paths = CRON_JOBS[controller.cron] ?? [];
    const app = getNitroApp();
    for (const path of paths) {
      try {
        const res = await app.fetch(
          new Request(`https://cron.internal${path}`, {
            method: "POST",
            headers: { authorization: `Bearer ${internalCronToken()}` },
          }),
        );
        const body = (await res.text()).slice(0, 300);
        console.log(`[cron] ${controller.cron} ${path} → ${res.status} ${body}`);
      } catch (error) {
        console.error(`[cron] ${controller.cron} ${path} failed`, String((error as Error)?.message ?? error).slice(0, 200));
      }
    }
  });
});
