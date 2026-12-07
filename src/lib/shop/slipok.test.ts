import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretSlipOk, readSlipOkEnv, receiverMatches } from "./slipok.ts";

const okBody = (amount: number, proxy = "xxx-xxx-5678") => ({
  success: true,
  data: {
    success: true,
    message: "✅",
    transRef: "0141234ABCD",
    transDate: "20261206",
    transTime: "18:20:11",
    amount,
    sender: { displayName: "นาย ก", name: "Mr. A", account: { value: "xxx-x-x1234-x" } },
    receiver: { displayName: "ร้าน", name: "Shop", proxy: { type: "MSISDN", value: proxy }, account: { value: "xxx-x-x9999-x" } },
  },
});

test("verified when the bank amount matches and it went to the shop", () => {
  const check = interpretSlipOk(okBody(150), 150, "0812345678");
  assert.equal(check.result, "verified");
  assert.equal(check.transRef, "0141234ABCD");
  assert.equal(check.sender, "นาย ก");
  assert.equal(check.receiverMatch, true);
  assert.equal(check.transferredAt, "2026-12-06 18:20:11");
});

test("amount and receiver mismatches", () => {
  assert.equal(interpretSlipOk(okBody(149), 150, "0812345678").result, "amount");
  assert.equal(interpretSlipOk(okBody(150, "xxx-xxx-1111"), 150, "0812345678").result, "receiver");
  // No PromptPay proxy on the slip: we can't tell, SlipOK's own check (1014) covers it.
  assert.equal(interpretSlipOk(okBody(150, ""), 150, "0812345678").result, "verified");
});

test("SlipOK error codes", () => {
  const err = (code: number) => interpretSlipOk({ success: false, code, message: "x" }, 150, "0812345678").result;
  assert.equal(err(1012), "duplicate");
  assert.equal(err(1013), "amount");
  assert.equal(err(1014), "receiver");
  assert.equal(err(1007), "invalid");
  assert.equal(err(1011), "invalid");
  assert.equal(err(1004), "unavailable");
  assert.equal(err(1009), "unavailable");
  assert.equal(interpretSlipOk(null, 150, "").result, "unavailable");
});

test("receiver digits", () => {
  assert.equal(receiverMatches("xxx-xxx-5678", "081-234-5678"), true);
  assert.equal(receiverMatches("x-xxxx-xxxx1-23-4", "1103700001234"), true);
  assert.equal(receiverMatches("xxx-x-x5678-x", "0812345678"), null);
  assert.equal(receiverMatches("xxx-xxx-0000", "0812345678"), false);
  assert.equal(receiverMatches(null, "0812345678"), null);
});

test("readSlipOkEnv: plain values", () => {
  assert.deepEqual(readSlipOkEnv("12345", "SLIPOKABC"), { ok: true, branch: "12345", key: "SLIPOKABC" });
});
test("readSlipOkEnv: strips quotes, NAME= prefixes and spaces", () => {
  assert.deepEqual(readSlipOkEnv(' SLIPOK_BRANCH_ID="12345" ', "SLIPOK_API_KEY=SLIP OKABC"), {
    ok: true,
    branch: "12345",
    key: "SLIPOKABC",
  });
});
test("readSlipOkEnv: branch from a pasted API URL", () => {
  assert.deepEqual(readSlipOkEnv("https://api.slipok.com/api/line/apikey/67890", "k"), {
    ok: true,
    branch: "67890",
    key: "k",
  });
});
test("readSlipOkEnv: names what is wrong", () => {
  assert.deepEqual(readSlipOkEnv("", undefined), { ok: false, problems: ["branch-missing", "key-missing"] });
  assert.deepEqual(readSlipOkEnv("สาขา 1", "k"), { ok: false, problems: ["branch-format"] });
});
