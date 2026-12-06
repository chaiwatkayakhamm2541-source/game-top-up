/**
 * PlernPay: PromptPay QR with a unique satang amount; PlernPay watches the
 * shop's bank notifications and marks the QR "confirmed" when that exact
 * amount arrives. Pure helpers here (tested); network calls in plernpay.server.ts.
 * Docs: https://plernpay.com/docs
 */

export type PayState = "pending" | "confirmed" | "expired" | "cancelled" | "failed";

export type CreatedTopup = {
  ref: string;
  /** What the customer must pay: the price plus a few random satang. */
  amount: number;
  /** PromptPay payload for the QR. */
  qr: string;
  expiresAt: string;
};

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function unwrap(body: unknown): Record<string, unknown> {
  const root = (body ?? {}) as Record<string, unknown>;
  // Some APIs wrap the result in `data`; accept both shapes.
  return root.data && typeof root.data === "object" ? (root.data as Record<string, unknown>) : root;
}

export function parseCreated(body: unknown, now = new Date()): CreatedTopup | null {
  const data = unwrap(body);
  const ref = text(data.ref);
  const qr = text(data.qr_code);
  const amount = Number(data.unique_amount ?? data.amount);
  if (!ref || !qr || !Number.isFinite(amount) || amount <= 0) return null;
  const expiresIn = Number(data.expires_in);
  const expiresAt =
    text(data.expires_at) ??
    new Date(now.getTime() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 900) * 1000).toISOString();
  return { ref, amount: Math.round(amount * 100) / 100, qr, expiresAt };
}

export function parseState(body: unknown): PayState | null {
  const status = text(unwrap(body).status)?.toLowerCase();
  if (status === "pending" || status === "confirmed" || status === "expired" || status === "cancelled" || status === "failed")
    return status;
  if (status === "paid" || status === "success" || status === "completed") return "confirmed";
  return null;
}

/** Seconds left on a QR, never below 0. */
export function secondsLeft(expiresAt: string | null, now: number) {
  if (!expiresAt) return 0;
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
}
