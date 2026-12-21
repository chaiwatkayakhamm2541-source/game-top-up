/**
 * "Confirm with Google" instead of typing the password (owner 2026-12-21: "ทำยืนยันด้วย google
 * ด้วยสิ"): turn on 2FA, or set a new password, after Google confirms the person.
 *
 * Flow (fixed 2026-12-21 after the owner was signed out on iPhone): the page calls
 * /google-step-up/start (a row bound to THIS session), then LINKS Google to the signed-in
 * account (`confirmWithGoogle` → `authClient.linkSocial`): no sign-out, so the session stays
 * even if Google is cancelled. Better Auth's link callback refuses another person's Google
 * (the email must match; a Google account linked to someone else is refused). Proof: the
 * after-hooks bind the row to the OAuth `state` of this session's link URL and mark it
 * `proven_at` only when THAT round's callback succeeds (security review 2026-12-21: a Google
 * sign-in on another device, or an account row rewritten some other way, never counts). The row
 * is also tied to the browser that pressed the button (httpOnly nonce cookie, sha256 on the row).
 * Used once, within FRESH_MINUTES (`googleStepUpProven`).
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
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  sessionMiddleware,
} from "better-auth/api";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { createHash } from "@better-auth/utils/hash";
import type { BetterAuthPlugin } from "better-auth";
import { getSql } from "@/lib/db";
import {
  callbackSucceeded,
  googleStepUpProven,
  oauthStateOf,
  STEP_UP_PURPOSES,
  type StepUpPurpose,
} from "./google-2fa";

const ISSUER = "RTS SPACE TOPUP";

/**
 * Browser binding (security review 2026-12-21): start sets this httpOnly cookie; the row keeps
 * only its sha256. Binding the link state and using the proof both need it, so another holder of
 * the same session cookie can't swap the purpose or take the proof first.
 */
const NONCE_COOKIE = "rts_gsu";
const NONCE_SECONDS = 600;
const sha256 = (v: string) => createHash("SHA-256", "hex").digest(v);
type CookieCtx = {
  getCookie: (key: string) => string | null;
  setCookie: (key: string, value: string, options?: Record<string, unknown>) => string;
  context: { options: { baseURL?: string } };
};
function nonceCookieOptions(ctx: CookieCtx, maxAge: number) {
  return {
    httpOnly: true,
    secure: (ctx.context.options.baseURL ?? "").startsWith("https:"),
    sameSite: "lax",
    path: "/api/auth",
    maxAge,
  };
}
async function nonceHashOf(ctx: CookieCtx) {
  const nonce = ctx.getCookie(NONCE_COOKIE);
  return nonce && nonce.length >= 32 ? sha256(nonce) : null;
}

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
 * Use this session's newest row for `purpose` that ITS OWN Google round proved (deleted, so once
 * only). A Google sign-in anywhere else never counts: `proven_at` is set only by the OAuth
 * callback whose state this session's link request made (hooks below).
 */
async function stepUpProven(
  ctx: CookieCtx,
  sessionId: string,
  userId: string,
  purpose: StepUpPurpose,
  accounts: AccountRow[],
) {
  if (!accounts.some((a) => a.providerId === "google")) return "NO_GOOGLE" as const;
  const nonceHash = await nonceHashOf(ctx);
  if (!nonceHash) return "NOT_FRESH" as const;
  ctx.setCookie(NONCE_COOKIE, "", nonceCookieOptions(ctx, 0));
  const sql = await getSql();
  const rows = await sql<{ created_at: string; proven_at: string | null }>`
    delete from google_step_ups
    where id = (
      select id from google_step_ups
      where session_id = ${sessionId} and user_id = ${userId} and purpose = ${purpose}
        and nonce_hash = ${nonceHash} and proven_at is not null
      order by created_at desc limit 1)
    returning created_at, proven_at`;
  const row = rows[0];
  return googleStepUpProven(Date.now(), row?.created_at, row?.proven_at)
    ? ("OK" as const)
    : ("NOT_FRESH" as const);
}

type HookCtx = {
  path?: string;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  context: {
    returned?: unknown;
    responseHeaders?: Headers;
    session?: { session: { id: string; userId: string } } | null;
  };
};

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
          const c = ctx as unknown as CookieCtx;
          const oldHash = await nonceHashOf(c);
          const nonce = generateRandomString(43);
          const sql = await getSql();
          // Only THIS browser's earlier row goes (another device's row is left alone);
          // old rows of anyone go too (cheap, indexed).
          await sql`
            delete from google_step_ups
            where (session_id = ${session.id} and nonce_hash = ${oldHash ?? ""})
               or created_at < now() - interval '1 hour'`;
          await sql`
            insert into google_step_ups (id, session_id, user_id, purpose, nonce_hash)
            values (${generateRandomString(24)}, ${session.id}, ${user.id}, ${purpose as string},
                    ${await sha256(nonce)})`;
          c.setCookie(NONCE_COOKIE, nonce, nonceCookieOptions(c, NONCE_SECONDS));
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
          const proof = await stepUpProven(
            ctx as unknown as CookieCtx,
            session.id,
            user.id,
            "2fa",
            accounts,
          );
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
          const proof = await stepUpProven(
            ctx as unknown as CookieCtx,
            session.id,
            user.id,
            "password",
            accounts,
          );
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
    hooks: {
      after: [
        {
          // The link URL for Google was made for this session in THIS browser: remember its
          // OAuth state on the row whose nonce cookie came with the request.
          matcher: (ctx: HookCtx) => ctx.path === "/link-social",
          handler: createAuthMiddleware(async (ctx) => {
            const c = ctx as unknown as HookCtx;
            const state = oauthStateOf((c.context.returned as { url?: unknown } | undefined)?.url);
            const sid = c.context.session?.session.id;
            const nonceHash = await nonceHashOf(ctx as unknown as CookieCtx);
            if (!state || !sid || !nonceHash) return;
            const sql = await getSql();
            await sql`
              update google_step_ups set state = ${state}
              where id = (
                select id from google_step_ups
                where session_id = ${sid} and nonce_hash = ${nonceHash}
                  and state is null and proven_at is null
                  and created_at > now() - interval '10 minutes'
                order by created_at desc limit 1)`;
          }),
        },
        {
          // That Google round came back and Better Auth linked it (same email, not someone
          // else's Google): mark the row proven. Any error redirect leaves it unproven.
          matcher: (ctx: HookCtx) => ctx.path === "/callback/:id" && ctx.params?.id === "google",
          handler: createAuthMiddleware(async (ctx) => {
            const c = ctx as unknown as HookCtx;
            const state = typeof c.query?.state === "string" ? c.query.state : "";
            if (!state || !callbackSucceeded(c.context.responseHeaders?.get("location"))) return;
            const sql = await getSql();
            await sql`
              update google_step_ups set proven_at = now()
              where state = ${state} and proven_at is null
                and created_at > now() - interval '10 minutes'`;
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
