import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

/** Admin server functions for automatic top-up through the supplier (fulfil.server.ts). */

const str = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const obj = (data: unknown) =>
  data && typeof data === "object" ? (data as Record<string, unknown>) : {};

async function admin(userId: string) {
  const { requireAdmin } = await import("./orders.server");
  return requireAdmin(userId);
}

async function log<T>(email: string, action: string, detail: string, result: T) {
  const { auditResult } = await import("@/lib/auth/admin-guard.server");
  return auditResult(email, action, detail, result);
}

export const adminSupplierStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ balance: obj(data).balance === true }))
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { supplierStatus } = await import("./fulfil.server");
    return supplierStatus(data.balance);
  });

export const adminSaveFulfilSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    const min = Math.round(Number(row.supplierMinBalance));
    return {
      autoFulfil: row.autoFulfil === true,
      autoFulfilMode: row.autoFulfilMode === "payment" ? ("payment" as const) : ("admin" as const),
      supplierMinBalance: Number.isFinite(min) ? Math.min(1_000_000, Math.max(0, min)) : 0,
    };
  })
  .handler(async ({ data, context }) => {
    const email = await admin(context.userId);
    const detail = `autoFulfil=${data.autoFulfil ? "on" : "off"} mode=${data.autoFulfilMode} min=${data.supplierMinBalance}`;
    const { getSupplier } = await import("./suppliers/index.server");
    // Can't switch on before the supplier's API is connected.
    if (data.autoFulfil && !getSupplier().ready()) {
      return log(email, "fulfilSettings", detail, {
        ok: false as const,
        error: "supplier" as const,
      });
    }
    const { saveSettings } = await import("./store.server");
    await saveSettings({
      autoFulfil: data.autoFulfil ? "on" : "off",
      autoFulfilMode: data.autoFulfilMode,
      supplierMinBalance: String(data.supplierMinBalance),
    } as never);
    return log(email, "fulfilSettings", detail, { ok: true as const });
  });

/** "เงินเข้าแล้ว → ส่ง SuperSix" and "ส่งใหม่" (failed packs only). */
export const adminSendToSupplier = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    return { id: str(row.id, 32), bankChecked: row.bankChecked === true };
  })
  .handler(async ({ data, context }) => {
    const email = await admin(context.userId);
    const { adminSendToSupplier: send } = await import("./fulfil.server");
    return log(email, "sendSupplier", data.id, await send(email, data.id, data.bankChecked));
  });

export const adminRefreshFulfil = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 32) }))
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { refreshFulfil } = await import("./fulfil.server");
    return { ok: true as const, state: await refreshFulfil(data.id, true) };
  });

/** An "unknown" pack the admin confirmed SuperSix did NOT top up: allowed to be sent again. */
export const adminMarkAttemptFailed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ attemptId: Math.round(Number(obj(data).attemptId)) || 0 }))
  .handler(async ({ data, context }) => {
    const email = await admin(context.userId);
    const { adminMarkAttemptFailed: mark } = await import("./fulfil.server");
    return log(email, "attemptFailed", String(data.attemptId), await mark(email, data.attemptId));
  });

export const adminFulfilLog = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 32) }))
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { fulfilLog } = await import("./fulfil.server");
    return fulfilLog(data.id);
  });
