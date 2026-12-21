import assert from "node:assert/strict";
import { test } from "node:test";
import { extractRazerLink, razerLinkOf, razerLinkProblem, razerLinkToken } from "./razer-link.ts";

const LINK = "https://pay.gold.razer.com/order/K1Q5NjRYdDZEUXJZWWEzV3ZNcWhxMEY5L1BVSGtHVjVYL1NhU2Y4bEhJND0";

test("accepts Razer Gold payment links", () => {
  assert.equal(razerLinkOf(` ${LINK} `), LINK);
  assert.equal(razerLinkOf(`${LINK}?lang=th`), `${LINK}?lang=th`);
});

test("rejects other sites, look-alikes and non-payment pages", () => {
  assert.equal(razerLinkOf("http://pay.gold.razer.com/order/AbCdEfGhIjKlMnOpQr"), "");
  assert.equal(razerLinkOf("https://pay.gold.razer.com.evil.com/order/AbCdEfGhIjKlMnOpQr"), "");
  assert.equal(razerLinkOf("https://evilgold.razer.com/x"), "");
  assert.equal(razerLinkOf("https://pay.gold.razer.com/"), "");
  assert.equal(razerLinkOf("https://pay.gold.razer.com/order/AbC123"), "");
  assert.equal(razerLinkOf("https://gold.razer.com/gold/catalog/x"), "");
  assert.equal(razerLinkOf("javascript:alert(1)"), "");
  assert.equal(razerLinkOf(42), "");
});

test("finds the link inside copied text and cleans it", () => {
  assert.equal(extractRazerLink(`Razer Gold ${LINK}.`), LINK);
  assert.equal(extractRazerLink(LINK.replace("https://", "")), LINK);
  assert.equal(extractRazerLink(LINK.replace("https://", "http://")), LINK);
  assert.equal(extractRazerLink("hello"), "");
});

test("same link = same token", () => {
  assert.equal(razerLinkToken(`${LINK}?a=1`), razerLinkToken(LINK));
  assert.notEqual(razerLinkToken(LINK), "");
  assert.equal(razerLinkToken("nope"), "");
});

test("says what is wrong with a paste", () => {
  assert.equal(razerLinkProblem(""), "empty");
  assert.equal(razerLinkProblem(LINK), null);
  assert.equal(razerLinkProblem("https://pay.gold.razer.com/order/Ab"), "short");
  assert.equal(razerLinkProblem("https://sea-pc.rastargames.com/pay/index"), "not-order");
  assert.equal(razerLinkProblem("https://gold.razer.com/gold/catalog"), "not-order");
  assert.equal(razerLinkProblem("https://example.com"), "other-site");
});
