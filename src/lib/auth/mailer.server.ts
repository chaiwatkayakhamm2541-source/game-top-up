/**
 * Outgoing email for "forgot password" (server-only).
 *
 * Sends through Gmail SMTP with an App Password, so the shop needs no own
 * domain. Set these ONLY in Vercel -> Settings -> Environment Variables:
 *   SMTP_USER  the Gmail address that sends the mail
 *   SMTP_PASS  a 16-letter Google App Password (NOT the normal Gmail password)
 * Optional: SMTP_HOST / SMTP_PORT for another provider (default Gmail, 465).
 * With SMTP_USER or SMTP_PASS unset, "forgot password" is hidden on /login.
 */
import nodemailer from "nodemailer";

const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

export function mailConfigured(): boolean {
  return Boolean(env("SMTP_USER") && env("SMTP_PASS"));
}

let transport: nodemailer.Transporter | null = null;

function getTransport(): nodemailer.Transporter {
  if (transport) return transport;
  const port = Number(env("SMTP_PORT") ?? 465);
  transport = nodemailer.createTransport({
    // Introduce ourselves with the sender's domain (e.g. gmail.com), not the
    // Vercel machine's random host name, which spam filters count against us.
    name: senderDomain(),
    host: env("SMTP_HOST") ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    // Google shows App Passwords as "abcd efgh ijkl mnop"; spaces are not part of it.
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS")?.replace(/\s+/g, "") },
  });
  return transport;
}

function senderDomain(): string {
  return env("SMTP_USER")?.split("@")[1]?.toLowerCase() || "gmail.com";
}

/**
 * Wraps a mail body in a complete HTML page (doctype, Thai lang, charset).
 * Half-pages without <html>/<head> are a small spam signal in Gmail.
 */
function htmlPage(title: string, body: string): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="margin:0;padding:0;background:#111317">${body}</body></html>`;
}

/** Same From / Reply-To / headers on every mail, so replies reach the shop. */
function envelope(shop: string) {
  const address = env("SMTP_USER") as string;
  return {
    from: { name: shop, address },
    replyTo: { name: shop, address },
    headers: { "Auto-Submitted": "auto-generated" },
  };
}

async function shopName(): Promise<string> {
  try {
    const { getShopData } = await import("../shop/store.server");
    const { settings } = await getShopData();
    return settings.nameTh || settings.nameEn || "Game Top-up";
  } catch {
    return "Game Top-up";
  }
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export async function sendPasswordResetEmail(to: string, name: string | null, url: string): Promise<void> {
  // Guest-checkout users have an address that can never receive mail: send nothing.
  if (to.toLowerCase().endsWith("@guest.invalid")) return;
  if (!mailConfigured()) throw new Error("Email sender is not configured (SMTP_USER / SMTP_PASS)");
  const shop = await shopName();
  const hello = name ? `สวัสดีคุณ ${name}` : "สวัสดีครับ";
  const text = [
    hello,
    "",
    `มีการขอตั้งรหัสผ่านใหม่สำหรับบัญชี ${shop} ของคุณ`,
    "กดลิงก์นี้ภายใน 1 ชั่วโมงเพื่อตั้งรหัสผ่านใหม่:",
    url,
    "",
    "ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้",
  ].join("\n");
  const html = `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;background:#1a1c20;color:#fff;border-radius:12px">
<h2 style="margin:0 0 12px;color:#fff">${escapeHtml(shop)}</h2>
<p>${escapeHtml(hello)}</p>
<p>มีการขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ กดปุ่มด้านล่างภายใน 1 ชั่วโมง</p>
<p style="text-align:center;margin:24px 0"><a href="${escapeHtml(url)}" style="background:#dc2638;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">ตั้งรหัสผ่านใหม่</a></p>
<p style="color:#babdc4;font-size:13px">ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้</p>
</div>`;
  const subject = `ตั้งรหัสผ่านใหม่ · ${shop}`;
  await getTransport().sendMail({ ...envelope(shop), to, subject, text, html: htmlPage(subject, html) });
}

/**
 * "Confirm your email" link (security review 2026-12-09). Sent after sign-up,
 * and again when an unconfirmed account tries to sign in. Admin rights only
 * count for confirmed emails, so nobody can register an admin's address.
 */
export async function sendVerificationEmail(to: string, name: string | null, url: string): Promise<void> {
  // Guest-checkout users have an address that can never receive mail: send nothing.
  if (to.toLowerCase().endsWith("@guest.invalid")) return;
  if (!mailConfigured()) throw new Error("Email sender is not configured (SMTP_USER / SMTP_PASS)");
  const shop = await shopName();
  const hello = name ? `สวัสดีคุณ ${name}` : "สวัสดีครับ";
  const text = [
    hello,
    "",
    `กดลิงก์นี้เพื่อยืนยันอีเมลของบัญชี ${shop} แล้วเข้าสู่ระบบได้เลย:`,
    url,
    "",
    "ถ้าคุณไม่ได้สมัคร ไม่ต้องทำอะไร",
  ].join("\n");
  const html = `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;background:#1a1c20;color:#fff;border-radius:12px">
