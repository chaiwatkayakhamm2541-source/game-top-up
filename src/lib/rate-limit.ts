/**
 * Bot / abuse protection without CAPTCHA (owner 2026-12-07): each signed-in
 * user may only do so many of an action per window. Counters live in the
 * database (`rate_limits`, migration 0016) so every Vercel instance shares them.
 *
 * Limits are generous for a real customer (a cart of 3 games, a few retries)
 * and stop a script from flooding orders, slips (SlipOK quota) or new
 * PlernPay QRs. A blocked call returns `{ ok: false, error: "busy" }`.
 */

export type RateRule = { max: number; windowSeconds: number };

export const RATE_RULES = {
  /** New orders: single pack, automatic QR and cart checkout share this. */
  order: { max: 15, windowSeconds: 600 },
  /** Slip uploads (each may cost a SlipOK check). */
  slip: { max: 12, windowSeconds: 600 },
  /** "ขอ QR ใหม่" (each one is a PlernPay call). */
  renew: { max: 6, windowSeconds: 600 },
  /** Saving Razer links on an order. */
  link: { max: 30, windowSeconds: 600 },
  /** R coin top-up requests and their slips. */
  wallet: { max: 10, windowSeconds: 600 },
  /** Live chat messages from customers (admins are not limited). */
  chat: { max: 30, windowSeconds: 300 },
  /** Chat pictures from customers. */
  chatImage: { max: 8, windowSeconds: 600 },
  /** Admin 2FA unlock codes (owner 2026-12-21): 5 wrong guesses per 15 minutes. */
  adminUnlock: { max: 5, windowSeconds: 900 },
  /** ...and at most 15 tries a day (sessions live 60 days; security review 2026-12-21). */
  adminUnlockDay: { max: 15, windowSeconds: 86400 },
} as const satisfies Record<string, RateRule>;

export type RateAction = keyof typeof RATE_RULES;

type QuerySql = { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> };

/**
 * Count one use of `action` by `who`. True = allowed. One atomic upsert, so
 * parallel requests cannot all slip past the limit.
 */
export async function consumeRate(
  sql: QuerySql,
  action: RateAction,
  who: string,
  rule: RateRule = RATE_RULES[action],
): Promise<boolean> {
  const key = `${action}:${who}`;
  const rows = await sql.query<{ count: number }>(
    `insert into rate_limits (key, count, window_start) values ($1, 1, now())
     on conflict (key) do update set
       count = case when rate_limits.window_start <= now() - make_interval(secs => $2)
                    then 1 else rate_limits.count + 1 end,
       window_start = case when rate_limits.window_start <= now() - make_interval(secs => $2)
                    then now() else rate_limits.window_start end
     returning count`,
    [key, rule.windowSeconds],
  );
  // Now and then, drop rows whose window ended long ago (keeps the table small).
  if (Math.random() < 0.02) {
    await sql.query(`delete from rate_limits where window_start < now() - interval '1 day'`).catch(() => {});
  }
  return Number(rows[0]?.count ?? 0) <= rule.max;
}

/** Server-side guard: true when the user may go on. Fails open if the DB check itself breaks. */
export async function allowAction(action: RateAction, userId: string): Promise<boolean> {
  try {
    const { getSql } = await import("./db");
    return await consumeRate(await getSql(), action, userId);
  } catch (error) {
    console.error("[rate-limit] check failed, allowing", error);
    return true;
  }
}

/** Customer-facing text for a blocked action. */
export const BUSY_TEXT = {
  th: "ทำรายการถี่เกินไป รอสัก 10 นาทีแล้วลองใหม่ หรือทักแอดมิน",
  en: "Too many tries in a short time. Wait about 10 minutes and try again, or message us.",
} as const;
