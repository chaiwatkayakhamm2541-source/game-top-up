import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth.server";

/**
 * Hourly shop check (plan item 8, 2026-12-21): stuck paid orders / slips / R coin top-ups and
 * "no game can be bought". Posts to the admins' Discord only when something needs them.
 * Called by Cloudflare Cron Triggers (server/plugins/cloudflare-cron.ts), or with `Authorization: Bearer <CRON_SECRET>`.
 */
async function run(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { checkShopHealth } = await import("@/lib/shop/admin-notify.server");
  return Response.json(await checkShopHealth());
}

export const Route = createFileRoute("/api/cron/shop-health")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
