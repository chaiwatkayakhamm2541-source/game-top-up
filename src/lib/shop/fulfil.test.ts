import assert from "node:assert/strict";
import { test } from "node:test";
import { bankConfirmed, orderFulfilState, planUnits, readFulfilSettings, requestRef } from "./fulfil.ts";

const base = {
  gameId: "c9k",
  gameName: "Conquest",
  packageId: "p1",
  packageLabel: "100 Gold",
  quantity: 1,
  razerLink: null as string | null,
  accountInfo: null,
  items: null,
  linkFlow: true,
};

test("settings default to off and admin mode", () => {
  assert.deepEqual(readFulfilSettings(new Map()), { autoFulfil: false, autoFulfilMode: "admin", supplierMinBalance: 500 });
  const on = readFulfilSettings(new Map([["autoFulfil", "on"], ["autoFulfilMode", "payment"], ["supplierMinBalance", "0"]]));
  assert.deepEqual(on, { autoFulfil: true, autoFulfilMode: "payment", supplierMinBalance: 0 });
  assert.equal(readFulfilSettings(new Map([["autoFulfilMode", "weird"]])).autoFulfilMode, "admin");
});

test("link order waits for its link, then makes one unit", () => {
  assert.deepEqual(planUnits(base), { ok: false, error: "link" });
  const r = planUnits({ ...base, razerLink: "https://pay.gold.razer.com/x" });
  assert.ok(r.ok);
  assert.equal(r.units.length, 1);
  assert.deepEqual(r.units[0].target, { kind: "link", url: "https://pay.gold.razer.com/x" });
});

test("UID order needs its boxes", () => {
  const uid = { ...base, linkFlow: false };
  assert.deepEqual(planUnits(uid), { ok: false, error: "target" });
  const r = planUnits({ ...uid, accountInfo: [{ label: "UID", value: "123" }] });
  assert.ok(r.ok && r.units[0].target.kind === "uid");
});

test("cart: one unit per pack, link lines need every link", () => {
  const items = [
    { gameId: "c9k", gameName: "C9K", packageId: "a", packageLabel: "A", qty: 2, linkFlow: true, links: ["l1"] as string[], fields: null, unitPrice: 1, unitCost: 1 },
    { gameId: "ml", gameName: "ML", packageId: "b", packageLabel: "B", qty: 1, linkFlow: false, links: [] as string[], fields: [{ label: "ID", value: "9" }], unitPrice: 1, unitCost: 1 },
  ];
  assert.deepEqual(planUnits({ ...base, items }), { ok: false, error: "link" });
  items[0].links.push("l2");
  const r = planUnits({ ...base, items });
  assert.ok(r.ok);
  assert.deepEqual(
    r.units.map((u) => [u.line, u.unit, u.packageId]),
    [[0, 0, "a"], [0, 1, "a"], [1, 0, "b"]],
  );
  assert.equal(r.units[1].label, "C9K · A (2/2)");
});

test("only bank-confirmed payments count", () => {
  assert.equal(bankConfirmed({ provider: "plernpay", result: "verified" }), true);
  assert.equal(bankConfirmed({ provider: "slipok", result: "verified" }), true);
  assert.equal(bankConfirmed({ provider: "admin-test", result: "verified" }), false);
  assert.equal(bankConfirmed({ provider: "slipok", result: "unavailable" }), false);
  assert.equal(bankConfirmed(null), false);
});

test("order state follows each pack's latest attempt", () => {
  const a = (line: number, unit: number, attempt: number, status: "success" | "failed" | "processing" | "unknown" | "sending") => ({ line, unit, attempt, status });
  assert.equal(orderFulfilState(2, []), null);
  assert.equal(orderFulfilState(2, [a(0, 0, 1, "success")]), "processing");
  assert.equal(orderFulfilState(2, [a(0, 0, 1, "success"), a(0, 1, 1, "success")]), "done");
  assert.equal(orderFulfilState(1, [a(0, 0, 1, "failed")]), "failed");
  assert.equal(orderFulfilState(1, [a(0, 0, 2, "success"), a(0, 0, 1, "failed")]), "done");
  assert.equal(orderFulfilState(2, [a(0, 0, 1, "unknown"), a(0, 1, 1, "success")]), "failed");
  assert.equal(orderFulfilState(1, [a(0, 0, 1, "sending")]), "sending");
});

test("request ref is unique per attempt", () => {
  assert.equal(requestRef("ORD-W-2612-00001", 0, 1, 2), "ORD-W-2612-00001-0-1-2");
});
