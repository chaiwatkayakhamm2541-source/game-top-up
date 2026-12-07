/**
 * Sold counts and automatic badges on the game page (owner 2026-12-07).
 *
 * Every pack shows how many have been sold (completed orders only, cart lines
 * included). Inside each game the best seller gets "ขายดี" and the runner-up
 * gets "แนะนำ", once they have sold at least `minSold` packs. Until then the
 * tag the admin typed in /admin → เกมและราคา is shown instead.
 */

export type AutoBadge = "best" | "pick";

export const AUTO_BADGE_TEXT: Record<AutoBadge, { th: string; en: string }> = {
  best: { th: "ขายดี", en: "Best seller" },
  pick: { th: "แนะนำ", en: "Recommended" },
};

/** Admin tags that mean the same as an automatic badge: hidden once sales decide. */
const AUTO_WORDS = new Set(["ขายดี", "แนะนำ", "best seller", "recommended", "hot"]);

export type BadgeSettings = {
  /** Show "ขายแล้ว N" under each pack. */
  showSold: boolean;
  /** Give "ขายดี" / "แนะนำ" from sales. */
  autoBadges: boolean;
  /** Packs a pack must sell before it can get an automatic badge. */
  badgeMinSold: number;
  /** Hide the sold count until a pack has sold at least this many. */
  soldShowMin: number;
};

export const DEFAULT_BADGE_SETTINGS: BadgeSettings = {
  showSold: true,
  autoBadges: true,
  badgeMinSold: 3,
  soldShowMin: 1,
};

export function readBadgeSettings(rows: Map<string, string>): BadgeSettings {
  const flag = (key: keyof BadgeSettings, fallback: boolean) => {
    const value = rows.get(key);
    return value == null ? fallback : value === "true";
  };
  const count = (key: keyof BadgeSettings, fallback: number) => {
    const value = Number(rows.get(key));
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
  };
  return {
    showSold: flag("showSold", DEFAULT_BADGE_SETTINGS.showSold),
    autoBadges: flag("autoBadges", DEFAULT_BADGE_SETTINGS.autoBadges),
    badgeMinSold: Math.max(1, count("badgeMinSold", DEFAULT_BADGE_SETTINGS.badgeMinSold)),
    soldShowMin: Math.max(1, count("soldShowMin", DEFAULT_BADGE_SETTINGS.soldShowMin)),
  };
}

type Rankable = { id: string; sold: number; price: number; sort: number };

/**
 * Badges for one game's packs: most sold = "best", second = "pick".
 * Ties go to the pack with more baht sold (sold x price), then to the one listed first.
 */
export function autoBadges(packs: Rankable[], minSold: number): Map<string, AutoBadge> {
  const ranked = packs
    .filter((p) => p.sold >= Math.max(1, minSold))
    .sort((a, b) => b.sold - a.sold || b.sold * b.price - a.sold * a.price || a.sort - b.sort);
  const badges = new Map<string, AutoBadge>();
  if (ranked[0]) badges.set(ranked[0].id, "best");
  if (ranked[1]) badges.set(ranked[1].id, "pick");
  return badges;
}

/**
 * The tag a pack card shows. An automatic badge wins. Once a game has any automatic
 * badge, admin tags that say the same thing ("ขายดี", "แนะนำ") are dropped so a pack
 * that no longer sells best stops claiming it; other admin tags ("คุ้มค่า") stay.
 */
export function cardTag(adminTag: string, badge: AutoBadge | undefined, gameHasBadges: boolean): string {
  if (badge) return AUTO_BADGE_TEXT[badge].th;
  const tag = adminTag.trim();
  if (gameHasBadges && AUTO_WORDS.has(tag.toLowerCase())) return "";
  return tag;
}

/** "1,234" for the card; big numbers shortened like "12.3k". */
export function soldText(sold: number): string {
  if (sold >= 10000) return `${(Math.floor(sold / 100) / 10).toLocaleString("en-US")}k`;
  return sold.toLocaleString("en-US");
}
