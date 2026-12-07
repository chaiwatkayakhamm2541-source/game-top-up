import assert from "node:assert/strict";
import { test } from "node:test";
import { autoBadges, cardTag, readBadgeSettings, soldText } from "./pack-sales.ts";

const pack = (id: string, sold: number, price = 100, sort = 0) => ({ id, sold, price, sort });

test("gives best to the top seller and pick to the runner-up", () => {
  const badges = autoBadges([pack("a", 5), pack("b", 12), pack("c", 7), pack("d", 1)], 3);
  assert.equal(badges.get("b"), "best");
  assert.equal(badges.get("c"), "pick");
  assert.equal(badges.has("a"), false);
  assert.equal(badges.has("d"), false);
});

test("needs the minimum sales", () => {
  assert.equal(autoBadges([pack("a", 2), pack("b", 1)], 3).size, 0);
  const one = autoBadges([pack("a", 4), pack("b", 2)], 3);
  assert.deepEqual([...one], [["a", "best"]]);
});

test("breaks ties by baht sold, then list order", () => {
  assert.equal(autoBadges([pack("a", 5, 50), pack("b", 5, 300)], 1).get("b"), "best");
  assert.equal(autoBadges([pack("a", 5, 100, 2), pack("b", 5, 100, 1)], 1).get("b"), "best");
});

test("prefers the automatic badge", () => {
  assert.equal(cardTag("คุ้มค่า", "best", true), "ขายดี");
  assert.equal(cardTag("", "pick", true), "แนะนำ");
});
test("keeps admin tags until sales decide", () => {
  assert.equal(cardTag("ขายดี", undefined, false), "ขายดี");
  assert.equal(cardTag("ขายดี", undefined, true), "");
  assert.equal(cardTag("คุ้มค่า", undefined, true), "คุ้มค่า");
});

test("uses defaults and parses saved values", () => {
  assert.deepEqual(readBadgeSettings(new Map()), {
    showSold: true,
    autoBadges: true,
    badgeMinSold: 3,
    soldShowMin: 1,
  });
  assert.deepEqual(
    readBadgeSettings(
      new Map([
        ["showSold", "false"],
        ["badgeMinSold", "10"],
        ["soldShowMin", "junk"],
      ]),
    ),
    { showSold: false, autoBadges: true, badgeMinSold: 10, soldShowMin: 1 },
  );
});

test("formats counts", () => {
  assert.equal(soldText(7), "7");
  assert.equal(soldText(1234), "1,234");
  assert.equal(soldText(12345), "12.3k");
});
