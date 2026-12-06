import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCreated, parseState, secondsLeft } from "./plernpay.ts";

test("reads a created QR", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  const body = { code: 200, ref: "TP123", amount: 170, unique_amount: 170.37, qr_code: "000201...", status: "pending", expires_in: 900 };
  assert.deepEqual(parseCreated(body, now), { ref: "TP123", amount: 170.37, qr: "000201...", expiresAt: "2026-12-07T00:15:00.000Z" });
  assert.equal(parseCreated({ data: { ...body, expires_at: "2026-12-07T00:10:00Z" } }, now)?.expiresAt, "2026-12-07T00:10:00Z");
  assert.equal(parseCreated({ code: 1022, error: "bot" }), null);
  assert.equal(parseCreated(null), null);
});

test("reads states", () => {
  assert.equal(parseState({ status: "confirmed" }), "confirmed");
  assert.equal(parseState({ data: { status: "EXPIRED" } }), "expired");
  assert.equal(parseState({ status: "paid" }), "confirmed");
  assert.equal(parseState({ status: "weird" }), null);
  assert.equal(parseState(null), null);
});

test("seconds left", () => {
  const t = Date.parse("2026-12-07T00:00:00Z");
  assert.equal(secondsLeft("2026-12-07T00:15:00Z", t), 900);
  assert.equal(secondsLeft("2026-12-06T23:00:00Z", t), 0);
  assert.equal(secondsLeft(null, t), 0);
});
