import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "./login-next.ts";

test("keeps same-site paths", () => {
  assert.equal(safeNext("/cart"), "/cart");
  assert.equal(safeNext("/game/animo?pack=p1&step=3"), "/game/animo?pack=p1&step=3");
});

test("refuses other sites and odd values", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", 5, null, "/login", "/login?next=/x", "/a\nb"]) {
    assert.equal(safeNext(bad), "/");
  }
  assert.equal(safeNext("/" + "a".repeat(400)), "/");
});
