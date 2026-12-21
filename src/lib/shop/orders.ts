import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { allowAction } from "@/lib/rate-limit";
import { razerLinkOf } from "./razer-link";
import { dashRangeOf } from "./dashboard";

/** Maintenance mode or outside open hours (shop-hours.ts): new payments are refused. */
async function blocked(userId: string, graceMinutes = 0) {
  const { paymentBlock } = await import("./store.server");
  return paymentBlock(userId, graceMinutes);
}
/** The same limit per visitor IP: guest checkout makes new users cheaply (rate-limit-ip.server.ts). */
async function fromIp(action: "order" | "link" | "renew" | "slip") {
  const { allowActionFromIp } = await import("../rate-limit-ip.server");
  return allowActionFromIp(action);
}
/** R coin needs a real account (guest checkout pays by QR only): coins on a guest could be lost. */
async function guest(userId: string) {
  const { isGuestUser } = await import("../auth/guest.server");
  return isGuestUser(userId);
}
/** Slip flows pay before the order exists: accept the order this long after closing. */
const SLIP_GRACE_MINUTES = 30;

import { ORDER_STATUSES, type OrderStatus } from "./types";

const str = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/** PromptPay QR for a package price, shown before the order exists. */
/** A typed box, untrimmed (password boxes keep their spaces); checkFieldValues trims the others. */
const fieldValue = (v: unknown) => (typeof v === "string" ? v.slice(0, 128) : "");

export const getPayQr = createServerFn({ method: "GET" })
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return { gameId: str(row.gameId, 64), packageId: str(row.packageId, 64) };
  })
  .handler(async ({ data }) => {
    const { getShopSettings } = await import("./store.server");
    const { hoursState } = await import("./shop-hours");
    const settings = await getShopSettings();
    if (settings.maintenance === "on" || !hoursState(settings, Date.now()).open) return null;
    const { packageQr } = await import("./orders.server");
    return packageQr(data.gameId, data.packageId);
  });

export const createOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return {
      gameId: str(row.gameId, 64),
      packageId: str(row.packageId, 64),
      fields: Array.isArray(row.fields) ? row.fields.slice(0, 5).map(fieldValue) : [],
      razerLink: razerLinkOf(row.razerLink),
      /** Admin test order: paying skipped (checked server-side). */
      test: row.test === true,
    };
  })
  .handler(async ({ data, context }) => {
    const { test, ...input } = data;
    if (!test) {
      const why = await blocked(context.userId, SLIP_GRACE_MINUTES);
      if (why) return { ok: false as const, error: why };
      if (!(await allowAction("order", context.userId)) || !(await fromIp("order"))) return { ok: false as const, error: "busy" as const };
    }
    const { createOrder: create, requireAdmin } = await import("./orders.server");
    if (test && !(await requireAdmin(context.userId).then(() => true, () => false))) return { ok: false as const, error: "forbidden" as const };
    return create(context.userId, input, test);
  });

/** Admin on the pay step: skip paying; the order becomes a test order. */
export const adminSkipPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str((data as { id?: unknown })?.id, 32) }))
  .handler(async ({ data, context }) => {
    const { adminSkipPayment: skip, requireAdmin } = await import("./orders.server");
    const email = await requireAdmin(context.userId);
    const { auditResult } = await import("@/lib/auth/admin-guard.server");
    return auditResult(email, "skipPayment", data.id, await skip(context.userId, data.id));
  });

/** /admin → ออเดอร์: send a paid test order for one pack. */
export const adminCreateTestOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return { gameId: str(row.gameId, 64), packageId: str(row.packageId, 64) };
  })
  .handler(async ({ data, context }) => {
    const { adminCreateTestOrder: create, requireAdmin } = await import("./orders.server");
    const email = await requireAdmin(context.userId);
    const { auditResult } = await import("@/lib/auth/admin-guard.server");
    return auditResult(email, "testOrder", `${data.gameId}/${data.packageId}`, await create(context.userId, data.gameId, data.packageId));
  });

/** Is automatic payment (PlernPay) on? Public: no secrets, just yes/no. */
export const getPayMode = createServerFn({ method: "GET" }).handler(async () => {
  const { plernPayConfigured } = await import("./plernpay.server");
  return { auto: plernPayConfigured() };
});

const orderInput = (data: unknown) => {
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    gameId: str(row.gameId, 64),
    packageId: str(row.packageId, 64),
    fields: Array.isArray(row.fields) ? row.fields.slice(0, 5).map(fieldValue) : [],
    razerLink: razerLinkOf(row.razerLink),
  };
};

/** Make the order and its PlernPay QR before the customer pays. */
export const startAutoOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(orderInput)
  .handler(async ({ data, context }) => {
    const why = await blocked(context.userId);
    if (why) return { ok: false as const, error: why };
    if (!(await allowAction("order", context.userId)) || !(await fromIp("order"))) return { ok: false as const, error: "busy" as const };
    const { startAutoOrder: start } = await import("./orders.server");
    return start(context.userId, data);
  });

