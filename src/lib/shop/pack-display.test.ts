import assert from "node:assert/strict";
import { test } from "node:test";
import { groupPacks, packImage, saving, savingRange, splitLabel, tierOf } from "./pack-display.ts";

test("splits the amount from the unit", () => {
  assert.deepEqual(splitLabel("1,296 โทเคน"), { amount: "1,296", unit: "โทเคน" });
  assert.deepEqual(splitLabel("บัตรรายเดือน"), { amount: "บัตรรายเดือน", unit: "" });
});

test("saving against the official price", () => {
  assert.deepEqual(saving({ price: 340, fullPrice: 370 }), { baht: 30, pct: 8.1 });
  assert.equal(saving({ price: 340, fullPrice: null }), null);
  assert.equal(saving({ price: 400, fullPrice: 370 }), null);
});

test("saving range", () => {
  assert.deepEqual(savingRange([{ price: 170, fullPrice: 185 }, { price: 30000, fullPrice: 33300 }]), { min: 8.1, max: 9.9 });
  assert.equal(savingRange([{ price: 1, fullPrice: null }]), null);
});

test("11 packs split into 3 / 3 / 5 tiers by price", () => {
  const prices = [170, 340, 510, 1000, 1650, 3320, 6650, 9980, 13300, 16600, 30000];
  const tiers = tierOf(prices.map((price, i) => ({ id: String(i), price })));
  assert.deepEqual(
    prices.map((_, i) => tiers.get(String(i))),
    ["starter", "starter", "starter", "popular", "popular", "popular", "value", "value", "value", "value", "value"],
  );
});

test("groups packs by category in first-seen order", () => {
  const groups = groupPacks([
    { category: "Gems" },
    { category: "Pass" },
    { category: "Gems" },
  ]);
  assert.deepEqual(groups.map((g) => [g.category, g.packs.length]), [["Gems", 2], ["Pass", 1]]);
});

test("packImage keeps site paths and https URLs", () => {
  assert.equal(packImage(" /packs/c9k-token-1-v1.svg "), "/packs/c9k-token-1-v1.svg");
  assert.equal(packImage("https://cdn.example.com/a.webp"), "https://cdn.example.com/a.webp");
});

test("packImage drops anything else", () => {
  for (const bad of ["", "//evil.com/a.png", "http://x.com/a.png", "javascript:alert(1)", '/a".png', "/a b.png", 3, null]) {
    assert.equal(packImage(bad), "");
  }
});
