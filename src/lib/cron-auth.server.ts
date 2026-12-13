import { timingSafeEqual } from "node:crypto";

/**
 * Who may run the /api/cron/* jobs.
 *
 * - Outside callers (GitHub Actions "Run workflow", Vercel Cron) send
 *   `Authorization: Bearer <CRON_SECRET>`.
 * - Cloudflare Cron Triggers run inside the Worker itself
 *   (server/plugins/cloudflare-cron.ts) and use a random token that only lives
 *   in this Worker's memory, so no secret has to be set for the schedule to work.
 */
const globalRef = globalThis as typeof globalThis & { __shopCronToken__?: string };

export function internalCronToken(): string {
  globalRef.__shopCronToken__ ??= `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  return globalRef.__shopCronToken__;
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function cronAuthorized(request: Request): boolean {
  const given = request.headers.get("authorization") ?? "";
  const internal = globalRef.__shopCronToken__;
  if (internal && same(given, `Bearer ${internal}`)) return true;
  const secret = process.env.CRON_SECRET?.trim();
  return Boolean(secret) && same(given, `Bearer ${secret}`);
}
