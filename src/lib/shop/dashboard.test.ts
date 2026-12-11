import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDashboard, change, dashRangeOf, dashWindow, type DashOrder } from "./dashboard.ts";

// 2026-12-11 12:00 Bangkok = 05:00 UTC.
const now = new Date("2026-12-11T05:00:00Z");
const order = (iso: string, price: number, cost: number | null, customer: string | null, game = "rov", pack = "rov-2"): DashOrder => ({
  createdAt: iso,
  price,
  cost,
  customer,
  lines: [{ gameId: game, gameName: game.toUpperCase(), packageId: pack, packageLabel: pack, qty: 1, sales: price, cost }],
});

test("range names fall back to today", () => {
  assert.equal(dashRangeOf("7d"), "7d");
  assert.equal(dashRangeOf("nope"), "today");
});

test("today runs from Bangkok midnight", () => {
  const w = dashWindow("today", now);
  assert.equal(new Date(w.start).toISOString(), "2026-12-10T17:00:00.000Z");
  assert.equal(new Date(w.end).toISOString(), "2026-12-11T17:00:00.000Z");
});

test("totals, profit and previous period", () => {
  const orders = [
    order("2026-12-11T03:00:00Z", 100, 80, "u:a"), // today 10:00
    order("2026-12-10T20:00:00Z", 50, null, "u:b"), // today 03:00 (UTC+7), cost unknown
    order("2026-12-10T05:00:00Z", 200, 150, "u:a"), // yesterday
  ];
  const d = buildDashboard(orders, [], "today", now);
  assert.equal(d.totals.orders, 2);
  assert.equal(d.totals.sales, 150);
  assert.equal(d.totals.profit, 20);
  assert.equal(d.totals.missingCost, 1);
  assert.equal(d.previous.sales, 200);
  assert.equal(d.buckets.length, 24);
  assert.equal(d.buckets[10].sales, 100);
  assert.equal(d.buckets[3].sales, 50);
});

test("new vs returning customers", () => {
  const orders = [
    order("2026-12-01T05:00:00Z", 100, 80, "u:a"),
    order("2026-12-11T03:00:00Z", 100, 80, "u:a"),
    order("2026-12-11T04:00:00Z", 100, 80, "u:b"),
    order("2026-12-11T04:30:00Z", 100, 80, null),
  ];
  const d = buildDashboard(orders, [], "today", now);
  assert.deepEqual(d.customers, { total: 2, new: 1, returning: 1 });
});

test("rankings sort by sales and fold cart lines", () => {
  const orders = [
    order("2026-12-11T03:00:00Z", 100, 80, "u:a", "rov", "rov-2"),
    order("2026-12-11T03:10:00Z", 300, 200, "u:b", "ff", "ff-1"),
    order("2026-12-11T03:20:00Z", 100, 80, "u:c", "rov", "rov-2"),
  ];
  const d = buildDashboard(orders, [], "today", now);
  assert.equal(d.topGames[0].id, "ff");
  assert.equal(d.topPacks.find((p) => p.name === "rov-2")?.qty, 2);
});

test("R coin movements", () => {
  const coins = [
    { createdAt: "2026-12-11T03:00:00Z", delta: 500, ref: "topup:RC-1" },
    { createdAt: "2026-12-11T03:30:00Z", delta: -120, ref: "order:ORD-W-2612-00001" },
    { createdAt: "2026-12-11T04:00:00Z", delta: 120, ref: "refund:ORD-W-2612-00001" },
    { createdAt: "2026-11-01T04:00:00Z", delta: 100, ref: "topup:RC-0" },
  ];
  const d = buildDashboard([], coins, "today", now);
  assert.deepEqual(d.coins, { toppedUp: 500, spent: 120, refunded: 120, outstanding: 600 });
});

test("change handles zero", () => {
  assert.equal(change(150, 100), 50);
  assert.equal(change(5, 0), null);
});
