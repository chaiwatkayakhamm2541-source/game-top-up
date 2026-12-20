import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { allowAction } from "@/lib/rate-limit";
import { parseTopupAmount, type WalletTopupStatus } from "./wallet";

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const obj = (data: unknown) => (data && typeof data === "object" ? (data as Record<string, unknown>) : {});

/** Balance shown next to the R coin in the header. */
export const getMyWallet = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { walletBalance, listMyTopups, listMyLedger } = await import("./wallet.server");
    const [balance, topups, ledger] = await Promise.all([
      walletBalance(context.userId),
      listMyTopups(context.userId),
      listMyLedger(context.userId),
    ]);
    return { balance, topups, ledger };
  });

export const createWalletTopup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ amount: parseTopupAmount(obj(data).amount) }))
  .handler(async ({ data, context }) => {
    if (data.amount == null) return { ok: false as const, error: "amount" as const };
    const { isGuestUser } = await import("../auth/guest.server");
    if (await isGuestUser(context.userId)) return { ok: false as const, error: "account" as const };
    const { paymentBlock } = await import("./store.server");
    const why = await paymentBlock(context.userId);
    if (why) return { ok: false as const, error: why };
    if (!(await allowAction("wallet", context.userId))) return { ok: false as const, error: "busy" as const };
    const { createWalletTopup: create } = await import("./wallet.server");
    return create(context.userId, data.amount);
  });

export const getWalletTopup = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 32) }))
  .handler(async ({ data, context }) => {
    const { getWalletTopup: load } = await import("./wallet.server");
    return load(context.userId, data.id);
  });

export const submitWalletSlip = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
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
    if (!(await allowAction("wallet", context.userId))) return { ok: false as const, error: "busy" as const };
    if (!data.imageHash) return { ok: false as const, error: "invalid" as const };
    const { attachWalletSlip } = await import("./wallet.server");
    return attachWalletSlip(context.userId, data.id, data.imageHash, data.image);
  });

export const adminListTopups = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const status = obj(data).status;
    const known: WalletTopupStatus[] = ["pending", "credited", "rejected"];
    return { status: known.includes(status as WalletTopupStatus) ? (status as WalletTopupStatus) : ("all" as const) };
  })
  .handler(async ({ data, context }) => {
    const { adminListTopups: list } = await import("./wallet.server");
    return list(context.userId, data.status);
  });

export const adminTopupSlip = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 32) }))
  .handler(async ({ data, context }) => {
    const { adminTopupSlip: load } = await import("./wallet.server");
    return load(context.userId, data.id);
  });

export const adminDecideTopup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    const amount = typeof row.amount === "number" && Number.isFinite(row.amount) ? row.amount : null;
    return { id: str(row.id, 32), approve: row.approve === true, bankConfirmed: row.bankConfirmed === true, amount };
  })
  .handler(async ({ data, context }) => {
    const { adminDecideTopup: decide } = await import("./wallet.server");
    return decide(context.userId, data.id, data.approve, data.bankConfirmed, data.amount);
  });

export const adminFindUsers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ q: str(obj(data).q, 80) }))
  .handler(async ({ data, context }) => {
    const { adminFindUsers: find } = await import("./wallet.server");
    return find(context.userId, data.q);
  });

export const adminAdjustCoins = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    return {
      userId: str(row.userId, 64),
      amount: typeof row.amount === "number" && Number.isFinite(row.amount) ? row.amount : null,
      note: str(row.note, 200),
      requestId: str(row.requestId, 64),
    };
  })
  .handler(async ({ data, context }) => {
    const { adminAdjustCoins: adjust } = await import("./wallet.server");
    return adjust(context.userId, data.userId, data.amount, data.note, data.requestId);
  });

export const adminListAdjustments = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { adminListAdjustments: list } = await import("./wallet.server");
    return list(context.userId);
  });
