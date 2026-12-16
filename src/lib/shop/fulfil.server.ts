import { getSql, type Sql } from "@/lib/db";
import { notifyOrder, notifySupplierCredit } from "./admin-notify.server";
import {
  bankConfirmed,
  orderFulfilState,
  planUnits,
  readFulfilSettings,
  type AttemptStatus,
  type FulfilSettings,
  type FulfilUnit,
  type OrderFulfilState,
  type SupplierResult,
} from "./fulfil";
import { allSuppliers, getSupplier, supplierById, supplierForCode } from "./suppliers/index.server";
import { gamesdropBalance, gamesdropRate } from "./suppliers/gamesdrop.server";
import { SECRET_MASK } from "./game-fields";
import { readSecrets, unmask } from "./order-secrets.server";
import type { CartLine } from "./types";

/**
 * Automatic fulfilment: buys each pack of a paid order from the supplier.
 *
 * Never twice: every pack gets a row in supplier_orders before the call, and
 * the database allows only one live (not failed) row per pack. A call that
 * breaks half way is "unknown" and is never sent again by itself.
 * Never blocks the customer: errors are logged and the order goes to the admins.
 */

export async function getFulfilSettings(): Promise<FulfilSettings> {
  const sql = await getSql();
  const rows = await sql<{ key: string; value: string }>`
    select key, value from shop_settings where key in ('autoFulfil', 'autoFulfilMode', 'supplierMinBalance')
  `;
  return readFulfilSettings(new Map(rows.map((r) => [r.key, r.value])));
}

type OrderRow = {
  id: string;
  status: string;
  game_id: string;
  game_name: string | null;
  package_id: string;
  package_label: string;
  quantity: number;
  razer_link: string | null;
  account_info: { label: string; value: string }[] | null;
  items: CartLine[] | null;
  unit_cost: string | null;
  price: number | string | null;
  slip_check: { provider?: string; result?: string } | null;
  bank_checked_at: string | Date | null;
  bank_checked_by: string | null;
  fulfil_state: OrderFulfilState | null;
  topup_url: string | null;
};

type AttemptRow = {
  id: number;
  order_id: string;
  line_no: number;
  unit_no: number;
  attempt: number;
  supplier: string;
  product_code: string;
  request_ref: string;
  status: AttemptStatus;
  supplier_ref: string | null;
  cost: string | null;
  message: string | null;
  started_by: string | null;
  created_at: string | Date;
  updated_at: string | Date;
};

async function loadOrder(sql: Sql, id: string) {
  const rows = await sql<OrderRow>`
    select o.id, o.status, o.game_id, o.game_name, o.package_id, o.package_label, o.quantity, o.razer_link,
      o.account_info, o.items, o.unit_cost, o.price, o.slip_check, o.bank_checked_at, o.bank_checked_by, o.fulfil_state,
      g.topup_url
    from orders o left join games g on g.id = o.game_id
    where o.id = ${id} and o.is_test = false
  `;
  // Admin test orders (is_test) are never bought from the supplier: they look missing here.
  return rows[0] ?? null;
}

function plan(row: OrderRow) {
  return planUnits({
    gameId: row.game_id,
    gameName: row.game_name,
    packageId: row.package_id,
    packageLabel: row.package_label,
    quantity: Number(row.quantity ?? 1),
    razerLink: row.razer_link,
    accountInfo: Array.isArray(row.account_info) ? row.account_info : null,
    items: Array.isArray(row.items) ? row.items : null,
    linkFlow: Boolean(row.topup_url),
  });
}

/** Expected cost of the packs still to buy, from the cost snapshotted on the order. */
function expectedCost(row: OrderRow, units: FulfilUnit[]) {
  let total = 0;
  for (const u of units) {
    const cost = Array.isArray(row.items) ? row.items[u.line]?.unitCost : row.unit_cost == null ? null : Number(row.unit_cost);
    if (cost == null) return null;
    total += Number(cost);
  }
  return total;
}

/** What the customer paid for one pack of this unit (baht), or null. */
function salePriceOf(row: OrderRow, unit: FulfilUnit): number | null {
  if (Array.isArray(row.items)) {
    const price = Number(row.items[unit.line]?.unitPrice);
    return Number.isFinite(price) && price > 0 ? price : null;
  }
  const total = Number(row.price);
  const qty = Math.max(1, Number(row.quantity ?? 1));
  return Number.isFinite(total) && total > 0 ? total / qty : null;
}

const supplierName = (id: string) => supplierById(id)?.name ?? id;

