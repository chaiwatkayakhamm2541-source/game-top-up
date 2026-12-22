import QRCode from "qrcode";
import { getSql } from "@/lib/db";
import { notifyWallet } from "./admin-notify.server";
import { periodOf } from "./order-number";
import { payQr, requireAdmin, slipBytes } from "./orders.server";
import type { SlipCheck } from "./slipok";
import { getPaymentSettings } from "./store.server";
import { ADJUST_NOTE_MAX, ADJUST_NOTE_MIN, formatTopupId, parseAdjustAmount, WALLET_MAX, type AdminAdjustment, type AdminTopup, type AdminUserHit, type WalletTopupStatus, type WalletTopupView } from "./wallet";

type Row = {
  id: string;
  user_id: string;
  amount: string | number;
  pay_amount: string | number | null;
  pay_ref: string | null;
  pay_qr: string | null;
  pay_expires_at: string | Date | null;
  pay_checked_at: string | Date | null;
  paid_at: string | Date | null;
  slip_hash: string | null;
  status: WalletTopupStatus;
  decided_by: string | null;
  created_at: string | Date;
};

const iso = (v: string | Date | null) => (v ? new Date(v).toISOString() : null);
const num = (v: string | number | null) => (v == null ? null : Number(v));

export async function walletBalance(userId: string): Promise<number> {
  const { walletBalance: balanceOf } = await import("./coins.server");
  return balanceOf(await getSql(), userId);
}

async function nextTopupId() {
  const sql = await getSql();
  const period = periodOf(new Date());
  const rows = await sql<{ last_no: number }>`
    insert into wallet_counters (period, last_no) values (${period}, 1)
    on conflict (period) do update set last_no = wallet_counters.last_no + 1
    returning last_no
  `;
  return formatTopupId(period, Number(rows[0]?.last_no));
}

/** New top-up: with PlernPay the QR is made now (amount + satang, 15 minutes); else a PromptPay QR + slip. */
export async function createWalletTopup(userId: string, amount: number) {
  const { plernPayConfigured, createTopup } = await import("./plernpay.server");
  const pay = plernPayConfigured() ? await createTopup(amount, `R coin ${amount}`) : null;
  if (!pay && !(await getPaymentSettings()).promptPayId) return { ok: false as const, error: "pay" as const };
  const id = await nextTopupId();
  const sql = await getSql();
  await sql`
    insert into wallet_topups (id, user_id, amount, pay_amount, pay_ref, pay_qr, pay_expires_at)
    values (${id}, ${userId}, ${amount}, ${pay?.amount ?? null}, ${pay?.ref ?? null}, ${pay?.qr ?? null}, ${pay?.expiresAt ?? null})
  `;
  return { ok: true as const, id };
}

/**
 * Ask PlernPay whether the money arrived (at most every 10 s). Confirmed = the
 * coins are added at once (owner 2026-12-11), for exactly what arrived
 * (the QR amount with its satang).
 */
async function refreshPaid(row: Row, quiet = false) {
  if (row.status !== "pending" || !row.pay_ref || row.paid_at) return false;
  const sql = await getSql();
  const claimed = await sql<{ id: string }>`
    update wallet_topups set pay_checked_at = now()
    where id = ${row.id} and (pay_checked_at is null or pay_checked_at < now() - interval '10 seconds')
    returning id
  `;
  if (!claimed.length) return false;
  const { topupState } = await import("./plernpay.server");
  if ((await topupState(row.pay_ref, quiet)) !== "confirmed") return false;
  const marked = await sql<{ id: string }>`
    update wallet_topups set paid_at = now(), updated_at = now() where id = ${row.id} and paid_at is null returning id
  `;
  if (marked.length) {
    const { creditTopup } = await import("./coins.server");
    const credited = await creditTopup(sql, row.id, num(row.pay_amount) ?? Number(row.amount), "PlernPay (อัตโนมัติ)");
    await notifyWallet(row.id, credited ? "credited" : "paid");
  }
  return true;
}

