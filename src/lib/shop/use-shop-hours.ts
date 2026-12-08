import { useEffect, useState } from "react";
import { useShop } from "./use-shop";
import { hoursState, type HoursState } from "./shop-hours";

export type ShopHoursView = HoursState & {
  /** False on the server and the first browser paint (the clock is only known in the browser). */
  ready: boolean;
  now: number;
};

/**
 * Open / closed right now, from the hours in /admin → ตั้งค่าร้าน, re-checked every
 * `tickMs`. Until the browser has a clock it says "open" so nothing flickers shut.
 */
export function useShopHours(tickMs = 15000): ShopHoursView {
  const { settings } = useShop();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), tickMs);
    return () => window.clearInterval(timer);
  }, [tickMs]);
  if (now == null) {
    return { ...hoursState(settings, 0), open: true, minutesToChange: null, ready: false, now: 0 };
  }
  return { ...hoursState(settings, now), ready: true, now };
}
