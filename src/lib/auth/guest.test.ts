import { test } from "node:test";
import assert from "node:assert/strict";
import { guestExpired, GUEST_TTL_HOURS } from "./guest.ts";

test("a guest lives GUEST_TTL_HOURS, then counts as signed out", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  assert.equal(guestExpired(new Date(now - 60_000), now), false);
  assert.equal(guestExpired(new Date(now - (GUEST_TTL_HOURS * 3600_000 - 1000)), now), false);
  assert.equal(guestExpired(new Date(now - (GUEST_TTL_HOURS * 3600_000 + 1000)), now), true);
  assert.equal(guestExpired(null, now), true);
  assert.equal(guestExpired("not a date", now), true);

});
