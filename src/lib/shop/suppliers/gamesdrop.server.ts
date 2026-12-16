import { getSql } from "@/lib/db";
import type { SupplierAdapter, SupplierResult } from "../fulfil";
import {
  ERROR_TEXT,
  customerFrom,
  errorCode,
  gamesdropOfferId,
  mapStatus,
  overPrice,
  parseBalance,
  parseQuote,
  quoteProblem,
  stateForError,
  toBaht,
  unwrap,
} from "./gamesdrop";

/**
 * GamesDrop Partner API (prepaid USD balance). Used for packs whose supplier
 * code is "gd:<offerId>". UID games only (no Razer links, no ID/PASS).
 *
 * Owner steps: partner.gamesdrop.io → create a shop → copy the Shop Token →
 * Cloudflare → Workers → game-top-up → Settings → Variables and Secrets →
 * GAMESDROP_TOKEN (never in git, never in chat).
 *
 * Order of calls for one pack: find-one (fresh price) → check-game-data (player
 * ID) → create-order with our unique ref as transactionId. A timeout is
 * "unknown" and is never re-sent; "เช็กสถานะ" asks order-status by the same ref.
 */

const BASE = "https://partner.gamesdrop.io";

function token() {
  return process.env.GAMESDROP_TOKEN?.trim() ?? "";
}

/** Thrown when we can't tell whether GamesDrop got the request (timeout, network). */
class UnknownOutcome extends Error {}

async function call(path: string, init: { method: "GET" | "POST"; body?: unknown; timeoutMs?: number }) {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: init.method,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        // Raw Shop Token, no "Bearer" (that is only for dashboard JWTs).
        authorization: token(),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(init.timeoutMs ?? 20000),
    });
  } catch (error) {
    throw new UnknownOutcome(String((error as Error)?.message ?? error).slice(0, 200));
  }
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { body: text.slice(0, 500) };
  }
  return { status: response.status, json };
}

/** Baht the owner really pays per USD of GamesDrop balance (/admin → ตั้งค่าร้าน). 0 = not set. */
export async function gamesdropRate(): Promise<number> {
  const sql = await getSql();
  const rows = await sql<{ value: string }>`select value from shop_settings where key = 'gamesdropRate'`;
  const rate = Number(rows[0]?.value ?? 0);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
}

const describe = (code: string) => `GamesDrop: ${ERROR_TEXT[code] ?? code}`;

function fromOrder(status: number, json: unknown, rate: number): SupplierResult {
  const code = errorCode(json);
  if (code) return { state: stateForError(code, status), message: describe(code), raw: json };
  if (status >= 500) return { state: "unknown", message: `GamesDrop HTTP ${status}`, raw: json };
  const d = unwrap(json);
  const price = Number(d.price);
  const failure = d.failureReason ?? d.failureCode;
  return {
    state: mapStatus(d.status),
    supplierRef: d.orderId != null ? String(d.orderId) : null,
    cost: Number.isFinite(price) ? toBaht(price, rate) : null,
    message: `GamesDrop ${String(d.status ?? `HTTP ${status}`)}${Number.isFinite(price) ? ` · $${price}` : ""}${failure ? ` · ${String(failure).slice(0, 120)}` : ""}`,
    raw: json,
  };
}

/** Fresh price for one unit of an offer (also used by /admin to show the cost). */
export async function gamesdropQuote(offerId: number) {
  const { status, json } = await call("/api/v1/offers/find-one", {
    method: "POST",
    body: { offerId, quantity: 1 },
    timeoutMs: 10000,
  });
  const quote = parseQuote(json);
  if (!quote) return { ok: false as const, error: errorCode(json) ?? `HTTP ${status}` };
  return { ok: true as const, quote };
}

/** The balance as GamesDrop reports it (usually USD). */
export async function gamesdropBalance() {
  try {
    const { status, json } = await call("/api/v1/offers/balance", { method: "GET", timeoutMs: 10000 });
    if (status !== 200) return null;
    return parseBalance(json);
  } catch {
    return null;
  }
}

/**
 * /admin "ทดสอบการเชื่อมต่อ": buys GamesDrop's test offer 999 (free, returns a
 * test key) to prove the token and the order flow work. Never touches shop orders.
 */
export async function gamesdropTestOrder() {
  try {
    const found = await call("/api/v1/offers/find-one", { method: "POST", body: { offerId: 999, quantity: 1 }, timeoutMs: 10000 });
    const quote = parseQuote(found.json);
    if (!quote) return { ok: false as const, step: "find-one", error: errorCode(found.json) ?? `HTTP ${found.status}` };
    const created = await call("/api/v1/offers/create-order", {
      method: "POST",
      body: {
        offerId: 999,
        price: quote.price,
        transactionId: `test-${Date.now()}`,
        quantity: 1,
        customer: { email: "test@example.com", gameUserId: "123456789" },
      },
    });
    const code = errorCode(created.json);
    if (code) return { ok: false as const, step: "create-order", error: code };
    const d = unwrap(created.json);
    return {
      ok: mapStatus(d.status) === "success",
      step: "create-order",
      status: String(d.status ?? ""),
      price: quote.price,
      hasKey: Boolean(d.key),
    };
  } catch (error) {
    return { ok: false as const, step: "network", error: String((error as Error)?.message ?? error).slice(0, 120) };
  }
}

