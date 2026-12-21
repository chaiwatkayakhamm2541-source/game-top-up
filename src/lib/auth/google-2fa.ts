/** Pure rules for turning on 2FA with a fresh Google sign-in (see google-2fa.server.ts). */

export const FRESH_MINUTES = 10;

/** Pure rule, tested: was this session made by a Google sign-in just now? */
export function freshGoogleProof(
  now: number,
  sessionCreatedAt: Date | string | null | undefined,
  googleUpdatedAt: Date | string | null | undefined,
) {
  if (!sessionCreatedAt || !googleUpdatedAt) return false;
  const made = new Date(sessionCreatedAt).getTime();
  const google = new Date(googleUpdatedAt).getTime();
  if (!Number.isFinite(made) || !Number.isFinite(google)) return false;
  const limit = FRESH_MINUTES * 60_000;
  // The Google row is written during the same callback that makes the session (a few seconds).
  return now - made <= limit && now - google <= limit && Math.abs(made - google) <= 2 * 60_000;
}
