/**
 * Dates typed by customers (owner 2026-12-08, order search): "1/11/2569",
 * "1-11-26", "01112569", "1/11" or "1". Thai Buddhist years (2569) and
 * two-digit years (69 = 2569) become Christian years; missing parts are
 * filled from today; a day past the month's end becomes its last day.
 */
export type Ymd = { y: number; m: number; d: number };

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function toChristianYear(y: number, digits: number): number {
  if (digits <= 2) return 2500 + y - 543; // 69 → 2569 BE → 2026
  if (y > 2400) return y - 543; // Buddhist year
  return y;
}

export function parseDateInput(text: string, today: Ymd): Ymd | null {
  const raw = text.trim();
  if (!raw) return null;
  let parts: string[];
  if (/^\d+$/.test(raw) && raw.length >= 5) {
    // Digits only: ddmmyy or ddmmyyyy (one-digit day/month need separators).
    parts = [raw.slice(0, 2), raw.slice(2, 4), raw.slice(4)];
  } else {
    parts = raw.split(/[\s/.-]+/).filter(Boolean);
  }
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d{1,4}$/.test(p))) return null;
  const d = Number(parts[0]);
  const m = parts.length > 1 ? Number(parts[1]) : today.m;
  const y = parts.length > 2 ? toChristianYear(Number(parts[2]), parts[2].length) : today.y;
  if (!d || m < 1 || m > 12 || y < 2000 || y > 2200) return null;
  return { y, m, d: Math.min(d, daysIn(y, m)) };
}

/** 1/11/2569 in Thai (Buddhist year), 1/11/2026 in English. */
export function formatDateInput(date: Ymd, lang: "th" | "en"): string {
  return `${date.d}/${date.m}/${lang === "th" ? date.y + 543 : date.y}`;
}

/** Today's date in Bangkok. */
export function bangkokToday(now = Date.now()): Ymd {
  const b = new Date(now + 7 * 3600e3);
  return { y: b.getUTCFullYear(), m: b.getUTCMonth() + 1, d: b.getUTCDate() };
}

/** The Bangkok calendar day of an ISO time, as a sortable number (20261201). */
export function bangkokDayKey(iso: string): number {
  const b = new Date(new Date(iso).getTime() + 7 * 3600e3);
  return b.getUTCFullYear() * 10000 + (b.getUTCMonth() + 1) * 100 + b.getUTCDate();
}

export const ymdKey = (date: Ymd) => date.y * 10000 + date.m * 100 + date.d;

export function daysInMonth(y: number, m: number) {
  return daysIn(y, m);
}
