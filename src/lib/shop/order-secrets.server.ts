import type { Sql } from "@/lib/db";
import { SECRET_MASK } from "./game-fields";
import { open, seal, secretKey } from "./secret-box";

/**
 * Game passwords for ID/PASS games (owner 2026-12-09, chose "ID/PASS แบบเข้ารหัส"):
 * - stored only here, sealed with AES-256-GCM (secret-box.ts); orders.account_info,
 *   orders.items, CSV, email and Discord only ever hold SECRET_MASK;
 * - an admin sees them only by pressing "ดูรหัสผ่าน" (each look is counted);
 * - deleted when the order is done or rejected, and by the daily clean-up after
 *   SECRET_DAYS whatever happened;
 * - never logged (errors here log the order number only).
 */
export type SecretEntry = { gameId: string; label: string; value: string };

export const SECRET_DAYS = 3;

export function secretsAvailable() {
  return secretKey() !== null;
}

/** Seal before the order is written, so a missing key stops the order instead of losing the password. */
export function sealSecrets(orderId: string, entries: SecretEntry[]): string | null {
  const key = secretKey();
  if (!key) return null;
  return seal(key, orderId, JSON.stringify(entries));
}

export async function saveSealed(sql: Sql, orderId: string, sealed: string) {
  await sql`
    insert into order_secrets (order_id, sealed) values (${orderId}, ${sealed})
    on conflict (order_id) do update set sealed = excluded.sealed, created_at = now()
  `;
}

/** The passwords of one order, or null when there are none (deleted, never had any, key changed). */
export async function readSecrets(sql: Sql, orderId: string): Promise<SecretEntry[] | null> {
  const rows = await sql<{ sealed: string }>`select sealed from order_secrets where order_id = ${orderId}`;
  const key = secretKey();
  if (!rows[0] || !key) return null;
  const text = open(key, orderId, rows[0].sealed);
  if (text == null) {
    console.error("[order-secrets] could not open the password of", orderId);
    return null;
  }
  try {
    const list = JSON.parse(text) as SecretEntry[];
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** Admin pressed "ดูรหัสผ่าน": count it and return the passwords. The caller checks admin rights. */
export async function revealSecrets(sql: Sql, orderId: string, adminEmail: string) {
  const list = await readSecrets(sql, orderId);
  if (list) {
    await sql`
      update order_secrets set revealed_count = revealed_count + 1, revealed_at = now(), revealed_by = ${adminEmail}
      where order_id = ${orderId}
    `;
  }
  return list;
}

export async function deleteSecrets(sql: Sql, orderId: string) {
  await sql`delete from order_secrets where order_id = ${orderId}`;
}

/** Daily clean-up: finished orders and anything older than SECRET_DAYS. Returns how many were deleted. */
export async function purgeSecrets(sql: Sql): Promise<number> {
  const rows = await sql<{ order_id: string }>`
    delete from order_secrets s
    using orders o
    where o.id = s.order_id
      and (o.status in ('done', 'rejected') or s.created_at < now() - make_interval(days => ${SECRET_DAYS}))
    returning s.order_id
  `;
  return rows.length;
}

/** Put the real passwords back into masked fields, for the supplier only. */
export function unmask(
  gameId: string,
  fields: { label: string; value: string }[],
  secrets: SecretEntry[] | null,
): { label: string; value: string }[] | null {
  const out = [];
  for (const f of fields) {
    if (f.value !== SECRET_MASK) {
      out.push(f);
      continue;
    }
    const found = secrets?.find((s) => s.gameId === gameId && s.label === f.label);
    if (!found) return null;
    out.push({ label: f.label, value: found.value });
  }
  return out;
}
