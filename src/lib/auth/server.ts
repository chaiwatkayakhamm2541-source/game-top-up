/**
 * Self-hosted Better Auth for THIS app (server-only).
 *
 * Pre-wired for live preview + deploy — do not rewrite this file. To enable
 * local email/password, flip the flag in `./email-password` only (see auth skill).
 *
 * The app runs its own Better Auth at `/api/auth/*`, so the session cookie stays
 * on this app's own origin. Sign-in federates to the shared **Grok auth broker**
 * (`GROK_AUTH_ISSUER`) via the `genericOAuth` plugin — the broker brokers the
 * upstream sign-in methods (Google, X, …) and holds their shared secrets; this
 * app only holds its own client id/secret and names the upstream it wants via
 * each provider's `idp` hint.
 *
 * Tri-mode:
 *   - Deployed: the deployer injects a per-app `GROK_AUTH_*` + `BETTER_AUTH_URL`
 *     + `DATABASE_URL`, so real federated auth is persisted in Postgres.
 *   - Sandbox live preview: no injection -> falls back to the shared **preview
 *     client** (`./preview`) and derives the preview's `https://*.grok-sandbox.com`
 *     origin from the request, so real sign-in works (no demo users). Sessions
 *     and identities persist in the embedded PGLite DB (same DB as app data);
 *     the process restart wipes both. Live-preview iframe clients use a bearer
 *     token (partitioned cookies) — see `client.ts`.
 *   - Off (`VITE_AUTH_ENABLED=false`, the shipped default): no providers;
 *     `requireUserId` resolves a dev user with no database configured, and
 *     throws fail-closed once `DATABASE_URL` is set (see `verify.server.ts`).
 *
 * NEVER import this from client code — it pulls in `pg` + the preview secret +
 * server-only Better Auth internals. The client uses `@/lib/auth/client`;
 * components read the user via `@/lib/auth/use-current-user`; server functions get
 * a verified id via `@/lib/auth/middleware`.
 */
import { betterAuth } from "better-auth";
import { anonymous, bearer, genericOAuth, twoFactor } from "better-auth/plugins";
import { GUEST_EMAIL_DOMAIN } from "./guest.server";
import { googleTwoFactor } from "./google-2fa.server";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie } from "@tanstack/react-start/server";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { ensureDbReady, getPglite } from "../db";
import { createResilientPool } from "../pg-pool.server";
import { neonHttpDialect } from "../neon-http.server";
import { isWorkersRuntime, visitorIpHeaders } from "../runtime";
import { emailAndPasswordEnabled } from "./email-password";
import { mailConfigured, sendPasswordResetEmail, sendVerificationEmail } from "./mailer.server";
import { GATE_PROVIDER_ID, gateIdentitySessions } from "./gate-session.server";
import { GROK_PROVIDERS } from "./providers";
import { pgliteDialect } from "./pglite-dialect";
import {
  GROK_ISSUER_DEFAULT,
  PREVIEW_ALLOWED_HOSTS,
} from "./preview";

// Kick (and share) PGLite bootstrap as soon as the auth server module loads.
void ensureDbReady();

/**
 * Preview secret must outlive module reloads: PGLite (and its session rows) is
 * stored on `globalThis`, so an HMR re-eval of this file must NOT mint a new
 * signing secret or every existing session becomes invalid mid-dev. Process
 * restart clears both the secret and PGLite together.
 */
const globalAuthRef = globalThis as typeof globalThis & {
  __grokAuthPreviewSecret__?: string;
};
function previewAuthSecret(): string {
  globalAuthRef.__grokAuthPreviewSecret__ ??= randomBytes(32).toString("hex");
  return globalAuthRef.__grokAuthPreviewSecret__;
}

/** Read an env var, treating empty/whitespace as unset. */
const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

// Explicit off-switch. The deployer sets `VITE_AUTH_ENABLED=true` when it
// provisions auth; set it to "false" to force auth off everywhere (dev user).
const authDisabled = env("VITE_AUTH_ENABLED") === "false";

