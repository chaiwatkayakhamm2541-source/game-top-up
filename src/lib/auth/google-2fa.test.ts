import assert from "node:assert/strict";
import { test } from "node:test";
import { callbackSucceeded, googleStepUpProven, oauthStateOf, withoutHash } from "./google-2fa.ts";

const now = Date.parse("2026-12-21T08:00:00Z");
const ago = (min: number) => new Date(now - min * 60_000);

test("proven by its own Google round, within 10 minutes", () => {
  assert.equal(googleStepUpProven(now, ago(1), ago(0.5)), true);
  assert.equal(googleStepUpProven(now, ago(9), ago(2)), true);
});

test("not proven, too old, or proven before it was made does not count", () => {
  assert.equal(googleStepUpProven(now, ago(1), null), false);
  assert.equal(googleStepUpProven(now, ago(11), ago(1)), false);
  assert.equal(googleStepUpProven(now, ago(2), ago(3)), false);
  assert.equal(googleStepUpProven(now, null, ago(1)), false);
  assert.equal(googleStepUpProven(now, "nope", ago(1)), false);
});

test("state is read only from a Google sign-in URL", () => {
  assert.equal(oauthStateOf("https://accounts.google.com/o/oauth2/v2/auth?state=abc&x=1"), "abc");
  assert.equal(oauthStateOf("https://evil.example/?state=abc"), "");
  assert.equal(oauthStateOf(undefined), "");
  assert.equal(oauthStateOf("not a url"), "");
});

test("only a redirect back to /profile without an error is a success", () => {
  assert.equal(callbackSucceeded("/profile?twofa=google"), true);
  assert.equal(callbackSucceeded("https://shop.example/profile?pw=google"), true);
  assert.equal(callbackSucceeded("/profile?google=failed&card=2fa&error=access_denied"), false);
  assert.equal(callbackSucceeded("/profile?twofa=google&error=state_mismatch"), false);
  assert.equal(callbackSucceeded("/"), false);
  assert.equal(callbackSucceeded(null), false);
});

test("callback URLs never carry a #fragment", () => {
  assert.equal(withoutHash("/profile?twofa=google#pf-2fa-card"), "/profile?twofa=google");
  assert.equal(withoutHash("/profile"), "/profile");
  assert.equal(withoutHash("#top"), "/");
});
