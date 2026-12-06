import assert from "node:assert/strict";
import { test } from "node:test";
import { formatOrderNumber, periodOf } from "./order-number.ts";

test("order number format", () => {
  assert.equal(formatOrderNumber("W", "2612", 1), "ORD-W-2612-00001");
  assert.equal(formatOrderNumber("D", "2701", 123), "ORD-D-2701-00123");
});

test("period uses Thai time", () => {
  // 30 Nov 2026 18:00 UTC is already 1 Dec in Bangkok.
  assert.equal(periodOf(new Date("2026-11-30T18:00:00Z")), "2612");
  assert.equal(periodOf(new Date("2026-11-30T16:59:00Z")), "2611");
});
