import { getSql } from "@/lib/db";
import { decideRate, parseSupplierRate, type RateDecision } from "./supplier-rate";
import { getCostSettings } from "./store.server";

/** SuperSix reseller portal API that shows "Rate วันนี้" on /topup-link. */
const DEFAULT_RATE_URL = "https://api.supersix-shop.com/storefront/api/pricebook/rate";

export type RateChange = {
  id: number;
  oldRate: number | null;
  newRate: number;
  applied: boolean;
  seenAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
};

export type RateStatus = {
  autoSync: boolean;
  currentRate: number;
  lastSeen: number | null;
  lastCheckedAt: string | null;
  lastError: string;
  /** Changes nobody has looked at yet, newest first. */
  open: RateChange[];
  recent: RateChange[];
};

export type SyncResult =
  | { ok: true; decision: RateDecision; rate: number; previous: number }
  | { ok: false; error: string };

async function readKeys() {
  const sql = await getSql();
  const rows = await sql<{ key: string; value: string }>`
    select key, value from shop_settings
    where key in ('rateAutoSync', 'rateLastSeen', 'rateLastCheckedAt', 'rateLastError')
  `;
  return new Map(rows.map((row) => [row.key, row.value]));
}

async function setKey(key: string, value: string) {
  const sql = await getSql();
  await sql`
    insert into shop_settings (key, value, updated_at) values (${key}, ${value}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

/** Fetches the supplier's current rate. Never throws. */
export async function fetchSupplierRate(): Promise<{ rate: number } | { error: string }> {
  const url = process.env.SUPPLIER_RATE_URL?.trim() || DEFAULT_RATE_URL;
  const token = process.env.SUPPLIER_RATE_TOKEN?.trim();
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { error: `login required (HTTP ${response.status})` };
    }
    if (!response.ok) return { error: `HTTP ${response.status}` };
    const rate = parseSupplierRate(await response.json().catch(() => null));
    return rate == null ? { error: "unexpected response" } : { rate };
  } catch (error) {
    return { error: error instanceof Error ? error.message.slice(0, 200) : "fetch failed" };
  }
}

/**
 * Checks the supplier rate and updates shop_settings.usdRate when it changed.
 * `force` runs even when auto sync is switched off (the admin's "check now").
 */
export async function syncSupplierRate(force = false): Promise<SyncResult> {
  const keys = await readKeys();
  if (!force && keys.get("rateAutoSync") === "0") return { ok: false, error: "auto sync is off" };

  const fetched = await fetchSupplierRate();
  await setKey("rateLastCheckedAt", new Date().toISOString());
  if ("error" in fetched) {
    await setKey("rateLastError", fetched.error);
    return { ok: false, error: fetched.error };
  }
  await setKey("rateLastError", "");

  const { usdRate } = await getCostSettings();
  const lastSeenRaw = keys.get("rateLastSeen");
  const lastSeen = lastSeenRaw ? Number(lastSeenRaw) : null;
  const decision = decideRate(usdRate, lastSeen, fetched.rate);

  if (decision === "apply" || decision === "hold") {
    const sql = await getSql();
    await sql`
      insert into supplier_rate_changes (old_rate, new_rate, applied)
      values (${usdRate > 0 ? usdRate : null}, ${fetched.rate}, ${decision === "apply"})
    `;
    if (decision === "apply") await setKey("usdRate", String(fetched.rate));
  }
  await setKey("rateLastSeen", String(fetched.rate));
  return { ok: true, decision, rate: fetched.rate, previous: usdRate };
}

type ChangeRow = {
  id: string | number;
  old_rate: string | null;
  new_rate: string;
  applied: boolean;
  seen_at: string | Date;
  acknowledged_at: string | Date | null;
  acknowledged_by: string | null;
};

const toChange = (row: ChangeRow): RateChange => ({
  id: Number(row.id),
  oldRate: row.old_rate == null ? null : Number(row.old_rate),
  newRate: Number(row.new_rate),
  applied: row.applied,
  seenAt: new Date(row.seen_at).toISOString(),
  acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at).toISOString() : null,
  acknowledgedBy: row.acknowledged_by,
});

export async function getRateStatus(): Promise<RateStatus> {
  const sql = await getSql();
  const [keys, cost, open, recent] = await Promise.all([
    readKeys(),
    getCostSettings(),
    sql<ChangeRow>`select * from supplier_rate_changes where acknowledged_at is null order by seen_at desc limit 20`,
    sql<ChangeRow>`select * from supplier_rate_changes order by seen_at desc limit 10`,
  ]);
  const lastSeen = keys.get("rateLastSeen");
  return {
    autoSync: keys.get("rateAutoSync") !== "0",
    currentRate: cost.usdRate,
    lastSeen: lastSeen ? Number(lastSeen) : null,
    lastCheckedAt: keys.get("rateLastCheckedAt") || null,
    lastError: keys.get("rateLastError") || "",
    open: open.map(toChange),
    recent: recent.map(toChange),
  };
}

export async function setRateAutoSync(on: boolean) {
  await setKey("rateAutoSync", on ? "1" : "0");
}

/** Marks open changes as seen; with `applyId`, also uses that held rate. */
export async function acknowledgeRateChanges(adminEmail: string, applyId?: number) {
  const sql = await getSql();
  if (applyId != null) {
    const rows = await sql<{ new_rate: string }>`
      update supplier_rate_changes set applied = true where id = ${applyId} returning new_rate
    `;
    if (rows[0]) await setKey("usdRate", String(Number(rows[0].new_rate)));
  }
  await sql`
    update supplier_rate_changes set acknowledged_at = now(), acknowledged_by = ${adminEmail}
    where acknowledged_at is null
  `;
}
