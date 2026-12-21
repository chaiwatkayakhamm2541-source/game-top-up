import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "./middleware";

/** True when the caller's session (guest or member) is still accepted by the server. */
export const guestCheck = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => ({ ok: true as const }));
