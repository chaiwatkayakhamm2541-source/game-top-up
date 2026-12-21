import type { Sql } from "@/lib/db";
import { unavailableCheck, type SlipCheck } from "./slipok.ts";

/**
 * R coin money movements (owner 2026-12-11: "ทำให้ใช้งานได้จริง").
 *
 * Rules, all enforced inside single SQL statements (no separate "check then
 * write" steps that two clicks at the same moment could both pass):
 * - The balance lives in `wallet_accounts` (one row per customer, CHECK >= 0)
 *   and every change also writes one `wallet_ledger` line with a unique `ref`,
 *   so the same top-up, payment or refund can never be counted twice.
 * - Paying locks the order row and takes the coins only while the balance is
 *   at least the price; a second click finds the order already paid.
 * - Coins are backed 1:1 by baht that reached the shop's bank account. Nothing
 *   here creates coins without a confirmed top-up (or an admin's decision).
 */

/** Who to show as the payer / confirmer on coin-paid orders. */
export const COIN_PAYER = "R coin";

export async function walletBalance(sql: Sql, userId: string): Promise<number> {
  const rows = await sql<{ balance: string | null }>`select balance from wallet_accounts where user_id = ${userId}`;
  return Math.round(Number(rows[0]?.balance ?? 0) * 100) / 100;
}

/**
 * Credit a pending top-up with what really arrived. Returns false when it was
 * already decided (credited or rejected), so a second call does nothing.
 */
export async function creditTopup(sql: Sql, id: string, amount: number, by: string): Promise<boolean> {
  const value = Math.round(amount * 100) / 100;
  if (!(value > 0)) return false;
  const rows = await sql<{ user_id: string }>`
    with t as (
      update wallet_topups set status = 'credited', credited_amount = ${value}::numeric,
        decided_by = ${by}, decided_at = now(), updated_at = now()
      where id = ${id} and status = 'pending'
      returning id, user_id
    ), l as (
      insert into wallet_ledger (user_id, delta, reason, ref, created_by)
      select user_id, ${value}::numeric, 'topup', 'topup:' || id, ${by} from t
      on conflict (ref) do nothing
      returning user_id, delta
    ), a as (
      insert into wallet_accounts (user_id, balance)
      select user_id, delta from l
      on conflict (user_id) do update set balance = wallet_accounts.balance + excluded.balance, updated_at = now()
      returning user_id
    )
    select user_id from a
  `;
  return rows.length > 0;
}

export type AdjustResult = { ok: true; balance: number } | { ok: false; error: "coins" | "user" | "done" };

/**
 * Admin adds or removes R coin by hand (owner 2026-12-14: payment failed or
 * money came in outside the system). One statement: ledger line (reason
 * "admin", unique ref "manual:<requestId>" so a double click counts once, admin
 * email + note kept) and balance. A deduction only happens while the balance
 * covers it, so it can never go below 0.
 */
export async function adjustCoins(sql: Sql, userId: string, delta: number, note: string, by: string, requestId: string): Promise<AdjustResult> {
  const value = Math.round(delta * 100) / 100;
  const ref = `manual:${requestId}`;
  if ((await sql<{ id: number }>`select id from wallet_ledger where ref = ${ref}`).length) return { ok: false, error: "done" };
  // Guests (guest checkout) have no wallet: coins given to one could never be used.
  if (!(await sql<{ id: string }>`select id from "user" where id = ${userId} and coalesce("isAnonymous", false) = false`).length) return { ok: false, error: "user" };
  const rows =
    value > 0
      ? await sql<{ balance: string }>`
          with l as (
            insert into wallet_ledger (user_id, delta, reason, ref, created_by, note)
            values (${userId}, ${value}::numeric, 'admin', ${ref}, ${by}, ${note})
            on conflict (ref) do nothing returning user_id, delta
          ), a as (
            insert into wallet_accounts (user_id, balance) select user_id, delta from l
            on conflict (user_id) do update set balance = wallet_accounts.balance + excluded.balance, updated_at = now()
            returning balance
          ) select balance from a`
      : await sql<{ balance: string }>`
          with a as (
            update wallet_accounts set balance = balance + ${value}::numeric, updated_at = now()
            where user_id = ${userId} and balance + ${value}::numeric >= 0 returning user_id, balance
          ), l as (
            insert into wallet_ledger (user_id, delta, reason, ref, created_by, note)
            select user_id, ${value}::numeric, 'admin', ${ref}, ${by}, ${note} from a
            on conflict (ref) do nothing returning id
          ) select a.balance from a, l`;
  if (!rows[0]) return { ok: false, error: value < 0 ? "coins" : "done" };
  return { ok: true, balance: Math.round(Number(rows[0].balance) * 100) / 100 };
}

