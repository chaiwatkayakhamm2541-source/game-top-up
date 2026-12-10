import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";

/**
 * Asks the supplier about packs still being topped up (automatic fulfilment).
 * Called by the GitHub Actions schedule with `Authorization: Bearer <CRON_SECRET>`.
 * Does nothing while the supplier isn't connected.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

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
