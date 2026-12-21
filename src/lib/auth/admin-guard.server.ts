import { getRequest } from "@tanstack/react-start/server";
import { createOTP } from "@better-auth/utils/otp";
import { symmetricDecrypt } from "better-auth/crypto";
import { getSql } from "@/lib/db";
import { consumeRate } from "@/lib/rate-limit";
import { isProductionDeploy, visitorIpHeaders } from "@/lib/runtime";
import { auth } from "./server";

/**
 * Admin step-up (owner 2026-12-21: "ความปลอดภัยของบัญชีแอดมินต้องมี").
 * On the live shop an admin's session reaches admin tools only when:
 *   1. the account has 2FA (authenticator app) turned on in /profile, and
 *   2. this session typed a current 6-digit code in the last ADMIN_UNLOCK_HOURS.
 * Checked per session because a Google sign-in never asks for the 2FA code.
 * `ADMIN_2FA=off` (Cloudflare variable) turns it off if the owner is ever locked out;
 * `ADMIN_2FA=on` turns it on off production (for testing).
 */
export const ADMIN_UNLOCK_HOURS = 12;

export type AdminLock = "ok" | "need2fa" | "locked";

export function adminStepUpRequired(): boolean {
  const flag = process.env.ADMIN_2FA?.trim().toLowerCase();
  if (flag === "off") return false;
  if (flag === "on") return true;
  return isProductionDeploy();
}

type CurrentSession = { sessionId: string; userId: string } | null;
const sessionByRequest = new WeakMap<Request, Promise<CurrentSession>>();

/** The session behind this request (once per request). */
function currentSession(): Promise<CurrentSession> {
  const request = getRequest();
  if (!request) return Promise.resolve(null);
  let found = sessionByRequest.get(request);
  if (!found) {
    found = auth.api
      .getSession({ headers: request.headers })
      .then((s) => (s?.session && s.user ? { sessionId: s.session.id, userId: s.user.id } : null))
      .catch(() => null);
    sessionByRequest.set(request, found);
  }
  return found;
}

async function hasTwoFactor(userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql<{ ok: boolean }>`
    select (u."twoFactorEnabled" is true
            and exists (select 1 from "twoFactor" t where t."userId" = u.id and t.verified is not false)) as ok
    from "user" u where u.id = ${userId}
  `;
  return rows[0]?.ok === true;
}

/** Lock state of an admin's current session. Call only after the email check. */
export async function adminLockState(userId: string): Promise<AdminLock> {
  if (!adminStepUpRequired()) return "ok";
  if (!(await hasTwoFactor(userId))) return "need2fa";
  const session = await currentSession();
  if (!session || session.userId !== userId) return "locked";
  const sql = await getSql();
  const rows = await sql<{ one: number }>`
    select 1 as one from admin_unlocks a
    join session s on s.id = a.session_id
    join "twoFactor" t on t.id = a.two_factor_id and t."userId" = a.user_id
    where a.session_id = ${session.sessionId} and a.user_id = ${userId}
      and a.until > now() and s."expiresAt" > now()
  `;
  return rows.length ? "ok" : "locked";
}

export type UnlockResult = "ok" | "wrong" | "busy" | "need2fa" | "nosession";

