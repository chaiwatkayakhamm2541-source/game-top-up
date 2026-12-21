/**
 * Razer Gold payment links (https://pay.gold.razer.com/order/<token>), pure rules.
 * The official top-up site makes one link per pack and character; the shop pays it.
 */

const HOST = "pay.gold.razer.com";
const TOKEN = "[A-Za-z0-9_%=+\\-/]{16,300}";
const STRICT = new RegExp(`^https://pay\\.gold\\.razer\\.com/order/(${TOKEN}?)(\\?[^\\s"'<>]*)?$`);
const FIND = new RegExp(`(?:https?://)?pay\\.gold\\.razer\\.com/order/${TOKEN}(?:\\?[^\\s"'<>]*)?`, "i");

/** A Razer Gold payment link, trimmed; "" when it isn't one. Use for anything stored. */
export function razerLinkOf(value: unknown) {
  const text = typeof value === "string" ? value.trim().slice(0, 500) : "";
  return STRICT.test(text) ? text : "";
}

/** The order token inside a link ("" when none): the same link pasted twice has the same token. */
export function razerLinkToken(value: unknown) {
  const m = STRICT.exec(razerLinkOf(value));
  return m ? m[1].replace(/\/+$/, "") : "";
}

/**
 * What the customer pasted, cleaned: the first payment link found in the text
 * (apps often copy "title + link"), with https:// added and stray punctuation cut.
 */
export function extractRazerLink(value: unknown) {
  const text = typeof value === "string" ? value.slice(0, 2000) : "";
  const m = FIND.exec(text);
  if (!m) return "";
  let link = m[0].replace(/^https?:\/\//i, "");
  link = `https://${HOST}${link.slice(HOST.length)}`.replace(/[.,;:!?)\]}>'"]+$/, "");
  return razerLinkOf(link);
}

export type LinkProblem = "empty" | "other-site" | "not-order" | "short";

/** Why a pasted text is not a usable link (null = it is one), for a clear message. */
export function razerLinkProblem(value: unknown): LinkProblem | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "empty";
  if (extractRazerLink(text)) return null;
  if (/pay\.gold\.razer\.com\/order\//i.test(text)) return "short";
  if (/(^|[/.])(gold\.)?razer\.com/i.test(text) || /rastargames\.com/i.test(text)) return "not-order";
  return "other-site";
}

export const LINK_PROBLEM_TEXT: Record<LinkProblem, { th: string; en: string }> = {
  empty: { th: "วางลิงก์ชำระเงินในช่องนี้", en: "Paste the payment link here" },
  "other-site": {
    th: "นี่ไม่ใช่ลิงก์ Razer Gold ต้องขึ้นต้นด้วย pay.gold.razer.com/order/",
    en: "Not a Razer Gold link. It starts with pay.gold.razer.com/order/",
  },
  "not-order": {
    th: "ยังไม่ใช่ลิงก์ชำระเงิน ทำต่อจนถึงหน้า Razer Gold (ขั้นที่ 7) แล้วคัดลอกลิงก์จากหน้านั้น",
    en: "Not the payment link yet. Go on to the Razer Gold page (step 7) and copy that link",
  },
  short: {
    th: "ลิงก์ขาดหายไปบางส่วน คัดลอกใหม่ให้ครบทั้งลิงก์",
    en: "Part of the link is missing. Copy the whole link again",
  },
};

/** Minutes after which a pasted link may have expired at Razer: the page asks for a fresh one. */
export const LINK_FRESH_MINUTES = 15;
