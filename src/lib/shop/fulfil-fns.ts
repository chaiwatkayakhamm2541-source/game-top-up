import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

/** Admin server functions for automatic top-up through the supplier (fulfil.server.ts). */

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const obj = (data: unknown) => (data && typeof data === "object" ? (data as Record<string, unknown>) : {});

async function admin(userId: string) {
  const { requireAdmin } = await import("./orders.server");
  return requireAdmin(userId);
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
    const rate = Math.round(Number(row.gamesdropRate) * 10000) / 10000;
    return {
      // Baht per USD of GamesDrop balance; outside 10-100 = not set.
      gamesdropRate: Number.isFinite(rate) && rate >= 10 && rate <= 100 ? rate : 0,
      autoFulfil: row.autoFulfil === true,
      autoFulfilMode: row.autoFulfilMode === "payment" ? ("payment" as const) : ("admin" as const),
      supplierMinBalance: Number.isFinite(min) ? Math.min(1_000_000, Math.max(0, min)) : 0,
    };
  })
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { allSuppliers } = await import("./suppliers/index.server");
    const { saveSettings } = await import("./store.server");
    await saveSettings({ gamesdropRate: String(data.gamesdropRate) } as never);
    // Can't switch on before at least one supplier's API is connected.
    if (data.autoFulfil && !allSuppliers().some((s) => s.ready())) return { ok: false as const, error: "supplier" as const };
    await saveSettings({
      autoFulfil: data.autoFulfil ? "on" : "off",
      autoFulfilMode: data.autoFulfilMode,
      supplierMinBalance: String(data.supplierMinBalance),
    } as never);
    return { ok: true as const };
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
    return send(email, data.id, data.bankChecked);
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
    return mark(email, data.attemptId);
  });

export const adminFulfilLog = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 32) }))
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { fulfilLog } = await import("./fulfil.server");
    return fulfilLog(data.id);
  });

/** /admin: today's GamesDrop price for one offer ("gd:1234" or "1234"), in USD and baht. */
export const adminGamesdropQuote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ code: str(obj(data).code, 40) }))
  .handler(async ({ data, context }) => {
    await admin(context.userId);
    const { gamesdropOfferId, toBaht } = await import("./suppliers/gamesdrop");
    const offerId = gamesdropOfferId(/^\d+$/.test(data.code) ? `gd:${data.code}` : data.code);
    if (!offerId) return { ok: false as const, error: "รหัสต้องเป็น gd:<เลข> เช่น gd:1234" };
    const { gamesdrop, gamesdropQuote, gamesdropRate } = await import("./suppliers/gamesdrop.server");
    if (!gamesdrop.ready()) return { ok: false as const, error: gamesdrop.notReadyReason() };
    const r = await gamesdropQuote(offerId);
    if (!r.ok) return { ok: false as const, error: `GamesDrop: ${r.error}` };
    const rate = await gamesdropRate();
    return {
      ok: true as const,
      offerId,
      price: r.quote.price,
      currency: r.quote.currency,
      baht: toBaht(r.quote.price, rate),
      returnsCode: r.quote.returnsCode,
      needsServer: r.quote.needsServer,
    };
  });

/** /admin: buy GamesDrop's free test offer 999 to prove the token and the flow work. */
export const adminGamesdropTest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { gamesdrop, gamesdropTestOrder } = await import("./suppliers/gamesdrop.server");
    if (!gamesdrop.ready()) return { ok: false as const, step: "token", error: gamesdrop.notReadyReason() };
    return gamesdropTestOrder();
  });
