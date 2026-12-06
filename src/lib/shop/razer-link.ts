/** Razer Gold payment link (https://pay.gold.razer.com/...), trimmed; "" when it isn't one. */
export function razerLinkOf(value: unknown) {
  const text = typeof value === "string" ? value.trim().slice(0, 500) : "";
  return /^https:\/\/([a-z0-9-]+\.)*gold\.razer\.com\/[^\s"'<>]+$/i.test(text) ? text : "";
}
