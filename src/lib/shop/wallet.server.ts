import QRCode from "qrcode";
import { getSql } from "@/lib/db";
import { notifyWallet } from "./admin-notify.server";
import { periodOf } from "./order-number";
import { payQr, requireAdmin, slipBytes } from "./orders.server";
import type { SlipCheck } from "./slipok";
import { getPaymentSettings } from "./store.server";
import { formatTopupId, type AdminTopup, type WalletTopupStatus, type WalletTopupView } from "./wallet";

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
  const sql = await getSql();
  const rows = await sql<{ total: string | null }>`select sum(delta) as total from wallet_ledger where user_id = ${userId}`;
  return Math.round(Number(rows[0]?.total ?? 0) * 100) / 100;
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

/** Ask PlernPay whether the money arrived (at most every 10 s). The admin still credits the coins. */
async function refreshPaid(row: Row) {
  if (row.status !== "pending" || !row.pay_ref || row.paid_at) return false;
  const sql = await getSql();
  const claimed = await sql<{ id: string }>`
    update wallet_topups set pay_checked_at = now()
    where id = ${row.id} and (pay_checked_at is null or pay_checked_at < now() - interval '10 seconds')
    returning id
  `;
  if (!claimed.length) return false;
  const { topupState } = await import("./plernpay.server");
  if ((await topupState(row.pay_ref)) !== "confirmed") return false;
  const marked = await sql<{ id: string }>`
    update wallet_topups set paid_at = now(), updated_at = now() where id = ${row.id} and paid_at is null returning id
  `;
  if (marked.length) await notifyWallet(row.id, "paid");
  return true;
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
    paid: Boolean(row.paid_at),
    slipSent: Boolean(row.slip_hash),
    createdAt: iso(row.created_at) ?? "",
    balance: await walletBalance(userId),
  };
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
  const mine = await sql<{ amount: string | number; pay_amount: string | number | null }>`
    select amount, pay_amount from wallet_topups where id = ${id} and user_id = ${userId} and status = 'pending'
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
  await notifyWallet(id, "slip");
  return { ok: true as const };
}

export async function adminListTopups(userId: string, status: WalletTopupStatus | "all"): Promise<AdminTopup[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<Row & { user_name: string | null; user_email: string | null; has_slip: boolean; slip_check: unknown }>`
    select t.id, t.user_id, t.amount, t.pay_amount, t.paid_at, t.status, t.decided_by, t.created_at, t.slip_check,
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
    slipCheck: (row.slip_check as SlipCheck | null) ?? null,
  }));
}

export async function adminTopupSlip(userId: string, id: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<{ slip_image: string | null }>`select slip_image from wallet_topups where id = ${id}`;
  return rows[0]?.slip_image ? `data:image/jpeg;base64,${rows[0].slip_image}` : null;
}

/**
 * Admin decision. Crediting needs the "money is in the bank" tick (owner's rule
 * for orders, kept for coins). One statement, so the coins are added at most once.
 */
export async function adminDecideTopup(userId: string, id: string, approve: boolean, bankConfirmed: boolean) {
  const email = await requireAdmin(userId);
  const sql = await getSql();
  if (!approve) {
    const rows = await sql<{ id: string }>`
      update wallet_topups set status = 'rejected', decided_by = ${email}, decided_at = now(), updated_at = now()
      where id = ${id} and status = 'pending' returning id
    `;
    return rows.length ? { ok: true as const } : { ok: false as const, error: "closed" as const };
  }
  if (!bankConfirmed) return { ok: false as const, error: "bank" as const };
  const rows = await sql<{ id: string }>`
    with t as (
      update wallet_topups set status = 'credited', decided_by = ${email}, decided_at = now(), updated_at = now()
      where id = ${id} and status = 'pending'
      returning id, user_id, amount
    )
    insert into wallet_ledger (user_id, delta, reason, ref, created_by)
    select user_id, amount, 'topup', 'topup:' || id, ${email} from t
    on conflict (ref) do nothing
    returning id
  `;
  return rows.length ? { ok: true as const } : { ok: false as const, error: "closed" as const };
}
