import { getSql } from "@/lib/db";

/**
 * Web Push for the admin chat app (owner 2026-12-08: "แจ้งเตือนเหมือนเมสเสจ").
 * Keys: VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY env vars when set, otherwise a pair
 * the shop makes once and keeps in the DB (`app_secrets`, never in git or a page).
 * VAPID_SUBJECT (mailto: or https:) is optional: defaults to BETTER_AUTH_URL.
 * iPhone: alerts only work after the app is added to the home screen (iOS 16.4+).
 */

export type PushMessage = { title: string; body: string; tag: string; url: string };

type VapidKeys = { publicKey: string; privateKey: string };

/**
 * The key pair: Vercel/Cloudflare env vars when both are set (old setup),
 * otherwise a pair the shop made for itself and keeps in `app_secrets`
 * (migration 0035). Made once, then the same pair forever, so phones that
 * turned alerts on keep getting them.
 */
async function vapidKeys(): Promise<VapidKeys | null> {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (publicKey && privateKey) return { publicKey, privateKey };
  try {
    const sql = await getSql();
    const read = async () =>
      (await sql<{ value: VapidKeys }>`select value from app_secrets where key = 'vapid'`)[0]?.value ?? null;
    const saved = await read();
    if (saved?.publicKey && saved.privateKey) return saved;
    const wp = await loadWebPush();
    const made = wp.generateVAPIDKeys();
    // Two requests at once: only one pair is kept, both then read the same one.
    await sql`insert into app_secrets (key, value) values ('vapid', ${JSON.stringify(made)}::jsonb) on conflict (key) do nothing`;
    return await read();
  } catch (error) {
    console.error("[push] VAPID keys unavailable", String((error as Error)?.message ?? error).slice(0, 120));
    return null;
  }
}

export async function vapidPublicKey(): Promise<string> {
  return (await vapidKeys())?.publicKey ?? "";
}

function vapidSubject(): string {
  const given = process.env.VAPID_SUBJECT?.trim();
  if (given) return given;
  const site = process.env.BETTER_AUTH_URL?.trim();
  return site && /^https:\/\//.test(site) ? new URL(site).origin : "mailto:admin@example.com";
}

async function loadWebPush() {
  const mod = await import("web-push");
  return (mod as unknown as { default?: typeof mod }).default ?? mod;
}

async function webPush() {
  const keys = await vapidKeys();
  if (!keys) return null;
  const wp = await loadWebPush();
  wp.setVapidDetails(vapidSubject(), keys.publicKey, keys.privateKey);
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
  if (rows.length === 0) return { sent: 0, failed: 0 };
  const wp = await webPush();
  if (!wp) return { sent: 0, failed: 0 };
  const sql = await getSql();
  const payload = JSON.stringify(message);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        // web-push only builds the encrypted request; it goes out with plain
        // fetch, which works the same on Cloudflare Workers and Node.
        const details = wp.generateRequestDetails(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          payload,
          {
            TTL: 60 * 60,
            urgency: "high",
            topic: message.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
          },
        );
        const headers = { ...(details.headers as Record<string, string>) };
        delete headers["Content-Length"]; // fetch sets it from the body
        const res = await fetch(details.endpoint, {
          method: details.method,
          headers,
          body: details.body ? new Uint8Array(details.body as Buffer) : undefined,
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw Object.assign(new Error(`push ${res.status}`), { statusCode: res.status });
        sent++;
        await sql`update push_subscriptions set last_ok_at = now() where endpoint = ${row.endpoint}`;
      } catch (error) {
        failed++;
        const status = (error as { statusCode?: number }).statusCode;
        // Gone / not found = the phone dropped this subscription: forget it.
        // 401/403 = made with an older key pair (e.g. before the move to Cloudflare).
        if (status === 404 || status === 410 || status === 401 || status === 403) await sql`delete from push_subscriptions where endpoint = ${row.endpoint}`;
        else console.error("[push] send failed", status ?? error);
      }
    }),
  );
  return { sent, failed };
}

/** Alert every admin device. Admins = current admin list (removed admins stop getting alerts). */
export async function pushToAdmins(message: PushMessage) {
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
  if (!(await vapidKeys())) return { ok: false as const, error: "keys" as const };
  const sql = await getSql();
  const rows = await sql<SubRow>`select endpoint, p256dh, auth from push_subscriptions where user_id = ${userId}`;
  if (rows.length === 0) return { ok: false as const, error: "none" as const };
  const result = await send(rows, { title: "💬 ทดสอบแจ้งเตือน", body: "แอปแชทแอดมินพร้อมรับข้อความแล้ว 🚀", tag: "chat-test", url: "/admin/chat" });
  return { ok: result.sent > 0, error: result.sent > 0 ? null : ("failed" as const), ...result };
}
