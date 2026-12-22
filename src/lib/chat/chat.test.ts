import assert from "node:assert/strict";
import { test } from "node:test";
import { chatTime, cleanBody, cleanImage, formatUid, linkParts, MAX_BODY, MAX_IMAGE, previewOf, pushPayload } from "./chat.ts";

test("cleanBody strips control and bidi characters, trims and caps", () => {
  assert.equal(cleanBody("  hi\u0000 there‮  "), "hi there");
  assert.equal(cleanBody("a\r\nb"), "a\nb");
  assert.equal(cleanBody("a\n\n\n\n\n\nb"), "a\n\n\nb");
  assert.equal(cleanBody("x".repeat(MAX_BODY + 50)).length, MAX_BODY);
  assert.equal(cleanBody(42), "");
  assert.equal(cleanBody("<script>alert(1)</script>"), "<script>alert(1)</script>", "kept as text; React escapes it");
});

test("cleanImage accepts small jpeg/png/webp data URLs only", () => {
  assert.equal(cleanImage("data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA");
  assert.equal(cleanImage("data:image/png;base64,AA AA=="), "data:image/png;base64,AAAA==");
  assert.equal(cleanImage("data:image/svg+xml;base64,AAAA"), null);
  assert.equal(cleanImage("https://evil.example/x.png"), null);
  assert.equal(cleanImage("data:image/jpeg;base64," + "A".repeat(MAX_IMAGE)), null);
  assert.equal(cleanImage(""), null);
});

test("previewOf", () => {
  assert.equal(previewOf("  hello\n world ", false), "hello world");
  assert.equal(previewOf("", true), "📷 รูปภาพ");
  assert.equal(previewOf("y".repeat(100), false).length, 80);
});

test("linkParts splits https links and leaves punctuation out", () => {
  assert.deepEqual(linkParts("see https://a.com/x. ok"), [
    { text: "see " },
    { text: "https://a.com/x", href: "https://a.com/x" },
    { text: ". ok" },
  ]);
  assert.deepEqual(linkParts("javascript:alert(1) http://x.com"), [{ text: "javascript:alert(1) http://x.com" }]);
});

test("formatUid", () => {
  assert.equal(formatUid(100001), "SPACE-100001");
  assert.equal(formatUid("100002"), "SPACE-100002");
  assert.equal(formatUid(null), null);
});

test("chatTime in Bangkok time", () => {
  const now = new Date("2026-12-08T10:00:00Z"); // 17:00 Bangkok
  assert.equal(chatTime("2026-12-08T07:05:00Z", now), "14:05");
  assert.equal(chatTime("2026-12-07T07:05:00Z", now), "เมื่อวาน 14:05");
  assert.match(chatTime("2026-12-01T07:05:00Z", now), /14:05$/);
  assert.equal(chatTime("nope", now), "");
});

test("pushPayload", () => {
  const p = pushPayload({ threadId: 7, name: "Sam", body: "", hasImage: true });
  assert.equal(p.tag, "chat-7");
  assert.equal(p.url, "/admin/chat?t=7");
  assert.equal(p.body, "📷 รูปภาพ");
});

test("linkParts turns order numbers into parts only when asked", () => {
  assert.deepEqual(linkParts("เช็ก ord-w-2612-00012 ให้หน่อย", true), [
    { text: "เช็ก " },
    { text: "ord-w-2612-00012", order: "ORD-W-2612-00012" },
    { text: " ให้หน่อย" },
  ]);
  assert.deepEqual(linkParts("ORD-W-2612-00012", false), [{ text: "ORD-W-2612-00012" }]);
  assert.deepEqual(linkParts("ORD-X-2612-00012 ORD-W-12-1", true), [{ text: "ORD-X-2612-00012 ORD-W-12-1" }]);
});
