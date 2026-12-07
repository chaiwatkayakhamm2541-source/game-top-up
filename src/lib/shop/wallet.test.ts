import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTopupId, isTopupId, parseTopupAmount, WALLET_MAX, WALLET_MIN } from "./wallet.ts";

test("top-up amount: whole baht within the limits", () => {
  assert.equal(parseTopupAmount("300"), 300);
  assert.equal(parseTopupAmount(" 1,000 "), 1000);
  assert.equal(parseTopupAmount(50), 50);
  for (const bad of ["", "abc", "10.5", "-50", WALLET_MIN - 1, WALLET_MAX + 1, null, "1e3"]) {
    assert.equal(parseTopupAmount(bad), null, String(bad));
  }
});

test("top-up ids", () => {
  assert.equal(formatTopupId("2612", 7), "RC-2612-00007");
  assert.equal(isTopupId("RC-2612-00007"), true);
  assert.equal(isTopupId("ORD-W-2612-00007"), false);
});
