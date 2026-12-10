import type { Game, GameField, TopupType } from "./types";

type FieldSource = Pick<Game, "fields" | "playerIdLabelTh" | "needsServer">;

/** The boxes a customer fills in for a UID game (falls back to the old ID + server boxes). */
export function gameFields(game: FieldSource): GameField[] {
  if (game.fields.length) return game.fields;
  const out: GameField[] = [{ label: game.playerIdLabelTh || "Player ID", placeholder: "", options: [] }];
  if (game.needsServer) out.push({ label: "เซิร์ฟเวอร์ / โซน", placeholder: "", options: [] });
  return out;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function digitsRule(value: unknown): GameField["digits"] {
  if (!value || typeof value !== "object") return undefined;
  const { min, max } = value as { min?: unknown; max?: unknown };
  const lo = Math.max(1, Math.min(64, Math.floor(Number(min)) || 1));
  const hi = Math.max(lo, Math.min(64, Math.floor(Number(max)) || 64));
  return { min: lo, max: hi };
}

/** Fields as stored in `games.fields` (JSON): keep only what the shop understands. */
export function normalizeFields(raw: unknown): GameField[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === "object")
    .map((f) => {
      const field: GameField = {
        label: text(f.label, 60),
        placeholder: text(f.placeholder, 60),
        options: Array.isArray(f.options) ? f.options.map((o) => text(o, 40)).filter(Boolean).slice(0, 60) : [],
      };
      const hint = text(f.hint, 120);
      if (hint) field.hint = hint;
      const digits = digitsRule(f.digits);
      if (digits) field.digits = digits;
      // A box named like a password is always a password box, so the flag can't be lost by editing.
      if (f.secret === true || PASSWORD_LABEL.test(field.label)) field.secret = true;
      return field;
    })
    .filter((f) => f.label)
    .slice(0, 5);
}

/** Clean one typed value: trimmed, and for digit boxes every space or dash removed. Passwords stay as typed. */
export function cleanFieldValue(field: GameField, value: unknown): string {
  if (field.secret) return typeof value === "string" && value.trim() ? value.slice(0, 128) : "";
  const raw = typeof value === "string" ? value.trim().slice(0, 64) : "";
  return field.digits ? raw.replace(/[\s-]/g, "") : raw;
}

/** Why a typed value is not accepted, or "" when it is fine (an empty box is not an error yet). */
export function fieldProblem(field: GameField, value: string): "" | "digits" | "length" | "option" {
  const v = cleanFieldValue(field, value);
  if (!v) return "";
  // The mask is only ever written by the server, never typed into a normal box.
  if (!field.secret && v.includes("•")) return "option";
  if (field.options.length && !field.options.includes(v)) return "option";
  if (field.digits) {
    if (!/^\d+$/.test(v)) return "digits";
    if (v.length < field.digits.min || v.length > field.digits.max) return "length";
  }
  return "";
}

/** Thai / English text for a field problem. */
export function fieldProblemText(field: GameField, problem: ReturnType<typeof fieldProblem>): [string, string] | null {
  if (problem === "digits") return ["กรอกเฉพาะตัวเลข", "Numbers only"];
  if (problem === "length" && field.digits) {
    const { min, max } = field.digits;
    const n = min === max ? `${min}` : `${min}–${max}`;
    return [`ต้องมี ${n} หลัก`, `Must be ${n} digits`];
  }
  if (problem === "option") return ["เลือกจากรายการ", "Pick from the list"];
  return null;
}

/** Check typed values against the fields. Returns the cleaned values, or null when something is missing. */
export function checkFieldValues(fields: GameField[], values: unknown): string[] | null {
  if (!Array.isArray(values) || values.length !== fields.length) return null;
  const out: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    const value = cleanFieldValue(fields[i], values[i]);
    if (!value || fieldProblem(fields[i], value)) return null;
    out.push(value);
  }
  return out;
}

const DIGITS_WORD = /ตัวเลข|digits?|numbers?/i;

/** Labels that always mean a password box. */
export const PASSWORD_LABEL = /รหัสผ่าน|password|passcode/i;
const SECRET_WORD = /^(secret|password|รหัสผ่าน)$/i;

/** Shown instead of a password everywhere (order page, /admin, CSV, email, Discord). */
export const SECRET_MASK = "••••••••";

export function hasSecretField(fields: GameField[]): boolean {
  return fields.some((f) => f.secret);
}

/**
 * Split typed values into what may be stored as text (passwords replaced by
 * SECRET_MASK) and the passwords themselves (stored encrypted only).
 */
export function splitSecrets(fields: GameField[], values: string[]) {
  const shown = fields.map((f, i) => ({ label: f.label, value: f.secret ? SECRET_MASK : values[i] }));
  const secrets = fields.flatMap((f, i) => (f.secret ? [{ label: f.label, value: values[i] }] : []));
  const plain = fields.flatMap((f, i) => (f.secret ? [] : [values[i]]));
  return { shown, secrets, plain };
}

function ruleToText(field: GameField): string {
  if (field.secret) return "secret";
  const digits = field.digits;
  if (!digits) return "";
  return `ตัวเลข ${digits.min === digits.max ? digits.min : `${digits.min}-${digits.max}`}`;
}

function parseRule(text: string): GameField["digits"] {
  if (!DIGITS_WORD.test(text)) return undefined;
  const range = text.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) return digitsRule({ min: range[1], max: range[2] });
  const one = text.match(/(\d+)/);
  return one ? digitsRule({ min: one[1], max: one[1] }) : digitsRule({ min: 1, max: 64 });
}

/**
 * Admin text box <-> fields. One line per field:
 * label | example | option1, option2 | help line | rule ("ตัวเลข 12-18" = digits only, 12 to 18 long; "secret" = password box)
 */
export function fieldsToText(fields: GameField[]): string {
  return fields
    .map((f) =>
      [f.label, f.placeholder, f.options.join(", "), f.hint ?? "", ruleToText(f)].join(" | ").replace(/( \| )+$/, ""),
    )
    .join("\n");
}

export function parseFieldsText(text: string): GameField[] {
  return normalizeFields(
    text
      .split("\n")
      .map((line) => line.split("|").map((part) => part.trim()))
      .filter((parts) => parts[0])
      .map((parts) => ({
        label: parts[0],
        placeholder: parts[1] ?? "",
        options: (parts[2] ?? "").split(","),
        hint: parts[3] ?? "",
        digits: parseRule(parts[4] ?? ""),
        secret: SECRET_WORD.test(parts[4] ?? ""),
      })),
  );
}

/** Top-up type from the DB (anything unknown = UID). */
export function topupTypeOf(value: unknown): TopupType {
  return value === "idpass" ? "idpass" : "uid";
}

/** What the home page filter groups by: link games (Razer Gold link) are their own kind. */
export type TopupKind = TopupType | "link";
export function topupKind(game: Pick<Game, "topupUrl" | "topupType">): TopupKind {
  return game.topupUrl ? "link" : game.topupType;
}
