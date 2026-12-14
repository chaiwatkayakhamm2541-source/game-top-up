import type { SupplierAdapter } from "../fulfil";
import { gamesdrop } from "./gamesdrop.server";
import { isGamesdropCode } from "./gamesdrop";
import { mockSupplier } from "./mock.server";
import { supersix } from "./supersix.server";
import { isProductionDeploy } from "@/lib/runtime";

/** The main supplier (SuperSix). SUPPLIER_MOCK=1 (not on production) swaps in the pretend one. */
export function getSupplier(): SupplierAdapter {
  const production = isProductionDeploy();
  if (!production && process.env.SUPPLIER_MOCK?.trim() === "1") return mockSupplier;
  return supersix;
}

/** The supplier for one pack: "gd:<offerId>" → GamesDrop, any other code → the main supplier. */
export function supplierForCode(code: string): SupplierAdapter {
  return isGamesdropCode(code) ? gamesdrop : getSupplier();
}

/** The supplier an earlier attempt went to (supplier_orders.supplier). */
export function supplierById(id: string): SupplierAdapter | null {
  if (id === gamesdrop.id) return gamesdrop;
  const main = getSupplier();
  if (id === main.id) return main;
  if (id === supersix.id) return supersix;
  return null;
}

/** Every supplier the shop can use, main first. */
export function allSuppliers(): SupplierAdapter[] {
  return [getSupplier(), gamesdrop];
}
