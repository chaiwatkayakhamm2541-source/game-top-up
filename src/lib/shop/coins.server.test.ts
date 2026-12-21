import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "@/lib/db";
import { adjustCoins, coinPaid, coinRefunded, creditTopup, payOrderWithCoins, refundOrderCoins, walletBalance } from "./coins.server.ts";

/** A throwaway Postgres (PGlite) with just the tables the coin code touches. */
async function db() {
  const pg = new PGlite();
  await pg.exec(`
    create table "user" (id text primary key, "isAnonymous" boolean default false);
    create table orders (id text primary key, user_id text, price numeric(12,2), status text not null default 'pending',
      is_test boolean not null default false, paid_at timestamptz, slip_amount numeric(12,2), slip_check jsonb,
      bank_checked_by text, bank_checked_at timestamptz, updated_at timestamptz);
    create table wallet_topups (id text primary key, user_id text not null references "user"(id), amount numeric(12,2) not null,
      status text not null default 'pending', credited_amount numeric(12,2), decided_by text, decided_at timestamptz, updated_at timestamptz);
    create table wallet_ledger (id bigserial primary key, user_id text not null references "user"(id), delta numeric(12,2) not null,
      reason text not null, ref text not null unique, created_by text, note text, created_at timestamptz not null default now());
    create table wallet_accounts (user_id text primary key references "user"(id), balance numeric(12,2) not null default 0 check (balance >= 0),
      updated_at timestamptz not null default now());
    insert into "user" values ('u1'), ('u2');
  `);
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((acc, part, i) => acc + part + (i < values.length ? `$${i + 1}` : ""), "");
    return (await pg.query(text, values)).rows;
  }) as unknown as Sql;
  return { pg, sql };
}

const ledgerSum = async (pg: PGlite, user: string) =>
  Number((await pg.query<{ s: string }>(`select coalesce(sum(delta), 0) as s from wallet_ledger where user_id = $1`, [user])).rows[0].s);

test("top-up is credited once, with what really arrived", async () => {
  const { pg, sql } = await db();
  await pg.exec(`insert into wallet_topups (id, user_id, amount) values ('RC-1', 'u1', 100)`);
  assert.equal(await creditTopup(sql, "RC-1", 100.37, "PlernPay"), true);
  assert.equal(await creditTopup(sql, "RC-1", 100.37, "PlernPay"), false, "second credit does nothing");
  assert.equal(await walletBalance(sql, "u1"), 100.37);
  assert.equal(await ledgerSum(pg, "u1"), 100.37);
  await pg.exec(`insert into wallet_topups (id, user_id, amount, status) values ('RC-2', 'u1', 50, 'rejected')`);
  assert.equal(await creditTopup(sql, "RC-2", 50, "x"), false, "rejected top-ups are never credited");
});

test("paying an order takes the coins once; not enough = nothing taken", async () => {
  const { pg, sql } = await db();
  await pg.exec(`
    insert into wallet_topups (id, user_id, amount) values ('RC-1', 'u1', 100);
    insert into orders (id, user_id, price) values ('O1', 'u1', 60), ('O2', 'u1', 60), ('O3', 'u2', 10), ('T1', 'u1', 5);
    update orders set is_test = true where id = 'T1';
  `);
  await creditTopup(sql, "RC-1", 100, "admin");
  assert.deepEqual(await payOrderWithCoins(sql, "u1", "O1"), { ok: true, balance: 40 });
  const again = await payOrderWithCoins(sql, "u1", "O1");
  assert.equal(!again.ok && again.error, "closed", "an order is paid once");
  const short = await payOrderWithCoins(sql, "u1", "O2");
  assert.equal(!short.ok && short.error, "coins");
  assert.equal((await pg.query<{ status: string }>(`select status from orders where id = 'O2'`)).rows[0].status, "pending");
  assert.equal((await payOrderWithCoins(sql, "u1", "O3")).ok, false, "someone else's order");
  assert.equal((await payOrderWithCoins(sql, "u2", "O3")).ok, false, "no coins at all");
  assert.equal((await payOrderWithCoins(sql, "u1", "T1")).ok, false, "test orders are not paid with coins");
  const paid = (
    await pg.query<{ status: string; bank_checked_by: string; slip_check: { provider: string } }>(
      `select status, bank_checked_by, slip_check from orders where id = 'O1'`,
    )
  ).rows[0];
  assert.equal(paid.status, "slip_ok");
  assert.equal(paid.bank_checked_by, "R coin");
  assert.equal(paid.slip_check.provider, "rcoin");
  assert.equal(await coinPaid(sql, "O1"), 60);
  assert.equal(await walletBalance(sql, "u1"), 40);
  assert.equal(await ledgerSum(pg, "u1"), 40);
});

