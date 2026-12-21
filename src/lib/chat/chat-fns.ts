import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware as authMiddleware } from "@/lib/auth/middleware";
import { allowAction } from "@/lib/rate-limit";
import { cleanBody, cleanImage, type ChatFilter, type ChatStatus } from "./chat";

const obj = (data: unknown) => (data && typeof data === "object" ? (data as Record<string, unknown>) : {});
const id = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Customer: new messages since `after` (+ unread count). */
export const chatPoll = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    return { after: id(d.after), before: id(d.before), open: d.open === true || d.open === "true" };
  })
  .handler(async ({ data, context }) => {
    const { customerPoll } = await import("./chat.server");
    return customerPoll(context.userId, data.after, data.open, data.before);
  });

/** Customer: send. Refused in maintenance (non-admins) and when sending too fast. */
export const chatSend = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    return { body: cleanBody(d.body), image: cleanImage(d.image), hadImage: Boolean(d.image) };
  })
  .handler(async ({ data, context }) => {
    if (data.hadImage && !data.image) return { ok: false as const, error: "image" as const };
    if (!data.body && !data.image) return { ok: false as const, error: "empty" as const };
    const { getShopSettings } = await import("@/lib/shop/store.server");
    const { isAdminUser } = await import("@/lib/shop/orders.server");
    if ((await getShopSettings()).maintenance === "on" && !(await isAdminUser(context.userId))) {
      return { ok: false as const, error: "maintenance" as const };
    }
    if (!(await allowAction("chat", context.userId))) return { ok: false as const, error: "busy" as const };
    if (data.image && !(await allowAction("chatImage", context.userId))) return { ok: false as const, error: "busy" as const };
    const { customerSend } = await import("./chat.server");
    return customerSend(context.userId, data.body, data.image);
  });

// ---------------------------------------------------------------- admin

export const adminChatList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    const filter: ChatFilter = d.filter === "unread" || d.filter === "closed" ? d.filter : "open";
    return { filter, q: typeof d.q === "string" ? d.q.trim().slice(0, 80) : "" };
  })
  .handler(async ({ data, context }) => {
    const { adminListThreads } = await import("./chat.server");
    return adminListThreads(context.userId, data.filter, data.q);
  });

export const adminChatUnread = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { adminUnreadCount } = await import("./chat.server");
    return adminUnreadCount(context.userId);
  });

export const adminChatThread = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    return { id: id(d.id), after: id(d.after), before: id(d.before) };
  })
  .handler(async ({ data, context }) => {
    const { adminGetThread } = await import("./chat.server");
    return adminGetThread(context.userId, data.id, data.after, data.before);
  });

export const adminChatSend = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    return { id: id(d.id), body: cleanBody(d.body), image: cleanImage(d.image), hadImage: Boolean(d.image) };
  })
  .handler(async ({ data, context }) => {
    if (data.hadImage && !data.image) return { ok: false as const, error: "image" as const };
    if (!data.body && !data.image) return { ok: false as const, error: "empty" as const };
    const { adminSend } = await import("./chat.server");
    return adminSend(context.userId, data.id, data.body, data.image);
  });

export const adminChatStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    const status: ChatStatus | "unread" = d.status === "closed" ? "closed" : d.status === "unread" ? "unread" : "open";
    return { id: id(d.id), status };
  })
  .handler(async ({ data, context }) => {
    const { adminSetStatus, adminMarkUnread } = await import("./chat.server");
    return data.status === "unread" ? adminMarkUnread(context.userId, data.id) : adminSetStatus(context.userId, data.id, data.status);
  });

export const adminQuickReplies = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listQuickReplies } = await import("./chat.server");
    return listQuickReplies(context.userId);
  });

export const adminSaveQuickReply = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    return { id: id(d.id), body: cleanBody(d.body), remove: d.remove === true };
  })
  .handler(async ({ data, context }) => {
    const { saveQuickReply, deleteQuickReply } = await import("./chat.server");
    if (data.remove) return deleteQuickReply(context.userId, data.id);
    if (!data.body) throw new Error("empty");
    return saveQuickReply(context.userId, data.id, data.body);
  });

// ---------------------------------------------------------------- push (admin app)

export const adminPushKey = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { requireAdmin } = await import("@/lib/shop/orders.server");
    await requireAdmin(context.userId);
    const { vapidPublicKey } = await import("./push.server");
    return { key: await vapidPublicKey() };
  });

const b64url = (v: unknown, max: number) => (typeof v === "string" && /^[A-Za-z0-9_-]+={0,2}$/.test(v) && v.length <= max ? v : "");

export const adminPushSubscribe = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const d = obj(data);
    const endpoint = typeof d.endpoint === "string" && /^https:\/\/[^\s]{10,900}$/.test(d.endpoint) ? d.endpoint : "";
    return { endpoint, p256dh: b64url(d.p256dh, 200), auth: b64url(d.auth, 100), remove: d.remove === true };
  })
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/shop/orders.server");
    await requireAdmin(context.userId);
    if (!data.endpoint) return { ok: false as const };
    const { saveSubscription, removeSubscription } = await import("./push.server");
    if (data.remove) await removeSubscription(context.userId, data.endpoint);
    else {
      if (!data.p256dh || !data.auth) return { ok: false as const };
      const { getRequest } = await import("@tanstack/react-start/server");
      await saveSubscription(context.userId, data, (getRequest().headers.get("user-agent") ?? "").slice(0, 200));
    }
    return { ok: true as const };
  });

export const adminPushTest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { requireAdmin } = await import("@/lib/shop/orders.server");
    await requireAdmin(context.userId);
    const { pushTest } = await import("./push.server");
    return pushTest(context.userId);
  });
