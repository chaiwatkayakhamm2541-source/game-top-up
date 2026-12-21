/**
 * "Confirm with Google" instead of typing the password (owner 2026-12-21: "ทำยืนยันด้วย google
 * ด้วยสิ"): turn on 2FA, or set a new password, after Google confirms the person.
 *
 * Flow (fixed 2026-12-21 after the owner was signed out on iPhone): the page calls
 * /google-step-up/start (a row bound to THIS session), then LINKS Google to the signed-in
 * account (`confirmWithGoogle` → `authClient.linkSocial`): no sign-out, so the session stays
 * even if Google is cancelled. Better Auth's link callback refuses another person's Google
 * (the email must match; a Google account linked to someone else is refused) and rewrites
 * the account's Google row. Proof = that row was rewritten after this session's start row,
 * within FRESH_MINUTES (`googleStepUpProven`); the start row is used once.
 *
 *   - 2FA state is read from the DATABASE, never the session cookie cache (up to 5 min old),
 *     so a working authenticator (a verified row) is never replaced;
 *   - /password/set-google is refused while 2FA is on: otherwise a stolen cookie could set a
 *     password and then turn 2FA off with it (security review 2026-12-21);
 *   - not for guest sessions.
 * 2FA turns on only when the customer types a code from the new app (/two-factor/verify-totp).
 * The setup mirrors better-auth 1.6 `twoFactor().enableTwoFactor` (secret + backup codes,
 * encrypted with the auth secret).
 */
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import type { BetterAuthPlugin } from "better-auth";
import { getSql } from "@/lib/db";
import { googleStepUpProven, STEP_UP_PURPOSES, type StepUpPurpose } from "./google-2fa";

const ISSUER = "RTS SPACE TOPUP";

/** Backup codes in Better Auth's own format: 10 × "xxxxx-xxxxx". */
export function makeBackupCodes() {
  return Array.from({ length: 10 }, () => generateRandomString(10, "a-z", "0-9", "A-Z")).map(
    (code) => `${code.slice(0, 5)}-${code.slice(5)}`,
  );
}

type Finder = (args: {
  model: string;
  where: { field: string; value: unknown }[];
}) => Promise<unknown>;
type Ctx = { context: { adapter: { findOne: Finder; findMany: Finder } } };
type AccountRow = { providerId: string; updatedAt?: Date | string | null };

/** 2FA as stored now: user flag, or any twoFactor row that isn't an unfinished setup. */
async function twoFactorOn(ctx: Ctx, userId: string) {
  const fresh = (await ctx.context.adapter.findOne({
    model: "user",
    where: [{ field: "id", value: userId }],
  })) as {
    twoFactorEnabled?: boolean | null;
  } | null;
  if (fresh?.twoFactorEnabled) return true;
  const rows = (await ctx.context.adapter.findMany({
    model: "twoFactor",
    where: [{ field: "userId", value: userId }],
  })) as { verified?: boolean | null }[];
  return rows.some((r) => r.verified !== false);
}

/**
 * Use this session's newest start row for `purpose` (deleted either way, so once only) and
 * check that the account's Google row was rewritten after it.
 */
async function stepUpProven(
  sessionToken: string,
  userId: string,
  purpose: StepUpPurpose,
  accounts: AccountRow[],
) {
  const google = accounts.filter((a) => a.providerId === "google");
  if (!google.length) return "NO_GOOGLE" as const;
  const sql = await getSql();
  const rows = await sql<{ created_at: string }>`
    delete from google_step_ups
    where id = (
      select id from google_step_ups
      where session_token = ${sessionToken} and user_id = ${userId} and purpose = ${purpose}
      order by created_at desc limit 1)
    returning created_at`;
  const started = rows[0]?.created_at;
  const now = Date.now();
  return google.some((a) => googleStepUpProven(now, started, a.updatedAt))
    ? ("OK" as const)
    : ("NOT_FRESH" as const);
}

