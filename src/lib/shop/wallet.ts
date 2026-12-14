import type { SlipCheck } from "./slipok";
/** R coin wallet rules (pure, shared by browser and server). 1 R = 1 baht. */

/** Buttons on the top-up page (owner 2026-12-07). */
export const WALLET_PRESETS = [50, 100, 300, 500, 1000] as const;
export const WALLET_MIN = 10;
export const WALLET_MAX = 50000;

/** Whole baht between the limits, else null. Accepts "1,000" and " 300 ". */
export function parseTopupAmount(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.replace(/[,\s]/g, "") : "";
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= WALLET_MIN && n <= WALLET_MAX ? n : null;
}

/** RC-2612-00001 */
export function formatTopupId(period: string, no: number) {
  return `RC-${period}-${String(no).padStart(5, "0")}`;
}

export const isTopupId = (id: string) => /^RC-\d{4}-\d{5,}$/.test(id);

export type WalletTopupStatus = "pending" | "credited" | "rejected";

export type WalletTopupView = {
  id: string;
  amount: number;
  /** What to transfer: amount, or amount + satang when PlernPay made the QR. */
  payAmount: number;
  qr: string | null;
  payeeName: string | null;
  expiresAt: string | null;
  status: WalletTopupStatus;
  paid: boolean;
  slipSent: boolean;
  createdAt: string;
  balance: number;
  /** What was really credited (null until credited). */
  creditedAmount: number | null;
};

export type AdminTopup = {
  id: string;
  userName: string;
  userEmail: string;
  amount: number;
  payAmount: number;
  status: WalletTopupStatus;
  paid: boolean;
  hasSlip: boolean;
  createdAt: string;
  decidedBy: string | null;
  /** What was really credited (null until credited). */
  creditedAmount: number | null;
  /** SlipOK result for the slip (migration 0025); null when SlipOK is off or no slip. */
  slipCheck: SlipCheck | null;
};

/** Manual adjustment by an admin (owner 2026-12-14). Credit or deduction, up to the top-up maximum. */
export const ADJUST_NOTE_MIN = 3;
export const ADJUST_NOTE_MAX = 200;

/** Signed amount with at most 2 decimals, non-zero, within the limit; else null. */
export function parseAdjustAmount(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[,\s]/g, "")) : NaN;
  if (!Number.isFinite(n)) return null;
  const v = Math.round(n * 100) / 100;
  return v !== 0 && Math.abs(v) <= WALLET_MAX ? v : null;
}

export type AdminUserHit = { id: string; name: string; email: string; uid: string; balance: number };

export type AdminAdjustment = {
  id: number;
  userName: string;
  userEmail: string;
  delta: number;
  note: string;
  by: string;
  createdAt: string;
};
