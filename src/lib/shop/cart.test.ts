import assert from "node:assert/strict";
import { test } from "node:test";
import { cartCount, changeQty, cleanItems, MAX_QTY } from "./cart.ts";

test("changeQty adds, steps and removes a pack", () => {
  let items = changeQty([], "g", "p1", 1);
  assert.deepEqual(items, [{ gameId: "g", packageId: "p1", qty: 1 }]);
  items = changeQty(items, "g", "p1", 1);
  assert.equal(items[0].qty, 2);
  items = changeQty(items, "g", "p2", 1);
  assert.equal(cartCount(items), 3);
  items = changeQty(items, "g", "p1", -2);
  assert.deepEqual(items, [{ gameId: "g", packageId: "p2", qty: 1 }]);
});

test("changeQty caps at MAX_QTY", () => {
  assert.equal(changeQty([], "g", "p", 500)[0].qty, MAX_QTY);
});

test("cleanItems drops junk and merges duplicates", () => {
  const items = cleanItems([
    { gameId: "g", packageId: "p", qty: 2 },
    { gameId: "g", packageId: "p", qty: "3" },
    { gameId: "", packageId: "p", qty: 1 },
    { gameId: "g", packageId: "q", qty: 0 },
    null,
    "x",
  ]);
  assert.deepEqual(items, [{ gameId: "g", packageId: "p", qty: 5 }]);
  assert.deepEqual(cleanItems("nope"), []);
});
