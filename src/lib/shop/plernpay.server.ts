import { parseCreated, parseState, type CreatedTopup, type PayState } from "./plernpay";

// PLERNPAY_API_URL is only for tests against a fake server.
const BASE = () => process.env.PLERNPAY_API_URL?.trim() || "https://api.plernpay.com";

/** PLERNPAY_CLIENT_ID / PLERNPAY_CLIENT_SECRET live only in Vercel env vars. */
function credentials() {
  const id = process.env.PLERNPAY_CLIENT_ID?.trim();
  const secret = process.env.PLERNPAY_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function plernPayConfigured() {
  return credentials() != null;
}

function headers(creds: { id: string; secret: string }) {
  return {
    "X-Client-ID": creds.id,
    "X-Client-Secret": creds.secret,
    "Content-Type": "application/json",
  };
}

/**
 * Remember how PlernPay answered (never throws). Kept 30 days. A refused QR also pings the
 * admins' Discord, at most once per 30 minutes, so a dead PlernPay is never silent.
 */
async function recordPayEvent(
  kind: "create" | "state",
  ok: boolean,
  code: number | null,
  error: string | null,
  amount: number | null,
) {
  try {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const recent = ok
      ? []
      : await sql<{ n: number; same: number }>`
          select count(*)::int as n,
                 count(*) filter (where kind = ${kind} and at > now() - interval '5 minutes')::int as same
          from pay_events where not ok and at > now() - interval '30 minutes'`;
    // A failing status check repeats every few seconds per open page: keep one row per 5 minutes.
    if (!ok && kind === "state" && Number(recent[0]?.same ?? 0) > 0) return;
    await sql`
      insert into pay_events (kind, ok, code, error, amount)
      values (${kind}, ${ok}, ${code}, ${error ? error.slice(0, 300) : null}, ${amount})`;
    if (Math.random() < 0.05)
      await sql`delete from pay_events where at < now() - interval '30 days'`;
    if (!ok && Number(recent[0]?.n ?? 0) === 0) {
      const { notifyAdminSecurity } = await import("./admin-notify.server");
      await notifyAdminSecurity(
        `PlernPay ${kind === "create" ? "ไม่ยอมสร้าง QR" : "เช็กยอดไม่ได้"}: ${code ?? ""} ${error ?? ""} ${plernPayHint(code)} (ระหว่างนี้ลูกค้าจะเห็น QR พร้อมเพย์ธรรมดา + แนบสลิป)`.trim(),
        "💳",
      );
    }
  } catch (err) {
    console.error("[plernpay] could not record event", err);
  }
}

/** What to do for a PlernPay error code (shown in /admin and Discord). */
export function plernPayHint(code: number | null): string {
  switch (code) {
    case 1000:
    case 1001:
      return "→ Client ID / Secret ผิด ใส่ใหม่ใน Cloudflare แล้ว deploy";
    case 1002:
    case 1003:
      return "→ Application หรือบัญชี PlernPay ยังไม่เปิดใช้งาน";
    case 1011:
      return "→ ยังไม่ได้ตั้งเบอร์ PromptPay ในหน้า PlernPay";
    case 1012:
      return "→ เครดิต PlernPay ไม่พอ เติมเครดิตก่อน";
    case 1022:
      return "→ บอทแจ้งเตือนธนาคารใน PlernPay ยังไม่ได้เชื่อมต่อ เปิดแอป PlernPay แล้วเชื่อมใหม่";
    default:
      return "";
  }
}

export type CreateResult =
  { ok: true; topup: CreatedTopup } | { ok: false; code: number | null; error: string };

/** New QR for this amount, with PlernPay's error when it refuses. */
export async function createTopupDetailed(amount: number, memo: string): Promise<CreateResult> {
  const creds = credentials();
  if (!creds)
    return { ok: false, code: null, error: "PLERNPAY_CLIENT_ID / PLERNPAY_CLIENT_SECRET not set" };
  try {
    const res = await fetch(`${BASE()}/v1/topup/create`, {
      method: "POST",
      headers: headers(creds),
      body: JSON.stringify({ amount, memo: memo.slice(0, 255) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const created = res.ok ? parseCreated(body) : null;
    if (created) {
      await recordPayEvent("create", true, null, null, amount);
      return { ok: true, topup: created };
    }
    console.error("[plernpay] create refused", res.status, JSON.stringify(body)?.slice(0, 300));
    const raw = Number(body?.code);
    const code = Number.isFinite(raw) && raw !== 200 ? raw : null;
    const error =
      typeof body?.error === "string"
        ? body.error
        : typeof body?.message === "string"
          ? body.message
          : `HTTP ${res.status}`;
    await recordPayEvent("create", false, code, error, amount);
    return { ok: false, code, error };
  } catch (error) {
    // Don't retry a POST blindly: the topup may exist already. The customer can start again.
    console.error("[plernpay] create failed", error);
    await recordPayEvent("create", false, null, "network", amount);
    return { ok: false, code: null, error: "network" };
  }
}

/** New QR for this amount. null = not set up or PlernPay refused (the shop falls back to slips). */
export async function createTopup(amount: number, memo: string): Promise<CreatedTopup | null> {
  const result = await createTopupDetailed(amount, memo);
  return result.ok ? result.topup : null;
}

/** For /admin: make a 1-baht QR and cancel it at once, to show whether PlernPay works. */
export async function testPlernPay() {
  const result = await createTopupDetailed(1, "test from /admin");
  if (result.ok) await cancelTopup(result.topup.ref);
  return result.ok
    ? { ok: true as const }
    : { ok: false as const, code: result.code, error: result.error };
}

/** Current state of a QR, or null when PlernPay can't be reached right now. */
export async function topupState(ref: string, quiet = false): Promise<PayState | null> {
  const creds = credentials();
  if (!creds || !/^[\w-]+$/.test(ref)) return null;
  try {
    const res = await fetch(`${BASE()}/v1/topup/${ref}`, {
      headers: headers(creds),
      signal: AbortSignal.timeout(8_000),
    });
    const body = await res.json().catch(() => null);
    const state = res.ok ? parseState(body) : null;
    if (!state) {
      console.error("[plernpay] state", ref, res.status, JSON.stringify(body)?.slice(0, 200));
      if (!quiet) await recordPayEvent(
        "state",
        false,
        Number((body as { code?: unknown } | null)?.code) || null,
        `HTTP ${res.status}`,
        null,
      );
    }
    return state;
  } catch (error) {
    console.error("[plernpay] state failed", ref, error);
    if (!quiet) await recordPayEvent("state", false, null, "network", null);
    return null;
  }
}

export async function cancelTopup(ref: string) {
  const creds = credentials();
  if (!creds || !/^[\w-]+$/.test(ref)) return;
  await fetch(`${BASE()}/v1/topup/${ref}/cancel`, {
    method: "POST",
    headers: headers(creds),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => undefined);
}
