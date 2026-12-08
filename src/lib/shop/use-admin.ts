import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { amIAdmin } from "./orders";

let cache: { userId: string; promise: Promise<boolean> } | null = null;

/** Is the signed-in account an admin? One check per page load, shared. */
export function useIsAdmin() {
  const { user } = useCurrentUserState();
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!user || user.isDevFallback) return setAdmin(false);
    if (!cache || cache.userId !== user.id) cache = { userId: user.id, promise: amIAdmin().catch(() => false) };
    let live = true;
    void cache.promise.then((v) => live && setAdmin(v));
    return () => {
      live = false;
    };
  }, [user]);
  return admin;
}
