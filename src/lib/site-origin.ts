/** Public address of the shop, for the link-share image (og:image needs a full URL). */
export function siteOrigin(): string {
  const raw = process.env.BETTER_AUTH_URL?.trim() || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || "";
  if (!raw) return "";
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return "";
  }
}

