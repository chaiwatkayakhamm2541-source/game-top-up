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
  return { "X-Client-ID": creds.id, "X-Client-Secret": creds.secret, "Content-Type": "application/json" };
}

export type CreateResult = { ok: true; topup: CreatedTopup } | { ok: false; code: number | null; error: string };

/** New QR for this amount, with PlernPay's error when it refuses. */
export async function createTopupDetailed(amount: number, memo: string): Promise<CreateResult> {
  const creds = credentials();
  if (!creds) return { ok: false, code: null, error: "PLERNPAY_CLIENT_ID / PLERNPAY_CLIENT_SECRET not set" };
  try {
    const res = await fetch(`${BASE()}/v1/topup/create`, {
      method: "POST",
      headers: headers(creds),
      body: JSON.stringify({ amount, memo: memo.slice(0, 255) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const created = res.ok ? parseCreated(body) : null;
    if (created) return { ok: true, topup: created };
    console.error("[plernpay] create refused", res.status, JSON.stringify(body)?.slice(0, 300));
    const code = Number(body?.code);
    const error = typeof body?.error === "string" ? body.error : typeof body?.message === "string" ? body.message : `HTTP ${res.status}`;
    return { ok: false, code: Number.isFinite(code) && code !== 200 ? code : null, error };
  } catch (error) {
    // Don't retry a POST blindly: the topup may exist already. The customer can start again.
    console.error("[plernpay] create failed", error);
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
  return result.ok ? { ok: true as const } : { ok: false as const, code: result.code, error: result.error };
}

/** Current state of a QR, or null when PlernPay can't be reached right now. */
export async function topupState(ref: string): Promise<PayState | null> {
  const creds = credentials();
  if (!creds || !/^[\w-]+$/.test(ref)) return null;
  try {
    const res = await fetch(`${BASE()}/v1/topup/${ref}`, {
      headers: headers(creds),
      signal: AbortSignal.timeout(8_000),
    });
    const body = await res.json().catch(() => null);
    return res.ok ? parseState(body) : null;
  } catch {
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
