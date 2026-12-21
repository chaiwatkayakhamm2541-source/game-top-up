import { useEffect, useState } from "react";
import { ensureGuestSession } from "./client";
import { useCurrentUserState } from "./use-current-user";

/**
 * Guest checkout (plan item 3, 2026-12-21): who may make an order now. A signed-in
 * customer, or a guest session. When `active` (the customer reached the pay step) and
 * nobody is signed in, a guest session is made by itself, so paying needs no sign-up.
 * `failed` = the guest session could not be made (too many from this network): show
 * the sign-in button instead.
 */
export function useBuyer(active: boolean) {
  const { user, isPending, guest } = useCurrentUserState();
  const buyer = Boolean(user) || guest;
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (!active || buyer || isPending || failed || starting) return;
    setStarting(true);
    void ensureGuestSession().then((ok) => {
      setStarting(false);
      if (!ok) setFailed(true);
    });
  }, [active, buyer, isPending, failed, starting]);
  return { user, guest, buyer, isPending: isPending || starting, failed };
}