// Broker federation creds: the deployer injects a per-app client when deployed;
// otherwise fall back to the shared live-preview client, which the broker accepts
// for any `*.grok-sandbox.com` callback (see `./preview`).
const grokIssuer = env("GROK_AUTH_ISSUER") ?? GROK_ISSUER_DEFAULT;
// No baked-in fallback client: the Grok broker only works on Grok hosting, so it
// is used only when its credentials are set explicitly.
const grokClientId = env("GROK_AUTH_CLIENT_ID");
const grokClientSecret = env("GROK_AUTH_CLIENT_SECRET");
const grokBrokerConfigured = Boolean(grokClientId && grokClientSecret);

/** True when sign-in is enforced (email/password is always available). */
export const authConfigured = !authDisabled;

// This app's own Better Auth origin. When deployed the deployer injects the
// public URL. In the sandbox live preview there's no fixed URL (each preview gets
// a dynamic `*.grok-sandbox.com` host), so we hand Better Auth a dynamic baseURL:
// it derives the origin per-request from the (proxied) host, validated against the
// preview allowlist, which makes the OAuth `redirect_uri` the concrete preview URL
// the broker's preview client accepts.
// Tolerate common copy/paste mistakes in the Vercel value: a trailing slash or
// path, or a missing "https://". On Vercel, fall back to the production domain
// when BETTER_AUTH_URL is unset so OAuth redirect URIs never point at localhost.
function normalizeOrigin(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return undefined;
  }
}
const explicitBaseURL =
  normalizeOrigin(env("BETTER_AUTH_URL")) ?? normalizeOrigin(env("VERCEL_PROJECT_PRODUCTION_URL"));
// Vercel deployment URLs (per-commit previews) are also trusted for auth POSTs.
const vercelOrigins = [env("VERCEL_URL"), env("VERCEL_BRANCH_URL"), env("VERCEL_PROJECT_PRODUCTION_URL")]
  .map(normalizeOrigin)
  .filter((origin): origin is string => Boolean(origin));
// Explicit `string[]` (not a readonly tuple) — Better Auth's DynamicBaseURLConfig
// requires a mutable `allowedHosts: string[]`.
const previewAllowedHosts: string[] = [...PREVIEW_ALLOWED_HOSTS];
// Local `npm run dev` (port 8080 contract). Browsers may send Origin as any of
// these for the same server — trusting only `localhost` rejects `127.0.0.1` and
// breaks email/password with "Invalid origin".
const LOCAL_DEV_ORIGINS: string[] = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://[::1]:8080",
];
const baseURL = explicitBaseURL ?? {
  // Include loopback hosts so dynamic baseURL resolves for local email/password
  // (not only the preview wildcard).
  allowedHosts: [...previewAllowedHosts, "localhost", "127.0.0.1", "[::1]"],
  // `auto` → trust both http:// and https:// expansions of allowedHosts
  // (preview is https; local dev is http).
  protocol: "auto" as const,
  fallback: "http://localhost:8080",
};

// Origins Better Auth accepts on credentialed POSTs (sign-up/sign-in, etc.).
// Missing entries here surface as FORBIDDEN "Invalid origin".
const trustedOrigins: string[] = explicitBaseURL
  ? [...new Set([explicitBaseURL, ...vercelOrigins, ...LOCAL_DEV_ORIGINS])]
  : [
      // Host wildcards (matched against Origin's host)
      ...previewAllowedHosts,
      // Full-origin wildcards (matched against Origin)
      ...previewAllowedHosts.flatMap((host) => [`https://${host}`, `http://${host}`]),
      ...LOCAL_DEV_ORIGINS,
    ];

const databaseUrl = env("DATABASE_URL");

// Direct Google sign-in with YOUR OWN Google OAuth client (Google Cloud Console).
// When both vars are set, the "Google" button signs in with Google directly
// instead of going through the Grok broker (which only works on Grok hosting).
// Redirect URI to register in Google: <BETTER_AUTH_URL>/api/auth/callback/google
const googleClientId = env("GOOGLE_CLIENT_ID");
const googleClientSecret = env("GOOGLE_CLIENT_SECRET");

