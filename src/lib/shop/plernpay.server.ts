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

/** New QR for this amount. null = not set up or PlernPay refused (the shop falls back to slips). */
export async function createTopup(amount: number, memo: string): Promise<CreatedTopup | null> {
  const creds = credentials();
  if (!creds) return null;
  try {
    const res = await fetch(`${BASE()}/v1/topup/create`, {
      method: "POST",
      headers: headers(creds),
      body: JSON.stringify({ amount, memo: memo.slice(0, 255) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => null);
    const created = res.ok ? parseCreated(body) : null;
    if (!created) console.error("[plernpay] create refused", res.status, JSON.stringify(body)?.slice(0, 300));
    return created;
  } catch (error) {
    // Don't retry a POST blindly: the topup may exist already. The customer can start again.
    console.error("[plernpay] create failed", error);
    return null;
  }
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
