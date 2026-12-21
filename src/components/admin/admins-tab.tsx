import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { adminAddAdmin, adminListAdmins, adminRemoveAdmin } from "@/lib/shop/store";
import { adminAccess, adminAuditLog } from "@/lib/auth/admin-guard-fns";
import { OtherDevices } from "./admin-lock";

export function AdminsTab() {
  const { tx } = useLang();
  const [data, setData] = useState<{ fromEnv: string[]; fromWeb: string[] } | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    adminListAdmins()
      .then(setData)
      .catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [tx]);
  useEffect(load, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    const result = await adminAddAdmin({ data: { email } });
    setMessage(result.ok ? tx("เพิ่มแล้ว", "Added") : tx("อีเมลไม่ถูกต้อง", "Invalid email"));
    if (result.ok) setEmail("");
    load();
  }

  async function remove(target: string) {
    if (!window.confirm(tx(`เอา ${target} ออกจากแอดมิน?`, `Remove ${target} as admin?`))) return;
    const result = await adminRemoveAdmin({ data: { email: target } });
    setMessage(
      result.ok
        ? tx("เอาออกแล้ว", "Removed")
        : tx("เอาตัวเองออกไม่ได้", "You can't remove yourself"),
    );
    load();
  }

  if (!data) return <p className="muted">{message || tx("กำลังโหลด…", "Loading…")}</p>;

  return (
    <>
      <div className="card admins">
        <p className="hint">
          {tx(
            "แอดมินเข้าหน้าหลังร้าน ดูออเดอร์ แก้ราคา และบัญชีรับเงินได้ ให้เฉพาะคนที่ไว้ใจ",
            "Admins can see orders and change prices and the payment account. Only add people you trust.",
          )}
        </p>
        <ul className="admin-list">
          {data.fromEnv.map((item) => (
            <li key={`env-${item}`}>
              <span>{item}</span>
              <small className="muted">{tx("ตั้งในไฟล์ .env", "Set in .env")}</small>
            </li>
          ))}
          {data.fromWeb.map((item) => (
            <li key={item}>
              <span>{item}</span>
              <button
                className="btn btn-sm btn-danger"
                type="button"
                onClick={() => void remove(item)}
              >
                {tx("เอาออก", "Remove")}
              </button>
            </li>
          ))}
        </ul>
        <form className="admin-add" onSubmit={add}>
          <input
            type="email"
            placeholder={tx("อีเมลแอดมินใหม่", "New admin email")}
            aria-label={tx("อีเมลแอดมินใหม่", "New admin email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="btn btn-primary btn-sm" type="submit">
            {tx("เพิ่มแอดมิน", "Add admin")}
          </button>
        </form>
        {message ? <p role="status">{message}</p> : null}
      </div>
      <AdminSecurity />
    </>
  );
}

const AUDIT_TEXT: Record<string, [string, string]> = {
  unlock: ["ปลดล็อกหลังร้าน", "Unlocked admin"],
  "unlock-wrong": ["ใส่รหัส 2FA ผิด", "Wrong 2FA code"],
  "unlock-busy": ["ใส่รหัสผิดเกินกำหนด", "Too many wrong codes"],
  SaveSettings: ["แก้ตั้งค่าร้าน", "Changed shop settings"],
  SaveGame: ["แก้เกม", "Changed a game"],
  SetGamePaused: ["เปิด/ปิดขายเกม", "Paused / opened a game"],
  DeleteGame: ["ลบเกม", "Deleted a game"],
  SavePackage: ["แก้แพ็ก/ราคา", "Changed a pack / price"],
  DeletePackage: ["ลบแพ็ก", "Deleted a pack"],
  AddAdmin: ["เพิ่มแอดมิน", "Added an admin"],
  RemoveAdmin: ["เอาแอดมินออก", "Removed an admin"],
  orderStatus: ["เปลี่ยนสถานะออเดอร์", "Order status"],
  createOrder: ["ลงออเดอร์เอง", "Recorded an order"],
  revealPassword: ["เปิดดูรหัสผ่านเกม", "Viewed a game password"],
  topupDecision: ["ตัดสินเติม R coin", "R coin top-up decision"],
  adjustCoins: ["ปรับ R coin เอง", "Manual R coin change"],
  "unlock-nosession": ["ปลดล็อกไม่สำเร็จ (ไม่พบเซสชัน)", "Unlock failed (no session)"],
  fulfilSettings: ["ตั้งค่าเติมอัตโนมัติ SuperSix", "Auto top-up settings"],
  sendSupplier: ["ส่งออเดอร์ให้ SuperSix", "Sent to SuperSix"],
  attemptFailed: ["ยืนยันว่า SuperSix ไม่ได้เติม (ส่งใหม่ได้)", "Marked SuperSix attempt failed"],
  skipPayment: ["ข้ามการจ่าย (ทดสอบ)", "Skipped payment (test)"],
  testOrder: ["ส่งออเดอร์ทดสอบ", "Test order"],
  exportCsv: ["ส่งออก CSV", "Exported CSV"],
  rateCheckNow: ["ดึงเรต SuperSix ทันที", "Checked supplier rate"],
  rateAutoSync: ["เปิด/ปิดดึงเรตอัตโนมัติ", "Rate auto-sync"],
};

/** Admin security (owner 2026-12-21): who did what, and devices still signed in. */
function AdminSecurity() {
  const { tx, lang } = useLang();
  const [log, setLog] = useState<Awaited<ReturnType<typeof adminAuditLog>> | null>(null);
  const [sessions, setSessions] = useState(0);
  useEffect(() => {
    adminAuditLog()
      .then(setLog)
      .catch(() => setLog([]));
    adminAccess()
      .then((a) => setSessions(a.admin ? a.sessions : 0))
      .catch(() => {});
  }, []);
  return (
    <section className="card admin-security">
      <h2>{tx("ความปลอดภัยแอดมิน", "Admin security")}</h2>
      <p className="hint">
        {tx(
          "เข้าหลังร้านต้องใช้รหัส 6 หลักจากแอปยืนยันตัวตนทุก 12 ชั่วโมงต่อเครื่อง ทุกการแก้เงิน ราคา และแอดมินถูกบันทึกไว้ 180 วัน",
          "The admin area needs a 6-digit authenticator code every 12 hours per device. Every money, price and admin change is logged for 180 days.",
        )}
      </p>
      <OtherDevices sessions={sessions} />
      <h3>{tx("ประวัติล่าสุด", "Recent activity")}</h3>
      {!log ? (
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      ) : log.length === 0 ? (
        <p className="muted">{tx("ยังไม่มีรายการ", "Nothing yet")}</p>
      ) : (
        <ul className="audit-list">
          {log.map((row, i) => {
            const label = AUDIT_TEXT[row.action];
            return (
              <li
                key={i}
                className={
                  row.action.startsWith("unlock-") || row.detail?.includes("✗")
                    ? "is-warn"
                    : undefined
                }
              >
                <time>
                  {new Date(row.at).toLocaleString(lang === "th" ? "th-TH" : "en-GB", {
                    timeZone: "Asia/Bangkok",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </time>
                <b>{label ? tx(label[0], label[1]) : row.action}</b>
                {row.detail ? <span className="muted">{row.detail}</span> : null}
                <small className="muted">
                  {row.admin_email}
                  {row.ip ? ` · ${row.ip}` : ""}
                </small>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