export type CoinPayResult =
  | { ok: true; balance: number }
  | { ok: false; error: "closed" | "coins"; balance: number; price?: number };

/**
 * Pay one pending order of this customer with R coin, all in one statement:
 * order locked, coins taken only if enough, ledger line, order marked paid
 * (`slip_ok`, provider "rcoin", bank confirmed by "R coin" since the money
 * already reached the bank when the coins were topped up).
 */
export async function payOrderWithCoins(sql: Sql, userId: string, orderId: string): Promise<CoinPayResult> {
  const check: SlipCheck = { ...unavailableCheck("Paid with R coin"), provider: "rcoin", result: "verified" };
  const rows = await sql<{ balance: string | null; paid: number | string; price: string | null }>`
    with o as (
      select id, user_id, price from orders
      where id = ${orderId} and user_id = ${userId} and status = 'pending' and not coalesce(is_test, false)
        and paid_at is null and price > 0
      for update
    ), d as (
      update wallet_accounts w set balance = w.balance - o.price, updated_at = now()
      from o
      where w.user_id = o.user_id and w.balance >= o.price
      returning w.user_id, o.price, w.balance
    ), l as (
      insert into wallet_ledger (user_id, delta, reason, ref, created_by)
      select user_id, -price, 'order', 'order:' || ${orderId}, ${COIN_PAYER} from d
      returning id
    ), u as (
      update orders set status = 'slip_ok', paid_at = now(), slip_amount = d.price,
        slip_check = ${JSON.stringify({ ...check, transRef: `order:${orderId}` })}::jsonb,
        bank_checked_by = ${COIN_PAYER}, bank_checked_at = now(), updated_at = now()
      from d
      where orders.id = ${orderId} and exists (select 1 from l)
      returning orders.id
    )
    select (select balance from d) as balance, (select count(*) from u) as paid, (select price from o) as price
  `;
  const row = rows[0];
  if (row && Number(row.paid) > 0) return { ok: true, balance: Math.round(Number(row.balance) * 100) / 100 };
  const balance = await walletBalance(sql, userId);
  if (row?.price == null) return { ok: false, error: "closed", balance };
  return { ok: false, error: "coins", balance, price: Number(row.price) };
}

/** Was this order paid with R coin? (Its ledger line.) */
export async function coinPaid(sql: Sql, orderId: string): Promise<number | null> {
  const rows = await sql<{ delta: string }>`select delta from wallet_ledger where ref = ${"order:" + orderId} and delta < 0`;
  return rows[0] ? -Number(rows[0].delta) : null;
}

/** Has the R coin of this order been given back already? */
export async function coinRefunded(sql: Sql, orderId: string): Promise<boolean> {
  const rows = await sql<{ id: string }>`select id from wallet_ledger where ref = ${"refund:" + orderId}`;
  return rows.length > 0;
}

/**
 * Give back the coins of an order paid with R coin (order cancelled). Once only:
 * the ledger ref "refund:<order>" is unique. Returns the amount given back.
 */
export async function refundOrderCoins(sql: Sql, orderId: string, by: string): Promise<number> {
  const rows = await sql<{ delta: string }>`
    with paid as (
      select user_id, -delta as amount from wallet_ledger where ref = ${"order:" + orderId} and delta < 0
    ), l as (
      insert into wallet_ledger (user_id, delta, reason, ref, created_by)
      select user_id, amount, 'refund', 'refund:' || ${orderId}, ${by} from paid
      on conflict (ref) do nothing
      returning user_id, delta
    ), a as (
      insert into wallet_accounts (user_id, balance)
      select user_id, delta from l
      on conflict (user_id) do update set balance = wallet_accounts.balance + excluded.balance, updated_at = now()
      returning user_id
    )
    select delta from l where exists (select 1 from a)
  `;
  return rows[0] ? Number(rows[0].delta) : 0;
}

/**
 * Security review 2026-12-11: PlernPay confirms a transfer without giving us its
 * bank reference, so the slip of that same transfer could later pass SlipOK on
 * another order or top-up with the same amount. Any slip whose amount equals a
 * PlernPay-confirmed amount from the last 30 days is never trusted on its own:
 * it goes to an admin instead.
 */
export async function matchesPlernPayAmount(sql: Sql, amount: number | null | undefined): Promise<boolean> {
  if (amount == null || !Number.isFinite(amount)) return true;
  const rows = await sql<{ id: string }>`
    select id from orders
    where pay_ref is not null and paid_at is not null and pay_amount = ${amount}::numeric
      and paid_at > now() - interval '30 days'
    union all
    select id from wallet_topups
    where pay_ref is not null and paid_at is not null and pay_amount = ${amount}::numeric
      and paid_at > now() - interval '30 days'
    limit 1
  `;
  return rows.length > 0;
}
