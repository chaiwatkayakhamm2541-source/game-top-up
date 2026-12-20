import { useEffect } from "react";
import { authClient, authEnabled } from "./client";
import { guestExpired } from "./guest";

/**
 * A failed `/get-session` (network blip, cold database) is NOT "signed out":
 * the session cookie is still there. Ask again a few times before showing the
 * "เข้าสู่ระบบ" button, so customers aren't told to sign in again for nothing
 * (owner 2026-12-07). Shared by every component, so only one retry runs.
 */
const SESSION_RETRY_DELAYS_MS = [500, 1500, 4000];
let sessionRetries = 0;
let sessionRetryTimer: ReturnType<typeof setTimeout> | undefined;
function retrySessionSoon(refetch: () => unknown): void {
  if (sessionRetryTimer || sessionRetries >= SESSION_RETRY_DELAYS_MS.length) return;
  const delay = SESSION_RETRY_DELAYS_MS[sessionRetries++];
  sessionRetryTimer = setTimeout(() => {
    sessionRetryTimer = undefined;
    void refetch();
  }, delay);
}


/** Normalized user shape used across the app, auth on or off. */
export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

/**
 * Stable fallback user, used ONLY when auth is disabled
 * (`VITE_AUTH_ENABLED=false`, the shipped default). With auth on, the sandbox
 * live preview does real sign-in via the baked preview client. Its id is
 * `"dev-user"` — the SAME id `verify.server.ts` returns server-side — so per-user
 * rows written in that mode belong to one consistent owner.
 */
export const DEV_USER: AppUser = {
  id: "dev-user",
  displayName: "Dev User",
  primaryEmail: "dev@example.com",
  profileImageUrl: null,
  isDevFallback: true,
};

/** `useCurrentUserState()` result: the user plus the session-loading flag. */
export type CurrentUserState = {
  /** The user — `null` BOTH while the session loads and when signed out. */
  user: AppUser | null;
  /** True while the session is still resolving — don't treat `user: null` as signed out yet. */
  isPending: boolean;
  /** A guest-checkout session (no account): may buy and follow its orders; `user` stays null. */
  guest: boolean;
};

/**
 * Current user + loading state. Same behavior in live preview and when deployed:
 *   - Auth enabled -> the real signed-in user; `user` is `null` while
 *                            the session resolves (`isPending: true`) and when
 *                            signed out (`isPending: false`). Session comes from
 *                            Better Auth `useSession()` → `/api/auth/get-session`
 *                            (cookie when deployed; bearer in live preview).
 *   - Auth disabled (`VITE_AUTH_ENABLED=false`) -> `DEV_USER`, never pending.
 *
 * Protect a route by waiting out `isPending` before acting on `user` —
 * redirecting on `user: null` alone bounces signed-in visitors to sign-in on
 * every hard reload:
 *
 *   import { RedirectToSignIn } from "@/lib/auth/gates";
 *   const { user, isPending } = useCurrentUserState();
 *   if (isPending) return null;              // still resolving — don't redirect yet
 *   if (!user) return <RedirectToSignIn />;  // definitely signed out
 *
 * `authEnabled` is a module-level constant fixed at load, so the guarded hook
 * call keeps a stable hook order across every render of a given component.
 */
export function useCurrentUserState(): CurrentUserState {
  if (!authEnabled) return { user: DEV_USER, isPending: false, guest: false };
  // eslint-disable-next-line react-hooks/rules-of-hooks -- authEnabled is constant for the app's lifetime
  const { data, isPending, error, refetch } = authClient.useSession();
  const failed = Boolean(error) && !data;
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  useEffect(() => {
    if (failed) retrySessionSoon(refetch);
    else if (data) sessionRetries = 0;
  }, [failed, data, refetch]);
  const retrying = failed && (sessionRetryTimer !== undefined || sessionRetries < SESSION_RETRY_DELAYS_MS.length);
  const sessionUser = data?.user;
  // Guest checkout: a guest session is NOT a signed-in customer for the UI (header,
  // profile, R coin, chat keep showing "เข้าสู่ระบบ"), but it may buy and see its orders.
  const anonymous = Boolean((sessionUser as { isAnonymous?: boolean } | undefined)?.isAnonymous);
  // A guest older than GUEST_TTL_HOURS is signed out on the server too (verify.server.ts).
  const guest = anonymous && !guestExpired(sessionUser?.createdAt);
  const user = anonymous ? undefined : sessionUser;
  return {
    guest,
    user: user
      ? {
          id: user.id,
          displayName: user.name ?? null,
          primaryEmail: user.email ?? null,
          profileImageUrl: user.image ?? null,
          isDevFallback: false,
        }
      : null,
    isPending: isPending || retrying,
  };
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}