test("payments sent together never take more than the balance", async () => {
  const { pg, sql } = await db();
  await pg.exec(`
    insert into wallet_topups (id, user_id, amount) values ('RC-1', 'u1', 100);
    insert into orders (id, user_id, price) values ('A', 'u1', 70), ('B', 'u1', 70);
  `);
  await creditTopup(sql, "RC-1", 100, "admin");
  const results = await Promise.all([
    payOrderWithCoins(sql, "u1", "A"),
    payOrderWithCoins(sql, "u1", "B"),
    payOrderWithCoins(sql, "u1", "A"),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(await walletBalance(sql, "u1"), 30);
  assert.equal(await ledgerSum(pg, "u1"), 30);
});

test("refund gives the coins back once", async () => {
  const { pg, sql } = await db();
  await pg.exec(`
    insert into wallet_topups (id, user_id, amount) values ('RC-1', 'u1', 100);
    insert into orders (id, user_id, price) values ('O1', 'u1', 60), ('O2', 'u1', 10);
  `);
  await creditTopup(sql, "RC-1", 100, "admin");
  await payOrderWithCoins(sql, "u1", "O1");
  assert.equal(await coinRefunded(sql, "O1"), false);
  assert.equal(await refundOrderCoins(sql, "O1", "admin"), 60);
  assert.equal(await refundOrderCoins(sql, "O1", "admin"), 0, "never twice");
  assert.equal(await refundOrderCoins(sql, "O2", "admin"), 0, "an order not paid with coins gives nothing");
  assert.equal(await coinRefunded(sql, "O1"), true);
  assert.equal(await walletBalance(sql, "u1"), 100);
  assert.equal(await ledgerSum(pg, "u1"), 100);
});

test("admin manual credit and deduction: audit line, no double click, never below 0", async () => {
  const { pg, sql } = await db();
  assert.deepEqual(await adjustCoins(sql, "u1", 50, "โอนนอกระบบ", "admin@x", "req-00000001"), { ok: true, balance: 50 });
  assert.deepEqual(await adjustCoins(sql, "u1", 50, "โอนนอกระบบ", "admin@x", "req-00000001"), { ok: false, error: "done" });
  assert.deepEqual(await adjustCoins(sql, "u1", -20.5, "แก้ไขยอดผิด", "admin@x", "req-00000002"), { ok: true, balance: 29.5 });
  assert.deepEqual(await adjustCoins(sql, "u1", -100, "เกินยอด", "admin@x", "req-00000003"), { ok: false, error: "coins" });
  assert.deepEqual(await adjustCoins(sql, "u2", -5, "ไม่มีบัญชี", "admin@x", "req-00000004"), { ok: false, error: "coins" });
  assert.deepEqual(await adjustCoins(sql, "nobody", 5, "x", "admin@x", "req-00000005"), { ok: false, error: "user" });
  // Guest-checkout users have no wallet: coins given to one could never be used.
  await pg.query(`insert into "user" (id, "isAnonymous") values ('guest1', true)`);
  assert.deepEqual(await adjustCoins(sql, "guest1", 5, "x", "admin@x", "req-00000006"), { ok: false, error: "user" });
  assert.equal(await walletBalance(sql, "u1"), 29.5);
  assert.equal(await ledgerSum(pg, "u1"), 29.5);
  const rows = (await pg.query<{ created_by: string; note: string }>(`select created_by, note from wallet_ledger where reason = 'admin'`)).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].created_by, "admin@x");
});
