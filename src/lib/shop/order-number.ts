import type { Channel } from "./types";

export type { Channel };

export const CHANNELS: { id: Channel; th: string; en: string }[] = [
  { id: "W", th: "เว็บ", en: "Website" },
  { id: "L", th: "LINE", en: "LINE" },
  { id: "D", th: "Discord", en: "Discord" },
];

/** 'YYMM' for a date in Thai time (Asia/Bangkok, UTC+7, no DST). */
export function periodOf(date: Date) {
  const bangkok = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yy = String(bangkok.getUTCFullYear() % 100).padStart(2, "0");
  const mm = String(bangkok.getUTCMonth() + 1).padStart(2, "0");
  return yy + mm;
}

/** ORD-W-2612-00001 */
export function formatOrderNumber(channel: Channel, period: string, no: number) {
  return `ORD-${channel}-${period}-${String(no).padStart(5, "0")}`;
}
