import { getSql } from "@/lib/db";

/**
 * Payment + pack health (owner 2026-12-21: "ไล่เช็คทุกแพ็คและการชำระเงิน ... ทำให้เป็นระบบอัตโนมัติ").
 * Used by /admin → แดชบอร์ด ("สถานะระบบจ่ายเงิน") and the hourly shop check (Discord).
 */
export const THIN_MARGIN_PCT = 2;

export type PackMargin = {
  gameName: string;
  label: string;
  price: number;
  cost: number;
  marginPct: number;
};

export type PayHealth = {
  plernPayOn: boolean;
  lastOkAt: string | null;
  lastFail: { at: string; code: number | null; error: string | null; hint: string } | null;
  /** Refused QR requests in the last hour / 24 hours. */
  failsHour: number;
  failsDay: number;
  /** Shown packs of games customers can buy whose price doesn't cover the cost. */
  lossPacks: PackMargin[];
  /** ...or covers it by less than THIN_MARGIN_PCT % (a small rate rise makes them lose money). */
  thinPacks: PackMargin[];
  /** Unpaid PlernPay QRs right now. */
  liveQrs: number;
};

export async function payHealth(): Promise<PayHealth> {
  const { plernPayConfigured, plernPayHint } = await import("./plernpay.server");
  const sql = await getSql();
  const [events, packs, live] = await Promise.all([
    sql<{
      last_ok: string | null;
      fail_at: string | null;
      code: number | null;
      error: string | null;
      hour: number;
      day: number;
    }>`
      select
        (select max(at) from pay_events where kind = 'create' and ok) as last_ok,
        f.at as fail_at, f.code, f.error,
        (select count(*)::int from pay_events where kind = 'create' and not ok and at > now() - interval '1 hour') as hour,
        (select count(*)::int from pay_events where kind = 'create' and not ok and at > now() - interval '1 day') as day
      from (select 1) one
      left join lateral (select at, code, error from pay_events where not ok order by at desc limit 1) f on true`,
    // Cost = fixed pack cost, else USD value x supplier rate + fee per pack (as on orders).
    sql<{ game: string; label: string; price: string; cost: string | null }>`
      with s as (
        select
          coalesce((select nullif(value, '')::numeric from shop_settings where key = 'usdRate'), 0) as rate,
          coalesce((select nullif(value, '')::numeric from shop_settings where key = 'feePerPack'), 0) as fee
      )
      select g.name as game, p.label, p.price::text as price,
             coalesce(p.cost, case when p.usd_value is not null and s.rate > 0 then p.usd_value * s.rate + s.fee end)::text as cost
      from packages p join games g on g.id = p.game_id cross join s
      where p.active and g.active
      order by g.sort, p.sort, p.price`,
    sql<{ n: number }>`
      select count(*)::int as n from orders where status = 'pending' and pay_ref is not null and pay_expires_at > now()`,
  ]);
  const e = events[0];
  const margins: PackMargin[] = packs
    .filter((p) => p.cost != null && Number(p.cost) > 0)
    .map((p) => {
      const price = Number(p.price);
      const cost = Math.round(Number(p.cost) * 100) / 100;
      return {
        gameName: p.game,
        label: p.label,
        price,
        cost,
        marginPct: Math.round(((price - cost) / price) * 1000) / 10,
      };
    });
  return {
    plernPayOn: plernPayConfigured(),
    lastOkAt: e?.last_ok ? new Date(e.last_ok).toISOString() : null,
    lastFail: e?.fail_at
      ? {
          at: new Date(e.fail_at).toISOString(),
          code: e.code ?? null,
          error: e.error ?? null,
          hint: plernPayHint(e.code ?? null),
        }
      : null,
    failsHour: Number(e?.hour ?? 0),
    failsDay: Number(e?.day ?? 0),
    lossPacks: margins.filter((m) => m.price <= m.cost),
    thinPacks: margins.filter((m) => m.price > m.cost && m.marginPct < THIN_MARGIN_PCT),
    liveQrs: Number(live[0]?.n ?? 0),
  };
}
