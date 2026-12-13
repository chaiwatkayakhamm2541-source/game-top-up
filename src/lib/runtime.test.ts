import assert from "node:assert/strict";
import { test } from "node:test";
import { isLoopbackUrl, isProductionDeploy } from "./runtime.ts";

test("isLoopbackUrl only accepts this machine", () => {
  assert.equal(isLoopbackUrl("http://127.0.0.1:4444/sql"), true);
  assert.equal(isLoopbackUrl("http://localhost:8787"), true);
  assert.equal(isLoopbackUrl("https://game-top-up.x.workers.dev"), false);
  assert.equal(isLoopbackUrl("https://127.0.0.1.evil.com/sql"), false);
  assert.equal(isLoopbackUrl(undefined), false);
  assert.equal(isLoopbackUrl("not a url"), false);
});

test("SHOP_ENV=local on a live Worker address stays production", () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Cloudflare-Workers" }, configurable: true });
  const saved = { ...process.env };
  try {
    process.env.SHOP_ENV = "local";
    process.env.BETTER_AUTH_URL = "https://game-top-up.x.workers.dev";
    assert.equal(isProductionDeploy(), true);
    process.env.BETTER_AUTH_URL = "http://localhost:8787";
    assert.equal(isProductionDeploy(), false);
    delete process.env.SHOP_ENV;
    assert.equal(isProductionDeploy(), true);
  } finally {
    process.env = saved;
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
  }
});
