import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFieldValues, fieldsToText, gameFields, parseFieldsText } from "./game-fields.ts";

const server = { label: "Server", placeholder: "", options: ["A", "B"] };
const uid = { label: "UID", placeholder: "123", options: [] };

test("falls back to the old ID + server boxes", () => {
  const f = gameFields({ fields: [], playerIdLabelTh: "ไอดี", needsServer: true });
  assert.deepEqual(f.map((x) => x.label), ["ไอดี", "เซิร์ฟเวอร์ / โซน"]);
});

test("accepts good values and trims them", () => {
  assert.deepEqual(checkFieldValues([uid, server], [" 99 ", "A"]), ["99", "A"]);
});

test("rejects empty, wrong count and options not in the list", () => {
  assert.equal(checkFieldValues([uid, server], ["", "A"]), null);
  assert.equal(checkFieldValues([uid, server], ["1"]), null);
  assert.equal(checkFieldValues([uid, server], ["1", "Z"]), null);
});

test("round-trips the admin text", () => {
  const fields = [uid, server];
  assert.deepEqual(parseFieldsText(fieldsToText(fields)), fields);
  assert.deepEqual(parseFieldsText("\n  \nName"), [{ label: "Name", placeholder: "", options: [] }]);
});