async function attemptsOf(sql: Sql, orderId: string) {
  return sql<AttemptRow>`select * from supplier_orders where order_id = ${orderId} order by line_no, unit_no, attempt`;
}

/** Recompute orders.fulfil_state; finish the order when every pack is bought. */
async function settle(sql: Sql, orderId: string, unitCount: number, by: string) {
  const attempts = await attemptsOf(sql, orderId);
  const state = orderFulfilState(
    unitCount,
    attempts.map((a) => ({ line: a.line_no, unit: a.unit_no, attempt: a.attempt, status: a.status })),
  );
  const before = await sql<{ fulfil_state: OrderFulfilState | null }>`select fulfil_state from orders where id = ${orderId}`;
  await sql`update orders set fulfil_state = ${state}, updated_at = now() where id = ${orderId}`;
  if (state === "done") {
    const names = [...new Set(attempts.filter((a) => a.status === "success").map((a) => supplierName(a.supplier)))];
    const finished = await sql<{ id: string }>`
      update orders set status = 'done', fulfilled_by = ${`${names.join(" + ") || getSupplier().name} (อัตโนมัติ)`},
        bank_checked_by = coalesce(bank_checked_by, ${by}), bank_checked_at = coalesce(bank_checked_at, now()),
        updated_at = now()
      where id = ${orderId} and status = 'slip_ok'
      returning id
    `;
    if (finished.length) {
      const { deleteSecrets } = await import("./order-secrets.server");
      await deleteSecrets(sql, orderId);
      const { sendReceipt } = await import("./orders.server");
      await sendReceipt(sql, orderId);
      await notifyOrder(orderId, "auto_done");
    }
  } else if (state === "failed" && before[0]?.fulfil_state !== "failed") {
    const bad = attempts.filter((a) => a.status === "failed" || a.status === "unknown").at(-1);
    await notifyOrder(orderId, "auto_fail", {
      todo: `${bad?.status === "unknown" ? `ไม่แน่ใจว่าร้านเติมแล้วหรือยัง เช็กที่เว็บ ${supplierName(bad.supplier)} ก่อน` : "เติมเอง หรือกด \"ส่งใหม่\""} ใน /admin → ออเดอร์${bad?.message ? ` (${bad.message.slice(0, 120)})` : ""}`,
    });
  }
  return state;
}

/** The supplier's answer without anything that may echo the customer's login (ID/PASS games). */
function scrubRaw(value: unknown, depth = 0): unknown {
  if (depth > 6 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubRaw(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) =>
      /pass|pwd|secret|account|login|credential|fields/i.test(k) ? [k, "[removed]"] : [k, scrubRaw(v, depth + 1)],
    ),
  );
}

async function saveResult(sql: Sql, attemptId: number, result: SupplierResult) {
  await sql`
    update supplier_orders set status = ${result.state}, supplier_ref = coalesce(${result.supplierRef ?? null}, supplier_ref),
      cost = coalesce(${result.cost ?? null}, cost), message = ${result.message?.slice(0, 300) ?? null},
      response = ${result.raw === undefined ? null : JSON.stringify(scrubRaw(result.raw)).slice(0, 8000)}::jsonb,
      updated_at = now()
    where id = ${attemptId}
  `;
}

/** Product code per package id (packages.supplier_code). */
async function productCodes(sql: Sql, packageIds: string[]) {
  const rows = await sql<{ id: string; supplier_code: string | null }>`
    select id, supplier_code from packages where id = any(${packageIds})
  `;
  return new Map(rows.map((r) => [r.id, r.supplier_code?.trim() ?? ""]));
}

export type FulfilOutcome =
  | { ok: true; state: OrderFulfilState | null; sent: number }
  | { ok: false; error: "off" | "supplier" | "status" | "payment" | "link" | "target" | "code" | "credit" | "busy"; detail?: string };

/**
 * Send the packs that still need buying.
 * trigger "auto": after payment / link (only orders never tried, rules of the mode).
 * trigger "admin": an admin pressed send / send again (also retries failed packs).
 */
