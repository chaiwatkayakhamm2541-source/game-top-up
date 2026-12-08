import { getSql } from "@/lib/db";
import { isAvatarDataUrl } from "./avatar";

export type MyProfile = {
  uid: number;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  avatar: string | null;
  /** Picture from Google, used when no own picture was uploaded. */
  providerImage: string | null;
  twoFactorEnabled: boolean;
  /** Has an email + password sign-in (needed for 2FA and changing the password). */
  hasPassword: boolean;
  /** Signs in with Google too. */
  hasGoogle: boolean;
};

/** The signed-in account's profile. Makes the member number on first visit. */
export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  const sql = await getSql();
  await sql`insert into user_profiles (user_id) values (${userId}) on conflict (user_id) do nothing`;
  const rows = await sql<{
    uid: string;
    name: string;
    email: string;
    emailVerified: boolean;
    createdAt: string | Date;
    image: string | null;
    avatar: string | null;
    twoFactorEnabled: boolean | null;
    providers: string[] | null;
  }>`
    select p.uid, u.name, u.email, u."emailVerified", u."createdAt", u.image, p.avatar, u."twoFactorEnabled",
      (select array_agg(a."providerId") from account a where a."userId" = u.id) as providers
    from "user" u join user_profiles p on p.user_id = u.id
    where u.id = ${userId}
  `;
  const row = rows[0];
  if (!row) return null;
  const providers = row.providers ?? [];
  return {
    uid: Number(row.uid),
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified === true,
    createdAt: new Date(row.createdAt).toISOString(),
    avatar: row.avatar,
    providerImage: row.image,
    twoFactorEnabled: row.twoFactorEnabled === true,
    hasPassword: providers.includes("credential"),
    hasGoogle: providers.includes("google"),
  };
}

export async function setMyAvatar(userId: string, avatar: string | null) {
  if (avatar !== null && !isAvatarDataUrl(avatar)) return { ok: false as const, error: "image" as const };
  const sql = await getSql();
  await sql`
    insert into user_profiles (user_id, avatar) values (${userId}, ${avatar})
    on conflict (user_id) do update set avatar = excluded.avatar, updated_at = now()
  `;
  return { ok: true as const };
}

export async function setMyName(userId: string, name: string) {
  if (!name) return { ok: false as const, error: "name" as const };
  const sql = await getSql();
  await sql`update "user" set name = ${name}, "updatedAt" = now() where id = ${userId}`;
  return { ok: true as const };
}
