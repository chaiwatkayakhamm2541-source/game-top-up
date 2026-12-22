/**
 * Live chat (owner 2026-12-08, our own instead of Zaapi). Pure helpers shared by
 * the server and the browser, so they can be unit tested.
 *
 * - Customers must be signed in to chat: the admin then sees who it is, their
 *   UID and orders, the history follows them to every device, and the per-user
 *   rate limit stops floods without a CAPTCHA.
 * - Realtime = polling (Vercel functions can't hold websockets): fast while a
 *   chat is open and the tab is visible, slow or stopped otherwise.
 */

export type ChatSender = "customer" | "admin";
export type ChatStatus = "open" | "closed";
export type ChatFilter = "unread" | "open" | "closed";

export type ChatMessage = {
  id: number;
  sender: ChatSender;
  body: string;
  image: string | null;
  createdAt: string;
  /** Admin replies: the admin's display name (customers see "แอดมิน"). */
  authorName?: string | null;
};

export type ChatThreadSummary = {
  id: number;
  userId: string;
  name: string;
  email: string;
  uid: string | null;
  avatar: string | null;
  status: ChatStatus;
  lastMessageAt: string;
  lastPreview: string;
  lastSender: ChatSender;
  adminUnread: number;
};

export type ChatCustomerOrder = {
  id: string;
  label: string;
  price: number;
  status: string;
  createdAt: string;
};

export const MAX_BODY = 1000;
/** Data URL length cap (about 450 KB of JPEG). The browser shrinks pictures first. */
export const MAX_IMAGE = 600_000;
/** Longest side of a chat picture after shrinking in the browser. */
export const IMAGE_SIDE = 1280;

/** Poll intervals (ms). Paused while the tab is hidden (usePoll). Slightly slower since the move to Cloudflare (2026-12-13) to stay inside the free daily requests. */
export const POLL = {
  /** Chat window open and visible. */
  open: 4_000,
  /** Customer: window closed but a conversation exists (for the unread dot). */
  idle: 45_000,
  /** Admin inbox list / app. */
  inbox: 6_000,
  /** Admin: the open conversation. */
  thread: 4_000,
} as const;

/**
 * Clean a typed message: drop control characters (keep new lines and tabs),
 * zero-width / bidi-override characters, squash long blank runs, trim, cap length.
 * The text is always shown as plain text (React escapes it), never as HTML.
 */
// Built from strings so the source holds no raw control / invisible characters.
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL = new RegExp("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]", "g");
const INVISIBLE = new RegExp("[\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]", "g");

export function cleanBody(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(INVISIBLE, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, MAX_BODY);
}

/** A chat picture must be a base64 JPEG / PNG / WebP data URL under MAX_IMAGE; else null. */
export function cleanImage(input: unknown): string | null {
  if (typeof input !== "string" || !input) return null;
  const text = input.replace(/\s/g, "");
  if (text.length > MAX_IMAGE) return null;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(text) ? text : null;
}

/** One-line preview for the inbox list and the push notification. */
export function previewOf(body: string, hasImage: boolean): string {
  const line = body.replace(/\s+/g, " ").trim();
  if (line) return line.length > 80 ? `${line.slice(0, 79)}…` : line;
  return hasImage ? "📷 รูปภาพ" : "";
}

/** Order numbers like ORD-W-2612-00012 (any channel letter). */
export const ORDER_NO = /\bORD-[WLD]-\d{4}-\d{5}\b/i;

/**
 * Bare https links in a message, split so the UI can render them as links (text
 * stays escaped). With `orders`, order numbers become their own parts too (admins
 * click them to open the order).
 */
export function linkParts(text: string, orders = false): { text: string; href?: string; order?: string }[] {
  const parts: { text: string; href?: string; order?: string }[] = [];
  const re = orders ? /https:\/\/[^\s<>"']+|\bORD-[WLD]-\d{4}-\d{5}\b/gi : /https:\/\/[^\s<>"']+/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    if (!m[0].toLowerCase().startsWith("https://")) {
      parts.push({ text: m[0], order: m[0].toUpperCase() });
      last = m.index + m[0].length;
      continue;
    }
    // Leave trailing punctuation out of the link.
    const href = m[0].replace(/[.,!?)\]]+$/, "");
    parts.push({ text: href, href });
    last = m.index + href.length;
    re.lastIndex = last;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Customer UID shown to admins (same format as /profile). */
export function formatUid(uid: number | string | null | undefined): string | null {
  const n = Number(uid);
  return Number.isFinite(n) && n > 0 ? `SPACE-${n}` : null;
}

/** "14:05" today, "เมื่อวาน 14:05", else "8 ธ.ค. 14:05" — Bangkok time. */
export function chatTime(iso: string, now = new Date(), lang: "th" | "en" = "th"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = "Asia/Bangkok";
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz });
  const time = d.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  if (day(d) === day(now)) return time;
  const y = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(y)) return `${lang === "th" ? "เมื่อวาน" : "Yesterday"} ${time}`;
  const date = d.toLocaleDateString(lang === "th" ? "th-TH" : "en-GB", { timeZone: tz, day: "numeric", month: "short" });
  return `${date} ${time}`;
}

/** Push payload for a new customer message. Kept short (push services cap at 4 KB). */
export function pushPayload(input: { threadId: number; name: string; body: string; hasImage: boolean }) {
  return {
    title: `💬 ${input.name || "ลูกค้า"}`,
    body: previewOf(input.body, input.hasImage) || "ข้อความใหม่",
    tag: `chat-${input.threadId}`,
    url: `/admin/chat?t=${input.threadId}`,
  };
}
