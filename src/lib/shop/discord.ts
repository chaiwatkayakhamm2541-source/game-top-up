/**
 * Admin alerts in a Discord channel (owner 2026-12-07: admins must know about a
 * paid order right away to top up within 15 minutes). Pure helpers; the sender
 * is admin-notify.server.ts.
 */

/** A Discord channel webhook URL (Server settings → Integrations → Webhooks → Copy URL). */
export function isDiscordWebhook(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return (
      u.protocol === "https:" &&
      /^(?:ptb\.|canary\.)?discord(?:app)?\.com$/i.test(u.hostname) &&
      /^\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

export type AlertEvent = "paid" | "slip" | "link" | "auto_done" | "auto_fail" | "credit" | "test";

export type AlertOrder = {
  id: string;
  lines: string[];
  price: number;
  /** Payment state in words, e.g. "PlernPay ยืนยันเงินเข้าแล้ว". */
  payment: string;
  /** Link games: whether the Razer link(s) are in. */
  needsLink: boolean;
  hasLink: boolean;
  /** Overrides the "ต้องทำ" line (e.g. R coin top-ups). */
  todo?: string;
};

const TITLE: Record<AlertEvent, string> = {
  paid: "💰 เงินเข้าแล้ว",
  slip: "🧾 ลูกค้าแนบสลิป รอตรวจ",
  link: "🔗 ลูกค้าส่งลิงก์ Razer แล้ว",
  auto_done: "✅ SuperSix เติมให้แล้ว (อัตโนมัติ)",
  auto_fail: "⚠️ ส่ง SuperSix ไม่สำเร็จ แอดมินต้องดู",
  credit: "🪫 เครดิต SuperSix ใกล้หมด",
  test: "🔔 ทดสอบแจ้งเตือน",
};

const COLOR: Record<AlertEvent, number> = {
  paid: 0x22c55e,
  slip: 0xf59e0b,
  link: 0x3b82f6,
  auto_done: 0x10b981,
  auto_fail: 0xef4444,
  credit: 0xf97316,
  test: 0xdc2638,
};

const baht = (n: number) => `฿${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Discord webhook body. No customer email, costs or the Razer link itself: the channel only says what to do. */
export function orderAlert(event: AlertEvent, order: AlertOrder, siteOrigin: string) {
  const next = order.todo
    ? order.todo
    : event === "auto_done"
      ? "ไม่ต้องทำอะไร ลูกค้าได้อีเมลแจ้งแล้ว"
      : order.needsLink && !order.hasLink
      ? "รอลูกค้าส่งลิงก์ Razer ก่อนเติม"
      : event === "slip"
        ? "เช็กเงินเข้าบัญชีธนาคาร แล้วเติมให้ลูกค้า"
        : "เติมให้ลูกค้า แล้วกด \"เติมแล้ว\" ใน /admin";
  const adminUrl = siteOrigin ? `${siteOrigin}/admin` : "";
  return {
    username: "RTS SPACE TOPUP",
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: cut(`${TITLE[event]} · ${order.id}`, 250),
        url: adminUrl || undefined,
        color: COLOR[event],
        fields: [
          { name: "รายการ", value: cut(order.lines.join("\n") || "-", 1000) },
          { name: "ยอด", value: baht(order.price), inline: true },
          { name: "การจ่ายเงิน", value: cut(order.payment || "-", 200), inline: true },
          { name: "ต้องทำ", value: next },
        ],
        footer: adminUrl ? { text: "เปิด /admin → ออเดอร์" } : undefined,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export type DailyTotals = { orders: number; sales: number; profit: number; missingCost: number };

export type DailyReport = {
  /** Bangkok date of "yesterday", e.g. "8/12/2026". */
  date: string;
  yesterday: DailyTotals;
  month: DailyTotals;
  /** Paid orders still waiting for an admin (status slip_ok). */
  toTopUp: number;
  /** Orders with a slip an admin has not checked yet. */
  slipsToCheck: number;
  /** R coin top-ups waiting for an admin. */
  walletWaiting: number;
  topPackages: { label: string; gameName: string; count: number }[];
};

const totalsText = (t: DailyTotals) =>
  `${t.orders} ออเดอร์ · ขาย ${baht(t.sales)} · กำไร ${baht(t.profit)}` +
  (t.missingCost ? `\n(${t.missingCost} ออเดอร์ไม่มีต้นทุน ไม่ได้นับกำไร)` : "");

/** Morning summary for the admins' Discord channel (owner 2026-12-09). No customer data, only totals. */
export function dailyReportAlert(report: DailyReport, siteOrigin: string) {
  const waiting = report.toTopUp + report.slipsToCheck + report.walletWaiting;
  const todo = waiting
    ? [
        report.toTopUp ? `• จ่ายแล้วรอเติม ${report.toTopUp} ออเดอร์` : "",
        report.slipsToCheck ? `• สลิปรอตรวจ ${report.slipsToCheck} ออเดอร์` : "",
        report.walletWaiting ? `• R coin รอเติม ${report.walletWaiting} รายการ` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "ไม่มีงานค้าง ✅";
  const top = report.topPackages.length
    ? report.topPackages.map((p, i) => `${i + 1}. ${p.gameName} · ${p.label} (${p.count})`).join("\n")
    : "-";
  const adminUrl = siteOrigin ? `${siteOrigin}/admin` : "";
  return {
    username: "RTS SPACE TOPUP",
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: cut(`📊 สรุปยอดประจำวัน · ${report.date}`, 250),
        url: adminUrl || undefined,
        color: waiting ? 0xf59e0b : 0x22c55e,
        fields: [
          { name: "เมื่อวาน", value: cut(totalsText(report.yesterday), 1000) },
          { name: "เดือนนี้", value: cut(totalsText(report.month), 1000) },
          { name: "งานค้าง", value: cut(todo, 1000) },
          { name: "แพ็กขายดี (ตั้งแต่เปิดร้าน)", value: cut(top, 1000) },
        ],
        footer: adminUrl ? { text: "รายละเอียดใน /admin → สรุปยอดขาย" } : undefined,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}
