import { test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP_VIEWPORT, EARLY_VIEW_SCRIPT, MOBILE_VIEWPORT, VIEW_KEY, readDesktopView, viewportFor } from "./desktop-view.ts";

test("picks the viewport", () => {
  assert.equal(viewportFor(true), DESKTOP_VIEWPORT);
  assert.equal(viewportFor(false), MOBILE_VIEWPORT);
});

test("reads the saved choice safely", () => {
  assert.equal(readDesktopView({ getItem: (k: string) => (k === VIEW_KEY ? "desktop" : null) }), true);
  assert.equal(readDesktopView({ getItem: () => "auto" }), false);
  assert.equal(readDesktopView(undefined), false);
  assert.equal(readDesktopView({ getItem: () => { throw new Error("blocked"); } }), false);
});

test("early script uses the same key and width", () => {
  assert.ok(EARLY_VIEW_SCRIPT.includes(VIEW_KEY));
  assert.ok(EARLY_VIEW_SCRIPT.includes(DESKTOP_VIEWPORT));
});