// Static broker OAuth endpoints (skip OIDC discovery on every sign-in / callback).
// Discovery would cost an extra network hop to the broker before the popup can
// even redirect to Google/X — the live-preview popup felt stuck on the app for
// that whole round-trip. These paths match the broker's discovery document.
const issuerBase = grokIssuer.replace(/\/+$/, "");
const grokAuthorizationUrl = `${issuerBase}/api/auth/oauth2/authorize`;
const grokTokenUrl = `${issuerBase}/api/auth/oauth2/token`;
const grokUserInfoUrl = `${issuerBase}/api/auth/oauth2/userinfo`;

// Real Postgres when `DATABASE_URL` is set (deployed apps), else the app's
// embedded PGLite (preview) via a Kysely dialect — so Better Auth persists to the
// SAME DB as app data, including email/password users. Both use the Better Auth
// schema from `migrations/auth/0001_auth.sql`, copied into `migrations/` when
// the app turns sign-in on.
function authPool(connectionString: string): Pool {
  // Neon closes idle connections (and suspends after a few idle minutes). A
  // dead pooled connection used to make `/get-session` fail, so the visitor
  // looked signed out. The resilient pool checks stale connections first.
  return createResilientPool(Pool, { connectionString, max: 3, idleTimeoutMillis: 10_000 }, "auth");
}
// Cloudflare Workers: Neon over HTTPS (no pooled sockets, see neon-http.server.ts).
const database = databaseUrl
  ? isWorkersRuntime()
    ? { dialect: neonHttpDialect(databaseUrl), type: "postgres" as const }
    : authPool(databaseUrl)
  : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const };

// The signing secret MUST be the same on every server instance, or each new
// Vercel instance rejects the cookie and signs the visitor out. Use
// BETTER_AUTH_SECRET; if it is missing on a real database, derive a stable one
// from DATABASE_URL (itself secret) instead of a random per-instance value.
function authSecret(): string {
  const explicit = env("BETTER_AUTH_SECRET");
  if (explicit) return explicit;
  if (databaseUrl) {
    console.error("[auth] BETTER_AUTH_SECRET is not set; using a secret derived from DATABASE_URL");
    return createHash("sha256").update(`better-auth-secret:${databaseUrl}`).digest("hex");
  }
  return previewAuthSecret();
}

/** Session token cookie name — also read by the live-preview popup completion page. */
export const SESSION_TOKEN_COOKIE = "__Host-grok-auth.session_token";

// Built separately so the `betterAuth({...})` call stays easy to edit without
// breaking brackets (models often trip on the conditional plugin spread).
const grokOAuthPlugin = authConfigured && grokBrokerConfigured
  ? genericOAuth({
      config: GROK_PROVIDERS.map(({ providerId, idp }) => ({
        providerId,
        clientId: grokClientId as string,
        clientSecret: grokClientSecret as string,
        // Prefer static endpoints over `discoveryUrl` so initiating (and
        // completing) OAuth does not wait on a broker discovery fetch.
        authorizationUrl: grokAuthorizationUrl,
        tokenUrl: grokTokenUrl,
        userInfoUrl: grokUserInfoUrl,
        scopes: ["openid", "profile", "email"],
        // `prompt: "login"` forces the broker to re-authenticate against the
        // upstream on every sign-in instead of silently reusing an existing
        // broker session. Combined with the broker sending Google
        // `prompt=select_account`, the user always gets the account chooser
        // and can pick (or switch) which account to sign in with.
        authorizationUrlParams: { idp, prompt: "login" },
      })),
    })
  : null;