/** Background check of unpaid R coin QRs (hourly cron, with refreshPendingPayments). */
export async function refreshPendingTopups() {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from wallet_topups
    where status = 'pending' and pay_ref is not null and paid_at is null
      and pay_expires_at < now() - interval '2 minutes'
      and pay_expires_at > now() - interval '2 hours' and created_at > now() - interval '1 day'
    order by pay_checked_at nulls first, created_at desc limit 3`;
  let paid = 0;
  for (const row of rows) if (await refreshPaid(row, true).catch(() => false)) paid++;
  return { checked: rows.length, paid };
}

export async function getWalletTopup(userId: string, id: string): Promise<WalletTopupView | null> {
  const sql = await getSql();
  let rows = await sql<Row>`select * from wallet_topups where id = ${id} and user_id = ${userId}`;
  if (!rows[0]) return null;
  if (await refreshPaid(rows[0])) rows = await sql<Row>`select * from wallet_topups where id = ${id}`;
  const row = rows[0];
  const amount = Number(row.amount);
  const payAmount = num(row.pay_amount) ?? amount;
  const payment = await getPaymentSettings();
  const waiting = row.status === "pending" && !row.paid_at && !row.slip_hash;
  const qr = !waiting
    ? null
    : row.pay_qr
      ? await QRCode.toDataURL(row.pay_qr, { margin: 1, width: 320 }).catch(() => null)
      : await payQr(amount);
  return {
    id: row.id,
    amount,
    payAmount,
    qr,
    payeeName: payment.promptPayName || null,
    expiresAt: iso(row.pay_expires_at),
    status: row.status,
    creditedAmount: num((row as Row & { credited_amount?: string | null }).credited_amount ?? null),
    paid: Boolean(row.paid_at),
    slipSent: Boolean(row.slip_hash),
    createdAt: iso(row.created_at) ?? "",
    balance: await walletBalance(userId),
  };
}

/** The customer's latest coin movements: top-ups (+), orders paid with coins (−), refunds (+). */
export async function listMyLedger(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ delta: string; reason: string; ref: string; note: string | null; created_at: string | Date }>`
    select delta, reason, ref, note, created_at from wallet_ledger where user_id = ${userId} order by id desc limit 15
  `;
  return rows.map((row) => ({
    delta: Number(row.delta),
    reason: row.reason,
    ref: row.reason === "admin" ? "" : row.ref.replace(/^(topup|order|refund):/, ""),
    note: row.reason === "admin" ? row.note ?? "" : "",
    createdAt: iso(row.created_at) ?? "",
  }));
}

export async function listMyTopups(userId: string) {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from wallet_topups where user_id = ${userId} order by created_at desc limit 10
  `;
  return rows.map((row) => ({
    id: row.id,
    amount: Number(row.amount),
    status: row.status,
    paid: Boolean(row.paid_at),
    slipSent: Boolean(row.slip_hash),
    createdAt: iso(row.created_at) ?? "",
  }));
}

