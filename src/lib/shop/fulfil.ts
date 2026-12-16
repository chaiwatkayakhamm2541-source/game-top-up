/**
 * Automatic fulfilment through the supplier (owner 2026-12-08): after the money
 * is confirmed, each pack of the order is bought from the supplier (SuperSix)
 * with the customer's Razer Gold link or UID. Pure rules only; the database
 * and API calls live in fulfil.server.ts and suppliers/*.server.ts.
 */

/** What the supplier needs to top up one pack. */
export type SupplierTarget =
  | { kind: "link"; url: string }
  | { kind: "uid"; fields: { label: string; value: string }[] };

/** One pack to buy: cart line `line`, pack number `unit` of that line. */
export type FulfilUnit = {
  line: number;
  unit: number;
  gameId: string;
  packageId: string;
  label: string;
  target: SupplierTarget;
};

/** What the supplier said about one pack. */
export type SupplierState = "processing" | "success" | "failed" | "unknown";

export type SupplierResult = {
  state: SupplierState;
  /** The supplier's own order number, when it gave one. */
  supplierRef?: string | null;
  /** What the supplier charged us (baht), when it says. */
  cost?: number | null;
  /** Short reason, shown to admins. */
  message?: string | null;
  /** Raw answer, kept for the log (never shown to customers). */
  raw?: unknown;
};

export type SupplierBalance = { amount: number; currency: string };

/**
 * One supplier's API: SuperSix, and GamesDrop for packs whose supplier code is
 * "gd:<offerId>" (suppliers/index.server.ts picks per pack).
 */
export interface SupplierAdapter {
  id: string;
  name: string;
  /** Key set and client written: ready to send orders. */
  ready(): boolean;
  /** Why it isn't ready, for /admin. */
  notReadyReason(): string;
  /**
   * Buy one pack. `ref` is unique per attempt: send it so the supplier can refuse duplicates.
   * `salePrice` = what the customer paid for this one pack (baht), so a supplier
   * that prices live can refuse to buy at a loss.
   */
  placeOrder(input: {
    ref: string;
    productCode: string;
    target: SupplierTarget;
    salePrice?: number | null;
  }): Promise<SupplierResult>;
  /** Ask about an order placed before (by our ref and/or its ref). */
  checkOrder(input: { ref: string; supplierRef: string | null }): Promise<SupplierResult>;
  /** Prepaid credit left, or null when the API has no balance call. */
  balance(): Promise<SupplierBalance | null>;
}

/**
 * When to send:
 * - "admin": an admin confirms the money is in the bank and presses
 *   "ส่ง SuperSix" (keeps the owner's rule: admins tick the bank box).
 * - "payment": as soon as PlernPay or SlipOK confirms the money with the bank,
 *   no admin step (only if the owner chooses it).
 */
export type FulfilMode = "admin" | "payment";

export type FulfilSettings = {
  /** Master switch, "on" / "off". Default off: nothing changes until the owner turns it on. */
  autoFulfil: boolean;
  autoFulfilMode: FulfilMode;
  /** Alert admins when the supplier credit drops below this (baht). 0 = never. */
  supplierMinBalance: number;
};

export const DEFAULT_FULFIL: FulfilSettings = { autoFulfil: false, autoFulfilMode: "admin", supplierMinBalance: 500 };

export function readFulfilSettings(rows: Map<string, string>): FulfilSettings {
  const min = Number(rows.get("supplierMinBalance"));
  return {
    autoFulfil: rows.get("autoFulfil") === "on",
    autoFulfilMode: rows.get("autoFulfilMode") === "payment" ? "payment" : "admin",
    supplierMinBalance: Number.isFinite(min) && min >= 0 ? min : DEFAULT_FULFIL.supplierMinBalance,
  };
}

type LineLike = {
  gameId: string;
  packageId: string;
  packageLabel: string;
  gameName?: string;
  qty: number;
  linkFlow: boolean;
  links: string[];
  fields: { label: string; value: string }[] | null;
};

export type OrderLike = {
  gameId: string;
  gameName: string | null;
  packageId: string;
  packageLabel: string;
  quantity: number;
  razerLink: string | null;
  accountInfo: { label: string; value: string }[] | null;
  items: LineLike[] | null;
  /** games.topup_url is set: the game uses Razer Gold links. */
  linkFlow: boolean;
};

