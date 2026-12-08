import { test } from "node:test";
import assert from "node:assert/strict";
import { chatOpenFromResize, parseZaapiId, zaapiChat, ZAAPI_SCRIPT } from "./chat-widget.ts";

const SNIPPET = `<script>
(function(d,t) {
    var BASE_URL="https://widget-sdk.zaapi.com";
    var g=d.createElement(t),s=d.getElementsByTagName(t)[0];
    g.src=BASE_URL+"/widget.min.js";
    g.setAttribute("zcw-id", "8d05d449-69a8-4ea8-9604-a6388cd7a35f");
    g.async = true;
    s.parentNode.insertBefore(g,s);
})(document,"script");
</script>`;

test("widget id comes from a bare id or Zaapi's whole snippet", () => {
  assert.equal(parseZaapiId(" 8d05d449-69a8-4ea8-9604-a6388cd7a35f "), "8d05d449-69a8-4ea8-9604-a6388cd7a35f");
  assert.equal(parseZaapiId(SNIPPET), "8d05d449-69a8-4ea8-9604-a6388cd7a35f");
  assert.equal(parseZaapiId('<script src="x" zcw-id="abc-123"></script>'), "abc-123");
  assert.equal(parseZaapiId("<script>"), "");
  assert.equal(parseZaapiId("a b"), "");
  assert.equal(parseZaapiId(""), "");
});

test("chat is off without an id; the admin setting wins over the env var", () => {
  assert.equal(zaapiChat("", {}), null);
  assert.equal(zaapiChat("bad id!", { ZAAPI_WIDGET_ID: "" }), null);
  assert.deepEqual(zaapiChat("", { ZAAPI_WIDGET_ID: "env-id-1" }), { widgetId: "env-id-1", scriptUrl: ZAAPI_SCRIPT });
  assert.deepEqual(zaapiChat("admin-id", { ZAAPI_WIDGET_ID: "env-id-1" }), { widgetId: "admin-id", scriptUrl: ZAAPI_SCRIPT });
  assert.equal(ZAAPI_SCRIPT, "https://widget-sdk.zaapi.com/widget.min.js");
});

test("frame size tells whether the chat window is open", () => {
  assert.equal(chatOpenFromResize({ type: "zcw:resize", payload: { width: "80px", height: "80px" } }), false);
  assert.equal(chatOpenFromResize({ type: "zcw:resize", payload: { width: "0px", height: "0px" } }), false);
  assert.equal(chatOpenFromResize({ type: "zcw:resize", payload: { width: "400px", height: "640px" } }), true);
  assert.equal(chatOpenFromResize({ type: "zcw:resize", payload: { width: "100%", height: "100%" } }), true);
  assert.equal(chatOpenFromResize({ type: "zcw:loaded" }), null);
  assert.equal(chatOpenFromResize("hi"), null);
});

test("Messenger link from a page username or an m.me / messenger.com link", async () => {
  const { messengerLink } = await import("./chat-widget.ts");
  assert.equal(messengerLink(""), "");
  assert.equal(messengerLink("rtsspace"), "https://m.me/rtsspace");
  assert.equal(messengerLink("@rts.space"), "https://m.me/rts.space");
  assert.equal(messengerLink("https://m.me/rtsspace"), "https://m.me/rtsspace");
  assert.equal(messengerLink("m.me/123456789"), "https://m.me/123456789");
  assert.equal(messengerLink("https://www.messenger.com/t/123"), "https://www.messenger.com/t/123");
  assert.equal(messengerLink("https://www.facebook.com/share/1ADFXEG1jm/"), "!");
  assert.equal(messengerLink("https://evil.example/m.me"), "!");
  assert.equal(messengerLink("javascript:alert(1)"), "!");
});