/**
 * Pay with R coin (owner 2026-12-11). With `orderId`: an order already on the
 * pay step (PlernPay QR showing) is paid with coins instead. Without: the order
 * is made and paid in one go. Same shop-hours / maintenance / rate rules as QR.
 */
export const payWithCoins = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ ...orderInput(data), orderId: str((data as { orderId?: unknown })?.orderId, 32) }))
  .handler(async ({ data, context }) => {
    const why = await blocked(context.userId);
    if (why) return { ok: false as const, error: why };
    if (!(await allowAction("order", context.userId)) || !(await fromIp("order"))) return { ok: false as const, error: "busy" as const };
    if (await guest(context.userId)) return { ok: false as const, error: "account" as const };
    const { orderId, ...input } = data;
    const { payExistingWithCoins, startCoinOrder } = await import("./orders.server");
    return orderId ? payExistingWithCoins(context.userId, orderId) : startCoinOrder(context.userId, input);
  });

/**
 * Step 2 of link games (owner 2026-12-21): is this pasted Razer link usable? Says why not
 * ("format" / "used") before the customer pays. No sign-in needed yet; limited per IP.
 */
export const checkRazerLink = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({ link: razerLinkOf((data as { link?: unknown })?.link) }))
  .handler(async ({ data }) => {
    if (!data.link) return { ok: false as const, error: "format" as const };
    if (!(await fromIp("link"))) return { ok: false as const, error: "busy" as const };
    const { razerLinkInUse } = await import("./orders.server");
    // Before sign-in: only links already paid / sent count (an unpaid try is checked again at paying).
    const used = await razerLinkInUse(null, [data.link]);
    return used ? { ok: false as const, error: "used" as const } : { ok: true as const };
  });

export const setOrderLink = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return { id: str(row.id, 32), link: razerLinkOf(row.link) };
  })
  .handler(async ({ data, context }) => {
    if (!(await allowAction("link", context.userId)) || !(await fromIp("link"))) return { ok: false as const, error: "busy" as const };
    const { setOrderLink: save } = await import("./orders.server");
    return save(context.userId, data.id, data.link);
  });

/** Cart checkout: one order + one QR for every pack in the cart. */
export const checkoutCart = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    const lines = (Array.isArray(row.lines) ? row.lines : []).slice(0, 50).flatMap((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>;
      const qty = Math.round(Number(line.qty));
      const gameId = str(line.gameId, 64);
      const packageId = str(line.packageId, 64);
      return gameId && packageId && qty >= 1 && qty <= 99 ? [{ gameId, packageId, qty }] : [];
    });
    const fields: Record<string, string[]> = {};
    const rawFields = row.fields && typeof row.fields === "object" ? (row.fields as Record<string, unknown>) : {};
    for (const [gameId, values] of Object.entries(rawFields).slice(0, 50)) {
      if (Array.isArray(values)) fields[str(gameId, 64)] = values.slice(0, 5).map(fieldValue);
    }
    return { lines, fields, payWith: row.payWith === "rcoin" ? ("rcoin" as const) : ("qr" as const) };
  })
  .handler(async ({ data, context }) => {
    const why = await blocked(context.userId);
    if (why) return { ok: false as const, error: why };
    if (!(await allowAction("order", context.userId)) || !(await fromIp("order"))) return { ok: false as const, error: "busy" as const };
    if (data.payWith === "rcoin" && (await guest(context.userId))) return { ok: false as const, error: "account" as const };
    const { createCartOrder } = await import("./orders.server");
    const { payWith, ...input } = data;
    return createCartOrder(context.userId, input, payWith);
  });

/** Cart orders: the Razer links, one per pack of each link game (links[line][n]). */
export const setCartLinks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    const links = (Array.isArray(row.links) ? row.links : [])
      .slice(0, 50)
      .map((line) => (Array.isArray(line) ? line.slice(0, 99).map((l) => razerLinkOf(l)) : []));
    return { id: str(row.id, 32), links };
  })
  .handler(async ({ data, context }) => {
    if (!(await allowAction("link", context.userId)) || !(await fromIp("link"))) return { ok: false as const, error: "busy" as const };
    const { setCartLinks: save } = await import("./orders.server");
    return save(context.userId, data.id, data.links);
  });

export const renewPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str((data as { id?: unknown })?.id, 32) }))
  .handler(async ({ data, context }) => {
    const why = await blocked(context.userId);
    if (why) return { ok: false as const, error: why };
    if (!(await allowAction("renew", context.userId)) || !(await fromIp("renew"))) return { ok: false as const, error: "busy" as const };
    const { renewPayment: renew } = await import("./orders.server");
    return renew(context.userId, data.id);
  });

export const getOrder = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str((data as { id?: unknown })?.id, 32) }))
  .handler(async ({ data, context }) => {
    const { getOrderView } = await import("./orders.server");
    return getOrderView(context.userId, data.id);
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listMyOrders: load } = await import("./orders.server");
    return load(context.userId);
  });

