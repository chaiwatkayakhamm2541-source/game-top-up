import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMyWallet } from "./wallet-fns";

const EVENT = "rts-wallet-changed";

/** Ask every balance on the page to reload (after a top-up is credited). */
export function walletChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The signed-in customer's R coin balance; 0 when signed out. Reloads on focus. */
export function useWalletBalance() {
  const { user } = useCurrentUserState();
  const [balance, setBalance] = useState(0);
  useEffect(() => {
    if (!user) return setBalance(0);
    let live = true;
    const load = () =>
      getMyWallet()
        .then((w) => live && setBalance(w.balance))
        .catch(() => undefined);
    void load();
    window.addEventListener(EVENT, load);
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
      window.removeEventListener("focus", load);
    };
  }, [user]);
  return balance;
}