export const googleTwoFactor = () =>
  ({
    id: "google-two-factor",
    endpoints: {
      /** The signed-in session asks for a Google confirmation (then the page links Google). */
      startGoogleStepUp: createAuthEndpoint(
        "/google-step-up/start",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { user, session } = ctx.context.session;
          if ((user as { isAnonymous?: boolean }).isAnonymous)
            throw new APIError("FORBIDDEN", { message: "GUEST" });
          const purpose = (ctx.body as { purpose?: unknown } | undefined)?.purpose;
          if (!STEP_UP_PURPOSES.includes(purpose as StepUpPurpose))
            throw new APIError("BAD_REQUEST", { message: "PURPOSE" });
          const sql = await getSql();
          await sql`delete from google_step_ups where user_id = ${user.id} and created_at < now() - interval '1 hour'`;
          await sql`
            insert into google_step_ups (id, session_token, user_id, purpose)
            values (${generateRandomString(24)}, ${session.token}, ${user.id}, ${purpose as string})`;
          return ctx.json({ ok: true });
        },
      ),

      enableTwoFactorWithGoogle: createAuthEndpoint(
        "/two-factor/enable-google",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { user, session } = ctx.context.session;
          if ((user as { isAnonymous?: boolean }).isAnonymous)
            throw new APIError("FORBIDDEN", { message: "GUEST" });
          if (await twoFactorOn(ctx as unknown as Ctx, user.id))
            throw new APIError("BAD_REQUEST", { message: "ALREADY_ON" });
          const accounts = (await ctx.context.internalAdapter.findAccounts(
            user.id,
          )) as AccountRow[];
          const proof = await stepUpProven(session.token, user.id, "2fa", accounts);
          if (proof === "NO_GOOGLE") throw new APIError("BAD_REQUEST", { message: "NO_GOOGLE" });
          if (proof !== "OK") throw new APIError("FORBIDDEN", { message: "NOT_FRESH" });

          const secret = generateRandomString(32);
          const codes = makeBackupCodes();
          const key = ctx.context.secretConfig;
          // Only unfinished setups (verified = false) are left here; twoFactorOn refused the rest.
          await ctx.context.adapter.deleteMany({
            model: "twoFactor",
            where: [
              { field: "userId", value: user.id },
              { field: "verified", value: false },
            ],
          });
          await ctx.context.adapter.create({
            model: "twoFactor",
            data: {
              secret: await symmetricEncrypt({ key, data: secret }),
              backupCodes: await symmetricEncrypt({ key, data: JSON.stringify(codes) }),
              userId: user.id,
              verified: false,
            },
          });
          const totpURI = createOTP(secret, { digits: 6 }).url(ISSUER, user.email);
          return ctx.json({ totpURI, backupCodes: codes });
        },
      ),

      /**
       * Forgot the password: set a new one after a fresh Google sign-in, no email needed
       * (owner 2026-12-21: link Google wherever it can save a step). Same proof as above.
       * Google already signs this person in, so this adds no access; other devices are signed out.
       * Refused while 2FA is on (the password could then switch 2FA off).
       */
      setPasswordWithGoogle: createAuthEndpoint(
        "/password/set-google",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { user, session } = ctx.context.session;
          if ((user as { isAnonymous?: boolean }).isAnonymous)
            throw new APIError("FORBIDDEN", { message: "GUEST" });
          const body = (ctx.body ?? {}) as { newPassword?: unknown };
          const next = typeof body.newPassword === "string" ? body.newPassword : "";
          if (next.length < 8 || next.length > 128)
            throw new APIError("BAD_REQUEST", { message: "PASSWORD_LENGTH" });
          if (await twoFactorOn(ctx as unknown as Ctx, user.id))
            throw new APIError("FORBIDDEN", { message: "TWO_FACTOR_ON" });
          const accounts = (await ctx.context.internalAdapter.findAccounts(
            user.id,
          )) as AccountRow[];
          const proof = await stepUpProven(session.token, user.id, "password", accounts);
          if (proof === "NO_GOOGLE") throw new APIError("BAD_REQUEST", { message: "NO_GOOGLE" });
          if (proof !== "OK") throw new APIError("FORBIDDEN", { message: "NOT_FRESH" });
          const hash = await ctx.context.password.hash(next);
          if (accounts.some((a) => a.providerId === "credential")) {
            await ctx.context.internalAdapter.updatePassword(user.id, hash);
          } else {
            await ctx.context.internalAdapter.linkAccount({
              userId: user.id,
              providerId: "credential",
              accountId: user.id,
              password: hash,
            });
          }
          // Like changePassword(revokeOtherSessions): every other device signs in again.
          const others = (await ctx.context.internalAdapter.listSessions(user.id))
            .map((x) => x.token)
            .filter((t) => t !== session.token);
          if (others.length) await ctx.context.internalAdapter.deleteSessions(others);
          return ctx.json({ ok: true });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
