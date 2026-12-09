import assert from "node:assert/strict";
import { test } from "node:test";
import { open, seal, secretKey } from "./secret-box.ts";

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
