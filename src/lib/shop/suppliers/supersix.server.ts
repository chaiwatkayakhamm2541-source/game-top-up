import type { SupplierAdapter, SupplierResult, SupplierTarget } from "../fulfil";

/**
 * SuperSix order API (reseller.supersix-shop.com, prepaid credit).
 *
 * WAITING FOR SUPERSIX: the owner has asked for the order API key + docs. Until
 * then this client is a stub: `ready()` is false, so nothing is ever sent and
 * every order goes to the admins as today. When the docs arrive:
 *   1. fill in the three TODO calls below (paths, body fields, how the answer
 *      says success / processing / failed),
 *   2. set IMPLEMENTED = true,
 *   3. put the key in Vercel → Settings → Environment Variables as
 *      SUPERSIX_API_KEY (and SUPERSIX_API_URL if it isn't the default), never in git.
 * Vercel has no fixed outgoing IP: if SuperSix only accepts whitelisted IPs,
 * the calls need a fixed-IP proxy (or Vercel Secure Compute).
 */
const IMPLEMENTED = false;

const DEFAULT_URL = "https://api.supersix-shop.com";

function apiKey() {
  return process.env.SUPERSIX_API_KEY?.trim() ?? "";
}

function baseUrl() {
  return (process.env.SUPERSIX_API_URL?.trim() || DEFAULT_URL).replace(/\/+$/, "");
}

/** Thrown when we can't tell whether the supplier got the request (timeout, network). */
class UnknownOutcome extends Error {}

async function call(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: init.method,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        // TODO(SuperSix docs): header name / scheme for the key.
        authorization: `Bearer ${apiKey()}`,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20000),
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

/** HTTP status → our state when the body doesn't say. 5xx may have gone through: unknown. */
function byStatus(status: number): SupplierResult["state"] {
  if (status >= 500) return "unknown";
  if (status >= 400) return "failed";
  return "processing";
}

function targetBody(target: SupplierTarget) {
  // TODO(SuperSix docs): field names for a Razer Gold link / a game UID.
  return target.kind === "link"
    ? { link: target.url }
    : { account: Object.fromEntries(target.fields.map((f) => [f.label, f.value])) };
}

/** TODO(SuperSix docs): read success / processing / failed + their order id from the answer. */
function parseOrder(status: number, json: unknown): SupplierResult {
  const body = (json ?? {}) as Record<string, unknown>;
  const data = (body.data ?? {}) as Record<string, unknown>;
  const raw = String(data.status ?? body.status ?? "").toLowerCase();
  const state: SupplierResult["state"] = ["success", "completed", "done"].includes(raw)
    ? "success"
    : ["failed", "error", "cancelled", "refunded"].includes(raw)
      ? "failed"
      : ["pending", "processing", "queued"].includes(raw)
        ? "processing"
        : byStatus(status);
  return {
    state,
    supplierRef: data.id != null ? String(data.id) : data.order_id != null ? String(data.order_id) : null,
    cost: Number.isFinite(Number(data.cost)) ? Number(data.cost) : null,
    message: String(body.message ?? data.message ?? `HTTP ${status}`).slice(0, 300),
    raw: json,
  };
}

export const supersix: SupplierAdapter = {
  id: "supersix",
  name: "SuperSix",
  ready: () => IMPLEMENTED && Boolean(apiKey()),
  notReadyReason: () =>
    !IMPLEMENTED
      ? "รอเอกสาร API จาก SuperSix (ยังไม่ได้เขียนตัวเชื่อม)"
      : !apiKey()
        ? "ยังไม่ได้ใส่ SUPERSIX_API_KEY ใน Cloudflare"
        : "",

  async placeOrder({ ref, productCode, target }) {
    try {
      // TODO(SuperSix docs): path + body.
      const { status, json } = await call("/storefront/api/orders", {
        method: "POST",
        body: { reference: ref, product_code: productCode, ...targetBody(target) },
      });
      return parseOrder(status, json);
    } catch (error) {
      if (error instanceof UnknownOutcome) return { state: "unknown", message: `เชื่อมต่อไม่ได้: ${error.message}` };
      throw error;
    }
  },

  async checkOrder({ ref, supplierRef }) {
    try {
      // TODO(SuperSix docs): lookup by their id or by our reference.
      const path = supplierRef
        ? `/storefront/api/orders/${encodeURIComponent(supplierRef)}`
        : `/storefront/api/orders?reference=${encodeURIComponent(ref)}`;
      const { status, json } = await call(path, { method: "GET" });
      // "Not found" on a lookup by our ref = it never arrived.
      if (status === 404 && !supplierRef) return { state: "failed", message: "SuperSix ไม่พบออเดอร์นี้", raw: json };
      return parseOrder(status, json);
    } catch (error) {
      if (error instanceof UnknownOutcome) return { state: "unknown", message: `เชื่อมต่อไม่ได้: ${error.message}` };
      throw error;
    }
  },

  async balance() {
    try {
      // TODO(SuperSix docs): balance path + field.
      const { status, json } = await call("/storefront/api/balance", { method: "GET" });
      if (status !== 200) return null;
      const data = ((json as Record<string, unknown>)?.data ?? json) as Record<string, unknown>;
      const amount = Number(data?.balance ?? data?.credit);
      return Number.isFinite(amount) ? { amount, currency: "THB" } : null;
    } catch {
      return null;
    }
  },
};
