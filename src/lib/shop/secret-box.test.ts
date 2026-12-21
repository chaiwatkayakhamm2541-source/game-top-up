import assert from "node:assert/strict";
import { test } from "node:test";
import { open, openAny, seal, secretKey, secretKeys } from "./secret-box.ts";

const key = secretKey({ BETTER_AUTH_SECRET: "a-long-enough-test-secret-value" })!;

test("seals and opens for the same order only", () => {
  const sealed = seal(key, "ORD-W-2612-00001", "hunter2 ไทย");
  assert.ok(!sealed.includes("hunter2"));
  assert.equal(open(key, "ORD-W-2612-00001", sealed), "hunter2 ไทย");
  assert.equal(open(key, "ORD-W-2612-00002", sealed), null);
});

test("a changed value or key does not open", () => {
  const sealed = seal(key, "A", "x");
  const flipped = sealed.slice(0, -2) + (sealed.endsWith("A=") ? "B=" : "A=");
  assert.equal(open(key, "A", flipped), null);
  const other = secretKey({ ORDER_SECRET_KEY: "another-long-random-key-123" })!;
  assert.equal(open(other, "A", sealed), null);
});

test("no key without a long secret", () => {
  assert.equal(secretKey({}), null);
  assert.equal(secretKey({ BETTER_AUTH_SECRET: "short" }), null);
});

test("adding ORDER_SECRET_KEY later still opens older passwords", () => {
  const before = { BETTER_AUTH_SECRET: "a-long-enough-test-secret-value" };
  const sealed = seal(secretKey(before)!, "B", "pw");
  const after = { ...before, ORDER_SECRET_KEY: "a-new-random-key-0123456789" };
  assert.notDeepEqual(secretKey(after), secretKey(before));
  assert.equal(openAny(secretKeys(after), "B", sealed), "pw");
});

test("without BETTER_AUTH_SECRET the live shop still has a key from DATABASE_URL", () => {
  const live = { DATABASE_URL: "postgresql://user:pass@host/db?sslmode=require" };
  assert.ok(secretKey(live));
  const sealed = seal(secretKey(live)!, "C", "pw");
  const later = { ...live, BETTER_AUTH_SECRET: "a-long-enough-test-secret-value" };
  assert.equal(openAny(secretKeys(later), "C", sealed), "pw");
});
