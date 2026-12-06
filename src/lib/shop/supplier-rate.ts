/** Pure helpers for the supplier rate sync (tested without a database). */

/** Rates outside this range are treated as a broken response, never applied. */
export const RATE_MIN = 10;
export const RATE_MAX = 100;
/** A change bigger than this share of the current rate waits for an admin. */
export const MAX_AUTO_CHANGE = 0.15;

/** Reads `data.reseller_rate` from the SuperSix pricebook/rate response. */
export function parseSupplierRate(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const root = body as { success?: unknown; data?: { reseller_rate?: unknown } };
  if (root.success === false) return null;
  const rate = Number(root.data?.reseller_rate);
  if (!Number.isFinite(rate) || rate < RATE_MIN || rate > RATE_MAX) return null;
  return Math.round(rate * 10000) / 10000;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.00005;

export type RateDecision = "unchanged" | "seen" | "apply" | "hold";

/**
 * What to do with a freshly fetched rate.
 * - unchanged: the shop already uses it.
 * - seen: the supplier still shows the rate we saw last time, so an admin
 *   either held it or typed their own rate since. Leave the admin's value alone.
 * - apply: new rate, close to the current one: use it.
 * - hold: new rate, but a big jump (or the current rate is unset): ask an admin.
 */
export function decideRate(current: number, lastSeen: number | null, fetched: number): RateDecision {
  if (current > 0 && same(current, fetched)) return "unchanged";
  if (lastSeen != null && same(lastSeen, fetched)) return "seen";
  if (current <= 0) return "apply";
  return Math.abs(fetched - current) / current > MAX_AUTO_CHANGE ? "hold" : "apply";
}
