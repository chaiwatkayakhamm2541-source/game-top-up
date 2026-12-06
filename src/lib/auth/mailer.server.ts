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
    host: env("SMTP_HOST") ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    // Google shows App Passwords as "abcd efgh ijkl mnop"; spaces are not part of it.
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS")?.replace(/\s+/g, "") },
  });
  return transport;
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
  await getTransport().sendMail({
    from: { name: shop, address: env("SMTP_USER") as string },
    to,
    subject: `ตั้งรหัสผ่านใหม่ · ${shop}`,
    text,
    html,
  });
}
