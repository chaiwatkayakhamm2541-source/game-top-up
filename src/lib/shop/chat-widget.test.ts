import { test } from "node:test";
import assert from "node:assert/strict";
import { zaapiChat } from "./chat-widget.ts";

test("chat stays off without a widget id or a Zaapi script", () => {
  assert.equal(zaapiChat({}), null);
  assert.equal(zaapiChat({ ZAAPI_WIDGET_ID: "abc123" }), null);
  assert.equal(zaapiChat({ ZAAPI_WIDGET_ID: "abc123", ZAAPI_SCRIPT_URL: "not a url" }), null);
  assert.equal(zaapiChat({ ZAAPI_WIDGET_ID: "abc123", ZAAPI_SCRIPT_URL: "http://widget.zaapi.com/w.js" }), null);
  assert.equal(zaapiChat({ ZAAPI_WIDGET_ID: "<script>", ZAAPI_SCRIPT_URL: "https://widget.zaapi.com/w.js" }), null);
});

test("chat turns on with both values", () => {
  assert.deepEqual(zaapiChat({ ZAAPI_WIDGET_ID: " abc-123 ", ZAAPI_SCRIPT_URL: "https://widget.zaapi.com/w.js" }), {
    widgetId: "abc-123",
    scriptUrl: "https://widget.zaapi.com/w.js",
  });
});
