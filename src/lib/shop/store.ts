import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { parseFieldsText, topupTypeOf } from "./game-fields";
import { packImage } from "./pack-display";
import { normalizeTime } from "./shop-hours";
import { DEFAULT_SETTINGS, type ShopSettings } from "./types";
import { siteOrigin } from "@/lib/site-origin";

const str = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const int = (value: unknown, min: number, max: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
const money = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10000) / 10000 : 0;
};
const moneyOrNull = (value: unknown) => (value == null || value === "" ? null : money(value));
/** Image path on this site ("/games/x.webp") or an https URL; anything else is dropped. */
const assetUrl = (value: unknown) => {
  const text = str(value, 300);
  return /^\/[\w./-]+$/.test(text) || /^https:\/\/[^\s"'<>]+$/i.test(text) ? text : "";
};
const obj = (data: unknown) =>
  data && typeof data === "object" ? (data as Record<string, unknown>) : {};

async function admin(userId: string) {
  const { requireAdmin } = await import("./orders.server");
  return requireAdmin(userId);
}

/** Run an admin change, then write it to the admin log with its outcome (refused ones too). */
async function logged<T>(
  userId: string,
  action: string,
  detail: string | undefined,
  run: (me: string) => Promise<T>,
) {
  const me = await admin(userId);
  const result = await run(me);
  const failed = result && typeof result === "object" && (result as { ok?: unknown }).ok === false;
  const outcome = failed ? ` ✗ ${String((result as { error?: unknown }).error ?? "")}` : "";
  const { auditAdmin } = await import("@/lib/auth/admin-guard.server");
  await auditAdmin(me, action, `${detail ?? ""}${outcome}`.trim() || undefined);
  return result;
}

/** What a settings save changes, for the admin log (money keys spelled out, never the webhook URL). */
async function settingsChanges(data: Record<string, unknown>) {
  const { getShopSettings, getPaymentSettings } = await import("./store.server");
  const before = { ...(await getShopSettings()), ...(await getPaymentSettings()) } as Record<
    string,
    unknown
  >;
  const changed = Object.keys(data).filter(
    (k) => JSON.stringify(data[k]) !== JSON.stringify(before[k]),
  );
  return (
    changed
      .map((k) =>
        k === "promptPayId"
          ? `PromptPay ${String(before[k] ?? "")} → ${String(data[k] ?? "")}`
          : k === "discordWebhook"
            ? "discordWebhook (changed)"
            : ["autoFulfil", "autoFulfilMode", "usdRate", "feePerPack", "maintenance"].includes(k)
              ? `${k}=${String(data[k])}`
              : k,
      )
      .join(", ")
      .slice(0, 480) || "no change"
  );
}

/** Public: settings + visible catalog. Used by the root loader. */
export const getShopData = createServerFn({ method: "GET" }).handler(async () => {
  const { getShopData: load } = await import("./store.server");
  const data = await load();
  const googleSignIn = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
  const { mailConfigured } = await import("../auth/mailer.server");
  return { ...data, googleSignIn, passwordReset: mailConfigured(), siteOrigin: siteOrigin() };
});

export const adminGetSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { getShopSettings, getPaymentSettings, getCostSettings, getBadgeSettings } =
      await import("./store.server");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const [settings, payment, cost, badges, hook] = await Promise.all([
      getShopSettings(),
      getPaymentSettings(),
      getCostSettings(),
      getBadgeSettings(),
      sql<{ value: string }>`select value from shop_settings where key = 'discordWebhook'`,
    ]);
    return {
      ...settings,
      ...payment,
      ...cost,
      ...badges,
      discordWebhook: hook[0]?.value ?? "",
      discordFromEnv: Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
    };
  });

