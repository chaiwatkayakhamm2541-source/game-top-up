import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth.server";

/**
 * Called every hour by Cloudflare Cron Triggers (server/plugins/cloudflare-cron.ts).
 * Outside callers (GitHub Actions "Run workflow") send `Authorization: Bearer <CRON_SECRET>`.
 */
const authorized = cronAuthorized;

async function run(request: Request) {
  if (!authorized(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { syncSupplierRate } = await import("@/lib/shop/supplier-rate.server");
  const result = await syncSupplierRate();
  return Response.json(result, { status: result.ok || result.error === "auto sync is off" ? 200 : 502 });
}

export const Route = createFileRoute("/api/cron/supplier-rate")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
