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

/**
 * The guest signed in / signed up in the same browser: their orders (and a chat thread,
 * when the account has none yet) now belong to the account. One statement, so it is all
 * or nothing. Only moves rows FROM an anonymous user. Never throws: a failure is logged
 * and the guest's orders simply stay on the guest (admins still see them, nothing lost).
 */
export async function moveGuestData(guestId: string, accountId: string): Promise<void> {
  if (!guestId || !accountId || guestId === accountId) return;
  try {
    const sql = await getSql();
    await sql`
      with guest as (
        select id from "user" where id = ${guestId} and "isAnonymous" = true
      ), moved_orders as (
        update orders set user_id = ${accountId}
        where user_id in (select id from guest)
        returning id
      ), moved_chat as (
        update chat_threads set user_id = ${accountId}
        where user_id in (select id from guest)
          and not exists (select 1 from chat_threads where user_id = ${accountId})
        returning id
      )
      select (select count(*) from moved_orders)::int as orders, (select count(*) from moved_chat)::int as chats
    `;
  } catch (error) {
    console.error("[guest] moving guest orders failed", String((error as Error)?.message ?? error).slice(0, 160));
  }
}