export const submitSlip = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    const imageHash = str(row.imageHash, 64).toLowerCase();
    const image = typeof row.image === "string" ? row.image.replace(/\s/g, "") : "";
    const valid =
      /^[a-f0-9]{64}$/.test(imageHash) &&
      image.length >= 100 &&
      image.length <= 1_600_000 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(image);
    return { id: str(row.id, 32), imageHash: valid ? imageHash : "", image: valid ? image : "" };
  })
  .handler(async ({ data, context }) => {
    if (!(await allowAction("slip", context.userId)) || !(await fromIp("slip"))) return { ok: false as const, error: "busy" as const };
    if (!data.imageHash) return { ok: false as const, error: "invalid" as const };
    const { attachSlip } = await import("./orders.server");
    return attachSlip(context.userId, data.id, data.imageHash, data.image);
  });

export const amIAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { isAdminUser } = await import("./orders.server");
    return isAdminUser(context.userId);
  });

const CHANNEL_IDS = ["W", "L", "D"] as const;
type ChannelId = (typeof CHANNEL_IDS)[number];
const channelOf = (value: unknown): ChannelId | null =>
  (CHANNEL_IDS as readonly string[]).includes(String(value)) ? (value as ChannelId) : null;

function orderFilter(data: unknown) {
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    status: (ORDER_STATUSES as string[]).includes(String(row.status))
      ? (row.status as OrderStatus)
      : ("all" as const),
    channel: channelOf(row.channel) ?? ("all" as const),
  };
}

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(orderFilter)
  .handler(async ({ data, context }) => {
    const { adminListOrders: load } = await import("./orders.server");
    return load(context.userId, data);
  });

export const adminExportCsv = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(orderFilter)
  .handler(async ({ data, context }) => {
    const { adminExportCsv: run, requireAdmin } = await import("./orders.server");
    const email = await requireAdmin(context.userId);
    const { auditResult } = await import("@/lib/auth/admin-guard.server");
    const csv = await run(context.userId, data);
    await auditResult(email, "exportCsv", JSON.stringify(data).slice(0, 200), null);
    return csv;
  });

export const adminSalesSummary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { adminSalesSummary: run } = await import("./orders.server");
    return run(context.userId);
  });

export const adminDashboard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ range: dashRangeOf((data as { range?: unknown } | null)?.range) }))
  .handler(async ({ data, context }) => {
    const { adminDashboard: run } = await import("./orders.server");
    return run(context.userId, data.range);
  });

export const adminCreateOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    const quantity = Math.max(1, Math.min(999, Math.round(Number(row.quantity) || 1)));
    const unitPrice = row.unitPrice == null || row.unitPrice === "" ? null : Number(row.unitPrice);
    const room = str(row.orderRoom, 300);
    return {
      channel: channelOf(row.channel) ?? "W",
      gameId: str(row.gameId, 64),
      packageId: str(row.packageId, 64),
      quantity,
      unitPrice: unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : null,
      playerId: str(row.playerId, 64),
      serverId: str(row.serverId, 32),
      customerName: str(row.customerName, 100),
      customerContact: str(row.customerContact, 100),
      orderRoom: /^https:\/\//i.test(room) ? room : "",
      note: str(row.note, 300),
      done: row.done === true,
      bankChecked: row.bankChecked === true,
      bonusCredit: row.bonusCredit === true,
    };
  })
  .handler(async ({ data, context }) => {
    const { adminCreateOrder: create } = await import("./orders.server");
    return create(context.userId, data);
  });

export const adminSetBonus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return { id: str(row.id, 32), bonusCredit: row.bonusCredit === true };
  })
  .handler(async ({ data, context }) => {
    const { adminSetBonus: set } = await import("./orders.server");
    return set(context.userId, data.id, data.bonusCredit);
  });

export const adminSetStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    const status = String(row.status);
    if (!(ORDER_STATUSES as string[]).includes(status)) throw new Error("Bad status");
    return {
      id: str(row.id, 32),
      status: status as OrderStatus,
      note: str(row.note, 300),
      bankChecked: row.bankChecked === true,
    };
  })
  .handler(async ({ data, context }) => {
    const { adminSetStatus: set } = await import("./orders.server");
    return set(context.userId, data.id, data.status, data.note, data.bankChecked);
  });

export const adminSlipImage = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str((data as { id?: unknown })?.id, 32) }))
  .handler(async ({ data, context }) => {
    const { adminSlipImage: load } = await import("./orders.server");
    return load(context.userId, data.id);
  });

/** /admin → ออเดอร์ → "ดูรหัสผ่าน" (ID/PASS games). POST so the answer is never cached. */
export const adminRevealSecrets = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str((data as { id?: unknown })?.id, 32) }))
  .handler(async ({ data, context }) => {
    const { adminRevealSecrets: reveal } = await import("./orders.server");
    return reveal(context.userId, data.id);
  });
