import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildManifest, installPlatform, shortAppName, swShouldHandle, SW_NEVER_TOUCH } from "./pwa.ts";

test("manifest uses the shop name and installable icons", () => {
  const m = buildManifest("RTS SPACE TOPUP", "เติมเกม *ถูก* ไว");
  assert.equal(m.name, "RTS SPACE TOPUP");
  assert.equal(m.short_name, "RTS SPACE");
  assert.equal(m.description, "เติมเกม ถูก ไว");
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "192x192" && i.purpose === "any"));
  assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "any"));
  assert.ok(m.icons.some((i) => i.purpose === "maskable"));
  assert.equal(buildManifest("  ", "").name, "RTS SPACE TOPUP");
});

test("short name fits a home-screen label", () => {
  assert.equal(shortAppName("Shop"), "Shop");
  assert.equal(shortAppName("Supercalifragilistic"), "Supercalifra");
  assert.ok(shortAppName("ร้านเติมเกมราคาถูกที่สุด").length <= 12);
});

test("tells iPhone, iPad, Android and desktop apart", () => {
  assert.equal(installPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari"), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari", 5), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari", 0), "desktop");
  assert.equal(installPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131 Mobile"), "android");
  assert.equal(installPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131"), "desktop");
});

test("service worker only touches page loads, never API or server calls", () => {
  assert.equal(swShouldHandle("GET", "navigate", "/"), true);
  assert.equal(swShouldHandle("GET", "navigate", "/order/ORD-W-2612-00001"), true);
  assert.equal(swShouldHandle("GET", "cors", "/order/ORD-W-2612-00001"), false);
  assert.equal(swShouldHandle("POST", "navigate", "/"), false);
  assert.equal(swShouldHandle("GET", "navigate", "/api/auth/callback/google"), false);
  assert.equal(swShouldHandle("GET", "navigate", "/_serverFn/abc"), false);
});

test("public/sw.js has the same skip list and never stores responses", () => {
  const sw = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  for (const p of SW_NEVER_TOUCH) assert.ok(sw.includes(`"${p}"`), `sw.js skips ${p}`);
  assert.equal((sw.match(/\.put\(/g) ?? []).length, 0, "sw.js must not cache.put responses");
  assert.equal((sw.match(/cache\.add/g) ?? []).length, 1, "only the offline page is stored");
});
