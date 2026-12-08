import { useCallback, useEffect, useRef, useState } from "react";
import { getPayMode, startAutoOrder } from "./orders";

export type AutoOrderState = ReturnType<typeof useAutoOrder>;

/**
 * Automatic payment (PlernPay): when it is on, make the order + QR as soon as
 * the customer reaches the pay step. Falls back to slips when it is off or fails.
 */
export function useAutoOrder(gameId: string, packageId: string | null, fields: string[], ready: boolean) {
  const [mode, setMode] = useState<boolean | null>(null);
  const [order, setOrder] = useState<{ key: string; id: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [paid, setPaid] = useState(false);
  /** The server refused: the shop closed (shop-hours.ts). */
  const [closed, setClosed] = useState(false);
  const starting = useRef("");
  const key = `${gameId}|${packageId}|${fields.join("|")}`;

  useEffect(() => {
    getPayMode()
      .then((r) => setMode(r.auto))
      .catch(() => setMode(false));
  }, []);

  const start = useCallback(() => {
    if (!mode || failed || closed || !packageId || !ready) return;
    if (order?.key === key || starting.current === key) return;
    starting.current = key;
    setPaid(false);
    startAutoOrder({ data: { gameId, packageId, fields, razerLink: "" } })
      .then((r) => {
        if (r.ok) setOrder({ key, id: r.id });
        else if (r.error === "closed") setClosed(true);
        else setFailed(true);
      })
      .catch(() => setFailed(true))
      .finally(() => {
        starting.current = "";
      });
  }, [mode, failed, closed, packageId, ready, order, key, gameId, fields]);

  const current = order?.key === key ? order.id : null;
  return {
    on: mode === true && !failed,
    loading: mode === null,
    closed,
    orderId: current,
    paid: Boolean(current) && paid,
    start,
    onPaid: () => setPaid(true),
  };
}

