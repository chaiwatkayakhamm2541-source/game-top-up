import type { SupplierAdapter } from "../fulfil";
import { mockSupplier } from "./mock.server";
import { supersix } from "./supersix.server";
import { isProductionDeploy } from "@/lib/runtime";

/** The supplier orders go to. SUPPLIER_MOCK=1 (not on production) swaps in the pretend one. */
export function getSupplier(): SupplierAdapter {
  const production = isProductionDeploy();
  if (!production && process.env.SUPPLIER_MOCK?.trim() === "1") return mockSupplier;
  return supersix;
}
