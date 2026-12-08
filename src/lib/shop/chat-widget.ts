/**
 * Live chat lives in src/lib/chat (our own, owner 2026-12-08; Zaapi was dropped).
 * Window event that opens the in-page chat from any "contact admin" button
 * (ContactWidget listens).
 */
export const OPEN_CHAT_EVENT = "rts:open-chat";

/** Open the chat; `text` (e.g. "สอบถามออเดอร์ ORD-...") is put in the empty message box for the customer to finish. */
export function openChat(text?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { text: text ?? "" } }));
}
