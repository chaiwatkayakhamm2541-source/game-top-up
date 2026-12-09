import assert from "node:assert/strict";
import { test } from "node:test";
import { SECRET_MASK, checkFieldValues, fieldsToText, gameFields, parseFieldsText, splitSecrets } from "./game-fields.ts";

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

const pass = { label: "Password", placeholder: "", options: [], secret: true };

test("password boxes keep spaces and round-trip as secret", () => {
  assert.deepEqual(checkFieldValues([uid, pass], ["1", " a b "]), ["1", " a b "]);
  assert.equal(checkFieldValues([uid, pass], ["1", "   "]), null);
  assert.deepEqual(parseFieldsText(fieldsToText([uid, pass])), [uid, pass]);
  assert.deepEqual(parseFieldsText("Password | | | | รหัสผ่าน")[0].secret, true);
});

test("splitSecrets never leaves a password in the stored text", () => {
  const { shown, secrets, plain } = splitSecrets([uid, pass, server], ["me@x.com", "hunter2", "A"]);
  assert.deepEqual(shown, [
    { label: "UID", value: "me@x.com" },
    { label: "Password", value: SECRET_MASK },
    { label: "Server", value: "A" },
  ]);
  assert.deepEqual(secrets, [{ label: "Password", value: "hunter2" }]);
  assert.deepEqual(plain, ["me@x.com", "A"]);
  assert.ok(!JSON.stringify(shown).includes("hunter2"));
});
