import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { AdminInbox } from "@/components/chat/admin-inbox";
import { ShineBorder } from "@/components/magic/shine-border";
import { useLang } from "@/lib/i18n";

/**
 * /admin → แชท (owner 2026-12-08): the chat inbox + the card to download the
 * admin chat app (its own app with phone alerts, /admin/chat).
 */
export function ChatTab() {
  const { tx } = useLang();
  const [qr, setQr] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void QRCode.toDataURL(`${window.location.origin}/admin/chat`, { margin: 1, width: 220, color: { dark: "#05070c", light: "#ffffff" } })
      .then(setQr)
      .catch(() => {});
  }, []);

  return (
    <div className="chat-tab">
      <section className="chatapp-card">
        <ShineBorder width={1} duration={12} color={["#9fd8ff", "#ffffff", "#ffc94a"]} />
        <img className="chatapp-card-icon" src="/chat/app-icon-v5-192.png" alt="" width={84} height={84} />
        <div className="chatapp-card-text">
          <b>{tx("แอปแชทแอดมิน SPACE TOPUP", "SPACE TOPUP admin chat app")}</b>
          <p>
            {tx(
              "ติดตั้งลงมือถือ/คอม ตอบแชทลูกค้าได้ทุกที่ มีแจ้งเตือนเด้งเหมือน Messenger เมื่อมีข้อความใหม่",
              "Install on your phone or computer and get Messenger-style alerts for new messages.",
            )}
          </p>
          <div className="chatapp-card-btns">
            <a className="btn btn-primary" href="/admin/chat" target="_blank" rel="noopener">
              ⬇ {tx("ดาวน์โหลดแอปแชท", "Get the chat app")}
            </a>
            <button type="button" className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>
              {tx("วิธีติดตั้ง", "How to install")}
            </button>
          </div>
        </div>
        {qr ? (
          <figure className="chatapp-card-qr">
            <img src={qr} alt="" width={110} height={110} />
            <figcaption>{tx("สแกนด้วยมือถือ", "Scan with your phone")}</figcaption>
          </figure>
        ) : null}
        {open ? (
          <ol className="chatapp-steps">
            <li>
              <b>Android / Chrome / คอม:</b>{" "}
              {tx("กด \"ดาวน์โหลดแอปแชท\" → ในหน้าแอปกด \"⬇ ติดตั้งแอป\" (หรือเมนู ⋮ → ติดตั้งแอป)", "Open the app → tap \"Install app\" (or ⋮ menu → Install)")}
            </li>
            <li>
              <b>iPhone:</b>{" "}
              {tx(
                "สแกน QR ด้วยกล้อง → เปิดใน Safari → ปุ่มแชร์ → \"เพิ่มไปยังหน้าจอโฮม\" (ต้อง iOS 16.4 ขึ้นไปถึงจะมีแจ้งเตือน)",
                "Scan → open in Safari → Share → Add to Home Screen (alerts need iOS 16.4+)",
              )}
            </li>
            <li>{tx("เปิดแอป → เข้าสู่ระบบด้วยบัญชีแอดมิน → กดกระดิ่ง 🔔 → \"เปิดแจ้งเตือนข้อความใหม่\" → อนุญาต", "Open the app → sign in → 🔔 → Turn on alerts → Allow")}</li>
            <li>{tx("กด \"ทดสอบ\" ถ้ามีแจ้งเตือนเด้ง = พร้อมใช้", "Press \"Test\": an alert pops up = ready")}</li>
          </ol>
        ) : null}
      </section>
      <AdminInbox />
    </div>
  );
}