export async function runFulfil(orderId: string, trigger: "auto" | "admin", by: string): Promise<FulfilOutcome> {
  const settings = await getFulfilSettings();
  if (!settings.autoFulfil) return { ok: false, error: "off" };
  const sql = await getSql();
  const row = await loadOrder(sql, orderId);
  if (!row || row.status !== "slip_ok") return { ok: false, error: "status" };
  if (trigger === "auto") {
    if (row.fulfil_state) return { ok: false, error: "busy" };
    const paid = settings.autoFulfilMode === "payment" ? bankConfirmed(row.slip_check) : Boolean(row.bank_checked_at);
    if (!paid) return { ok: false, error: "payment" };
  } else if (!row.bank_checked_at) {
    return { ok: false, error: "payment" };
  }
  const planned = plan(row);
  if (!planned.ok) return { ok: false, error: planned.error };

  const attempts = await attemptsOf(sql, orderId);
  const live = new Set(attempts.filter((a) => a.status !== "failed").map((a) => `${a.line_no}:${a.unit_no}`));
  const todo = planned.units.filter((u) => !live.has(`${u.line}:${u.unit}`));
  if (!todo.length) return { ok: true, state: await settle(sql, orderId, planned.units.length, by), sent: 0 };

  const codes = await productCodes(sql, [...new Set(todo.map((u) => u.packageId))]);
  const missing = todo.find((u) => !codes.get(u.packageId));
  if (missing) {
    await sql`update orders set fulfil_state = 'failed', updated_at = now() where id = ${orderId}`;
    if (row.fulfil_state !== "failed") {
      await notifyOrder(orderId, "auto_fail", {
        todo: `แพ็ก "${missing.label}" ยังไม่ได้ใส่รหัสสินค้า (SuperSix หรือ gd:<เลข> ของ GamesDrop) ใน /admin → เกมและราคา เติมเองไปก่อน`,
      });
    }
    return { ok: false, error: "code", detail: missing.label };
  }

  // Each pack goes to the supplier its code names ("gd:…" = GamesDrop, else SuperSix).
  const supplierOf = new Map(todo.map((u) => [u, supplierForCode(codes.get(u.packageId) ?? "")]));
  const used = [...new Set(supplierOf.values())];
  const notReady = used.find((s) => !s.ready());
  if (notReady) return { ok: false, error: "supplier", detail: `${notReady.name}: ${notReady.notReadyReason()}` };

  // Enough prepaid credit at each supplier? (Skipped when the API has no balance
  // call, the balance isn't in baht, or costs are unknown.)
  for (const supplier of used) {
    const balance = await supplier.balance().catch(() => null);
    const need = expectedCost(row, todo.filter((u) => supplierOf.get(u) === supplier));
    if (balance && balance.currency === "THB" && need != null && balance.amount < need) {
      await sql`update orders set fulfil_state = 'failed', updated_at = now() where id = ${orderId}`;
      await notifySupplierCredit(balance.amount, settings.supplierMinBalance, true);
      if (row.fulfil_state !== "failed") {
        await notifyOrder(orderId, "auto_fail", {
          todo: `เครดิต ${supplier.name} ไม่พอ (เหลือ ฿${balance.amount.toLocaleString("en-US")} ต้องใช้ ~฿${Math.ceil(need)}) เติมเครดิตแล้วกด "ส่งใหม่" หรือเติมเอง`,
        });
      }
      return { ok: false, error: "credit" };
    }
  }

  // ID/PASS games: the real password comes from order_secrets, only for the supplier call.
  const masked = todo.some((u) => u.target.kind === "uid" && u.target.fields.some((f) => f.value === SECRET_MASK));
  const secrets = masked ? await readSecrets(sql, orderId) : null;
  const unmasked = new Map<FulfilUnit, { label: string; value: string }[]>();
  for (const u of todo) {
    if (u.target.kind !== "uid") continue;
    const fields = unmask(u.gameId, u.target.fields, secrets);
    if (fields) unmasked.set(u, fields);
  }
  if (masked && (!secrets || unmasked.size < todo.filter((u) => u.target.kind === "uid").length)) {
    await sql`update orders set fulfil_state = 'failed', updated_at = now() where id = ${orderId}`;
    if (row.fulfil_state !== "failed") {
      await notifyOrder(orderId, "auto_fail", { todo: "ไม่พบรหัสผ่านเกมของออเดอร์นี้ (ถูกลบแล้ว) ทักลูกค้าแล้วเติมเอง" });
    }
    return { ok: false, error: "target" };
  }

  let sent = 0;
  for (const unit of todo) {
    const supplier = supplierOf.get(unit) ?? getSupplier();
    // Claim the pack first. The partial unique index refuses a second live row,
    // so if another request got here first, this insert does nothing.
    const claimed = await sql<{ id: number; request_ref: string }>`
      insert into supplier_orders (order_id, line_no, unit_no, attempt, supplier, product_code, request_ref, status, started_by)
      select ${orderId}, ${unit.line}, ${unit.unit}, n, ${supplier.id}, ${codes.get(unit.packageId)},
        ${orderId}::text || '-' || ${unit.line}::text || '-' || ${unit.unit}::text || '-' || n::text, 'sending', ${by}
      from (select coalesce(max(attempt), 0) + 1 as n from supplier_orders
            where order_id = ${orderId} and line_no = ${unit.line} and unit_no = ${unit.unit}) a
      on conflict do nothing
      returning id, request_ref
    `;
    const claim = claimed[0];
    if (!claim) continue;
    await sql`update orders set fulfil_state = 'sending', updated_at = now() where id = ${orderId}`;
    let result: SupplierResult;
    try {
      result = await supplier.placeOrder({
        ref: claim.request_ref,
        productCode: codes.get(unit.packageId) ?? "",
        salePrice: salePriceOf(row, unit),
        target:
          unit.target.kind === "uid"
            ? { kind: "uid", fields: unmasked.get(unit) ?? unit.target.fields }
            : unit.target,
      });
    } catch (error) {
      console.error("[fulfil] place order failed", String((error as Error)?.message ?? error).slice(0, 200));
      result = { state: "unknown", message: "ระบบเชื่อมต่อผิดพลาด ไม่แน่ใจว่าส่งถึงร้านหรือยัง" };
    }
    await saveResult(sql, claim.id, result);
    sent += 1;
  }
  const state = await settle(sql, orderId, planned.units.length, by);
  await checkCredit(settings);
  return { ok: true, state, sent };
}