export const adminSaveSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    const out: Partial<ShopSettings> & {
      promptPayId?: string;
      promptPayName?: string;
      usdRate?: number;
      feePerPack?: number;
      showSold?: boolean;
      autoBadges?: boolean;
      badgeMinSold?: number;
      soldShowMin?: number;
      discordWebhook?: string;
    } = {};
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof ShopSettings)[]) {
      if (key in row)
        out[key] = str(
          row[key],
          key === "noticeTh" || key.startsWith("promo") || key.startsWith("maintenance")
            ? 500
            : 200,
        );
    }
    if ("hoursOn" in row) out.hoursOn = row.hoursOn === "on" ? "on" : "off";
    if ("maintenance" in row) out.maintenance = row.maintenance === "on" ? "on" : "off";
    if ("openTime" in row) out.openTime = normalizeTime(row.openTime);
    if ("closeTime" in row) out.closeTime = normalizeTime(row.closeTime);
    if ("promptPayId" in row) out.promptPayId = str(row.promptPayId, 20).replace(/[^\d]/g, "");
    if ("promptPayName" in row) out.promptPayName = str(row.promptPayName, 100);
    if ("usdRate" in row) out.usdRate = money(row.usdRate);
    if ("feePerPack" in row) out.feePerPack = money(row.feePerPack);
    if ("showSold" in row) out.showSold = row.showSold === true;
    if ("autoBadges" in row) out.autoBadges = row.autoBadges === true;
    const count = (value: unknown) => Math.min(100000, Math.max(1, Math.floor(Number(value)) || 1));
    if ("badgeMinSold" in row) out.badgeMinSold = count(row.badgeMinSold);
    if ("soldShowMin" in row) out.soldShowMin = count(row.soldShowMin);
    if ("discordWebhook" in row) out.discordWebhook = str(row.discordWebhook, 300);
    return out;
  })
  .handler(async ({ data, context }) => {
    return logged(context.userId, "SaveSettings", await settingsChanges(data), async () => {
      if (data.promptPayId && ![10, 13, 15].includes(data.promptPayId.length)) {
        return { ok: false as const, error: "promptpay" as const };
      }
      if (
        data.openTime === "" ||
        data.closeTime === "" ||
        (data.openTime && data.openTime === data.closeTime)
      ) {
        return { ok: false as const, error: "hours" as const };
      }
      if (data.facebookUrl && !/^https:\/\//i.test(data.facebookUrl)) {
        return { ok: false as const, error: "url" as const };
      }
      if (data.contactUrl && !/^https:\/\//i.test(data.contactUrl)) {
        return { ok: false as const, error: "url" as const };
      }
      if (data.discordWebhook) {
        const { isDiscordWebhook } = await import("./discord");
        if (!isDiscordWebhook(data.discordWebhook))
          return { ok: false as const, error: "discord" as const };
      }
      const { saveSettings } = await import("./store.server");
      await saveSettings(data);
      return { ok: true as const };
    });
  });

export const adminGetCatalog = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { getCatalog } = await import("./store.server");
    return getCatalog(true);
  });

export const adminSaveGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    const color = str(row.color, 7);
    return {
      id: str(row.id, 40) || undefined,
      name: str(row.name, 80),
      badge: str(row.badge, 4),
      color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#6d5dfc",
      playerIdLabelTh: str(row.playerIdLabelTh, 60) || "ไอดีผู้เล่น",
      playerIdLabelEn: str(row.playerIdLabelEn, 60) || "Player ID",
      needsServer: row.needsServer === true,
      fields: parseFieldsText(typeof row.fieldsText === "string" ? row.fieldsText : ""),
      image: assetUrl(row.image),
      topupUrl: /^https:\/\//i.test(str(row.topupUrl, 300)) ? str(row.topupUrl, 300) : "",
      guideImage: assetUrl(row.guideImage),
      shareImage: assetUrl(row.shareImage),
      category: str(row.category, 30).toUpperCase(),
      topupType: topupTypeOf(row.topupType),
      active: row.active !== false,
      paused: row.paused === true,
      sort: int(row.sort, 0, 9999),
    };
  })
  .handler(async ({ data, context }) => {
    return logged(context.userId, "SaveGame", data.id || data.name, async () => {
      if (!data.name) return { ok: false as const, error: "name" as const };
      const { upsertGame } = await import("./store.server");
      return { ok: true as const, id: await upsertGame(data) };
    });
  });

export const adminSetGamePaused = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 40), paused: obj(data).paused === true }))
  .handler(async ({ data, context }) => {
    return logged(
      context.userId,
      "SetGamePaused",
      `${data.id} ${data.paused ? "paused" : "open"}`,
      async () => {
        const { setGamePaused } = await import("./store.server");
        return { ok: await setGamePaused(data.id, data.paused) };
      },
    );
  });

export const adminDeleteGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 40) }))
  .handler(async ({ data, context }) => {
    return logged(context.userId, "DeleteGame", data.id, async () => {
      const { deleteGame } = await import("./store.server");
      await deleteGame(data.id);
      return { ok: true as const };
    });
  });

export const adminSavePackage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const row = obj(data);
    const fullPrice =
      row.fullPrice == null || row.fullPrice === "" ? null : int(row.fullPrice, 1, 1_000_000);
    return {
      id: str(row.id, 40) || undefined,
      gameId: str(row.gameId, 40),
      label: str(row.label, 80),
      price: int(row.price, 0, 1_000_000),
      fullPrice,
      tag: str(row.tag, 20),
      image: packImage(row.image),
      category: str(row.category, 40),
      usdValue: moneyOrNull(row.usdValue),
      cost: moneyOrNull(row.cost),
      supplierCode: str(row.supplierCode, 64).replace(/[^\w.:/-]/g, ""),
      active: row.active !== false,
      sort: int(row.sort, 0, 9999),
    };
  })
  .handler(async ({ data, context }) => {
    return logged(
      context.userId,
      "SavePackage",
      `${data.id ?? "new"} ${data.gameId} ${data.label} ฿${data.price}`,
      async () => {
        if (!data.label) return { ok: false as const, error: "label" as const };
        if (data.price < 1) return { ok: false as const, error: "price" as const };
        const { upsertPackage } = await import("./store.server");
        return { ok: true as const, id: await upsertPackage(data) };
      },
    );
  });

