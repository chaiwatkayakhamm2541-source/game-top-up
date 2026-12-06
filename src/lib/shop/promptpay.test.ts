import assert from "node:assert/strict";
import { test } from "node:test";
import { promptPayPayload } from "./promptpay.ts";

test("national id payload matches the known PromptPay vector", () => {
  assert.equal(
    promptPayPayload("1111111111111"),
    "00020101021129370016A000000677010111021311111111111115802TH530376463047B5A",
  );
});

test("phone number is converted to the 0066 form", () => {
  assert.match(promptPayPayload("0801234567"), /0113006680123456758/);
});

test("amount makes a dynamic QR", () => {
  const payload = promptPayPayload("0801234567", 99);
  assert.match(payload, /^000201010212/);
  assert.match(payload, /540599\.00/);
});