/** Slip for a top-up: kept for the admin, who checks the bank. */
export async function attachWalletSlip(userId: string, id: string, imageHash: string, image: string) {
  const bytes = slipBytes(image, imageHash);
  if (!bytes) return { ok: false as const, error: "invalid" as const };
  const sql = await getSql();
  const used = await sql<{ id: string }>`
    select id from wallet_topups where slip_hash = ${imageHash} and id <> ${id}
    union all select id from orders where slip_hash = ${imageHash}
  `;
  if (used.length) return { ok: false as const, error: "duplicate" as const };

  // Same SlipOK check as order slips (security review 2026-12-09): the bank's
  // transaction reference may pay for one order OR one top-up, never both.
  // SlipOK off or down = no reference; the admin still checks the bank by hand.
  const mine = await sql<{ amount: string | number; pay_amount: string | number | null; pay_ref: string | null }>`
    select amount, pay_amount, pay_ref from wallet_topups where id = ${id} and user_id = ${userId} and status = 'pending'
  `;
  if (!mine[0]) return { ok: false as const, error: "closed" as const };
  const price = num(mine[0].pay_amount) ?? Number(mine[0].amount);
  const { claimSlip, isUniqueViolation } = await import("./slip-claims.server");
  if (!(await claimSlip(sql, `hash:${imageHash}`, "topup", id))) return { ok: false as const, error: "duplicate" as const };
  const { verifySlipWithSlipOk } = await import("./slipok.server");
  const check = await verifySlipWithSlipOk(bytes, price, (await getPaymentSettings()).promptPayId);
  const transRef = check?.transRef ?? null;
  // SlipOK alone saying "used before" (e.g. our first save failed) is kept for the
  // admin to judge, since coins are only ever added by hand. Our own records
  // finding the same transfer elsewhere is refused.
  if (transRef) {
    const sameTransfer = await sql<{ id: string }>`
      select id from wallet_topups where slip_trans_ref = ${transRef} and id <> ${id}
      union all select id from orders where slip_trans_ref = ${transRef}
    `;
    if (sameTransfer.length || !(await claimSlip(sql, `ref:${transRef}`, "topup", id))) {
      return { ok: false as const, error: "duplicate" as const };
    }
  }

  let rows: { id: string }[];
  try {
    rows = await sql<{ id: string }>`
      update wallet_topups set slip_image = ${image}, slip_hash = ${imageHash}, slip_at = now(),
        slip_trans_ref = ${transRef}, slip_check = ${check ? JSON.stringify(check) : null}::jsonb, updated_at = now()
      where id = ${id} and user_id = ${userId} and status = 'pending'
      returning id
    `;
  } catch (error) {
    // Unique slip_trans_ref: the same transfer was saved on another top-up a moment ago.
    if (isUniqueViolation(error)) return { ok: false as const, error: "duplicate" as const };
    throw error;
  }
  if (!rows.length) return { ok: false as const, error: "closed" as const };
  // SlipOK confirmed it with the bank: right amount, paid to the shop's own
  // account, never used before. Add the coins now (owner 2026-12-11). Anything
  // else (SlipOK off or unsure, wrong amount) waits for an admin.
  // A top-up that had a PlernPay QR is paid automatically through PlernPay; a slip
  // on it (or one matching a PlernPay amount) always goes to an admin (security review 2026-12-11).
  const { creditTopup, matchesPlernPayAmount } = await import("./coins.server");
  const auto =
    check?.result === "verified" &&
    check.provider !== "plernpay" &&
    Boolean(transRef) &&
    !mine[0].pay_ref &&
    !(await matchesPlernPayAmount(sql, check.amount ?? price));
  if (auto && check) {
    if (await creditTopup(sql, id, check.amount ?? price, "SlipOK (อัตโนมัติ)")) {
      await notifyWallet(id, "credited");
      return { ok: true as const, credited: true };
    }
  }
  await notifyWallet(id, "slip");
  return { ok: true as const, credited: false };
}

export async function adminListTopups(userId: string, status: WalletTopupStatus | "all"): Promise<AdminTopup[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<Row & { user_name: string | null; user_email: string | null; has_slip: boolean; slip_check: unknown; credited_amount: string | null }>`
    select t.id, t.user_id, t.amount, t.pay_amount, t.paid_at, t.status, t.decided_by, t.created_at, t.slip_check, t.credited_amount,
      (t.slip_hash is not null) as has_slip, u.name as user_name, u.email as user_email
    from wallet_topups t left join "user" u on u.id = t.user_id
    where ${status} = 'all' or t.status = ${status}
    order by t.created_at desc
    limit 200
  `;
  return rows.map((row) => ({
    id: row.id,
    userName: row.user_name ?? "",
    userEmail: row.user_email ?? "",
    amount: Number(row.amount),
    payAmount: num(row.pay_amount) ?? Number(row.amount),
    status: row.status,
    paid: Boolean(row.paid_at),
    hasSlip: Boolean(row.has_slip),
    createdAt: iso(row.created_at) ?? "",
    decidedBy: row.decided_by,
    creditedAmount: num(row.credited_amount),
    slipCheck: (row.slip_check as SlipCheck | null) ?? null,
  }));
}

export async function adminTopupSlip(userId: string, id: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<{ slip_image: string | null }>`select slip_image from wallet_topups where id = ${id}`;
  return rows[0]?.slip_image ? `data:image/jpeg;base64,${rows[0].slip_image}` : null;
}

export async function adminDecideTopup(userId: string, id: string, approve: boolean, bankConfirmed: boolean, creditAmount?: number | null) {
  const email = await requireAdmin(userId);
  const result = await adminDecideTopupRun(email, userId, id, approve, bankConfirmed, creditAmount);
  const { auditResult } = await import("@/lib/auth/admin-guard.server");
  return auditResult(email, "topupDecision", `${id} ${approve ? "approve" : "reject"}${creditAmount ? ` ${creditAmount}` : ""}`, result);
}

/**
 * Admin decision. Crediting needs the "money is in the bank" tick (owner's rule
 * for orders, kept for coins). One statement, so the coins are added at most once.
 */
