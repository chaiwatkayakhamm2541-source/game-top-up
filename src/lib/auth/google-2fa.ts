/** Pure rules for "confirm with Google" (see google-2fa.server.ts). */

export const FRESH_MINUTES = 10;

/** What a step-up is for. */
export type StepUpPurpose = "2fa" | "password";
export const STEP_UP_PURPOSES: readonly StepUpPurpose[] = ["2fa", "password"];

/**
 * Pure rule, tested: did Google confirm this person AFTER this session asked for it?
 * `startedAt` = when this signed-in session pressed "confirm with Google" (a row only it
 * can make); `googleUpdatedAt` = the account's Google row, rewritten by Better Auth every
 * time a Google OAuth for this account completes (link or sign-in). Both within the window,
 * and Google after the start.
 */
export function googleStepUpProven(
  now: number,
  startedAt: Date | string | null | undefined,
  googleUpdatedAt: Date | string | null | undefined,
) {
  if (!startedAt || !googleUpdatedAt) return false;
  const start = new Date(startedAt).getTime();
  const google = new Date(googleUpdatedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(google)) return false;
  const limit = FRESH_MINUTES * 60_000;
  return now - start <= limit && google >= start && google <= now + 60_000;
}

/** Drop a "#fragment": Better Auth refuses callback URLs that carry one (the owner was left
 * signed out on 2026-12-21: sign-out ran, then the Google request was refused). */
export function withoutHash(url: string) {
  const at = url.indexOf("#");
  return at < 0 ? url : url.slice(0, at) || "/";
}
