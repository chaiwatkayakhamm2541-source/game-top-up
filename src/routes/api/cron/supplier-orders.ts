import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth.server";

/**
 * Asks the supplier about packs still being topped up (automatic fulfilment).
 * Called every hour by Cloudflare Cron Triggers (server/plugins/cloudflare-cron.ts), or with `Authorization: Bearer <CRON_SECRET>`.
 * Does nothing while the supplier isn't connected.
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
  const { getSupplier } = await import("@/lib/shop/suppliers/index.server");
  if (!getSupplier().ready()) return Response.json({ ok: true, checked: 0, note: "supplier not connected" });
  const { refreshOpenFulfils } = await import("@/lib/shop/fulfil.server");
  return Response.json(await refreshOpenFulfils());
}

export const Route = createFileRoute("/api/cron/supplier-orders")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
