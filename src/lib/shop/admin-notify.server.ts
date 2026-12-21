import { getSql } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { isDiscordWebhook, orderAlert, type AlertEvent, type AlertOrder } from "./discord";

/** Webhook from /admin → ตั้งค่าร้าน (DB), else DISCORD_WEBHOOK_URL in Vercel. Never sent to customers. */
export async function discordWebhook(): Promise<string> {
  const sql = await getSql();
  const rows = await sql<{
    value: string;
  }>`select value from shop_settings where key = 'discordWebhook'`;
  const url = rows[0]?.value?.trim() || process.env.DISCORD_WEBHOOK_URL?.trim() || "";
  return isDiscordWebhook(url) ? url : "";
}

export async function postDiscord(url: string, event: AlertEvent, order: AlertOrder) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(orderAlert(event, order, siteOrigin())),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok)
    throw new Error(`Discord ${response.status} ${(await response.text()).slice(0, 120)}`);
}

type Row = {
  id: string;
  game_name: string | null;
  game_id: string;
  package_label: string;
  quantity: number;
  price: string | number;
  status: string;
  paid_at: string | Date | null;
  slip_check: { provider?: string; result?: string } | null;
  items: { gameName: string; packageLabel: string; qty: number; linkFlow?: boolean }[] | null;
  razer_link: string | null;
  is_test?: boolean;
  topup_url: string | null;
};

/**
 * Tells the admins' Discord channel that an order needs them. Never throws and
 * never blocks the customer: a failed alert is only logged.
 */
export async function notifyOrder(
  id: string,
  event: Exclude<AlertEvent, "test" | "credit">,
  extra?: { todo?: string },
) {
  try {
    const url = await discordWebhook();
    if (!url) return;
    const sql = await getSql();
    const rows = await sql<Row>`
      select o.id, o.game_name, o.game_id, o.package_label, o.quantity, o.price, o.status, o.paid_at,
        o.slip_check, o.items, o.razer_link, o.is_test, g.topup_url
      from orders o left join games g on g.id = o.game_id
      where o.id = ${id}
    `;
    const row = rows[0];
    if (!row) return;
    const items = Array.isArray(row.items) ? row.items : null;
    const lines = items
      ? items.map((l) => `${l.gameName} · ${l.packageLabel} ×${l.qty}`)
      : [`${row.game_name ?? row.game_id} · ${row.package_label} ×${row.quantity ?? 1}`];
    const needsLink = items ? items.some((l) => l.linkFlow) : Boolean(row.topup_url);
    const payment = row.is_test
      ? "🧪 ออเดอร์ทดสอบ: แอดมินข้ามการจ่ายเงิน (ไม่มีเงินเข้า ห้ามเติมจริง)"
      : row.slip_check?.provider === "plernpay"
        ? "PlernPay ยืนยันเงินเข้าแล้ว"
        : row.slip_check?.result === "verified"
          ? "SlipOK ตรวจสลิปผ่าน"
          : row.status === "slip_ok"
            ? "ยอดในสลิปตรง (ยังต้องเช็กธนาคาร)"
            : "สลิปรอแอดมินตรวจเอง";
    await postDiscord(url, event, {
      id: row.id,
      lines,
      price: Number(row.price),
      payment,
      needsLink,
      hasLink: Boolean(row.razer_link),
      todo: extra?.todo,
    });
  } catch (error) {
    console.error(
      "[notify] discord alert failed",
      String((error as Error)?.message ?? error).slice(0, 200),
    );
  }
}

