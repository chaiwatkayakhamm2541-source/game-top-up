/**
 * Zaapi live chat (owner 2026-12-08). Zaapi's install snippet (Settings →
 * Integrations → Chat Widget → Install) loads ZAAPI_SCRIPT with a `zcw-id`
 * attribute. The widget id is public (it ships in every page), so it lives in
 * DB `shop_settings.zaapiWidgetId` (/admin → ตั้งค่าร้าน, the whole snippet may be
 * pasted there), else Vercel env ZAAPI_WIDGET_ID. Empty = chat off.
 *
 * What the script does (read from widget.min.js, 2026-12-08): it finds
 * `script[zcw-id]`, adds one `<iframe id="zcw-iframe">` (src https://widget.zaapi.com,
 * fixed bottom right, z-index max) and sizes it from the frame's `zcw:resize`
 * messages. The launcher bubble is drawn inside that frame. The page can open the
 * chat by posting `{ type: "zcw:open-chat" }` to the frame, the same message the
 * script sends for `?zcwopen=1`.
 */
export const ZAAPI_SCRIPT = "https://widget-sdk.zaapi.com/widget.min.js";
export const ZAAPI_ORIGIN = "https://widget.zaapi.com";
export const ZAAPI_FRAME_ID = "zcw-iframe";

export type ChatConfig = { widgetId: string; scriptUrl: string };

const ID = /^[A-Za-z0-9-]{4,100}$/;

/** Widget id from a bare id or Zaapi's whole snippet; "" when there is none or it looks wrong. */
export function parseZaapiId(input: string | undefined | null): string {
  const text = (input ?? "").trim();
  if (!text) return "";
  const fromSnippet = /zcw-id["']?\s*,\s*["']([^"']+)["']/.exec(text) ?? /zcw-id=["']([^"']+)["']/.exec(text);
  const id = (fromSnippet ? fromSnippet[1] : text).trim();
  return ID.test(id) ? id : "";
}

/** Chat config from the admin setting, else the ZAAPI_WIDGET_ID env var; null = chat off. */
export function zaapiChat(setting: string | undefined, env: Record<string, string | undefined>): ChatConfig | null {
  const widgetId = parseZaapiId(setting) || parseZaapiId(env.ZAAPI_WIDGET_ID);
  return widgetId ? { widgetId, scriptUrl: ZAAPI_SCRIPT } : null;
}

/** A `zcw:resize` from the frame: is the chat window open (bigger than the launcher bubble)? null = not a resize. */
export function chatOpenFromResize(data: unknown): boolean | null {
  if (!data || typeof data !== "object") return null;
  const msg = data as { type?: unknown; payload?: { width?: unknown; height?: unknown } };
  if (msg.type !== "zcw:resize" || !msg.payload) return null;
  const px = (v: unknown) => (typeof v === "number" ? v : parseFloat(String(v ?? "")));
  const w = px(msg.payload.width);
  const h = px(msg.payload.height);
  const full = (v: unknown) => /%|vw|vh/.test(String(v ?? ""));
  if (full(msg.payload.width) || full(msg.payload.height)) return true;
  if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
  return w > 160 || h > 160;
}

/** Window event that opens the in-page chat from any "contact admin" button (ContactWidget listens). */
export const OPEN_CHAT_EVENT = "rts:open-chat";

/**
 * Messenger link for the shop's page: a page username ("rtsspace") becomes https://m.me/rtsspace;
 * m.me / messenger.com links are kept. "" = off, "!" = not a Messenger link.
 * (facebook.com/share/... links can't open Messenger; the owner copies m.me from the page.)
 */
export function messengerLink(input: string): string {
  const text = input.trim();
  if (!text) return "";
  if (/^@?[A-Za-z0-9.-]{3,80}$/.test(text)) return `https://m.me/${text.replace(/^@/, "")}`;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return "!";
  }
  const host = url.hostname.replace(/^www\./, "");
  if (!["m.me", "messenger.com", "facebook.com", "m.facebook.com"].includes(host)) return "!";
  if (host.endsWith("facebook.com") && !url.pathname.startsWith("/messages/")) return "!";
  url.protocol = "https:";
  return url.toString();
}
