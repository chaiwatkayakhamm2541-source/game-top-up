import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware } from "./middleware";

/** What /admin needs before showing the tools: admin at all, and the 2FA lock state. */
export const adminAccess = createServerFn({ method: "GET" })
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    const { isAdminUser } = await import("@/lib/shop/orders.server");
    if (!(await isAdminUser(context.userId))) return { admin: false as const };
    const { adminLockState, liveSessionCount, ADMIN_UNLOCK_HOURS, adminStepUpRequired } =
      await import("./admin-guard.server");
    const { isProductionDeploy } = await import("@/lib/runtime");
    return {
      admin: true as const,
      /** ADMIN_2FA=off on the live shop: show a red reminder so it isn't left off. */
      lockOffOnLive: isProductionDeploy() && !adminStepUpRequired(),
      lock: await adminLockState(context.userId),
      sessions: await liveSessionCount(context.userId),
      hours: ADMIN_UNLOCK_HOURS,
    };
  });

export const adminUnlock = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => ({
    code: String((data as { code?: unknown })?.code ?? "").slice(0, 20),
  }))
  .handler(async ({ context, data }) => {
    const { isAdminUser } = await import("@/lib/shop/orders.server");
    if (!(await isAdminUser(context.userId)))
      return { ok: false as const, error: "forbidden" as const };
    const { unlockAdmin, auditAdmin } = await import("./admin-guard.server");
    const result = await unlockAdmin(context.userId, data.code);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const email =
      (await sql<{ email: string }>`select email from "user" where id = ${context.userId}`)[0]
        ?.email ?? "?";
    await auditAdmin(email, result === "ok" ? "unlock" : `unlock-${result}`);
    // Only real guesses (at most 15 a day), so a flood of blocked tries can't spam Discord.
    if (result === "wrong") {
      const { notifyAdminSecurity } = await import("@/lib/shop/admin-notify.server");
      await notifyAdminSecurity(
        `ใส่รหัส 2FA หลังร้านผิด: ${email} (ถ้าไม่ใช่เรา ให้กด "ออกจากระบบเครื่องอื่นทั้งหมด" และเปลี่ยนรหัสผ่าน)`,
      );
    }
    return result === "ok" ? { ok: true as const } : { ok: false as const, error: result };
  });

export const adminLockNow = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .handler(async () => {
    const { lockAdmin } = await import("./admin-guard.server");
    await lockAdmin();
    return { ok: true as const };
  });

export const adminAuditLog = createServerFn({ method: "GET" })
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    const { requireAdmin } = await import("@/lib/shop/orders.server");
    await requireAdmin(context.userId);
    const { recentAudit } = await import("./admin-guard.server");
    return (await recentAudit(60)).map((r) => ({ ...r, at: new Date(r.at).toISOString() }));
  });
