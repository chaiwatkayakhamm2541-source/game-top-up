/** Profile pictures (owner 2026-12-08): resized in the browser, kept as a small data URL. */
export const AVATAR_MAX_CHARS = 200_000;

/** True for a small inline PNG / JPEG / WebP picture made by `resizeAvatar`. */
export function isAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= AVATAR_MAX_CHARS &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  );
}

/** Member number shown on the profile, e.g. 100001 → "SPACE-100001". */
export function formatUid(uid: number | string | null | undefined) {
  return uid == null || uid === "" ? "" : `SPACE-${uid}`;
}
