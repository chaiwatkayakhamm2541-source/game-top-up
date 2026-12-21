import assert from "node:assert/strict";
import { test } from "node:test";
import { googleStepUpProven, withoutHash } from "./google-2fa.ts";

const now = Date.parse("2026-12-21T08:00:00Z");
const ago = (min: number) => new Date(now - min * 60_000);

test("Google confirmed after this session asked, within 10 minutes", () => {
  assert.equal(googleStepUpProven(now, ago(1), ago(0.5)), true);
  assert.equal(googleStepUpProven(now, ago(9), ago(2)), true);
});

test("too old, Google before the request, or missing data does not count", () => {
  assert.equal(googleStepUpProven(now, ago(11), ago(1)), false);
  assert.equal(googleStepUpProven(now, ago(2), ago(3)), false);
  assert.equal(googleStepUpProven(now, null, ago(1)), false);
  assert.equal(googleStepUpProven(now, ago(1), null), false);
  assert.equal(googleStepUpProven(now, "nope", ago(1)), false);
});

test("callback URLs never carry a #fragment", () => {
  assert.equal(withoutHash("/profile?twofa=google#pf-2fa-card"), "/profile?twofa=google");
  assert.equal(withoutHash("/profile"), "/profile");
  assert.equal(withoutHash("#top"), "/");
});
