import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth.server";

/**
 * Every hour at :37 (audit 2026-12-21): ask PlernPay about every unpaid order / R coin QR, so a
 * payment is counted even when nobody has the page open. Called by Cloudflare Cron Triggers
 * (server/plugins/cloudflare-cron.ts), or with `Authorization: Bearer <CRON_SECRET>`.
 */
async function run(request: Request) {
  if (!cronAuthorized(request))
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { plernPayConfigured } = await import("@/lib/shop/plernpay.server");
  if (!plernPayConfigured()) return Response.json({ ok: true, note: "plernpay off" });
  const { refreshPendingPayments } = await import("@/lib/shop/orders.server");
  return Response.json({ ok: true, ...(await refreshPendingPayments()) });
}

export const Route = createFileRoute("/api/cron/payments")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
