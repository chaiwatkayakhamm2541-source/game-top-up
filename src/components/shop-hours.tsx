import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { bangkokClock, durationText } from "@/lib/shop/shop-hours";
import { useShopHours } from "@/lib/shop/use-shop-hours";

const HIDE_KEY = "rts-hours-min";

/**
 * Open-hours badge (owner 2026-12-08): bottom right of every shop page, the mascot
 * peeking over it. Shows open / closed now, the hours and the Bangkok clock.
 * "−" folds it into a small pill (kept for this visit).
 */
export function ShopHoursBadge() {
  const { tx, lang } = useLang();
  const hours = useShopHours(1000);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    try {
      setFolded(sessionStorage.getItem(HIDE_KEY) === "1");
    } catch {
      // Private mode: start unfolded.
    }
  }, []);
  function fold(value: boolean) {
    setFolded(value);
    try {
      sessionStorage.setItem(HIDE_KEY, value ? "1" : "0");
    } catch {
      // Not saved; fine.
    }
  }

  if (!hours.ready || !hours.enforced || path.startsWith("/admin")) return null;
  const state = hours.open ? "is-open" : "is-closed";
  const status = hours.open ? tx("ร้านเปิดอยู่", "Open now") : tx("ร้านปิดอยู่", "Closed now");
  const change =
    hours.minutesToChange == null
      ? ""
      : hours.open
        ? tx(`ปิดในอีก ${durationText(hours.minutesToChange, "th")}`, `Closes in ${durationText(hours.minutesToChange, "en")}`)
        : tx(`เปิดในอีก ${durationText(hours.minutesToChange, "th")}`, `Opens in ${durationText(hours.minutesToChange, "en")}`);
  // Owner 2026-12-08: show the CLOSED window, e.g. "ปิด 23:00 - 02:00 น." (closeTime → openTime).
  const range = `${hours.closeTime} - ${hours.openTime}${lang === "th" ? " น." : ""}`;

  if (folded) {
    return (
      <button type="button" className={`hours-pill ${state}`} onClick={() => fold(false)} aria-label={`${status} · ${range}`}>
        <i className="hours-dot" aria-hidden="true" />
        <span>{hours.open ? tx("เปิดอยู่", "Open") : tx("ปิดอยู่", "Closed")}</span>
        <small>{tx(`ปิด ${range}`, `Closed ${range}`)}</small>
      </button>
    );
  }
  return (
    <aside className={`hours-badge ${state}`} aria-label={tx("เวลาเปิด-ปิดร้าน", "Shop hours")}>
      <img className="hours-mascot" src="/brand/mascot-thumbs-v1.webp" alt="" width={900} height={878} />
      <div className="hours-card">
        <button type="button" className="hours-fold" onClick={() => fold(true)} aria-label={tx("ย่อ", "Minimise")}>
          −
        </button>
        <p className="hours-status" role="status">
          <i className="hours-dot" aria-hidden="true" />
          {status}
        </p>
        <p className="hours-range">
          <small>{tx("ร้านปิด", "Closed")}</small>
          <b>{range}</b>
        </p>
        <p className="hours-now">
          <small>{tx("เวลาตอนนี้", "Now")}</small>
          <b>{bangkokClock(hours.now)}</b>
        </p>
        {change ? <p className="hours-change">{change}</p> : null}
        {!hours.open ? (
          <p className="hours-note">{tx("เลือกแพ็กใส่ตะกร้าไว้ได้ ชำระเงินได้เมื่อร้านเปิด", "Add packs to your cart now, pay when we open")}</p>
        ) : null}
      </div>
    </aside>
  );
}

/** In-page notice where a pay button is locked. */
export function ShopClosedNotice({ minutesToChange, openTime, closeTime }: { minutesToChange: number | null; openTime: string; closeTime: string }) {
  const { tx } = useLang();
  return (
    <div className="hours-closed" role="alert">
      <b>{tx("ร้านปิดอยู่ ยังชำระเงินไม่ได้", "We're closed, paying is paused")}</b>
      <span>
        {tx(
          `ร้านปิด ${closeTime} - ${openTime} น. (เวลาไทย) เลือกแพ็กใส่ตะกร้าไว้ก่อนได้`,
          `Closed ${closeTime} - ${openTime} (Thai time). You can add packs to your cart now.`,
        )}
        {minutesToChange != null
          ? tx(` เปิดในอีก ${durationText(minutesToChange, "th")}`, ` Opens in ${durationText(minutesToChange, "en")}.`)
          : null}
      </span>
    </div>
  );
}
