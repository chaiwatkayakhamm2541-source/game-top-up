import assert from "node:assert/strict";
import { test } from "node:test";
import { freshGoogleProof } from "./google-2fa.ts";

const now = Date.parse("2026-12-21T08:00:00Z");
const ago = (min: number) => new Date(now - min * 60_000);

test("a Google sign-in a moment ago counts", () => {
  assert.equal(freshGoogleProof(now, ago(1), ago(1)), true);
  assert.equal(freshGoogleProof(now, ago(9), ago(8.5)), true);
});

test("an old session, an old Google sign-in or a mismatch does not", () => {
  assert.equal(freshGoogleProof(now, ago(11), ago(11)), false);
  assert.equal(freshGoogleProof(now, ago(1), ago(30)), false);
  assert.equal(freshGoogleProof(now, ago(30), ago(1)), false);
  assert.equal(freshGoogleProof(now, ago(1), ago(5)), false);
  assert.equal(freshGoogleProof(now, null, ago(1)), false);
  assert.equal(freshGoogleProof(now, "nope", ago(1)), false);
});
