/**
 * Link-share card (Open Graph + Twitter) for Discord, Facebook, LINE, X.
 * Pure: used by the root route (shop card) and the game page (game card).
 * Apps only fetch absolute https URLs, so every path is joined to the site origin.
 */
export const SHOP_SHARE_IMAGE = "/brand/og-v2.jpg";

export type ShareCard = {
  origin: string;
  siteName: string;
  title: string;
  description: string;
  /** Site path ("/og/…jpg") or full URL; empty = the shop's card. */
  image?: string;
  /** Page path ("/game/rov"). */
  path?: string;
};

export function absoluteUrl(origin: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = origin.replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function shareMeta(card: ShareCard): Array<{ property?: string; name?: string; content: string }> {
  const image = absoluteUrl(card.origin, card.image || SHOP_SHARE_IMAGE);
  const description = card.description.replaceAll("*", "").replace(/\s+/g, " ").trim();
  const meta: Array<{ property?: string; name?: string; content: string }> = [
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "th_TH" },
    { property: "og:site_name", content: card.siteName },
    { property: "og:title", content: card.title },
    { property: "og:description", content: description },
    { property: "og:image", content: image },
    { property: "og:image:secure_url", content: image },
    { property: "og:image:type", content: "image/jpeg" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: card.title },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: card.title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image },
  ];
  if (card.origin && card.path !== undefined) {
    meta.push({ property: "og:url", content: absoluteUrl(card.origin, card.path || "/") });
  }
  return meta;
}
