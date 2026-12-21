import { getSql } from "@/lib/db";
import { gameFields, normalizeFields, topupTypeOf } from "./game-fields";
import { hoursState } from "./shop-hours";
import { autoBadges, type BadgeSettings, cardTag, readBadgeSettings } from "./pack-sales";
import {
  type CostSettings,
  DEFAULT_SETTINGS,
  type Game,
  type Package,
  type PaymentSettings,
  type AlertSettings,
  type ShopData,
  type ShopSettings,
} from "./types";

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof ShopSettings)[];

async function readSettingRows() {
  const sql = await getSql();
  const rows = await sql<{ key: string; value: string }>`select key, value from shop_settings`;
  return new Map(rows.map((row) => [row.key, row.value]));
}

export async function getShopSettings(): Promise<ShopSettings> {
  const rows = await readSettingRows();
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of SETTING_KEYS) {
    const value = rows.get(key);
    if (value != null) settings[key] = value;
  }
  return settings;
}

/**
 * Why a customer can't start a payment now, or null when they can.
 * Maintenance blocks everyone except admins; open hours apply to everyone.
 */
export async function paymentBlock(userId: string, graceMinutes = 0): Promise<"maintenance" | "closed" | null> {
  const settings = await getShopSettings();
  if (settings.maintenance === "on") {
    const { isAdminUser } = await import("./orders.server");
    if (!(await isAdminUser(userId))) return "maintenance";
  }
  const now = Date.now();
  const open = hoursState(settings, now).open || (graceMinutes > 0 && hoursState(settings, now - graceMinutes * 60000).open);
  return open ? null : "closed";
}

/** Web setting wins; the .env value is only a fallback. */
export async function getPaymentSettings(): Promise<PaymentSettings> {
  const rows = await readSettingRows();
  return {
    promptPayId: rows.get("promptPayId") ?? process.env.PROMPTPAY_ID?.trim() ?? "",
    promptPayName: rows.get("promptPayName") ?? process.env.PROMPTPAY_NAME?.trim() ?? "",
  };
}

export async function getCostSettings(): Promise<CostSettings> {
  const rows = await readSettingRows();
  return {
    usdRate: Number(rows.get("usdRate") ?? 0) || 0,
    feePerPack: Number(rows.get("feePerPack") ?? 0) || 0,
  };
}

export async function getBadgeSettings(): Promise<BadgeSettings> {
  return readBadgeSettings(await readSettingRows());
}

/**
 * Packs sold per package id: completed orders only (like the sales summary), every
 * channel, one-pack orders by quantity and cart orders by each line's qty.
 */
export async function getPackSales(): Promise<Map<string, number>> {
  const sql = await getSql();
  const rows = await sql<{ id: string; sold: number }>`
    select id, sum(sold)::int as sold from (
      select package_id as id, quantity as sold
      from orders where status = 'done' and items is null and is_test = false
      union all
      select line->>'packageId', coalesce((line->>'qty')::int, 1)
      from orders, jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) as line
      where status = 'done' and items is not null and is_test = false
    ) s
    where id is not null
    group by id
  `;
  return new Map(rows.map((row) => [row.id, Number(row.sold) || 0]));
}

