import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encryption for game passwords (ID/PASS games, owner 2026-12-09).
 * AES-256-GCM; the order number is bound in as extra data, so a sealed value
 * can't be copied onto another order. Server only.
 *
 * Key: ORDER_SECRET_KEY when set (any long random text, Vercel only), else a
 * key derived from BETTER_AUTH_SECRET. No key = passwords are refused.
 */
export function secretKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const own = env.ORDER_SECRET_KEY?.trim();
  if (own && own.length >= 16) return createHash("sha256").update(own).digest();
  const auth = env.BETTER_AUTH_SECRET?.trim();
  if (auth && auth.length >= 16) {
    return Buffer.from(hkdfSync("sha256", auth, "rts-order-secrets", "order-secrets-v1", 32));
  }
  return null;
}

export function seal(key: Buffer, orderId: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(orderId));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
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
