/**
 * Guest checkout (plan item 3, 2026-12-21). A guest is a Better Auth anonymous user
 * ("user"."isAnonymous" = true). Everything the shop keys by user id keeps working; this
 * file holds the guest-only rules.
 */
import { getSql } from "../db";

/** RFC 2606 reserved domain: mail to it can never be delivered. */
export const GUEST_EMAIL_DOMAIN = "guest.invalid";

/** True for a guest (anonymous) user. Unknown ids count as guests (fail closed). */
export async function isGuestUser(userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql<{ guest: boolean | null }>`select "isAnonymous" as guest from "user" where id = ${userId}`;
  return rows.length === 0 || rows[0].guest === true;
}
