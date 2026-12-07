/**
 * "Add to home screen" (owner 2026-12-07). Pure helpers, no browser globals, so
 * they can be tested with `node --test`.
 *
 * - The manifest is served by `/api/manifest` with the shop name from the DB.
 * - Icons: `public/brand/app-v1-*.png` (owner's mascot face, full square) and
 *   `app-maskable-v1-512.png` (face in the Android safe circle). To change one,
 *   add a `-v2` file; `/brand/**` is cached for a week.
 * - `public/sw.js` only shows `public/offline.html` when a page cannot load. It
 *   never caches API, payment or order responses.
 */

export const PWA_THEME = "#05070c";
export const PWA_BACKGROUND = "#05070c";

export type WebManifest = {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  dir: "ltr";
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "portrait";
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose: "any" | "maskable" }[];
};

/** Home-screen labels are cut at about 12 characters, so keep the short name short. */
export function shortAppName(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length <= 12) return clean;
  const words = clean.split(" ");
  let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > 12) break;
    out = next;
  }
  return out || clean.slice(0, 12);
}

export function buildManifest(name: string, description: string): WebManifest {
  const full = name.trim() || "RTS SPACE TOPUP";
  return {
    id: "/",
    name: full,
    short_name: shortAppName(full),
    description: description.replaceAll("*", "").trim(),
    lang: "th",
    dir: "ltr",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: PWA_BACKGROUND,
    theme_color: PWA_THEME,
    icons: [
      { src: "/brand/app-v1-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-v1-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/app-maskable-v1-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

export type InstallPlatform = "ios" | "android" | "desktop";

/** iPhone/iPad have no install prompt: the customer uses Share → Add to Home Screen. */
export function installPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  // iPadOS 13+ says "Macintosh"; only touch tells it apart from a Mac.
  if (ua.includes("macintosh") && maxTouchPoints > 1) return "ios";
  if (ua.includes("android")) return "android";
  return "desktop";
}

/**
 * The service worker only looks at page loads (navigations) and never stores a
 * response; it only swaps in the offline page when the network fails. Sign-in
 * callbacks and server calls are left alone entirely. Kept here so the rule is
 * tested; `public/sw.js` has the same list.
 */
export const SW_NEVER_TOUCH = ["/api/", "/_serverFn/", "/auth/"];

export function swShouldHandle(method: string, mode: string, pathname: string): boolean {
  if (method !== "GET" || mode !== "navigate") return false;
  return !SW_NEVER_TOUCH.some((p) => pathname.startsWith(p));
}
