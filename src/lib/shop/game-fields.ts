import type { Game, GameField } from "./types";

type FieldSource = Pick<Game, "fields" | "playerIdLabelTh" | "needsServer">;

/** The boxes a customer fills in for a UID game (falls back to the old ID + server boxes). */
export function gameFields(game: FieldSource): GameField[] {
  if (game.fields.length) return game.fields;
  const out: GameField[] = [{ label: game.playerIdLabelTh || "Player ID", placeholder: "", options: [] }];
  if (game.needsServer) out.push({ label: "เซิร์ฟเวอร์ / โซน", placeholder: "", options: [] });
  return out;
}

/** Check typed values against the fields. Returns the cleaned values, or null when something is missing. */
export function checkFieldValues(fields: GameField[], values: unknown): string[] | null {
  if (!Array.isArray(values) || values.length !== fields.length) return null;
  const out: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    // Passwords keep their spaces and may be longer.
    const raw = typeof values[i] === "string" ? values[i] : "";
    const value = fields[i].secret ? raw.slice(0, 128) : raw.trim().slice(0, 64);
    if (!value.trim()) return null;
    // The mask is only ever written by the server, never typed into a normal box.
    if (!fields[i].secret && value.includes("•")) return null;
    if (fields[i].options.length && !fields[i].options.includes(value)) return null;
    out.push(value);
  }
  return out;
}

/** Shown instead of a password everywhere (order page, /admin, CSV, email, Discord). */
export const SECRET_MASK = "••••••••";

/** Labels that always mean a password box. */
export const PASSWORD_LABEL = /รหัสผ่าน|password|passcode/i;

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

/** Admin text box <-> fields. One line per field: label | example | option1, option2 | help | rule ("secret" = password box) */
export function fieldsToText(fields: GameField[]): string {
  return fields
    .map((f) => [f.label, f.placeholder, f.options.join(", "), "", f.secret ? "secret" : ""].join(" | ").replace(/( \| )+$/, ""))
    .join("\n");
}

export function parseFieldsText(text: string): GameField[] {
  return text
    .split("\n")
    .map((line) => line.split("|").map((part) => part.trim()))
    .filter((parts) => parts[0])
    .slice(0, 5)
    .map((parts) => ({
      label: parts[0].slice(0, 60),
      placeholder: (parts[1] ?? "").slice(0, 60),
      options: (parts[2] ?? "")
        .split(",")
        .map((o) => o.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 60),
      // A box named like a password is always a password box, so the flag can't be lost by editing.
      ...(/^(secret|password|รหัสผ่าน)$/i.test(parts[4] ?? "") || PASSWORD_LABEL.test(parts[0]) ? { secret: true } : {}),
    }));
}
