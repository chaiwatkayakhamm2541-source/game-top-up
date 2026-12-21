/**
 * Turn on 2FA after a fresh Google sign-in instead of typing the password (owner 2026-12-21:
 * "ทำยืนยันด้วย google ด้วยสิ"). Better Auth's own /two-factor/enable asks for the account
 * password, which Google-first customers (the owner too) often don't remember.
 *
 * Proof needed (same strength as the password, better in practice):
 *   - this session was made by a Google sign-in less than FRESH_MINUTES ago: the session is
 *     new AND the account's Google row was refreshed at the same time (Better Auth stores the
 *     new Google tokens on every Google sign-in), so an old stolen cookie can't do it;
 *   - 2FA is still off (an attacker can't replace a working authenticator with this route);
 *   - not a guest session.
 * It only STARTS the setup: 2FA turns on when the customer types a code from the new app
 * (Better Auth's /two-factor/verify-totp), exactly like the password route.
 * 2FA state is read from the DATABASE, never the session cookie cache (up to 5 min old), so a
 * working authenticator (a verified row) is never replaced. /password/set-google is refused
 * while 2FA is on: otherwise a stolen fresh cookie could set a password and then turn 2FA off
 * with it (security review 2026-12-21). Accounts with 2FA reset the password by email.
 *
 * The setup mirrors better-auth 1.6 `twoFactor().enableTwoFactor` (secret + backup codes,
 * encrypted with the auth secret). The freshness rule is pure and tested in `google-2fa.ts`.
 */
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import type { BetterAuthPlugin } from "better-auth";
import { freshGoogleProof } from "./google-2fa";

const ISSUER = "RTS SPACE TOPUP";

/** Backup codes in Better Auth's own format: 10 × "xxxxx-xxxxx". */
export function makeBackupCodes() {
  return Array.from({ length: 10 }, () => generateRandomString(10, "a-z", "0-9", "A-Z")).map(
    (code) => `${code.slice(0, 5)}-${code.slice(5)}`,
  );
}

type AccountRow = { providerId: string; updatedAt?: Date | string | null };
type Ctx = { context: { adapter: { findOne: Function; findMany: Function } } };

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

export const googleTwoFactor = () =>
  ({
    id: "google-two-factor",
    endpoints: {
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
          const google = accounts.find((a) => a.providerId === "google");
          if (!google) throw new APIError("BAD_REQUEST", { message: "NO_GOOGLE" });
          if (!freshGoogleProof(Date.now(), session.createdAt, google.updatedAt))
            throw new APIError("FORBIDDEN", { message: "NOT_FRESH" });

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
          const google = accounts.find((a) => a.providerId === "google");
          if (!google) throw new APIError("BAD_REQUEST", { message: "NO_GOOGLE" });
          if (!freshGoogleProof(Date.now(), session.createdAt, google.updatedAt))
            throw new APIError("FORBIDDEN", { message: "NOT_FRESH" });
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
