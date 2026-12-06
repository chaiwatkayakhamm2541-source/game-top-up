import assert from "node:assert/strict";
import { test } from "node:test";
import { razerLinkOf } from "./razer-link.ts";

test("accepts Razer Gold payment links", () => {
  assert.equal(razerLinkOf(" https://pay.gold.razer.com/order/AbC123 "), "https://pay.gold.razer.com/order/AbC123");
});

test("rejects other sites and look-alikes", () => {
  assert.equal(razerLinkOf("http://pay.gold.razer.com/order/x"), "");
  assert.equal(razerLinkOf("https://pay.gold.razer.com.evil.com/order/x"), "");
  assert.equal(razerLinkOf("https://evilgold.razer.com/x"), "");
  assert.equal(razerLinkOf("https://pay.gold.razer.com/"), "");
  assert.equal(razerLinkOf("javascript:alert(1)"), "");
  assert.equal(razerLinkOf(42), "");
});
