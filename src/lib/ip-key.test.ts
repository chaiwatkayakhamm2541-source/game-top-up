import { test } from "node:test";
import assert from "node:assert/strict";
import { ipKey } from "./ip-key.ts";

test("IPv6 addresses in one /64 share a key, whatever the shorthand", () => {
  const k = ipKey("2405:9800:b:0:2:3:4:5");
  assert.equal(k, "2405:9800:b:0::/64");
  assert.equal(ipKey("2405:9800:b::1"), k);
  assert.equal(ipKey("2405:9800:000b:0000::abcd"), k);
  assert.equal(ipKey("2001:db8::abcd:1:2:3"), ipKey("2001:db8::beef:1:2:3"));
  assert.equal(ipKey("2001:db8::1"), ipKey("2001:db8::2"));
  assert.notEqual(ipKey("2001:db8:0:1::1"), ipKey("2001:db8:0:2::1"));
});

test("IPv4 and IPv4-mapped stay per address", () => {
  assert.equal(ipKey("1.2.3.4"), "1.2.3.4");
  assert.equal(ipKey("::ffff:1.2.3.4"), "1.2.3.4");
  assert.equal(ipKey(" 203.0.113.9 "), "203.0.113.9");
});
