import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";

/**
 * Called by Vercel Cron (daily) and the GitHub Actions schedule (every 15 min)
 * with `Authorization: Bearer <CRON_SECRET>`.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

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
