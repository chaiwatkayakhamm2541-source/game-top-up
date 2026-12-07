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
  topup_url: string | null;
};

/**
 * Tells the admins' Discord channel that an order needs them. Never throws and
 * never blocks the customer: a failed alert is only logged.
 */
export async function notifyOrder(id: string, event: Exclude<AlertEvent, "test">) {
  try {
    const url = await discordWebhook();
    if (!url) return;
    const sql = await getSql();
    const rows = await sql<Row>`
      select o.id, o.game_name, o.game_id, o.package_label, o.quantity, o.price, o.status, o.paid_at,
        o.slip_check, o.items, o.razer_link, g.topup_url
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
    const payment =
      row.slip_check?.provider === "plernpay"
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
    });
  } catch (error) {
    console.error("[notify] discord alert failed", String((error as Error)?.message ?? error).slice(0, 200));
  }
}
