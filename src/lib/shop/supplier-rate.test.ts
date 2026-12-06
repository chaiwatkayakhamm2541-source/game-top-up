import assert from "node:assert/strict";
import { test } from "node:test";
import { decideRate, parseSupplierRate } from "./supplier-rate.ts";

test("reads reseller_rate from the SuperSix response", () => {
  const body = { success: true, data: { reseller_rate: 29.6, mode: "manual", channel: "RAZER" } };
  assert.equal(parseSupplierRate(body), 29.6);
  assert.equal(parseSupplierRate({ success: true, data: { reseller_rate: "29.55" } }), 29.55);
});

test("rejects broken or unlikely responses", () => {
  assert.equal(parseSupplierRate(null), null);
  assert.equal(parseSupplierRate({ success: false, data: { reseller_rate: 29.6 } }), null);
  assert.equal(parseSupplierRate({ success: true, data: {} }), null);
  assert.equal(parseSupplierRate({ success: true, data: { reseller_rate: 0 } }), null);
  assert.equal(parseSupplierRate({ success: true, data: { reseller_rate: 2960 } }), null);
});

test("decides whether to apply a fetched rate", () => {
  assert.equal(decideRate(29.6, 29.6, 29.6), "unchanged");
  assert.equal(decideRate(0, null, 29.6), "apply");
  assert.equal(decideRate(29.6, 29.6, 29.5), "apply");
  // Admin typed their own rate after the last sync: keep it until the supplier changes.
  assert.equal(decideRate(30, 29.6, 29.6), "seen");
  // Big jump waits for an admin.
  assert.equal(decideRate(29.6, 29.6, 40), "hold");
});