export const adminDeletePackage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ id: str(obj(data).id, 40) }))
  .handler(async ({ data, context }) => {
    return logged(context.userId, "DeletePackage", data.id, async () => {
      const { deletePackage } = await import("./store.server");
      await deletePackage(data.id);
      return { ok: true as const };
    });
  });

export const adminListAdmins = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { listAdmins } = await import("./store.server");
    return listAdmins();
  });

export const adminAddAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ email: str(obj(data).email, 200).toLowerCase() }))
  .handler(async ({ data, context }) => {
    return logged(context.userId, "AddAdmin", data.email, async () => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
        return { ok: false as const, error: "email" as const };
      const { addAdmin } = await import("./store.server");
      await addAdmin(data.email);
      return { ok: true as const };
    });
  });

export const adminRemoveAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ email: str(obj(data).email, 200).toLowerCase() }))
  .handler(async ({ data, context }) => {
    return logged(context.userId, "RemoveAdmin", data.email, async (me) => {
      if (me.trim().toLowerCase() === data.email)
        return { ok: false as const, error: "self" as const };
      const { removeAdmin } = await import("./store.server");
      await removeAdmin(data.email);
      return { ok: true as const };
    });
  });

/** /admin → แดชบอร์ด: PlernPay status + packs at a loss / thin margin (audit 2026-12-21). */
export const adminPayHealth = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { payHealth } = await import("./pay-health.server");
    return payHealth();
  });

/** Supplier (SuperSix) cost rate sync: status, check now, on/off, acknowledge. */
export const adminGetRateStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { getRateStatus } = await import("./supplier-rate.server");
    return getRateStatus();
  });

export const adminCheckRateNow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    return logged(context.userId, "rateCheckNow", undefined, async () => {
      const { syncSupplierRate } = await import("./supplier-rate.server");
      return syncSupplierRate(true);
    });
  });

export const adminSetRateAutoSync = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ on: obj(data).on === true }))
  .handler(async ({ data, context }) => {
    return logged(context.userId, "rateAutoSync", data.on ? "on" : "off", async () => {
      const { setRateAutoSync } = await import("./supplier-rate.server");
      await setRateAutoSync(data.on);
      return { ok: true as const };
    });
  });

export const adminAckRateChanges = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const applyId = obj(data).applyId;
    return {
      applyId: typeof applyId === "number" && Number.isInteger(applyId) ? applyId : undefined,
    };
  })
  .handler(async ({ data, context }) => {
    const email = await admin(context.userId);
    const { acknowledgeRateChanges } = await import("./supplier-rate.server");
    await acknowledgeRateChanges(email, data.applyId);
    return { ok: true as const };
  });

/** SlipOK slip check: set up in Vercel? quota left? Keys never leave the server. */
export const adminSlipOkStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { slipOkStatus } = await import("./slipok.server");
    const { plernPayConfigured } = await import("./plernpay.server");
    return { slipOk: await slipOkStatus(), plernPay: plernPayConfigured() };
  });

/** Sends a sample order receipt to the signed-in admin, to check the Gmail sender (SMTP_USER / SMTP_PASS). */
export const adminTestEmail = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const to = await admin(context.userId);
    const { mailConfigured, sendOrderReceiptEmail } = await import("../auth/mailer.server");
    if (!mailConfigured()) return { ok: false as const, to, error: "off" };
    const origin = siteOrigin();
    try {
      await sendOrderReceiptEmail({
        to,
        name: "ทดสอบ",
        orderId: "ORD-W-TEST-00000",
        createdAt: new Date(),
        lines: [
          {
            label: "ตัวอย่าง · 648 โทเคน ×1",
            detail: [
              {
                label: "Razer Link",
                value: "https://pay.gold.razer.com/order/example",
                link: true,
              },
            ],
            price: 100,
          },
        ],
        total: 100,
        orderUrl: origin ? `${origin}/orders` : null,
      });
      return { ok: true as const, to };
    } catch (error) {
      // Gmail's reason (e.g. "535 Username and Password not accepted"), no secrets.
      return {
        ok: false as const,
        to,
        error: String((error as Error)?.message ?? error).slice(0, 200),
      };
    }
  });

export const adminTestPlernPay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { testPlernPay } = await import("./plernpay.server");
    return testPlernPay();
  });

/** "ทดสอบแจ้งเตือน": posts a sample alert to the Discord channel. */
export const adminTestDiscord = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await admin(context.userId);
    const { discordWebhook, postDiscord } = await import("./admin-notify.server");
    const url = await discordWebhook();
    if (!url) return { ok: false as const, error: "off" };
    try {
      await postDiscord(url, "test", {
        id: "ORD-W-TEST-00000",
        lines: ["ตัวอย่าง · 648 โทเคน ×1"],
        price: 100,
        payment: "ทดสอบ",
        needsLink: false,
        hasLink: false,
      });
      return { ok: true as const };
    } catch (error) {
      return {
        ok: false as const,
        error: String((error as Error)?.message ?? error).slice(0, 200),
      };
    }
  });
