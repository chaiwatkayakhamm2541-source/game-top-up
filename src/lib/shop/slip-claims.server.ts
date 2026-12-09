import type { Sql } from "@/lib/db";

/**
 * Claim a slip image ("hash:<sha256>") or a bank transfer ("ref:<transRef>") for
 * one order or R coin top-up (security review 2026-12-09, migration 0026).
 * One statement, so two requests sending the same slip at once can't both win.
 * The same order / top-up claiming again (a resend) still passes.
 * Returns false when another order or top-up already holds it.
 */
export async function claimSlip(sql: Sql, key: string, kind: "order" | "topup", refId: string): Promise<boolean> {
  const rows = await sql<{ ref_id: string }>`
    insert into slip_claims (key, kind, ref_id) values (${key}, ${kind}, ${refId})
    on conflict (key) do update set key = excluded.key
      where slip_claims.kind = excluded.kind and slip_claims.ref_id = excluded.ref_id
    returning ref_id
  `;
  return rows.length > 0;
}

/** Postgres "unique violation": the same slip was saved somewhere else a moment ago. */
export function isUniqueViolation(error: unknown) {
  return (error as { code?: string } | null)?.code === "23505";
}