/**
 * Every pack of the order with what the supplier needs, or why it can't be sent
 * yet ("link": Razer link(s) still missing; "target": no UID / link at all).
 */
export function planUnits(order: OrderLike): { ok: true; units: FulfilUnit[] } | { ok: false; error: "link" | "target" } {
  const units: FulfilUnit[] = [];
  const lines: LineLike[] = order.items ?? [
    {
      gameId: order.gameId,
      gameName: order.gameName ?? order.gameId,
      packageId: order.packageId,
      packageLabel: order.packageLabel,
      qty: Math.max(1, order.quantity),
      linkFlow: order.linkFlow,
      links: (order.razerLink ?? "").split("\n").map((l) => l.trim()).filter(Boolean),
      fields: order.accountInfo,
    },
  ];
  for (const [line, item] of lines.entries()) {
    for (let unit = 0; unit < item.qty; unit++) {
      let target: SupplierTarget;
      if (item.linkFlow) {
        const url = item.links[unit];
        if (!url) return { ok: false, error: "link" };
        target = { kind: "link", url };
      } else {
        if (!item.fields?.length || !item.fields.some((f) => f.value.trim())) return { ok: false, error: "target" };
        target = { kind: "uid", fields: item.fields };
      }
      units.push({
        line,
        unit,
        gameId: item.gameId,
        packageId: item.packageId,
        label: `${item.gameName ?? item.gameId} · ${item.packageLabel}${item.qty > 1 ? ` (${unit + 1}/${item.qty})` : ""}`,
        target,
      });
    }
  }
  return units.length ? { ok: true, units } : { ok: false, error: "target" };
}

/** The reference sent to the supplier for one attempt. Unique, short, no secrets. */
export function requestRef(orderId: string, line: number, unit: number, attempt: number) {
  return `${orderId}-${line}-${unit}-${attempt}`;
}

/** Was the money confirmed by the bank itself (PlernPay, or a SlipOK-verified slip)? */
export function bankConfirmed(check: { provider?: string | null; result?: string | null } | null): boolean {
  if (!check || check.provider === "admin-test") return false;
  return check.provider === "plernpay" || check.result === "verified";
}

export type AttemptStatus = "sending" | "processing" | "success" | "failed" | "unknown";
export type OrderFulfilState = "sending" | "processing" | "done" | "failed";

/**
 * The order's state from the latest attempt of each pack.
 * done = every pack bought; failed = some pack failed or is unknown (admin acts);
 * processing / sending = still waiting on the supplier.
 */
export function orderFulfilState(
  unitCount: number,
  attempts: { line: number; unit: number; attempt: number; status: AttemptStatus }[],
): OrderFulfilState | null {
  if (!attempts.length) return null;
  const latest = new Map<string, AttemptStatus>();
  const order = [...attempts].sort((a, b) => a.attempt - b.attempt);
  for (const a of order) latest.set(`${a.line}:${a.unit}`, a.status);
  const states = [...latest.values()];
  if (states.length >= unitCount && states.every((s) => s === "success")) return "done";
  if (states.some((s) => s === "failed" || s === "unknown")) return "failed";
  if (states.some((s) => s === "sending")) return "sending";
  return "processing";
}

/** Short Thai text for an attempt status (admin log). */
export const ATTEMPT_TEXT: Record<AttemptStatus, { th: string; en: string }> = {
  sending: { th: "กำลังส่ง", en: "Sending" },
  processing: { th: "ร้านกำลังเติม", en: "Supplier processing" },
  success: { th: "เติมสำเร็จ", en: "Done" },
  failed: { th: "ไม่สำเร็จ (ไม่ได้ตัดเครดิต)", en: "Failed (not charged)" },
  unknown: { th: "ไม่แน่ใจ ต้องเช็กที่ร้าน", en: "Unknown, check the supplier" },
};

export const FULFIL_TEXT: Record<OrderFulfilState, { th: string; en: string }> = {
  sending: { th: "กำลังส่งให้ซัพพลายเออร์", en: "Sending to the supplier" },
  processing: { th: "ซัพพลายเออร์กำลังเติม", en: "Supplier processing" },
  done: { th: "ซัพพลายเออร์เติมแล้ว", en: "Supplier done" },
  failed: { th: "ส่งอัตโนมัติไม่สำเร็จ แอดมินต้องดู", en: "Auto top-up failed, admin needed" },
};
