/** Pure rules for "confirm with Google" (see google-2fa.server.ts). */

export const FRESH_MINUTES = 10;

/** What a step-up is for. */
export type StepUpPurpose = "2fa" | "password";
export const STEP_UP_PURPOSES: readonly StepUpPurpose[] = ["2fa", "password"];

/**
 * Pure rule, tested: the step-up row this session made was proven by ITS OWN Google round
 * (`provenAt`, set by the OAuth callback for that row's state), and is still within the window.
 */
export function googleStepUpProven(
  now: number,
  createdAt: Date | string | null | undefined,
  provenAt: Date | string | null | undefined,
) {
  if (!createdAt || !provenAt) return false;
  const made = new Date(createdAt).getTime();
  const proven = new Date(provenAt).getTime();
  if (!Number.isFinite(made) || !Number.isFinite(proven)) return false;
  return now - made <= FRESH_MINUTES * 60_000 && proven >= made && proven <= now + 60_000;
}

/** The OAuth `state` inside the Google sign-in URL that Better Auth made ("" when none). */
export function oauthStateOf(url: unknown) {
  if (typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "accounts.google.com") return "";
    return parsed.searchParams.get("state") ?? "";
  } catch {
    return "";
  }
}

/**
 * Did the OAuth callback succeed? It redirects to the callback URL on success and to the error
 * URL (ours carries `google=failed`, Better Auth adds `error=`) otherwise.
 */
export function callbackSucceeded(location: string | null | undefined) {
  if (!location) return false;
  try {
    const url = new URL(location, "https://shop.invalid");
    if (url.searchParams.has("error") || url.searchParams.get("google") === "failed") return false;
    return url.pathname === "/profile";
  } catch {
    return false;
  }
}

/** Drop a "#fragment": Better Auth refuses callback URLs that carry one (the owner was left
 * signed out on 2026-12-21: sign-out ran, then the Google request was refused). */
export function withoutHash(url: string) {
  const at = url.indexOf("#");
  return at < 0 ? url : url.slice(0, at) || "/";
}
