import { createServerFn } from "@tanstack/react-start";
import { memberMiddleware as authMiddleware } from "@/lib/auth/middleware";

const obj = (data: unknown) => (data && typeof data === "object" ? (data as Record<string, unknown>) : {});

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getMyProfile: load } = await import("./profile.server");
    return load(context.userId);
  });

/** New picture (data URL from `resizeAvatar`), or null to remove it. */
export const saveMyAvatar = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const avatar = obj(data).avatar;
    return { avatar: typeof avatar === "string" ? avatar : null };
  })
  .handler(async ({ data, context }) => {
    const { setMyAvatar } = await import("./profile.server");
    return setMyAvatar(context.userId, data.avatar);
  });

export const saveMyName = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const name = obj(data).name;
    return { name: typeof name === "string" ? name.trim().slice(0, 60) : "" };
  })
  .handler(async ({ data, context }) => {
    const { setMyName } = await import("./profile.server");
    return setMyName(context.userId, data.name);
  });