/** Check a 6-digit authenticator code and unlock this session for ADMIN_UNLOCK_HOURS. */
export async function unlockAdmin(userId: string, rawCode: string): Promise<UnlockResult> {
  const code = rawCode.replace(/\D/g, "");
  const sql = await getSql();
  // Fails closed: if the counter can't be checked, no guess goes through.
  try {
    if (!(await consumeRate(sql, "adminUnlock", userId))) return "busy";
    if (!(await consumeRate(sql, "adminUnlockDay", userId))) return "busy";
  } catch (error) {
    console.error("[admin-unlock] rate check failed", error);
    return "busy";
  }
  const session = await currentSession();
  if (!session || session.userId !== userId) return "nosession";
  const rows = await sql<{ id: string; secret: string }>`
    select t.id, t.secret from "twoFactor" t join "user" u on u.id = t."userId"
    where t."userId" = ${userId} and u."twoFactorEnabled" is true and t.verified is not false
    limit 1
  `;
  if (!rows[0]) return "need2fa";
  if (code.length !== 6) return "wrong";
  const ctx = await auth.$context;
  const secret = await symmetricDecrypt({ key: ctx.secretConfig, data: rows[0].secret });
  const otp = createOTP(secret, { period: 30, digits: 6 });
  const now = Math.floor(Date.now() / 30_000);
  let step: number | null = null;
  for (const s of [now - 1, now, now + 1]) {
    if (constantTimeEqual(code, await otp.hotp(s))) step = s;
  }
  if (step === null) return "wrong";
  // One code, one unlock: the step must be newer than the last one used (one statement).
  const fresh = await sql<{ one: number }>`
    insert into admin_totp_used (user_id, last_step) values (${userId}, ${step})
    on conflict (user_id) do update set last_step = excluded.last_step
      where admin_totp_used.last_step < excluded.last_step
    returning 1 as one
  `;
  if (!fresh.length) return "wrong";
  await sql`
    insert into admin_unlocks (session_id, user_id, two_factor_id, until)
    values (${session.sessionId}, ${userId}, ${rows[0].id}, now() + make_interval(hours => ${ADMIN_UNLOCK_HOURS}))
    on conflict (session_id) do update
      set until = excluded.until, user_id = excluded.user_id, two_factor_id = excluded.two_factor_id
  `;
  await sql`delete from admin_unlocks where until < now() - interval '1 day'`;
  return "ok";
}

function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Lock this session again ("ล็อกหลังร้าน"). */
export async function lockAdmin(): Promise<void> {
  const session = await currentSession();
  if (!session) return;
  const sql = await getSql();
  await sql`delete from admin_unlocks where session_id = ${session.sessionId}`;
}

/** Live sessions of this account (other devices still signed in). */
export async function liveSessionCount(userId: string): Promise<number> {
  const sql = await getSql();
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from session where "userId" = ${userId} and "expiresAt" > now()
  `;
  return rows[0]?.n ?? 0;
}

/** One line in the admin log. Never throws: a log failure must not block the work. */
export async function auditAdmin(
  adminEmail: string,
  action: string,
  detail?: string,
): Promise<void> {
  try {
    const request = getRequest();
    const ip =
      visitorIpHeaders()
        .map((h) => request?.headers.get(h)?.split(",")[0]?.trim())
        .find(Boolean) ?? null;
    const sql = await getSql();
    await sql`
      insert into admin_audit (admin_email, action, detail, ip)
      values (${adminEmail}, ${action.slice(0, 80)}, ${detail ? detail.slice(0, 500) : null}, ${ip})
    `;
    await sql`delete from admin_audit where at < now() - interval '180 days'`;
  } catch (error) {
    console.error("[admin-audit] could not log", error);
  }
}

/** Log an admin change after it ran: refused ones get "✗ <error>" so the log never claims they happened. */
export async function auditResult<T>(
  adminEmail: string,
  action: string,
  detail: string,
  result: T,
): Promise<T> {
  const failed = result && typeof result === "object" && (result as { ok?: unknown }).ok === false;
  const outcome = failed ? ` ✗ ${String((result as { error?: unknown }).error ?? "")}` : "";
  await auditAdmin(adminEmail, action, `${detail}${outcome}`);
  return result;
}

export async function recentAudit(limit = 50) {
  const sql = await getSql();
  return sql<{
    at: string;
    admin_email: string;
    action: string;
    detail: string | null;
    ip: string | null;
  }>`
    select at, admin_email, action, detail, ip from admin_audit order by at desc limit ${limit}
  `;
}