/** Low-credit alert (at most every 6 hours), after orders go through. */
async function checkCredit(settings: FulfilSettings) {
  if (!settings.supplierMinBalance) return;
  for (const supplier of allSuppliers()) {
    if (!supplier.ready()) continue;
    const balance = await supplier.balance().catch(() => null);
    if (balance && balance.currency === "THB" && balance.amount < settings.supplierMinBalance) {
      await notifySupplierCredit(balance.amount, settings.supplierMinBalance, false);
    }
  }
}

/**
 * Ask the supplier about packs still processing (or unknown, or stuck in
 * "sending" for 2 minutes). Throttled to every 15 s per order unless forced.
 */
export async function refreshFulfil(orderId: string, force = false) {
  if (!allSuppliers().some((s) => s.ready())) return null;
  const sql = await getSql();
  if (!force) {
    const claimed = await sql<{ id: string }>`
      update orders set fulfil_checked_at = now()
      where id = ${orderId} and (fulfil_checked_at is null or fulfil_checked_at < now() - interval '15 seconds')
      returning id
    `;
    if (!claimed.length) return null;
  }
  const open = await sql<AttemptRow>`
    select * from supplier_orders
    where order_id = ${orderId}
      and (status in ('processing', 'unknown') or (status = 'sending' and updated_at < now() - interval '2 minutes'))
  `;
  for (const attempt of open) {
    const supplier = supplierById(attempt.supplier);
    if (!supplier?.ready()) continue;
    try {
      const result = await supplier.checkOrder({ ref: attempt.request_ref, supplierRef: attempt.supplier_ref });
      // Still can't tell: keep "unknown" (or turn a stuck "sending" into it).
      if (result.state === "unknown" && attempt.status !== "sending") continue;
      await saveResult(sql, attempt.id, result);
    } catch (error) {
      console.error("[fulfil] check failed", String((error as Error)?.message ?? error).slice(0, 200));
    }
  }
  const row = await loadOrder(sql, orderId);
  if (!row) return null;
  const planned = plan(row);
  const by = row.bank_checked_by ?? open.find((a) => a.started_by)?.started_by ?? "อัตโนมัติ";
  return settle(sql, orderId, planned.ok ? planned.units.length : Number.MAX_SAFE_INTEGER, by);
}

/**
 * Called after payment is confirmed or the Razer link arrives. Only acts in
 * "payment" mode with the switch on; never throws.
 */
export async function autoFulfil(orderId: string) {
  try {
    const settings = await getFulfilSettings();
    if (!settings.autoFulfil || settings.autoFulfilMode !== "payment") return;
    const sql = await getSql();
    const row = await loadOrder(sql, orderId);
    // Game closed for maintenance (e.g. SuperSix trouble): leave paid orders for an admin.
    const { anyGamePaused } = await import("./store.server");
    if (row && (await anyGamePaused([row.game_id, ...(Array.isArray(row.items) ? row.items : []).map((l) => l.gameId)]))) return;
    const provider = row?.slip_check?.provider;
    const by = provider === "plernpay" ? "PlernPay (อัตโนมัติ)" : provider === "rcoin" ? "R coin (อัตโนมัติ)" : "SlipOK (อัตโนมัติ)";
    await runFulfil(orderId, "auto", by);
  } catch (error) {
    console.error("[fulfil] auto fulfil failed", String((error as Error)?.message ?? error).slice(0, 200));
  }
}