async function adminDecideTopupRun(email: string, userId: string, id: string, approve: boolean, bankConfirmed: boolean, creditAmount?: number | null) {
    const sql = await getSql();
  if (!approve) {
    const rows = await sql<{ id: string }>`
      update wallet_topups set status = 'rejected', decided_by = ${email}, decided_at = now(), updated_at = now()
      where id = ${id} and status = 'pending' returning id
    `;
    return rows.length ? { ok: true as const } : { ok: false as const, error: "closed" as const };
  }
  if (!bankConfirmed) return { ok: false as const, error: "bank" as const };
  // "As much as arrived" (owner 2026-12-11): the admin may type what the bank
  // really shows; empty = the amount the customer chose.
  const rows = await sql<{ amount: string | number }>`select amount from wallet_topups where id = ${id} and status = 'pending'`;
  if (!rows[0]) return { ok: false as const, error: "closed" as const };
  const value = creditAmount == null ? Number(rows[0].amount) : Math.round(creditAmount * 100) / 100;
  if (!(value > 0) || value > WALLET_MAX) return { ok: false as const, error: "amount" as const };
  const { creditTopup } = await import("./coins.server");
  return (await creditTopup(sql, id, value, email)) ? { ok: true as const } : { ok: false as const, error: "closed" as const };
}

/** Find an account by email, name or UID (SPACE-100001, old RTS-100001, or 100001). */
export async function adminFindUsers(userId: string, query: string): Promise<AdminUserHit[]> {
  await requireAdmin(userId);
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const sql = await getSql();
  const digits = /^(?:(?:space|rts)-?)?(\d{4,12})$/i.exec(q)?.[1] ?? null;
  const like = `%${q.replace(/[\\%_]/g, "\\$&").toLowerCase()}%`;
  const rows = await sql<{ id: string; name: string | null; email: string; uid: string | null; balance: string | null }>`
    select u.id, u.name, u.email, p.uid::text as uid, w.balance
    from "user" u
    left join user_profiles p on p.user_id = u.id
    left join wallet_accounts w on w.user_id = u.id
    where coalesce(u."isAnonymous", false) = false and (lower(u.email) like ${like} or lower(u.name) like ${like} or (${digits}::text is not null and p.uid::text = ${digits}))
    order by u."createdAt" desc
    limit 8
  `;
  return rows.map((r) => ({ id: r.id, name: r.name ?? "", email: r.email, uid: r.uid ? `SPACE-${r.uid}` : "", balance: Number(r.balance ?? 0) }));
}

export async function adminAdjustCoins(userId: string, target: string, amount: number | null, note: string, requestId: string) {
  const email = await requireAdmin(userId);
  const result = await adminAdjustCoinsRun(email, userId, target, amount, note, requestId);
  const { auditResult } = await import("@/lib/auth/admin-guard.server");
  return auditResult(email, "adjustCoins", `${target} ${amount ?? ""} ${note}`, result);
}

/** Admin adds (+) or removes (−) R coin on any account, with a required reason. */
async function adminAdjustCoinsRun(email: string, userId: string, target: string, amount: number | null, note: string, requestId: string) {
    const value = parseAdjustAmount(amount);
  if (value == null) return { ok: false as const, error: "amount" as const };
  const reason = note.trim().slice(0, ADJUST_NOTE_MAX);
  if (reason.length < ADJUST_NOTE_MIN) return { ok: false as const, error: "note" as const };
  if (!/^[A-Za-z0-9-]{8,64}$/.test(requestId)) return { ok: false as const, error: "request" as const };
  const sql = await getSql();
  const { adjustCoins } = await import("./coins.server");
  return adjustCoins(sql, target, value, reason, email, requestId);
}

export async function adminListAdjustments(userId: string): Promise<AdminAdjustment[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<{ id: string; delta: string; note: string | null; created_by: string | null; created_at: string | Date; name: string | null; email: string | null }>`
    select l.id, l.delta, l.note, l.created_by, l.created_at, u.name, u.email
    from wallet_ledger l left join "user" u on u.id = l.user_id
    where l.reason = 'admin' order by l.id desc limit 30
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    userName: r.name ?? "",
    userEmail: r.email ?? "",
    delta: Number(r.delta),
    note: r.note ?? "",
    by: r.created_by ?? "",
    createdAt: iso(r.created_at) ?? "",
  }));
}
