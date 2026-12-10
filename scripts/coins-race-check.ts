/**
 * Manual check on a real Postgres (not run by `npm test`): many R coin payments
 * fired at the same moment from separate connections never overspend.
 *
 *   DATABASE_URL=postgres://… node --experimental-strip-types scripts/coins-race-check.ts
 *
 * Use a throwaway database: it creates and drops its own tables in schema "coins_race".
 */
import pg from "pg";
import type { Sql } from "../src/lib/db.ts";
import { creditTopup, payOrderWithCoins, refundOrderCoins, walletBalance } from "../src/lib/shop/coins.server.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to a throwaway database");
const pool = new pg.Pool({ connectionString: url, max: 20, options: "-c search_path=coins_race" });
const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
  const text = strings.reduce((acc, part, i) => acc + part + (i < values.length ? `$${i + 1}` : ""), "");
  return (await pool.query(text, values)).rows;
}) as unknown as Sql;

await pool.query(`drop schema if exists coins_race cascade; create schema coins_race;`);
await pool.query(`
  create table "user" (id text primary key);
  create table orders (id text primary key, user_id text, price numeric(12,2), status text not null default 'pending',
    is_test boolean not null default false, paid_at timestamptz, slip_amount numeric(12,2), slip_check jsonb,
    bank_checked_by text, bank_checked_at timestamptz, updated_at timestamptz);
  create table wallet_topups (id text primary key, user_id text not null references "user"(id), amount numeric(12,2) not null,
    status text not null default 'pending', credited_amount numeric(12,2), decided_by text, decided_at timestamptz, updated_at timestamptz);
  create table wallet_ledger (id bigserial primary key, user_id text not null references "user"(id), delta numeric(12,2) not null,
    reason text not null, ref text not null unique, created_by text, created_at timestamptz not null default now());
  create table wallet_accounts (user_id text primary key references "user"(id), balance numeric(12,2) not null default 0 check (balance >= 0),
    updated_at timestamptz not null default now());
  insert into "user" values ('u1');
  insert into wallet_topups (id, user_id, amount) values ('RC-1', 'u1', 1000);
`);
// 40 orders of 70 R each, every one tried twice at the same time: 1000 R pays for 14.
const ids = Array.from({ length: 40 }, (_, i) => `O${i}`);
await pool.query(`insert into orders (id, user_id, price) select unnest($1::text[]), 'u1', 70`, [ids]);
await Promise.all([creditTopup(sql, "RC-1", 1000, "t"), creditTopup(sql, "RC-1", 1000, "t"), creditTopup(sql, "RC-1", 1000, "t")]);
const results = await Promise.all([...ids, ...ids].map((id) => payOrderWithCoins(sql, "u1", id)));
const paid = results.filter((r) => r.ok).length;
const balance = await walletBalance(sql, "u1");
const ledger = Number((await pool.query(`select sum(delta) s from wallet_ledger`)).rows[0].s);
const paidOrders = Number((await pool.query(`select count(*) c from orders where status = 'slip_ok'`)).rows[0].c);
await Promise.all(["O0", "O0", "O1"].map((id) => refundOrderCoins(sql, id, "t")));
const afterRefund = await walletBalance(sql, "u1");
console.log({ paid, paidOrders, balance, ledger, afterRefund });
const ok = paid === 14 && paidOrders === 14 && balance === 20 && ledger === 20 && afterRefund === 160;
console.log(ok ? "OK: no overspend, no double pay, refunds once" : "FAILED");
await pool.query(`drop schema coins_race cascade`);
await pool.end();
process.exit(ok ? 0 : 1);
