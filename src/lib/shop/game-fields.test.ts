import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SECRET_MASK,
  splitSecrets,
  checkFieldValues,
  fieldProblem,
  fieldProblemText,
  fieldsToText,
  gameFields,
  normalizeFields,
  parseFieldsText,
  topupKind,
  topupTypeOf,
} from "./game-fields.ts";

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

const rovUid = { label: "UID", placeholder: "", options: [], hint: "กรอกเฉพาะตัวเลข", digits: { min: 12, max: 18 } };

test("digit boxes: numbers only, 12-18 long, spaces removed", () => {
  assert.deepEqual(checkFieldValues([rovUid], ["1234 5678 9012"]), ["123456789012"]);
  assert.equal(checkFieldValues([rovUid], ["12345678901"]), null);
  assert.equal(checkFieldValues([rovUid], ["1234567890123456789"]), null);
  assert.equal(checkFieldValues([rovUid], ["12345678901a"]), null);
  assert.equal(fieldProblem(rovUid, "12ab"), "digits");
  assert.equal(fieldProblem(rovUid, "123"), "length");
  assert.equal(fieldProblem(rovUid, ""), "");
  assert.deepEqual(fieldProblemText(rovUid, "length"), ["ต้องมี 12–18 หลัก", "Must be 12–18 digits"]);
});

test("admin text keeps help line and digit rule", () => {
  const soj = { label: "เซิร์ฟเวอร์", placeholder: "", options: ["SouthEast Asia (20501)"], hint: "ดูได้ในเกม" };
  const fields = [rovUid, soj];
  assert.equal(fieldsToText(fields), "UID |  |  | กรอกเฉพาะตัวเลข | ตัวเลข 12-18\nเซิร์ฟเวอร์ |  | SouthEast Asia (20501) | ดูได้ในเกม");
  assert.deepEqual(parseFieldsText(fieldsToText(fields)), fields);
  assert.deepEqual(parseFieldsText("PIN | | | | digits 6")[0].digits, { min: 6, max: 6 });
});

test("normalizeFields drops junk from the DB", () => {
  assert.deepEqual(normalizeFields([{ label: " UID ", options: "x" }, null, { label: "" }, 5]), [
    { label: "UID", placeholder: "", options: [] },
  ]);
  assert.deepEqual(normalizeFields("nope"), []);
});

test("top-up type and kind", () => {
  assert.equal(topupTypeOf("idpass"), "idpass");
  assert.equal(topupTypeOf("weird"), "uid");
  assert.equal(topupKind({ topupUrl: "https://x", topupType: "uid" }), "link");
  assert.equal(topupKind({ topupUrl: "", topupType: "idpass" }), "idpass");
});