/** R coin top-up alerts: money seen by PlernPay, or a slip to check. */
export async function notifyWallet(id: string, event: "paid" | "slip" | "credited") {
  try {
    const url = await discordWebhook();
    if (!url) return;
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      amount: string;
      pay_amount: string | null;
      paid_at: string | null;
      credited_amount: string | null;
    }>`
      select id, amount, pay_amount, paid_at, credited_amount from wallet_topups where id = ${id}
    `;
    const row = rows[0];
    if (!row) return;
    if (event === "credited") {
      await postDiscord(url, "paid", {
        id: row.id,
        lines: [
          `เติม R coin ${Number(row.credited_amount ?? row.amount).toLocaleString("en-US")} R (เข้าบัญชีลูกค้าแล้ว)`,
        ],
        price: Number(row.credited_amount ?? row.pay_amount ?? row.amount),
        payment: row.paid_at
          ? "PlernPay ยืนยันเงินเข้า เติมเหรียญอัตโนมัติแล้ว"
          : "SlipOK ยืนยันกับธนาคาร เติมเหรียญอัตโนมัติแล้ว",
        needsLink: false,
        hasLink: false,
        todo: "ไม่ต้องทำอะไร (ดูรายการใน /admin → เติม R coin)",
      });
      return;
    }
    await postDiscord(url, event, {
      id: row.id,
      lines: [`เติม R coin ${Number(row.amount).toLocaleString("en-US")} R`],
      price: Number(row.pay_amount ?? row.amount),
      payment: row.paid_at ? "PlernPay ยืนยันเงินเข้าแล้ว" : "สลิปรอแอดมินตรวจเอง",
      needsLink: false,
      hasLink: false,
      todo: 'เช็กเงินเข้าธนาคาร แล้วกด "เติมเหรียญให้" ใน /admin → เติม R coin',
    });
  } catch (error) {
    console.error(
      "[notify] wallet alert failed",
      String((error as Error)?.message ?? error).slice(0, 200),
    );
  }
}

/**
 * Supplier prepaid credit is low (or too low for an order). At most one alert
 * every 6 hours unless `urgent` (an order is waiting on it).
 */
