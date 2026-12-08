import type { SupplierAdapter } from "../fulfil";

/**
 * Pretend supplier for trying the flow on a dev machine (SUPPLIER_MOCK=1, never
 * in production). Product code "FAIL" fails, "SLOW" stays processing until it
 * is checked once, "LOST" is unknown; anything else succeeds. Balance 1,000.
 */
const seen = new Set<string>();
let credit = 1000;

export const mockSupplier: SupplierAdapter = {
  id: "mock",
  name: "SuperSix (ทดสอบ)",
  ready: () => true,
  notReadyReason: () => "",
  async placeOrder({ ref, productCode }) {
    if (productCode === "FAIL") return { state: "failed", message: "สินค้าหมด (ทดสอบ)" };
    if (productCode === "LOST") return { state: "unknown", message: "หมดเวลารอ (ทดสอบ)" };
    credit -= 30;
    if (productCode === "SLOW") return { state: "processing", supplierRef: `MOCK-${ref}`, message: "กำลังเติม" };
    return { state: "success", supplierRef: `MOCK-${ref}`, cost: 30, message: "OK" };
  },
  async checkOrder({ ref }) {
    if (seen.has(ref)) return { state: "success", supplierRef: `MOCK-${ref}`, message: "OK" };
    seen.add(ref);
    return { state: "processing", supplierRef: `MOCK-${ref}`, message: "กำลังเติม" };
  },
  async balance() {
    return { amount: credit, currency: "THB" };
  },
};
