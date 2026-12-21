import { useCallback, useEffect, useRef, useState } from "react";
import { getOrder, getPayMode, startAutoOrder } from "./orders";

export type AutoOrderState = ReturnType<typeof useAutoOrder>;

/**
 * The pay step's order is kept in this tab for 20 minutes (audit 2026-12-21): a phone often
 * reloads the page while the customer is in the bank app; coming back must show the SAME
 * order + QR (and keep checking it), not make a new one. Only the first box (the player ID) is in
 * the key, never a password box; the server checks the order is this buyer's and still unpaid.
 */
const RESUME_MS = 20 * 60_000;
function resumeKey(key: string) {
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return `rts-auto-order:${(h >>> 0).toString(36)}`;
}
function savedOrder(key: string): string | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(resumeKey(key)) ?? "null") as {
      id?: string;
      at?: number;
    } | null;
    return raw?.id && typeof raw.at === "number" && Date.now() - raw.at < RESUME_MS ? raw.id : null;
  } catch {
    return null;
  }
}
function forgetOrder(key: string) {
  try {
    sessionStorage.removeItem(resumeKey(key));
  } catch {
    /* nothing kept */
  }
}
function saveOrder(key: string, id: string) {
  try {
    sessionStorage.setItem(resumeKey(key), JSON.stringify({ id, at: Date.now() }));
  } catch {
    /* private mode: nothing to keep */
  }
}

/**
 * Automatic payment (PlernPay): when it is on, make the order + QR as soon as
 * the customer reaches the pay step. Falls back to slips when it is off or fails.
 */
export function useAutoOrder(
  gameId: string,
  packageId: string | null,
  fields: string[],
  ready: boolean,
  /** Link games: the Razer link pasted in step 2 (a new link = a new order). */
  razerLink = "",
) {
  const [mode, setMode] = useState<boolean | null>(null);
  const [order, setOrder] = useState<{ key: string; id: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [paid, setPaid] = useState(false);
  /** The server refused: the shop closed (shop-hours.ts). */
  const [closed, setClosed] = useState(false);
  /** Link games: the server says this Razer link is already on another order. */
  const [linkUsed, setLinkUsed] = useState(false);
  const starting = useRef("");
  const key = `${gameId}|${packageId}|${fields.join("|")}|${razerLink}`;
  /** Resume key: game + pack + first box (no password box, see above) + link. */
  const keep = `${gameId}|${packageId}|${fields[0] ?? ""}|${razerLink}`;

  useEffect(() => {
    getPayMode()
      .then((r) => setMode(r.auto))
      .catch(() => setMode(false));
  }, []);

  const start = useCallback(() => {
    if (!mode || failed || closed || linkUsed || !packageId || !ready) return;
    if (order?.key === key || starting.current === key) return;
    setPaid(false);
    starting.current = key;
    const resumed = savedOrder(keep);
    // A saved order counts only while it is still this buyer's, unpaid and its QR not expired.
    const check = resumed
      ? getOrder({ data: { id: resumed } })
          .then((v) =>
            v &&
            v.order.status === "pending" &&
            v.order.payExpiresAt &&
            new Date(v.order.payExpiresAt).getTime() > Date.now()
              ? resumed
              : null,
          )
          .catch(() => null)
      : Promise.resolve(null);
    check
      .then((still) => {
        if (still) return { ok: true as const, id: still, resumed: true };
        forgetOrder(keep);
        return startAutoOrder({ data: { gameId, packageId, fields, razerLink } });
      })
      .then((r) => {
        if (r.ok) {
          saveOrder(keep, r.id);
          setOrder({ key, id: r.id });
        } else if (r.error === "closed") setClosed(true);
        else if (r.error === "linkUsed") setLinkUsed(true);
        else setFailed(true);
      })
      .catch(() => setFailed(true))
      .finally(() => {
        starting.current = "";
      });
  }, [mode, failed, closed, linkUsed, packageId, ready, order, key, keep, gameId, fields, razerLink]);

  const current = order?.key === key ? order.id : null;
  return {
    on: mode === true && !failed,
    loading: mode === null,
    closed,
    linkUsed,
    orderId: current,
    paid: Boolean(current) && paid,
    start,
    onPaid: () => {
      forgetOrder(keep);
      setPaid(true);
    },
  };
}
