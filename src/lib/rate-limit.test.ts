import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { consumeRate } from "./rate-limit.ts";

async function db() {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL("../../migrations/0016_rate_limits.sql", import.meta.url), "utf8"));
  return { pg, sql: { query: async <T>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows } };
}

test("allows up to max per window, then blocks", async () => {
  const { sql } = await db();
  const rule = { max: 3, windowSeconds: 600 };
  const results = [];
  for (let i = 0; i < 5; i += 1) results.push(await consumeRate(sql, "order", "u1", rule));
  assert.deepEqual(results, [true, true, true, false, false]);
});

test("users and actions are counted separately", async () => {
  const { sql } = await db();
  const rule = { max: 1, windowSeconds: 600 };
  assert.equal(await consumeRate(sql, "order", "a", rule), true);
  assert.equal(await consumeRate(sql, "order", "a", rule), false);
  assert.equal(await consumeRate(sql, "order", "b", rule), true);
  assert.equal(await consumeRate(sql, "slip", "a", rule), true);
});

test("a new window starts after the old one ends", async () => {
  const { pg, sql } = await db();
  const rule = { max: 1, windowSeconds: 60 };
  assert.equal(await consumeRate(sql, "renew", "u", rule), true);
  assert.equal(await consumeRate(sql, "renew", "u", rule), false);
  await pg.query(`update rate_limits set window_start = now() - interval '61 seconds'`);
  assert.equal(await consumeRate(sql, "renew", "u", rule), true);
});