export async function saveSettings(values: Partial<ShopSettings & PaymentSettings & CostSettings & BadgeSettings & AlertSettings>) {
  invalidateShopData();
  const sql = await getSql();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    await sql`
      insert into shop_settings (key, value, updated_at) values (${key}, ${String(value)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
  }
}

type GameRow = {
  id: string;
  name: string;
  badge: string;
  color: string;
  player_id_label_th: string;
  player_id_label_en: string;
  needs_server: boolean;
  fields: unknown;
  image: string | null;
  topup_url: string | null;
  guide_image: string | null;
  share_image: string | null;
  category: string | null;
  topup_type: string | null;
  active: boolean;
  paused: boolean | null;
  sort: number;
};
type PackageRow = {
  id: string;
  game_id: string;
  label: string;
  price: number;
  full_price: number | null;
  tag: string | null;
  image: string | null;
  category: string | null;
  usd_value: string | null;
  cost: string | null;
  supplier_code: string | null;
  active: boolean;
  sort: number;
};

export async function getCatalog(includeHidden: boolean): Promise<Game[]> {
  const sql = await getSql();
  const games = await sql<GameRow>`select * from games order by sort, created_at`;
  const packs = await sql<PackageRow>`select * from packages order by sort, price, created_at`;
  const [sales, badgeSettings] = await Promise.all([getPackSales(), getBadgeSettings()]);
  const byGame = new Map<string, Package[]>();
  for (const row of packs) {
    if (!includeHidden && !row.active) continue;
    const list = byGame.get(row.game_id) ?? [];
    list.push({
      id: row.id,
      gameId: row.game_id,
      label: row.label,
      price: Number(row.price),
      fullPrice: row.full_price == null ? null : Number(row.full_price),
      tag: row.tag ?? "",
      image: row.image ?? "",
      sold: sales.get(row.id) ?? 0,
      category: row.category ?? "",
      active: row.active,
      sort: Number(row.sort),
      // Costs are business data: only the admin catalog carries them.
      usdValue: includeHidden && row.usd_value != null ? Number(row.usd_value) : null,
      cost: includeHidden && row.cost != null ? Number(row.cost) : null,
      ...(includeHidden ? { supplierCode: row.supplier_code ?? "" } : {}),
    });
    byGame.set(row.game_id, list);
  }
  if (!includeHidden) {
    // Public cards: automatic "ขายดี" / "แนะนำ" from sales, sold count only when the owner shows it.
    for (const list of byGame.values()) {
      const badges = badgeSettings.autoBadges
        ? autoBadges(
            list.map((p) => ({ id: p.id, sold: p.sold ?? 0, price: p.price, sort: p.sort })),
            badgeSettings.badgeMinSold,
          )
        : new Map();
      for (const p of list) {
        p.tag = cardTag(p.tag, badges.get(p.id), badges.size > 0);
        if (!badgeSettings.showSold || (p.sold ?? 0) < badgeSettings.soldShowMin) p.sold = null;
      }
    }
  }
  return games
    .filter((row) => includeHidden || row.active)
    .map((row) => ({
      id: row.id,
      name: row.name,
      badge: row.badge,
      color: row.color,
      playerIdLabelTh: row.player_id_label_th,
      playerIdLabelEn: row.player_id_label_en,
      needsServer: row.needs_server,
      fields: normalizeFields(row.fields),
      image: row.image ?? "",
      topupUrl: row.topup_url ?? "",
      guideImage: row.guide_image ?? "",
      shareImage: row.share_image ?? "",
      category: row.category ?? "",
      topupType: topupTypeOf(row.topup_type),
      active: row.active,
      paused: row.paused === true,
      sort: Number(row.sort),
      packages: byGame.get(row.id) ?? [],
    }));
}

// Every page load needs the shop settings + catalog. A Worker isolate serves many visitors, so
// keeping the answer for a few seconds saves two database round trips and their JSON work on
// most page loads (Cloudflare free plan: 10 ms CPU per request). Prices and "paused" are
// checked again on the server when an order is made, so a few seconds of staleness only
// affects what is shown. Admin writes to settings / games / packs clear it (invalidateShopData).
const SHOP_DATA_TTL_MS = 15_000;
// Only a finished answer is shared between visitors: on Workers, one request may not
// await another request's unfinished database fetch (security review 2026-12-21).
let shopDataCache: { at: number; data: ShopData } | null = null;

export function invalidateShopData() {
  shopDataCache = null;
}

export async function getShopData(): Promise<ShopData> {
  if (shopDataCache && Date.now() - shopDataCache.at < SHOP_DATA_TTL_MS) return shopDataCache.data;
  const [settings, games] = await Promise.all([getShopSettings(), getCatalog(false)]);
  const data = { settings, games };
  shopDataCache = { at: Date.now(), data };
  return data;
}

/** A game + package for an order. Web orders need both visible; admins may use hidden ones. */
export async function findActivePackage(gameId: string, packageId: string, allowHidden = false) {
  const sql = await getSql();
  const rows = await sql<
    GameRow & { pack_id: string; label: string; price: number; usd_value: string | null; cost: string | null; pack_active: boolean }
  >`
    select g.*, p.id as pack_id, p.label, p.price, p.usd_value, p.cost, p.active as pack_active
    from packages p join games g on g.id = p.game_id
    where g.id = ${gameId} and p.id = ${packageId}
  `;
  const row = rows[0];
  if (!row || (!allowHidden && !(row.active && row.pack_active))) return null;
  return {
    game: {
      id: row.id,
      name: row.name,
      paused: row.paused === true,
      needsServer: row.needs_server,
      linkFlow: Boolean(row.topup_url),
      fields: gameFields({
        fields: normalizeFields(row.fields),
        playerIdLabelTh: row.player_id_label_th,
        needsServer: row.needs_server,
      }),
    },
    pack: {
      id: row.pack_id,
      label: row.label,
      price: Number(row.price),
      usdValue: row.usd_value == null ? null : Number(row.usd_value),
      cost: row.cost == null ? null : Number(row.cost),
    },
  };
}

function slug(text: string) {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return `${base || "item"}-${Math.random().toString(36).slice(2, 7)}`;
}

export type GameInput = Omit<Game, "id" | "packages"> & { id?: string };
export type PackageInput = Omit<Package, "id" | "sold"> & { id?: string };

export async function upsertGame(input: GameInput) {
  invalidateShopData();
  const sql = await getSql();
  const id = input.id || slug(input.name);
  await sql`
    insert into games (id, name, badge, color, player_id_label_th, player_id_label_en, needs_server,
                       image, topup_url, guide_image, share_image, category, topup_type, active, paused, sort, fields)
    values (${id}, ${input.name}, ${input.badge}, ${input.color}, ${input.playerIdLabelTh},
            ${input.playerIdLabelEn}, ${input.needsServer}, ${input.image}, ${input.topupUrl},
            ${input.guideImage}, ${input.shareImage}, ${input.category}, ${input.topupType}, ${input.active}, ${input.paused}, ${input.sort}, ${JSON.stringify(input.fields)}::jsonb)
    on conflict (id) do update set
      name = excluded.name, badge = excluded.badge, color = excluded.color,
      player_id_label_th = excluded.player_id_label_th, player_id_label_en = excluded.player_id_label_en,
      needs_server = excluded.needs_server, image = excluded.image, topup_url = excluded.topup_url,
      guide_image = excluded.guide_image, share_image = excluded.share_image, category = excluded.category, topup_type = excluded.topup_type,
      active = excluded.active, paused = excluded.paused, sort = excluded.sort, fields = excluded.fields
  `;
  return id;
}

/** /admin → เกมและราคา quick switch: open or close one game for buying. */
export async function setGamePaused(id: string, paused: boolean) {
  invalidateShopData();
  const sql = await getSql();
  const rows = await sql<{ id: string }>`update games set paused = ${paused} where id = ${id} returning id`;
  return rows.length > 0;
}

/** True when any of these games is closed for maintenance (cart orders list several). */
export async function anyGamePaused(gameIds: string[]) {
  const ids = [...new Set(gameIds.filter(Boolean))];
  if (!ids.length) return false;
  const sql = await getSql();
  const rows = await sql<{ id: string }>`select id from games where paused and id = any(${ids})`;
  return rows.length > 0;
}

export async function deleteGame(id: string) {
  invalidateShopData();
  const sql = await getSql();
  await sql`delete from games where id = ${id}`;
}

export async function upsertPackage(input: PackageInput) {
  invalidateShopData();
  const sql = await getSql();
  const id = input.id || slug(input.label);
  await sql`
    insert into packages (id, game_id, label, price, full_price, tag, image, category, usd_value, cost, supplier_code, active, sort)
    values (${id}, ${input.gameId}, ${input.label}, ${input.price}, ${input.fullPrice}, ${input.tag}, ${input.image}, ${input.category},
            ${input.usdValue}, ${input.cost}, ${input.supplierCode || null}, ${input.active}, ${input.sort})
    on conflict (id) do update set
      label = excluded.label, price = excluded.price, full_price = excluded.full_price, tag = excluded.tag, image = excluded.image, category = excluded.category,
      usd_value = excluded.usd_value, cost = excluded.cost, supplier_code = excluded.supplier_code,
      active = excluded.active, sort = excluded.sort
  `;
  return id;
}

export async function deletePackage(id: string) {
  invalidateShopData();
  const sql = await getSql();
  await sql`delete from packages where id = ${id}`;
}

// ---- admins ----------------------------------------------------------------

function envAdmins() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export async function listAdmins() {
  const sql = await getSql();
  const rows = await sql<{ email: string }>`select email from admin_emails order by added_at`;
  return { fromEnv: envAdmins(), fromWeb: rows.map((row) => row.email) };
}

export async function isAdminEmail(email: string | null | undefined) {
  const clean = email?.trim().toLowerCase();
  if (!clean) return false;
  if (envAdmins().includes(clean)) return true;
  const sql = await getSql();
  const rows = await sql`select 1 from admin_emails where email = ${clean}`;
  return rows.length > 0;
}

export async function addAdmin(email: string) {
  const sql = await getSql();
  await sql`insert into admin_emails (email) values (${email.trim().toLowerCase()}) on conflict do nothing`;
}

export async function removeAdmin(email: string) {
  const sql = await getSql();
  await sql`delete from admin_emails where email = ${email.trim().toLowerCase()}`;
}