<h2 style="margin:0 0 12px;color:#fff">${escapeHtml(shop)}</h2>
<p>${escapeHtml(hello)}</p>
<p>กดปุ่มด้านล่างเพื่อยืนยันอีเมล แล้วเข้าสู่ระบบได้เลย</p>
<p style="text-align:center;margin:24px 0"><a href="${escapeHtml(url)}" style="background:#dc2638;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">ยืนยันอีเมล</a></p>
<p style="color:#babdc4;font-size:13px">ถ้าคุณไม่ได้สมัคร ไม่ต้องทำอะไร</p>
</div>`;
  const subject = `ยืนยันอีเมล · ${shop}`;
  await getTransport().sendMail({ ...envelope(shop), to, subject, text, html: htmlPage(subject, html) });
}

export type ReceiptLine ={ label: string; detail: { label: string; value: string; link?: boolean }[]; price: number };

const baht = (n: number) => `฿${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * "Order complete" receipt (owner 2026-12-07, modelled on the email they sent):
 * dark card, shop name, red rule, greeting, order facts, red total, button to
 * the order page. No address or tax id, just the shop name.
 */
export async function sendOrderReceiptEmail(input: {
  to: string;
  name: string | null;
  orderId: string;
  createdAt: Date;
  lines: ReceiptLine[];
  total: number;
  orderUrl: string | null;
}): Promise<void> {
  if (!mailConfigured()) throw new Error("Email sender is not configured (SMTP_USER / SMTP_PASS)");
  const shop = await shopName();
  const hello = input.name ? `สวัสดีคุณ ${input.name},` : "สวัสดีครับ,";
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(input.createdAt)
    .replace(",", "");
  const e = escapeHtml;
  const row = (label: string, value: string, opts: { link?: boolean; strong?: boolean } = {}) =>
    `<tr><td style="padding:10px 0;color:#9aa0a8;white-space:nowrap;vertical-align:top;width:1%">${e(label)}</td>` +
    `<td style="padding:10px 0 10px 16px;text-align:right;color:#eef0f3;${opts.link ? "word-break:break-all;" : "overflow-wrap:break-word;"}${opts.strong ? "font-weight:700;" : ""}">` +
    (opts.link ? `<a href="${e(value)}" style="color:#7fb0ff">${e(value)}</a>` : e(value)) +
    `</td></tr>`;
  const lineRows = input.lines
    .map(
      (line) =>
        row("รายการ", line.label, { strong: true }) +
        line.detail.map((d) => row(d.label, d.value, { link: d.link })).join("") +
        row("ราคา", baht(line.price)),
    )
    .join(`<tr><td colspan="2" style="border-top:1px dashed #ffffff1f"></td></tr>`);
  const html = `<div style="background:#111317;padding:24px 12px;font-family:'Noto Sans Thai',Tahoma,sans-serif">
<div style="max-width:560px;margin:auto;background:#1c1f25;border-radius:16px;overflow:hidden;color:#eef0f3">
<div style="padding:28px 24px 20px;text-align:center">
<div style="font-size:24px;font-weight:800;letter-spacing:.02em;color:#fff">${e(shop)}</div>
</div>
<div style="height:3px;background:#dc2638"></div>
<div style="padding:28px 24px;text-align:center;font-size:16px;line-height:1.7">
<p style="margin:0 0 12px">${e(hello)}</p>
<p style="margin:0">คำสั่งซื้อของคุณสำเร็จแล้ว สินค้าได้ถูกจัดส่งเรียบร้อย<br>กรุณาตรวจสอบในบัญชีเกมของคุณ</p>
</div>
<div style="margin:0 24px;border:1px solid #ffffff1f;border-radius:14px;padding:8px 20px">
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px">
${row("เลขที่คำสั่งซื้อ", input.orderId)}
${row("วันที่ทำรายการ", when)}
${input.name ? row("ชื่อลูกค้า", input.name) : ""}
<tr><td colspan="2" style="border-top:1px solid #ffffff1f"></td></tr>
${lineRows}
<tr><td colspan="2" style="border-top:1px solid #ffffff1f"></td></tr>
<tr><td style="padding:14px 0;font-weight:800;white-space:nowrap;color:#fff">รวมทั้งสิ้น</td>
<td style="padding:14px 0;text-align:right;font-size:22px;font-weight:800;color:#ef4b3c">${e(baht(input.total))}</td></tr>
</table>
</div>
${
  input.orderUrl
    ? `<p style="text-align:center;margin:28px 0"><a href="${e(input.orderUrl)}" style="display:inline-block;background:#dc2638;color:#fff;padding:14px 36px;border-radius:10px;text-decoration:none;font-weight:700">ดูรายละเอียดคำสั่งซื้อ</a></p>`
    : `<div style="height:28px"></div>`
}
<p style="margin:0;padding:0 24px 24px;text-align:center;color:#7d828b;font-size:12px">${e(shop)}</p>
</div></div>`;
  const text = [
    shop,
    "",
    hello,
    "คำสั่งซื้อของคุณสำเร็จแล้ว สินค้าได้ถูกจัดส่งเรียบร้อย กรุณาตรวจสอบในบัญชีเกมของคุณ",
    "",
    `เลขที่คำสั่งซื้อ: ${input.orderId}`,
    `วันที่ทำรายการ: ${when}`,
    ...(input.name ? [`ชื่อลูกค้า: ${input.name}`] : []),
    ...input.lines.flatMap((l) => [
      "",
      l.label,
      ...l.detail.map((d) => `${d.label}: ${d.value}`),
      `ราคา: ${baht(l.price)}`,
    ]),
    "",
    `รวมทั้งสิ้น: ${baht(input.total)}`,
    ...(input.orderUrl ? ["", `ดูรายละเอียด: ${input.orderUrl}`] : []),
  ].join("\n");
  const subject = `คำสั่งซื้อ #${input.orderId} - สำเร็จ`;
  await getTransport().sendMail({ ...envelope(shop), to: input.to, subject, text, html: htmlPage(subject, html) });
}
