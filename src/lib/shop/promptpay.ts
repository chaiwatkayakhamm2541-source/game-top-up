/**
 * PromptPay "Tag 30" QR payload (EMVCo merchant-presented, Thai QR standard).
 * Builds a dynamic QR that pre-fills the amount for the customer's bank app.
 */
function tlv(id: string, value: string) {
  return id + String(value.length).padStart(2, "0") + value;
}

function crc16(text: string) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** `target` is a Thai mobile number (0812345678) or 13-digit national / tax id. */
export function promptPayPayload(target: string, amount?: number) {
  const digits = target.replace(/\D/g, "");
  let account: string;
  if (digits.length === 10 && digits.startsWith("0")) {
    account = tlv("01", ("0000000000000" + "66" + digits.slice(1)).slice(-13));
  } else if (digits.length === 13) {
    account = tlv("02", digits);
  } else if (digits.length === 15) {
    account = tlv("03", digits);
  } else {
    throw new Error("PROMPTPAY_ID must be a 10-digit phone or 13/15-digit id");
  }
  const merchant = tlv("29", tlv("00", "A000000677010111") + account);
  const parts = [
    tlv("00", "01"),
    tlv("01", amount ? "12" : "11"),
    merchant,
    tlv("58", "TH"),
    tlv("53", "764"),
    amount ? tlv("54", amount.toFixed(2)) : "",
  ].join("");
  const withCrcTag = parts + "6304";
  return withCrcTag + crc16(withCrcTag);
}
