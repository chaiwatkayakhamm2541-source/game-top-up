/**
 * SlipOK slip verification: pure helpers (no network), so they can be tested.
 * API: POST https://api.slipok.com/api/line/apikey/{SLIPOK_BRANCH_ID}
 * header x-authorization: {SLIPOK_API_KEY}, multipart fields files, amount, log.
 * Docs: https://slipok.com/api-documentation/
 */

export type SlipCheckResult =
  /** The bank confirmed the transfer, the amount matches and it went to the shop. */
  | "verified"
  /** Real slip, but the amount differs from the order. */
  | "amount"
  /** Real slip, but it was paid to someone else. */
  | "receiver"
  /** This slip was already used (SlipOK 1012 or our own record). */
  | "duplicate"
  /** Not a bank slip, no QR, or the transaction doesn't exist. */
  | "invalid"
  /** SlipOK couldn't check (not set up, quota, bank outage): admin checks by hand. */
  | "unavailable";

export type SlipCheck = {
  /** Who checked: SlipOK (slip image) or PlernPay (bank notification). Missing = SlipOK. */
  provider?: "slipok" | "plernpay";
  result: SlipCheckResult;
  code: number | null;
  message: string;
  transRef: string | null;
  amount: number | null;
  sender: string | null;
  receiver: string | null;
  receiverAccount: string | null;
  /** true/false when the visible digits could be compared with the shop's PromptPay; null when not. */
  receiverMatch: boolean | null;
  transferredAt: string | null;
  checkedAt: string;
};

const INVALID_CODES = new Set([1000, 1005, 1006, 1007, 1008, 1011]);

