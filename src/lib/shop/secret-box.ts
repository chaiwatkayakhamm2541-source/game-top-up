import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encryption for game passwords (ID/PASS games, owner 2026-12-09).
 * AES-256-GCM; the order number is bound in as extra data, so a sealed value
 * can't be copied onto another order. Server only.
 *
 * Keys, newest first: ORDER_SECRET_KEY (any long random text, Vercel only),
 * ORDER_SECRET_KEY_OLD (the previous one, while changing keys), then a key
 * derived from BETTER_AUTH_SECRET, then one derived from DATABASE_URL. New values are sealed with the first; opening
 * tries them all, so adding or changing ORDER_SECRET_KEY never loses waiting
 * orders. No key at all = passwords are refused.
 */
type Env = Record<string, string | undefined>;

function ownKey(text: string | undefined) {
  const t = text?.trim();
  return t && t.length >= 16 ? createHash("sha256").update(t).digest() : null;
}

export function secretKeys(env: Env = process.env): Buffer[] {
  const auth = env.BETTER_AUTH_SECRET?.trim();
  const derived =
    auth && auth.length >= 16 ? Buffer.from(hkdfSync("sha256", auth, "rts-order-secrets", "order-secrets-v1", 32)) : null;
  // The live shop runs without BETTER_AUTH_SECRET (auth derives its secret from
  // DATABASE_URL), so derive one from DATABASE_URL too; it stays last so a key
  // set later seals new values while older ones still open.
  const db = env.DATABASE_URL?.trim();
  const fromDb = db && db.length >= 16 ? Buffer.from(hkdfSync("sha256", db, "rts-order-secrets", "order-secrets-db-v1", 32)) : null;
  const keys: (Buffer | null)[] = [ownKey(env.ORDER_SECRET_KEY), ownKey(env.ORDER_SECRET_KEY_OLD), derived, fromDb];
  return keys.filter((k): k is Buffer => k !== null);
}

/** The key new passwords are sealed with. */
export function secretKey(env: Env = process.env): Buffer | null {
  return secretKeys(env)[0] ?? null;
}

export function seal(key: Buffer, orderId: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(orderId));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

/** Try every key (newest first). */
export function openAny(keys: Buffer[], orderId: string, sealed: string): string | null {
  for (const key of keys) {
    const text = open(key, orderId, sealed);
    if (text != null) return text;
  }
  return null;
}

/** null when the value was not sealed for this order, the key changed, or it was tampered with. */
export function open(key: Buffer, orderId: string, sealed: string): string | null {
  try {
    if (!sealed.startsWith("v1.")) return null;
    const raw = Buffer.from(sealed.slice(3), "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(orderId));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