export async function notifySupplierCredit(balance: number, min: number, urgent: boolean) {
  try {
    const url = await discordWebhook();
    if (!url) return;
    const sql = await getSql();
    if (!urgent) {
      const claimed = await sql<{ key: string }>`
        insert into shop_settings (key, value, updated_at) values ('supplierLowAlertAt', ${new Date().toISOString()}, now())
        on conflict (key) do update set value = excluded.value, updated_at = now()
        where shop_settings.updated_at < now() - interval '6 hours'
        returning key
      `;
      if (!claimed.length) return;
    }
    await postDiscord(url, "credit", {
      id: "SuperSix",
      lines: [
        `เครดิตเหลือ ฿${balance.toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
        `แจ้งเตือนเมื่อต่ำกว่า ฿${min.toLocaleString("en-US")}`,
      ],
      price: balance,
      payment: urgent ? "มีออเดอร์รอเครดิตอยู่" : "-",
      needsLink: false,
      hasLink: false,
      todo: urgent
        ? 'เติมเครดิต SuperSix แล้วกด "ส่งใหม่" ที่ออเดอร์ใน /admin (หรือเติมเอง)'
        : "เติมเครดิต SuperSix ก่อนหมด ไม่งั้นออเดอร์จะตกมาให้แอดมินเติมเอง",
    });
  } catch (error) {
    console.error(
      "[notify] credit alert failed",
      String((error as Error)?.message ?? error).slice(0, 200),
    );
  }
}

/** Morning report to Discord (called by /api/cron/daily-report). Returns what happened, never throws. */
export async function sendDailyReport(): Promise<{ ok: boolean; note?: string }> {
  try {
    const url = await discordWebhook();
    if (!url) return { ok: false, note: "no discord webhook" };
    const { salesSummary } = await import("./orders.server");
    const { dailyReportAlert } = await import("./discord");
    const summary = await salesSummary();
    const pick = (key: string) => {
      const t = summary.ranges.find((r) => r.key === key)?.totals;
      return {
        orders: t?.orders ?? 0,
        sales: t?.sales ?? 0,
        profit: t?.profit ?? 0,
        missingCost: t?.missingCost ?? 0,
      };
    };
    const sql = await getSql();
    const open = await sql<{ to_top_up: number; slips: number; wallet: number }>`
      select
        (select count(*)::int from orders where status = 'slip_ok' and is_test = false) as to_top_up,
        (select count(*)::int from orders o where o.status = 'pending' and o.is_test = false
           and exists (select 1 from order_slips s where s.order_id = o.id)) as slips,
        (select count(*)::int from wallet_topups where status = 'pending' and (paid_at is not null or slip_at is not null)) as wallet
    `;
    const counts = open[0] ?? { to_top_up: 0, slips: 0, wallet: 0 };
    const y = new Date(Date.now() + 7 * 3600e3 - 86400e3);
    const body = dailyReportAlert(
      {
        date: `${y.getUTCDate()}/${y.getUTCMonth() + 1}/${y.getUTCFullYear()}`,
        yesterday: pick("yesterday"),
        month: pick("month"),
        toTopUp: Number(counts.to_top_up),
        slipsToCheck: Number(counts.slips),
        walletWaiting: Number(counts.wallet),
        topPackages: summary.topPackages
          .slice(0, 3)
          .map((p) => ({ label: p.label, gameName: p.gameName, count: p.count })),
      },
      siteOrigin(),
    );
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ok: false, note: `discord ${response.status}` };
    return { ok: true };
  } catch (error) {
    console.error(
      "[notify] daily report failed",
      String((error as Error)?.message ?? error).slice(0, 200),
    );
    return { ok: false, note: "failed" };
  }
}

/**
 * Hourly check (Cloudflare Cron, /api/cron/shop-health): stuck paid orders, slips, R coin
 * top-ups, and whether any game can be bought at all. Posts to Discord only when something
 * needs an admin; the same problem is posted again every hour until it is fixed (for up to
 * 3 days, so an abandoned order doesn't ping forever).
 */
export async function checkShopHealth(): Promise<{
  ok: boolean;
  problems: number;
  sent: boolean;
  note?: string;
}> {
  const { healthAlert, STUCK_MINUTES } = await import("./discord");
  const sql = await getSql();
  const [games, paid, counts] = await Promise.all([
    sql<{ n: number }>`
      select count(*)::int as n from games g
      where g.active and not coalesce(g.paused, false)
        and exists (select 1 from packages p where p.game_id = g.id and p.active)`,
    sql<{ id: string; minutes: number }>`
      select id, floor(extract(epoch from (now() - coalesce(paid_at, created_at))) / 60)::int as minutes
      from orders
      where status = 'slip_ok' and is_test = false
        and coalesce(paid_at, created_at) < now() - make_interval(mins => ${STUCK_MINUTES})
        and coalesce(paid_at, created_at) > now() - interval '3 days'
        -- A Razer-link order still waiting for the CUSTOMER's link is not the admins' job.
        and not (razer_link is null and exists (
          select 1 from games g where g.id = orders.game_id and coalesce(g.topup_url, '') <> ''))
      order by coalesce(paid_at, created_at) limit 20`,
    sql<{ slips: number; wallet: number }>`
      select
        (select count(*)::int from orders o where o.status = 'pending' and o.is_test = false
           and exists (select 1 from order_slips s where s.order_id = o.id
                       and s.created_at < now() - make_interval(mins => ${STUCK_MINUTES})
                       and s.created_at > now() - interval '3 days')) as slips,
        (select count(*)::int from wallet_topups where status = 'pending'
           and coalesce(paid_at, slip_at) < now() - make_interval(mins => ${STUCK_MINUTES})
           and coalesce(paid_at, slip_at) > now() - interval '3 days') as wallet`,
  ]);
  await sql`delete from pay_events where at < now() - interval '30 days'`.catch(() => undefined);
  const { payHealth } = await import("./pay-health.server");
  const pay = await payHealth().catch(() => null);
  const body = healthAlert(
    {
      payFailsHour: pay?.failsHour ?? 0,
      payFailText: pay?.lastFail ? `${pay.lastFail.code ?? ""} ${pay.lastFail.error ?? ""} ${pay.lastFail.hint}`.trim() : undefined,
      // Names only: costs never leave /admin.
      lossPacks: pay?.lossPacks.map((m) => `${m.gameName} ${m.label}`) ?? [],
      sellableGames: Number(games[0]?.n ?? 0),
      stuckPaid: paid.map((r) => ({ id: r.id, minutes: Number(r.minutes) })),
      stuckSlips: Number(counts[0]?.slips ?? 0),
      stuckWallet: Number(counts[0]?.wallet ?? 0),
    },
    siteOrigin(),
  );
  if (!body) return { ok: true, problems: 0, sent: false };
  const problems = body.embeds[0].description.split("\n").length;
  const url = await discordWebhook();
  if (!url) return { ok: true, problems, sent: false, note: "no discord webhook" };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    return { ok: response.ok, problems, sent: response.ok };
  } catch (error) {
    console.error(
      "[health] discord failed",
      String((error as Error)?.message ?? error).slice(0, 120),
    );
    return { ok: false, problems, sent: false };
  }
}

/** Admin security alert (wrong 2FA codes on /admin). Email + IP only, never the code. Never throws. */
export async function notifyAdminSecurity(text: string, icon = "🔐") {
  try {
    const url = await discordWebhook();
    if (!url) return;
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: `${icon} ${text}`.slice(0, 1900),
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    console.error("[admin-security] alert failed", error);
  }
}