type Party = {
  displayName?: unknown;
  name?: unknown;
  proxy?: { value?: unknown } | null;
  account?: { value?: unknown } | null;
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function amountOf(value: unknown) {
  const n = typeof value === "string" ? Number(value.replace(/,/g, "")) : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

function partyName(party: Party | undefined) {
  return text(party?.displayName) ?? text(party?.name);
}

/**
 * Compare the receiver's masked PromptPay/account number (e.g. "xxx-xxx-5678")
 * with the shop's PromptPay ID. Only the trailing visible digits are compared.
 */
export function receiverMatches(masked: string | null, promptPayId: string): boolean | null {
  if (!masked || !promptPayId) return null;
  const compact = masked.replace(/[\s-]/g, "");
  const tail = /(\d+)$/.exec(compact)?.[1] ?? "";
  if (tail.length < 3) return null;
  const shop = promptPayId.replace(/\D/g, "");
  if (!shop) return null;
  // Phone numbers can be written 0812345678 or 66812345678; the last digits are the same.
  return shop.endsWith(tail);
}

/** Turn a SlipOK response body into our check result. */
export function interpretSlipOk(body: unknown, price: number, promptPayId: string, now = new Date()): SlipCheck {
  const root = (body ?? {}) as Record<string, unknown>;
  const data = (root.data ?? {}) as Record<string, unknown>;
  const receiver = (data.receiver ?? undefined) as Party | undefined;
  const receiverAccount = text(receiver?.proxy?.value) ?? text(receiver?.account?.value);
  const rawCode = Number(root.code ?? data.code);
  const code = Number.isFinite(rawCode) && rawCode > 0 ? rawCode : null;
  const base: SlipCheck = {
    result: "unavailable",
    code,
    message: text(root.message) ?? text(data.message) ?? "",
    transRef: text(data.transRef),
    amount: amountOf(data.amount),
    sender: partyName(data.sender as Party | undefined),
    receiver: partyName(receiver),
    receiverAccount,
    receiverMatch: receiverMatches(text(receiver?.proxy?.value), promptPayId),
    transferredAt: text(data.transTimestamp) ?? joinDate(data.transDate, data.transTime),
    checkedAt: now.toISOString(),
  };

  const ok = root.success === true && data.success !== false;
  if (ok) {
    if (base.amount == null || Math.abs(base.amount - price) >= 0.005) return { ...base, result: "amount" };
    if (base.receiverMatch === false) return { ...base, result: "receiver" };
    return { ...base, result: "verified" };
  }
  if (code === 1012) return { ...base, result: "duplicate" };
  if (code === 1013) return { ...base, result: "amount" };
  if (code === 1014) return { ...base, result: "receiver" };
  if (code != null && INVALID_CODES.has(code)) return { ...base, result: "invalid" };
  // 1001-1004 (setup, package, quota), 1009-1010 (bank delay) and anything unknown.
  return base;
}

function joinDate(date: unknown, time: unknown) {
  const d = text(date);
  if (!d) return null;
  // transDate is YYYYMMDD, transTime HH:mm:ss (Bangkok time).
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(d);
  const day = m ? `${m[1]}-${m[2]}-${m[3]}` : d;
  return text(time) ? `${day} ${text(time)}` : day;
}

export function unavailableCheck(message: string, now = new Date()): SlipCheck {
  return {
    result: "unavailable",
    code: null,
    message,
    transRef: null,
    amount: null,
    sender: null,
    receiver: null,
    receiverAccount: null,
    receiverMatch: null,
    transferredAt: null,
    checkedAt: now.toISOString(),
  };
}

/** Thai text for the admin about one check. */
export function slipCheckLabel(check: SlipCheck): { th: string; en: string; tone: "ok" | "bad" | "warn" } {
  if (check.provider === "plernpay" && check.result === "verified")
    return { th: "เงินเข้าแล้ว (PlernPay ตรวจจากแจ้งเตือนธนาคาร)", en: "Paid (PlernPay saw it in the bank)", tone: "ok" };
  switch (check.result) {
    case "verified":
      return { th: "SlipOK ยืนยันแล้ว ยอดและผู้รับตรง", en: "SlipOK verified", tone: "ok" };
    case "amount":
      return { th: `SlipOK: ยอดไม่ตรง (สลิป ฿${check.amount ?? "?"})`, en: "SlipOK: wrong amount", tone: "bad" };
    case "receiver":
      return { th: "SlipOK: โอนเข้าบัญชีอื่น ไม่ใช่บัญชีร้าน", en: "SlipOK: paid to another account", tone: "bad" };
    case "duplicate":
      return { th: "SlipOK: สลิปนี้เคยใช้แล้ว", en: "SlipOK: slip already used", tone: "bad" };
    case "invalid":
      return { th: "SlipOK: ไม่ใช่สลิปจริง / ไม่พบรายการ", en: "SlipOK: not a valid slip", tone: "bad" };
    default:
      return { th: "ตรวจอัตโนมัติไม่ได้ ดูสลิปแล้วเช็กแอปธนาคารเอง", en: "Not checked automatically: check by hand", tone: "warn" };
  }
}

export type SlipOkEnvProblem = "branch-missing" | "branch-format" | "key-missing";

/**
 * Read the SlipOK env vars the way people actually paste them: with quotes, a
 * "NAME=" prefix, spaces, or the whole SlipOK API URL instead of the Branch ID.
 */
export function readSlipOkEnv(
  branchRaw: string | undefined,
  keyRaw: string | undefined,
): { ok: true; branch: string; key: string } | { ok: false; problems: SlipOkEnvProblem[] } {
  const clean = (v: string | undefined, name: string) =>
    (v ?? "")
      .trim()
      .replace(new RegExp(`^(export\\s+)?${name}\\s*=\\s*`, "i"), "")
      .replace(/^["'`]+|["'`]+$/g, "")
      .trim();
  let branch = clean(branchRaw, "SLIPOK_BRANCH_ID");
  const key = clean(keyRaw, "SLIPOK_API_KEY").replace(/\s+/g, "");
  // A pasted URL like https://api.slipok.com/api/line/apikey/12345 → 12345
  const fromUrl = branch.match(/apikey\/([\w-]+)/i);
  if (fromUrl) branch = fromUrl[1];
  branch = branch.replace(/\s+/g, "");
  const problems: SlipOkEnvProblem[] = [];
  if (!branch) problems.push("branch-missing");
  else if (!/^[\w-]+$/.test(branch)) problems.push("branch-format");
  if (!key) problems.push("key-missing");
  return problems.length ? { ok: false, problems } : { ok: true, branch, key };
}
