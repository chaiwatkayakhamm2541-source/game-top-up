/**
 * Pure helpers for the GamesDrop Partner API (https://gamesdrop.io/th/docs/partner-api).
 * Tested without network or database; the calls live in gamesdrop.server.ts.
 *
 * A pack goes to GamesDrop when its supplier code (/admin → เกมและราคา) is
 * "gd:<offerId>", e.g. "gd:1234". Any other code goes to SuperSix as before.
 */
import type { SupplierState, SupplierTarget } from "../fulfil";

export const GD_PREFIX = "gd:";

/** "gd:1234" → 1234; anything else → null. */
export function gamesdropOfferId(code: string): number | null {
  const raw = code.trim().toLowerCase();
  if (!raw.startsWith(GD_PREFIX)) return null;
  const id = Number(raw.slice(GD_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export const isGamesdropCode = (code: string) => code.trim().toLowerCase().startsWith(GD_PREFIX);

/** Their answers are sometimes wrapped in { data }. */
export function unwrap(json: unknown): Record<string, unknown> {
  if (!json || typeof json !== "object") return {};
  const root = json as Record<string, unknown>;
  const data = root.data;
  if (data && typeof data === "object" && !Array.isArray(data) && !("error" in root && root.error)) {
    return data as Record<string, unknown>;
  }
  return root;
}

/** The error code in a body, also when HTTP is 200 (test offer 999 does this). */
export function errorCode(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const err = (json as Record<string, unknown>).error;
  if (!err) return null;
  if (typeof err === "string") return err.slice(0, 60);
  if (typeof err === "object") {
    const code = (err as Record<string, unknown>).code ?? (err as Record<string, unknown>).message;
    return code == null ? "ERROR" : String(code).slice(0, 60);
  }
  return "ERROR";
}

/** Errors that mean the order was surely NOT placed (nothing charged). */
const NOT_PLACED = new Set([
  "INVALID_TOKEN",
  "PERMISSION_DENIED",
  "INVALID_REQUEST_BODY",
  "OFFER_NOT_FOUND",
  "OUT_OF_STOCK",
  "WRONG_PRICE",
  "INSUFFICIENT_BALANCE",
  "NOT_ENOUGH_BALANCE",
]);

export const ERROR_TEXT: Record<string, string> = {
  INVALID_TOKEN: "Token ของ GamesDrop ไม่ถูกต้อง (เช็ก GAMESDROP_TOKEN ใน Cloudflare)",
  PERMISSION_DENIED: "บัญชี GamesDrop ไม่มีสิทธิ์ซื้อสินค้านี้",
  INVALID_REQUEST_BODY: "ข้อมูลที่ส่งไม่ครบหรือผิดรูปแบบ",
  OFFER_NOT_FOUND: "ไม่พบสินค้าหรือของหมด",
  OUT_OF_STOCK: "ของหมด",
  WRONG_PRICE: "ราคาเปลี่ยนระหว่างสั่ง ลองส่งใหม่",
  TRANSACTION_DUPLICATE: "เลขอ้างอิงซ้ำ (อาจสั่งไปแล้ว) กดเช็กสถานะ",
  SERVICE_UNAVAILABLE: "GamesDrop ขัดข้องชั่วคราว",
};

/** Their order status → ours. Unknown words stay "processing" (never assume failure). */
export function mapStatus(raw: unknown): SupplierState {
  const s = String(raw ?? "").trim().toUpperCase();
  if (s === "COMPLETED" || s === "DELIVERED") return "success";
  if (s === "CANCELED" || s === "CANCELLED" || s === "FAILED" || s === "REFUND" || s === "REFUNDED") return "failed";
  if (!s) return "unknown";
  return "processing";
}

/** What an error answer means for an order we just tried to place. */
export function stateForError(code: string, httpStatus: number): SupplierState {
  if (code === "TRANSACTION_DUPLICATE") return "unknown"; // may already exist: check, never resend
  if (NOT_PLACED.has(code)) return "failed";
  if (httpStatus >= 500 || code === "SERVICE_UNAVAILABLE") return "unknown";
  return httpStatus >= 400 ? "failed" : "unknown";
}

const SERVER_LABEL = /เซิร์ฟ|โซน|server|zone/i;
const SECRET_LABEL = /pass|รหัสผ่าน|password|pwd/i;

export type GameCustomer = { gameUserId: string; gameServerId?: string };

/**
 * UID games only: first box = player ID, a box called server / zone = server.
 * Razer links and ID/PASS games can't go to GamesDrop.
 */
export function customerFrom(target: SupplierTarget): GameCustomer | { error: string } {
  if (target.kind !== "uid") return { error: "GamesDrop รับเฉพาะเกมที่เติมด้วย UID (ไม่รับลิงก์ Razer)" };
  if (target.fields.some((f) => SECRET_LABEL.test(f.label))) {
    return { error: "GamesDrop ไม่รับเกมแบบ ID/PASS ใช้ SuperSix หรือเติมเอง" };
  }
  const server = target.fields.find((f) => SERVER_LABEL.test(f.label));
  const user = target.fields.find((f) => f !== server && f.value.trim());
  if (!user) return { error: "ไม่มี Player ID" };
  return {
    gameUserId: user.value.trim().slice(0, 64),
    ...(server?.value.trim() ? { gameServerId: server.value.trim().slice(0, 64) } : {}),
  };
}

export type Quote = {
  price: number;
  currency: string;
  returnsCode: boolean;
  needsUser: boolean;
  needsServer: boolean;
  /** find-one says this offer can't be activated for our country (countryCompatibility "blocked"). */
  blocked: boolean;
  /** find-one says it can't be bought right now (available / canFulfillQuantity false). */
  unavailable: boolean;
};

/** find-one answer → the unit price to pay and what the offer needs. */
export function parseQuote(json: unknown): Quote | null {
  if (errorCode(json)) return null;
  const d = unwrap(json);
  const price = Number(d.price ?? d.unitPrice);
  if (!Number.isFinite(price) || price <= 0) return null;
  const currency = typeof d.currency === "string" ? d.currency : String((d.currency as { code?: unknown })?.code ?? "USD");
  return {
    price,
    currency: currency.toUpperCase().slice(0, 8),
    returnsCode: d.isReturnDataForCustomer === true,
    needsUser: d.isRequiredGameUserId === true,
    needsServer: d.isRequiredGameServerId === true,
    blocked: String(d.countryCompatibility ?? "").toLowerCase() === "blocked",
    unavailable: d.available === false || d.canFulfillQuantity === false,
  };
}

/** balance answer → amount + currency code. */
export function parseBalance(json: unknown): { amount: number; currency: string } | null {
  if (errorCode(json)) return null;
  const d = unwrap(json);
  const amount = Number(d.balance);
  if (!Number.isFinite(amount)) return null;
  const c = d.currency;
  const currency = typeof c === "string" ? c : String((c as { code?: unknown })?.code ?? "USD");
  return { amount, currency: currency.toUpperCase().slice(0, 8) };
}

/**
 * Why we must not buy at this quote, or null if it's fine. The balance is USD,
 * so a quote in another currency can't be turned into baht safely; with no
 * baht rate set, the no-loss check can't run, so we don't buy either.
 */
export function quoteProblem(quote: Quote, thbPerUsd: number): string | null {
  if (quote.returnsCode) return "สินค้านี้ GamesDrop ส่งเป็นโค้ด ร้านส่งโค้ดให้ลูกค้าอัตโนมัติไม่ได้ ใช้เฉพาะแบบเติมตรง";
  if (quote.unavailable) return "GamesDrop: สินค้านี้ซื้อไม่ได้ตอนนี้ (ของหมดหรือปิดขาย)";
  if (quote.blocked) return "GamesDrop: สินค้านี้ใช้กับประเทศไทยไม่ได้ (countryCompatibility = blocked)";
  if (quote.currency !== "USD") return `GamesDrop ตอบราคาเป็น ${quote.currency} ไม่ใช่ USD คิดทุนเป็นบาทไม่ได้ จึงไม่ซื้อ`;
  if (!(thbPerUsd > 0)) return "ยังไม่ได้ตั้งเรทบาทต่อ USD ของ GamesDrop (/admin → ตั้งค่าร้าน) จึงเช็กกำไรไม่ได้ ไม่ซื้อ";
  return null;
}

/** USD price → baht with the owner's rate (0 = unknown → null). */
export function toBaht(price: number, thbPerUsd: number): number | null {
  if (!(thbPerUsd > 0) || !(price > 0)) return null;
  return Math.round(price * thbPerUsd * 100) / 100;
}

/** Would buying at this price cost more than the customer paid for the pack? */
export function overPrice(costBaht: number | null, salePrice: number | null): boolean {
  return costBaht != null && salePrice != null && salePrice > 0 && costBaht > salePrice;
}