export const auth = betterAuth({
  baseURL,
  // Deployed apps inject BETTER_AUTH_SECRET. Preview: process-stable secret on
  // globalThis so HMR doesn't invalidate PGLite-backed sessions (see above).
  secret: authSecret(),
  database,

  // CSRF / origin check for credentialed auth POSTs (email sign-up/sign-in, …).
  // See `trustedOrigins` construction above — must cover live preview hosts AND
  // local loopback variants, or clients get "Invalid origin".
  trustedOrigins,

  // Direct Google sign-in (own OAuth client) — only enabled when both env vars exist.
  ...(googleClientId && googleClientSecret
    ? {
        socialProviders: {
          google: { clientId: googleClientId, clientSecret: googleClientSecret },
        },
      }
    : {}),

  // Encrypt broker-issued OAuth tokens at rest, and treat the broker's upstreams
  // as trusted first-party identities. The broker owns identity and X emails are
  // synthetic/unverified, so WITHOUT this a login can fail with
  // `account_not_linked` (Better Auth refuses to attach an untrusted, unverified
  // identity to an existing user). Google and X carry DISTINCT emails, so this
  // never merges them into one user — they stay separate identities.
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [
        ...GROK_PROVIDERS.map((p) => p.providerId),
        "google",
        GATE_PROVIDER_ID,
      ],
      // Security review 2026-12-09: only link a Google sign-in into an account
      // whose email was confirmed. Otherwise someone could register a
      // customer's email with a password first and later share their account.
      requireLocalEmailVerified: true,
    },
  },

  // Cache the session in the short-lived signed `session_data` cookie so reads
  // (incl. the client's `/get-session`) skip the DB — this shrinks the "loading"
  // window and reduces auth flicker. See the `auth` skill for the full
  // flicker-prevention guidance (gate on `isPending`; SSR the session).
  // Stay signed in: a session lasts 60 days and is pushed forward (at most once
  // a day) whenever the visitor uses the site, so regular customers never have
  // to sign in again. Owner asked 2026-12-06 ("logged out too often").
  session: {
    expiresIn: 60 * 60 * 24 * 60,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 300 },
  },

  // Local email/password — toggled only via `./email-password` (not a plugin).
  // "Forgot password" emails go out only when SMTP_USER + SMTP_PASS are set
  // (see `./mailer.server`); the reset link is valid for 1 hour.
  ...(emailAndPasswordEnabled
    ? {
        emailAndPassword: {
          enabled: true,
          // Security review 2026-12-09: new email/password accounts must click
          // the link in a confirmation email before they can sign in. Only when
          // SMTP is set (Vercel); local dev / e2e without SMTP stays open.
          requireEmailVerification: mailConfigured(),
          resetPasswordTokenExpiresIn: 60 * 60,
          // A new password signs out every other device (security review 2026-12-09).
          revokeSessionsOnPasswordReset: true,
          sendResetPassword: async ({ user, url }: { user: { email: string; name?: string | null }; url: string }) => {
            await sendPasswordResetEmail(user.email, user.name ?? null, url);
          },
        },
      }
    : {}),

  // Confirmation email for email/password accounts (see `requireEmailVerification`).
  // Sent on sign-up, and again when an unconfirmed account tries to sign in, so
  // customers who registered before this change can confirm on their next visit.
  ...(emailAndPasswordEnabled && mailConfigured()
    ? {
        emailVerification: {
          sendOnSignUp: true,
          sendOnSignIn: true,
          autoSignInAfterVerification: true,
          expiresIn: 60 * 60 * 24,
          sendVerificationEmail: async ({ user, url }: { user: { email: string; name?: string | null }; url: string }) => {
            await sendVerificationEmail(user.email, user.name ?? null, url);
          },
        },
      }
    : {}),

  // Bot / abuse protection without CAPTCHA (owner 2026-12-07). Counted per
  // visitor IP in the database ("rateLimit", migration 0016) so the limits hold
  // across every Vercel instance. Better Auth turns this on in production only.
  // Limits stay loose enough for customers who share a mobile network IP.
  rateLimit: {
    storage: "database",
    window: 60,
    max: 120,
    customRules: {
      // Read on every page: cheap and not a target, skip the DB write.
      "/get-session": false,
      "/sign-in/email": { window: 300, max: 15 },
      "/sign-in/social": { window: 60, max: 10 },
      "/sign-up/email": { window: 900, max: 5 },
      // Guest checkout (plan item 3, 2026-12-21): each guest is a new user row. Loose enough
      // for many phones behind one Thai mobile-network IP; orders, slips and new QRs also
      // have per-IP limits (rate-limit.ts allowActionIp), so extra guests don't add up.
      "/sign-in/anonymous": { window: 3600, max: 60 },
      // Each one sends a Gmail email (Gmail allows ~500 a day).
      "/request-password-reset": { window: 900, max: 3 },
      "/send-verification-email": { window: 900, max: 3 },
      "/reset-password": { window: 600, max: 10 },
      // Google step-up routes (google-2fa.server.ts): each one writes 2FA / password rows.
      "/two-factor/enable-google": { window: 900, max: 5 },
      "/password/set-google": { window: 900, max: 5 },
      "/google-step-up/start": { window: 900, max: 5 },
    },
  },

  // `__Host-` prefixed cookies: the browser REFUSES any same-named cookie that
  // carries a `Domain` attribute, so a sibling `*.grok.me` app cannot "toss" a
  // `Domain=.grok.me` session cookie onto this app. `__Host-` requires Secure +
  // Path=/ + no Domain; Better Auth otherwise uses `__Secure-` (which permits
  // Domain), so we drop its auto prefix (`useSecureCookies: false`) and set
  // Secure + the names ourselves. (Browsers allow Secure cookies on
  // `http://localhost`, so local dev still works.)
  advanced: {
    useSecureCookies: false,
    // The host's own real-IP header (Cloudflare: cf-connecting-ip; Vercel:
    // x-vercel-forwarded-for), which it overwrites, so rate limits count per
    // visitor and a visitor can't dodge them with a made-up header.
    ipAddress: { ipAddressHeaders: visitorIpHeaders() },
    defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
    cookies: {
      session_token: { name: SESSION_TOKEN_COOKIE },
      session_data: { name: "__Host-grok-auth.session_data" },
      account_data: { name: "__Host-grok-auth.account_data" },
      dont_remember: { name: "__Host-grok-auth.dont_remember" },
    },
  },

  // Pick the shop's name for the authenticator app entry ("RTS SPACE TOPUP").
  appName: "RTS SPACE TOPUP",

  plugins: [
    gateIdentitySessions(),

    // Two-step sign-in (owner 2026-12-08): an authenticator app code after the
    // email + password. Turned on per account in /profile (needs the password).
    // Google sign-ins are protected by Google's own 2-step check.
    twoFactor({ issuer: "RTS SPACE TOPUP" }),
    // ...or after a fresh Google sign-in instead of the password (owner 2026-12-21).
    googleTwoFactor(),

    // Guest checkout (plan item 3, 2026-12-21, like Codashop): the pay step makes a
    // guest session ("user".isAnonymous, migration 0038) so a customer can pay without
    // signing up. Orders stay scoped by user id exactly as for accounts. Guests may only
    // buy and follow their orders (memberMiddleware refuses chat, profile, R coin), live
    // GUEST_TTL_HOURS (verify.server.ts), and are NEVER deleted ("user" deletes cascade to
    // orders). Their orders are NOT moved into an account on a later sign-in: the security
    // review found that a crafted email-confirmation link, or the next person on a shared
    // device, could take them that way.
    anonymous({
      disableDeleteAnonymousUser: true,
      generateName: () => "ลูกค้าทั่วไป (ไม่สมัคร)",
      // A reserved domain that can never receive mail (RFC 2606); mailer.server.ts and
      // sendReceipt also skip it.
      generateRandomEmail: () => `guest-${randomBytes(9).toString("hex")}@${GUEST_EMAIL_DOMAIN}`,
    }),

    // One genericOAuth provider per upstream (when auth is on), all federating
    // to the broker with the SAME client and differing only by the `idp` hint.
    ...(grokOAuthPlugin ? [grokOAuthPlugin] : []),

    // Accept `Authorization: Bearer <session-token>` as an alternative to the
    // cookie. Needed for the LIVE PREVIEW: the app runs in an embedded iframe
    // where cookies are partitioned, so after popup sign-in it authenticates with
    // a bearer token instead (see `client.ts` / the `auth` skill). The hook only
    // fires when an Authorization header is present, so the cookie path
    // (deployed apps) is unaffected.
    bearer(),

    // Bridges Better Auth's Set-Cookie into TanStack Start responses. MUST be
    // last so it runs after every other plugin's hooks.
    tanstackStartCookies(),
  ],
});

export function readSessionToken(): string | null {
  return getCookie(SESSION_TOKEN_COOKIE) ?? null;
}

// Re-exported for convenience; the array lives in the dependency-free
// `providers.ts` so the client can import it too.
export { GROK_PROVIDERS } from "./providers";