/** Cron: every order still waiting on the supplier. */
export async function refreshOpenFulfils() {
  const sql = await getSql();
  const rows = await sql<{ order_id: string }>`
    select distinct order_id from supplier_orders
    where status = 'processing' or (status = 'sending' and updated_at < now() - interval '2 minutes')
    limit 50
  `;
  let checked = 0;
  for (const row of rows) {
    await refreshFulfil(row.order_id, true);
    checked += 1;
  }
  return { ok: true as const, checked };
}

// ---- admin ------------------------------------------------------------------

/**
 * Admin: "เงินเข้าแล้ว → ส่ง SuperSix". Records who confirmed the bank (owner's
 * rule), then sends; also used for "ส่งใหม่" after a failure.
 */
export async function adminSendToSupplier(email: string, orderId: string, bankChecked: boolean) {
  if (!bankChecked) return { ok: false as const, error: "bank" as const };
  const sql = await getSql();
  await sql`
    update orders set bank_checked_by = coalesce(bank_checked_by, ${email}), bank_checked_at = coalesce(bank_checked_at, now()),
      updated_at = now()
    where id = ${orderId} and status = 'slip_ok'
  `;
  return runFulfil(orderId, "admin", email);
}

/**
 * Admin checked the supplier's site: an "unknown" pack was NOT bought, so it
 * may be sent again. (A bought one: use "เช็กสถานะ" or mark the order done.)
 */
export async function adminMarkAttemptFailed(email: string, attemptId: number) {
  const sql = await getSql();
  const rows = await sql<{ order_id: string }>`
    update supplier_orders set status = 'failed', message = ${`แอดมินยืนยันว่าร้านไม่ได้เติม (${email})`}, updated_at = now()
    where id = ${attemptId} and status in ('unknown', 'sending')
    returning order_id
  `;
  return { ok: rows.length > 0 };
}

export type FulfilAttempt = {
  id: number;
  line: number;
  unit: number;
  attempt: number;
  productCode: string;
  ref: string;
  status: AttemptStatus;
  supplierRef: string | null;
  cost: number | null;
  message: string | null;
  startedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function fulfilLog(orderId: string): Promise<FulfilAttempt[]> {
  const sql = await getSql();
  const rows = await attemptsOf(sql, orderId);
  return rows.map((r) => ({
    id: Number(r.id),
    line: r.line_no,
    unit: r.unit_no,
    attempt: r.attempt,
    productCode: r.product_code,
    ref: r.request_ref,
    status: r.status,
    supplierRef: r.supplier_ref,
    cost: r.cost == null ? null : Number(r.cost),
    message: r.message,
    startedBy: r.started_by,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  }));
}

export type GamesdropStatus = {
  ready: boolean;
  reason: string;
  /** As GamesDrop reports it (usually USD). */
  balance: { amount: number; currency: string } | null;
  /** Baht per USD the owner pays (shop_settings.gamesdropRate), 0 = not set. */
  rate: number;
};

export type SupplierStatus = {
  supplier: string;
  gamesdrop: GamesdropStatus;
  ready: boolean;
  reason: string;
  keySet: boolean;
  mock: boolean;
  balance: number | null;
  settings: FulfilSettings;
};

export async function supplierStatus(withBalance: boolean): Promise<SupplierStatus> {
  const supplier = getSupplier();
  const ready = supplier.ready();
  const balance = ready && withBalance ? await supplier.balance().catch(() => null) : null;
  const gd = supplierById("gamesdrop");
  const gdReady = Boolean(gd?.ready());
  return {
    supplier: supplier.name,
    gamesdrop: {
      ready: gdReady,
      reason: gd?.notReadyReason() ?? "",
      balance: gdReady && withBalance ? await gamesdropBalance() : null,
      rate: await gamesdropRate(),
    },
    ready,
    reason: supplier.notReadyReason(),
    keySet: Boolean(process.env.SUPERSIX_API_KEY?.trim()),
    mock: supplier.id === "mock",
    balance: balance?.amount ?? null,
    settings: await getFulfilSettings(),
  };
}

