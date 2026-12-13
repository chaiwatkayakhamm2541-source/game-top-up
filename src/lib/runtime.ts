/**
 * Where the server code is running (Cloudflare Workers since 2026-12-13,
 * Vercel before). Plain functions, no imports, safe anywhere on the server.
 */

/** True inside Cloudflare's workerd runtime (production Worker or `wrangler dev`). */
export function isWorkersRuntime(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/** True for http(s)://localhost / 127.0.0.1 / [::1] addresses. */
export function isLoopbackUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/**
 * The real shop (not a test copy): Vercel production, or any Cloudflare Worker
 * except a local `wrangler dev` (SHOP_ENV=local in .dev.vars AND the site
 * address is localhost). Fails closed: a stray SHOP_ENV on the live Worker,
 * whose BETTER_AUTH_URL is https://…workers.dev, changes nothing.
 * Safety switches (admin email must be confirmed, no pretend supplier) key off this.
 */
export function isProductionDeploy(): boolean {
  if (process.env.VERCEL_ENV === "production") return true;
  if (!isWorkersRuntime()) return false;
  const local = process.env.SHOP_ENV?.trim() === "local" && isLoopbackUrl(process.env.BETTER_AUTH_URL?.trim());
  return !local;
}

/**
 * Request headers that carry the visitor's real IP, most trusted first. Each
 * host overwrites its own header, so a visitor can't fake it; the other
 * host's header could be faked, so it is not trusted.
 */
export function visitorIpHeaders(): string[] {
  return isWorkersRuntime()
    ? ["cf-connecting-ip"]
    : ["x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"];
}