export const gamesdrop: SupplierAdapter = {
  id: "gamesdrop",
  name: "GamesDrop",
  ready: () => Boolean(token()),
  notReadyReason: () => (token() ? "" : "ยังไม่ได้ใส่ GAMESDROP_TOKEN ใน Cloudflare"),

  async placeOrder({ ref, productCode, target, salePrice }) {
    const offerId = gamesdropOfferId(productCode);
    if (!offerId) return { state: "failed", message: `รหัสสินค้า "${productCode}" ไม่ใช่แบบ gd:<เลข>` };
    const customer = customerFrom(target);
    if ("error" in customer) return { state: "failed", message: customer.error };

    try {
      // 1. Fresh price (never a stored one).
      // countryCode TH so find-one tells us if the offer is blocked for Thailand.
      const found = await call("/api/v1/offers/find-one", { method: "POST", body: { offerId, quantity: 1, countryCode: "TH" } });
      const quote = parseQuote(found.json);
      if (!quote) {
        const code = errorCode(found.json);
        return { state: "failed", message: code ? describe(code) : `GamesDrop find-one HTTP ${found.status}`, raw: found.json };
      }
      const rate = await gamesdropRate();
      const problem = quoteProblem(quote, rate);
      if (problem) return { state: "failed", message: problem, raw: found.json };
      if (quote.needsServer && !customer.gameServerId) {
        return { state: "failed", message: "เกมนี้ GamesDrop ต้องใช้เซิร์ฟเวอร์ แต่ออเดอร์ไม่มีช่องเซิร์ฟเวอร์" };
      }
      const cost = toBaht(quote.price, rate);
      if (overPrice(cost, salePrice ?? null)) {
        return {
          state: "failed",
          cost,
          message: `ไม่ซื้อ: ทุน GamesDrop ~฿${cost} สูงกว่าราคาที่ลูกค้าจ่าย ฿${salePrice} (ราคาขึ้น? เช็กราคาแพ็ก)`,
        };
      }

      // 2. Player ID check before paying. INVALID can also hide a supplier outage.
      if (quote.needsUser) {
        const checked = await call("/api/v1/offers/check-game-data", {
          method: "POST",
          body: { offerId, ...customer },
          timeoutMs: 15000,
        });
        const d = unwrap(checked.json);
        if (String(d.status ?? "").toUpperCase() !== "VALID") {
          const why = errorCode(checked.json) ?? (d.message ? String(d.message).slice(0, 120) : `HTTP ${checked.status}`);
          return { state: "failed", message: `GamesDrop ตรวจ Player ID ไม่ผ่าน (${why}) เช็ก UID กับลูกค้า`, raw: checked.json };
        }
      }

      // 3. Buy. Our ref is the transactionId, so the same pack can't be bought twice.
      const created = await call("/api/v1/offers/create-order", {
        method: "POST",
        body: { offerId, price: quote.price, transactionId: ref, quantity: 1, customer },
        timeoutMs: 25000,
      });
      const result = fromOrder(created.status, created.json, rate);
      return { ...result, cost: result.cost ?? cost };
    } catch (error) {
      if (error instanceof UnknownOutcome) {
        return { state: "unknown", message: `เชื่อมต่อ GamesDrop ไม่ได้: ${error.message}` };
      }
      throw error;
    }
  },

  async checkOrder({ ref, supplierRef }) {
    try {
      const { status, json } = await call("/api/v1/offers/order-status", {
        method: "POST",
        body: supplierRef ? { orderId: supplierRef } : { transactionId: ref },
      });
      const code = errorCode(json);
      // GamesDrop's docs: a not-found lookup does NOT prove the order was never
      // accepted. Stay "unknown" so nobody resends or refunds by mistake; the
      // admin checks again later or looks at GamesDrop's transaction history.
      if (code && /NOT_FOUND/i.test(code)) {
        return {
          state: "unknown",
          message: "GamesDrop ยังไม่พบออเดอร์นี้ (ยังยืนยันไม่ได้ว่าไม่ได้ตัดเงิน) เช็กอีกครั้งภายหลัง หรือดูประวัติธุรกรรมใน partner.gamesdrop.io",
          raw: json,
        };
      }
      if (code) return { state: "unknown", message: describe(code), raw: json };
      return fromOrder(status, json, await gamesdropRate());
    } catch (error) {
      if (error instanceof UnknownOutcome) return { state: "unknown", message: `เชื่อมต่อ GamesDrop ไม่ได้: ${error.message}` };
      throw error;
    }
  },

  /** In baht when the owner set the rate (so the credit checks work), else in USD. */
  async balance() {
    const raw = await gamesdropBalance();
    if (!raw) return null;
    const rate = raw.currency === "USD" ? await gamesdropRate() : 0;
    return rate > 0 ? { amount: Math.round(raw.amount * rate * 100) / 100, currency: "THB" } : raw;
  },
};
