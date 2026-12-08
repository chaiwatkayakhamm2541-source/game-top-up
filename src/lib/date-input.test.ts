import { test } from "node:test";
import assert from "node:assert/strict";
import { bangkokDayKey, formatDateInput, parseDateInput } from "./date-input.ts";

const today = { y: 2026, m: 12, d: 8 };

test("Thai Buddhist years and short years become Christian years", () => {
  assert.deepEqual(parseDateInput("1/11/2569", today), { y: 2026, m: 11, d: 1 });
  assert.deepEqual(parseDateInput("1-11-69", today), { y: 2026, m: 11, d: 1 });
  assert.deepEqual(parseDateInput("01.11.2026", today), { y: 2026, m: 11, d: 1 });
  assert.deepEqual(parseDateInput("01112569", today), { y: 2026, m: 11, d: 1 });
  assert.deepEqual(parseDateInput("011169", today), { y: 2026, m: 11, d: 1 });
});

test("missing parts come from today", () => {
  assert.deepEqual(parseDateInput("1/11", today), { y: 2026, m: 11, d: 1 });
  assert.deepEqual(parseDateInput("5", today), { y: 2026, m: 12, d: 5 });
});

test("a day past the month's end becomes its last day", () => {
  assert.deepEqual(parseDateInput("31/2/2569", today), { y: 2026, m: 2, d: 28 });
});

test("nonsense is refused", () => {
  assert.equal(parseDateInput("", today), null);
  assert.equal(parseDateInput("abc", today), null);
  assert.equal(parseDateInput("1/13/2569", today), null);
  assert.equal(parseDateInput("0/1/2569", today), null);
});

test("formats in Thai and English", () => {
  assert.equal(formatDateInput({ y: 2026, m: 11, d: 1 }, "th"), "1/11/2569");
  assert.equal(formatDateInput({ y: 2026, m: 11, d: 1 }, "en"), "1/11/2026");
});

test("order times are grouped by the Bangkok day", () => {
  assert.equal(bangkokDayKey("2026-11-30T17:30:00Z"), 20261201);
  assert.equal(bangkokDayKey("2026-11-30T16:59:00Z"), 20261130);
});
