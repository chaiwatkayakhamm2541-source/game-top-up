import { getSql } from "@/lib/db";

/**
 * Web Push for the admin chat app (owner 2026-12-08: "แจ้งเตือนเหมือนเมสเสจ").
 * Keys live ONLY in Vercel env vars, never in git:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https: contact)
 * Without them the chat works and the app simply can't turn alerts on.
 * iPhone: alerts only work after the app is added to the home screen (iOS 16.4+).
 */

export type PushMessage = { title: string; body: string; tag: string; url: string };

export function vapidPublicKey(): string {
  return process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
}

function configured() {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

async function webPush() {
  const mod = await import("web-push");
  const wp = (mod as unknown as { default?: typeof mod }).default ?? mod;
  wp.setVapidDetails(
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com",
    vapidPublicKey(),
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  return wp;
}

export async function saveSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string }, userAgent: string) {
  const sql = await getSql();
  await sql`
    insert into push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
    values (${sub.endpoint}, ${userId}, ${sub.p256dh}, ${sub.auth}, ${userAgent})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
      auth = excluded.auth, user_agent = excluded.user_agent
  `;
}

export async function removeSubscription(userId: string, endpoint: string) {
  const sql = await getSql();
  await sql`delete from push_subscriptions where endpoint = ${endpoint} and user_id = ${userId}`;
}

type SubRow = { endpoint: string; p256dh: string; auth: string };

async function send(rows: SubRow[], message: PushMessage) {
  if (!configured() || rows.length === 0) return { sent: 0, failed: 0 };
  const wp = await webPush();
  const sql = await getSql();
  const payload = JSON.stringify(message);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await wp.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 60 * 60,
          urgency: "high",
          topic: message.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
          timeout: 3000,
        });
        sent++;
        await sql`update push_subscriptions set last_ok_at = now() where endpoint = ${row.endpoint}`;
      } catch (error) {
        failed++;
        const status = (error as { statusCode?: number }).statusCode;
        // Gone / not found = the phone dropped this subscription: forget it.
        if (status === 404 || status === 410) await sql`delete from push_subscriptions where endpoint = ${row.endpoint}`;
        else console.error("[push] send failed", status ?? error);
      }
    }),
  );
  return { sent, failed };
}

/** Alert every admin device. Admins = current admin list (removed admins stop getting alerts). */
export async function pushToAdmins(message: PushMessage) {
  if (!configured()) return { sent: 0, failed: 0 };
  const sql = await getSql();
  const rows = await sql<SubRow & { user_id: string }>`
    select s.endpoint, s.p256dh, s.auth, s.user_id from push_subscriptions s
  `;
  // Same admin rule as everywhere else (confirmed emails only, security review 2026-12-09).
  const { isAdminUser } = await import("@/lib/shop/orders.server");
  const allowed: SubRow[] = [];
  const isAdmin = new Map<string, boolean>();
  for (const row of rows) {
    if (!isAdmin.has(row.user_id)) isAdmin.set(row.user_id, await isAdminUser(row.user_id));
    if (isAdmin.get(row.user_id)) allowed.push(row);
  }
  return send(allowed, message);
}

/** "ทดสอบแจ้งเตือน" in the app: only this admin's devices. */
export async function pushTest(userId: string) {
  if (!configured()) return { ok: false as const, error: "keys" as const };
  const sql = await getSql();
  const rows = await sql<SubRow>`select endpoint, p256dh, auth from push_subscriptions where user_id = ${userId}`;
  if (rows.length === 0) return { ok: false as const, error: "none" as const };
  const result = await send(rows, { title: "💬 ทดสอบแจ้งเตือน", body: "แอปแชทแอดมินพร้อมรับข้อความแล้ว 🚀", tag: "chat-test", url: "/admin/chat" });
  return { ok: result.sent > 0, error: result.sent > 0 ? null : ("failed" as const), ...result };
}
