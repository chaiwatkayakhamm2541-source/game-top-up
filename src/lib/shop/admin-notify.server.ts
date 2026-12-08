import { getSql } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { isDiscordWebhook, orderAlert, type AlertEvent, type AlertOrder } from "./discord";

/** Webhook from /admin → ตั้งค่าร้าน (DB), else DISCORD_WEBHOOK_URL in Vercel. Never sent to customers. */
export async function discordWebhook(): Promise<string> {
  const sql = await getSql();
  const rows = await sql<{ value: string }>`select value from shop_settings where key = 'discordWebhook'`;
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
  if (!response.ok) throw new Error(`Discord ${response.status} ${(await response.text()).slice(0, 120)}`);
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
export async function notifyOrder(id: string, event: Exclude<AlertEvent, "test" | "credit">, extra?: { todo?: string }) {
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
    console.error("[notify] discord alert failed", String((error as Error)?.message ?? error).slice(0, 200));
  }
}

/** R coin top-up alerts: money seen by PlernPay, or a slip to check. */
export async function notifyWallet(id: string, event: "paid" | "slip") {
  try {
    const url = await discordWebhook();
    if (!url) return;
    const sql = await getSql();
    const rows = await sql<{ id: string; amount: string; pay_amount: string | null; paid_at: string | null }>`
      select id, amount, pay_amount, paid_at from wallet_topups where id = ${id}
    `;
    const row = rows[0];
    if (!row) return;
    await postDiscord(url, event, {
      id: row.id,
      lines: [`เติม R coin ${Number(row.amount).toLocaleString("en-US")} R`],
      price: Number(row.pay_amount ?? row.amount),
      payment: row.paid_at ? "PlernPay ยืนยันเงินเข้าแล้ว" : "สลิปรอแอดมินตรวจเอง",
      needsLink: false,
      hasLink: false,
      todo: "เช็กเงินเข้าธนาคาร แล้วกด \"เติมเหรียญให้\" ใน /admin → เติม R coin",
    });
  } catch (error) {
    console.error("[notify] wallet alert failed", String((error as Error)?.message ?? error).slice(0, 200));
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
      lines: [`เครดิตเหลือ ฿${balance.toLocaleString("en-US", { maximumFractionDigits: 2 })}`, `แจ้งเตือนเมื่อต่ำกว่า ฿${min.toLocaleString("en-US")}`],
      price: balance,
      payment: urgent ? "มีออเดอร์รอเครดิตอยู่" : "-",
      needsLink: false,
      hasLink: false,
      todo: urgent
        ? "เติมเครดิต SuperSix แล้วกด \"ส่งใหม่\" ที่ออเดอร์ใน /admin (หรือเติมเอง)"
        : "เติมเครดิต SuperSix ก่อนหมด ไม่งั้นออเดอร์จะตกมาให้แอดมินเติมเอง",
    });
  } catch (error) {
    console.error("[notify] credit alert failed", String((error as Error)?.message ?? error).slice(0, 200));
  }
}
