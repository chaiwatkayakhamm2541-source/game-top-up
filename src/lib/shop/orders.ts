import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { ORDER_STATUSES, type OrderStatus } from "./types";

const str = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export const createOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = (data ?? {}) as Record<string, unknown>;
    return {
      gameId: str(row.gameId, 64),
      packageId: str(row.packageId, 64),
      playerId: str(row.playerId, 64),
      serverId: str(row.serverId, 32),
    };
  })
  .handler(async ({ data, context }) => {
    const { createOrder: create } = await import("./orders.server");
    return create(context.userId, data);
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

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const status = (data as { status?: unknown })?.status;
    return {
      status: (ORDER_STATUSES as string[]).includes(String(status))
        ? (status as OrderStatus)
        : ("all" as const),
    };
  })
  .handler(async ({ data, context }) => {
    const { adminListOrders: load } = await import("./orders.server");
    return load(context.userId, data.status);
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
