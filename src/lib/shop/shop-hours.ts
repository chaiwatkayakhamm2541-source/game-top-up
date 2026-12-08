/**
 * Shop open hours (owner 2026-12-08: open 23:00-02:00 Bangkok time). Outside them
 * customers can browse and fill the cart but cannot pay. Pure: used by the
 * browser (badge + locked buttons) and the server (refuses new payments).
 *
 * Times are "HH:MM" in Bangkok time (UTC+7, no daylight saving). The range may
 * cross midnight (23:00-02:00). Open time is included, close time is not.
 */

export type ShopHours = {
  /** "on" = hours are enforced; anything else = always open. */
  hoursOn: string;
  openTime: string;
  closeTime: string;
};

export const DEFAULT_HOURS: ShopHours = { hoursOn: "on", openTime: "23:00", closeTime: "02:00" };

const BANGKOK_OFFSET_MIN = 7 * 60;
const DAY = 24 * 60;

/** "23:00" → 1380 (also "9.30", "09:30"); anything else → null. */
export function parseTime(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 1380 → "23:00". */
export function formatTime(minutes: number) {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Normalises a typed time ("9.30" → "09:30"), or "" when it is not a time. */
export function normalizeTime(text: unknown) {
  const m = parseTime(text);
  return m == null ? "" : formatTime(m);
}

/** Minutes since midnight in Bangkok, with seconds as a fraction. */
export function bangkokMinutes(now: Date | number) {
  const ms = typeof now === "number" ? now : now.getTime();
  const total = ms / 60000 + BANGKOK_OFFSET_MIN;
  return ((total % DAY) + DAY) % DAY;
}

/** "01:23:45" Bangkok clock. */
export function bangkokClock(now: Date | number) {
  const sec = Math.floor(bangkokMinutes(now) * 60);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export type HoursState = {
  /** False when the owner turned hours off (always open). */
  enforced: boolean;
  open: boolean;
  openTime: string;
  closeTime: string;
  /** Whole minutes until the shop opens (when closed) or closes (when open); null when not enforced. */
  minutesToChange: number | null;
};

export function hoursState(hours: Partial<ShopHours> | null | undefined, now: Date | number): HoursState {
  const openAt = parseTime(hours?.openTime ?? DEFAULT_HOURS.openTime);
  const closeAt = parseTime(hours?.closeTime ?? DEFAULT_HOURS.closeTime);
  const enforced = (hours?.hoursOn ?? DEFAULT_HOURS.hoursOn) === "on" && openAt != null && closeAt != null && openAt !== closeAt;
  const openTime = openAt == null ? "" : formatTime(openAt);
  const closeTime = closeAt == null ? "" : formatTime(closeAt);
  if (!enforced || openAt == null || closeAt == null) {
    return { enforced: false, open: true, openTime, closeTime, minutesToChange: null };
  }
  const t = bangkokMinutes(now);
  // Minutes since opening, wrapped round the day; open while that is shorter than the opening length.
  const length = (closeAt - openAt + DAY) % DAY;
  const sinceOpen = (t - openAt + DAY) % DAY;
  const open = sinceOpen < length;
  const minutesToChange = Math.ceil(open ? length - sinceOpen : DAY - sinceOpen);
  return { enforced: true, open, openTime, closeTime, minutesToChange };
}

/** "1 ชม. 5 นาที" / "1 h 5 min". */
export function durationText(minutes: number, lang: "th" | "en") {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === "en") return [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" ");
  return [h ? `${h} ชม.` : "", m || !h ? `${m} นาที` : ""].filter(Boolean).join(" ");
}

export const CLOSED_TEXT = {
  th: "ร้านปิดอยู่ตอนนี้ เลือกแพ็กใส่ตะกร้าไว้ก่อนได้ ชำระเงินได้เมื่อร้านเปิด",
  en: "The shop is closed right now. You can add packs to your cart and pay once we open.",
};
