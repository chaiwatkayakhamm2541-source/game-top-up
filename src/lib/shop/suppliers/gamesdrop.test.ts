import assert from "node:assert/strict";
import { test } from "node:test";
import {
  customerFrom,
  errorCode,
  gamesdropOfferId,
  isGamesdropCode,
  mapStatus,
  overPrice,
  parseBalance,
  parseQuote,
  quoteProblem,
  stateForError,
  toBaht,
} from "./gamesdrop.ts";

test("pack codes gd:<offerId> route to GamesDrop", () => {
  assert.equal(gamesdropOfferId("gd:1234"), 1234);
  assert.equal(gamesdropOfferId(" GD:999 "), 999);
  assert.equal(gamesdropOfferId("gd:"), null);
  assert.equal(gamesdropOfferId("gd:12a"), null);
  assert.equal(gamesdropOfferId("gd:-5"), null);
  assert.equal(gamesdropOfferId("MLBB-86"), null);
  assert.equal(isGamesdropCode("gd:1"), true);
  assert.equal(isGamesdropCode("RAZER-10"), false);
});

test("an error in the body counts even with HTTP 200", () => {
  assert.equal(errorCode({ error: { code: "WRONG_PRICE", message: "x" } }), "WRONG_PRICE");
  assert.equal(errorCode({ error: "OFFER_NOT_FOUND" }), "OFFER_NOT_FOUND");
  assert.equal(errorCode({ status: "COMPLETED" }), null);
  assert.equal(errorCode(null), null);
});

test("errors: sure not placed = failed, maybe placed = unknown", () => {
  assert.equal(stateForError("WRONG_PRICE", 200), "failed");
  assert.equal(stateForError("OFFER_NOT_FOUND", 404), "failed");
  assert.equal(stateForError("INVALID_TOKEN", 401), "failed");
  assert.equal(stateForError("TRANSACTION_DUPLICATE", 409), "unknown");
  assert.equal(stateForError("SERVICE_UNAVAILABLE", 503), "unknown");
  assert.equal(stateForError("SOMETHING_NEW", 500), "unknown");
  assert.equal(stateForError("SOMETHING_NEW", 400), "failed");
});

test("order status words", () => {
  assert.equal(mapStatus("COMPLETED"), "success");
  assert.equal(mapStatus("DELIVERED"), "success");
  assert.equal(mapStatus("SUBMITTED"), "processing");
  assert.equal(mapStatus("PROCESSING"), "processing");
  assert.equal(mapStatus("CANCELED"), "failed");
  assert.equal(mapStatus("REFUND"), "failed");
  assert.equal(mapStatus("SOMETHING_ELSE"), "processing");
  assert.equal(mapStatus(undefined), "unknown");
});

test("UID games only; first box = player, server/zone box = server", () => {
  assert.deepEqual(
    customerFrom({ kind: "uid", fields: [{ label: "Player ID", value: " 12345 " }, { label: "เซิร์ฟเวอร์ / โซน", value: "2001" }] }),
    { gameUserId: "12345", gameServerId: "2001" },
  );
  assert.deepEqual(customerFrom({ kind: "uid", fields: [{ label: "UID", value: "888" }] }), { gameUserId: "888" });
  assert.ok("error" in customerFrom({ kind: "link", url: "https://gold.razer.com/x" }));
  assert.ok("error" in customerFrom({ kind: "uid", fields: [{ label: "อีเมล", value: "a@b.c" }, { label: "รหัสผ่าน", value: "x" }] }));
  assert.ok("error" in customerFrom({ kind: "uid", fields: [{ label: "UID", value: "  " }] }));
});

test("find-one quote, also wrapped in data", () => {
  const q = parseQuote({ price: 1.05, unitPrice: 1.05, currency: "USD", isReturnDataForCustomer: false, isRequiredGameUserId: true });
  assert.deepEqual(q, {
    price: 1.05,
    currency: "USD",
    returnsCode: false,
    needsUser: true,
    needsServer: false,
    blocked: false,
    unavailable: false,
  });
  assert.equal(parseQuote({ price: 1, countryCompatibility: "blocked" })?.blocked, true);
  assert.equal(parseQuote({ price: 1, countryCompatibility: "unverified" })?.blocked, false);
  assert.equal(parseQuote({ price: 1, available: false })?.unavailable, true);
  assert.equal(parseQuote({ price: 1, canFulfillQuantity: false })?.unavailable, true);
  assert.equal(parseQuote({ data: { price: 2, currency: { code: "usd" } } })?.currency, "USD");
  assert.equal(parseQuote({ error: { code: "WRONG_PRICE" }, price: 1 }), null);
  assert.equal(parseQuote({ price: 0 }), null);
});

test("balance with currency object", () => {
  assert.deepEqual(parseBalance({ balance: 120.5, currency: { id: 1, code: "USD" } }), { amount: 120.5, currency: "USD" });
  assert.equal(parseBalance({ error: { code: "INVALID_TOKEN" } }), null);
});

test("baht cost and the no-loss check", () => {
  assert.equal(toBaht(1.05, 33.2), 34.86);
  assert.equal(toBaht(1.05, 0), null);
  assert.equal(overPrice(34.86, 35), false);
  assert.equal(overPrice(36, 35), true);
  assert.equal(overPrice(null, 35), false);
  assert.equal(overPrice(36, null), false);
});

test("never buy without a safe quote", () => {
  const ok = { price: 1, currency: "USD", returnsCode: false, needsUser: true, needsServer: false, blocked: false, unavailable: false };
  assert.equal(quoteProblem(ok, 33.2), null);
  assert.ok(quoteProblem(ok, 0)); // no baht rate set: the no-loss check can't run
  assert.ok(quoteProblem({ ...ok, currency: "KZT" }, 33.2)); // test offer 999 quotes in KZT
  assert.ok(quoteProblem({ ...ok, blocked: true }, 33.2));
  assert.ok(quoteProblem({ ...ok, unavailable: true }, 33.2));
  assert.ok(quoteProblem({ ...ok, returnsCode: true }, 33.2));
});
