import type { Package } from "./types";

/** "1,296 โทเคน" -> { amount: "1,296", unit: "โทเคน" }; labels without a leading number keep it all in amount. */
export function splitLabel(label: string): { amount: string; unit: string } {
  const match = /^([\d,.]+)\s*(.*)$/.exec(label.trim());
  if (!match) return { amount: label, unit: "" };
  return { amount: match[1], unit: match[2] };
}

/** Baht saved and percent cheaper than the official price, or null when there is no official price. */
export function saving(pack: Pick<Package, "price" | "fullPrice">): { baht: number; pct: number } | null {
  if (!pack.fullPrice || pack.fullPrice <= pack.price) return null;
  const baht = pack.fullPrice - pack.price;
  return { baht, pct: Math.round((baht / pack.fullPrice) * 1000) / 10 };
}

/** Lowest and highest percent saving across packages, or null when none has an official price. */
export function savingRange(packs: Pick<Package, "price" | "fullPrice">[]): { min: number; max: number } | null {
  const pcts = packs.map(saving).filter((s): s is { baht: number; pct: number } => s != null).map((s) => s.pct);
  if (!pcts.length) return null;
  return { min: Math.min(...pcts), max: Math.max(...pcts) };
}

export type Tier = "starter" | "popular" | "value";

/**
 * Groups packages by price into three tiers for the filter chips: the cheapest
 * third, the middle third, and the rest (the bigger packs).
 */
export function tierOf(packs: Pick<Package, "id" | "price">[]): Map<string, Tier> {
  const sorted = [...packs].sort((a, b) => a.price - b.price);
  const size = Math.max(1, Math.floor(sorted.length / 3));
  const tiers = new Map<string, Tier>();
  sorted.forEach((pack, i) => tiers.set(pack.id, i < size ? "starter" : i < size * 2 ? "popular" : "value"));
  return tiers;
}

/** Packs grouped by their category heading, in first-seen order (packs without one come as one unnamed group). */
export function groupPacks<T extends Pick<Package, "category">>(packs: T[]): { category: string; packs: T[] }[] {
  const groups: { category: string; packs: T[] }[] = [];
  for (const pack of packs) {
    const found = groups.find((g) => g.category === pack.category);
    if (found) found.packs.push(pack);
    else groups.push({ category: pack.category, packs: [pack] });
  }
  return groups;
}

/**
 * Pack card picture typed in /admin: a site path ("/packs/x.svg") or an https URL, else "".
 * Rejects "//host" and anything with quotes/spaces so it can't break out of the img src.
 */
export function packImage(value: unknown): string {
  const text = typeof value === "string" ? value.trim().slice(0, 200) : "";
  if (/[\s"'<>\\]/.test(text)) return "";
  if (/^\/(?!\/)/.test(text) || /^https:\/\/[^/]/.test(text)) return text;
  return "";
}
