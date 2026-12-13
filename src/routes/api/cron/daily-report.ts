import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth.server";

/**
 * Morning sales summary to the admins' Discord channel (owner 2026-12-09).
 * Called daily at 08:00 Bangkok by Cloudflare Cron Triggers (server/plugins/cloudflare-cron.ts), or with `Authorization: Bearer <CRON_SECRET>`.
 */
const authorized = cronAuthorized;

/** Game passwords of finished or old orders are deleted (order-secrets.server.ts). Never blocks the job. */
async function purgeOldSecrets() {
  try {
    const { getSql } = await import("@/lib/db");
    const { purgeSecrets } = await import("@/lib/shop/order-secrets.server");
    await purgeSecrets(await getSql());
  } catch (error) {
    console.error("[cron] password clean-up failed", String((error as Error)?.message ?? error).slice(0, 120));
  }
}

async function run(request: Request) {
  if (!authorized(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  await purgeOldSecrets();
  const { sendDailyReport } = await import("@/lib/shop/admin-notify.server");
  return Response.json(await sendDailyReport());
}

export const Route = createFileRoute("/api/cron/daily-report")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
