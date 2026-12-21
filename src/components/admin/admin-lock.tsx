import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { adminAccess, adminLockNow, adminUnlock } from "@/lib/auth/admin-guard-fns";
import { authClient } from "@/lib/auth/client";
import { useLang } from "@/lib/i18n";
import { Nw } from "@/components/nw";

type Access = Awaited<ReturnType<typeof adminAccess>>;

/**
 * Admin 2FA gate (owner 2026-12-21). Renders `children` only for an admin whose session is
 * unlocked; otherwise the "set up 2FA" or "type your 6-digit code" card. `notAdmin` shows
 * for signed-in accounts that aren't admins.
 */
export function AdminLockGate({
  children,
  notAdmin,
}: {
  children: (access: Access & { admin: true }) => ReactNode;
  notAdmin: ReactNode;
}) {
  const { tx } = useLang();
  const [access, setAccess] = useState<Access | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    adminAccess()
      .then((a) => {
        setAccess(a);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  useEffect(() => {
    void load();
  }, []);

  if (failed)
    return (
      <p className="card">
        {tx("โหลดไม่สำเร็จ ลองรีเฟรชหน้า", "Could not load. Refresh the page.")}
      </p>
    );
  if (!access) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (!access.admin) return <>{notAdmin}</>;
  if (access.lock === "ok") {
    return (
      <>
        {access.lockOffOnLive ? (
          <p className="auth-error admin-lock-off" role="alert">
            {tx(
              "การล็อก 2FA หลังร้านปิดอยู่ (ADMIN_2FA=off) ลบตัวแปรนี้ใน Cloudflare เมื่อเข้าได้แล้ว",
              "The admin 2FA lock is off (ADMIN_2FA=off). Remove that Cloudflare variable once you can sign in.",
            )}
          </p>
        ) : null}
        {children(access)}
      </>
    );
  }
  return (
    <LockCard
      need2fa={access.lock === "need2fa"}
      hours={access.hours}
      sessions={access.sessions}
      onUnlocked={load}
    />
  );
}

function LockCard({
  need2fa,
  hours,
  sessions,
  onUnlocked,
}: {
  need2fa: boolean;
  hours: number;
  sessions: number;
  onUnlocked: () => void;
}) {
  const { tx } = useLang();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await adminUnlock({ data: { code } });
      if (res.ok) return onUnlocked();
      setCode("");
      setError(
        res.error === "busy"
          ? tx("ใส่ผิดหลายครั้ง รอ 15 นาทีแล้วลองใหม่", "Too many wrong codes. Wait 15 minutes.")
          : res.error === "need2fa"
            ? tx("บัญชีนี้ยังไม่ได้เปิด 2FA", "This account has no 2FA yet.")
            : tx(
                "รหัสไม่ถูกต้อง ดูรหัสล่าสุดในแอปแล้วลองอีกครั้ง",
                "Wrong code. Use the newest code in your app.",
              ),
      );
    } catch {
      setError(tx("ส่งไม่สำเร็จ ลองอีกครั้ง", "Could not send. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card admin-lock">
      <span className="admin-lock-icon" aria-hidden="true">
        🔒
      </span>
      {need2fa ? (
        <>
          <h2>
            <Nw>{tx("เปิดยืนยัน 2 ขั้นตอน |ก่อนเข้าหลังร้าน", "Turn on 2-step sign-in first")}</Nw>
          </h2>
          <p className="muted">
            <Nw>
              {tx(
                "หลังร้าน|จัดการ|เงิน|และ|ออเดอร์ |จึง|ต้อง|มี|รหัส 6 หลัก|จากแอป |(Google Authenticator) |ทุกครั้ง|ที่เข้า |ตั้งได้|ในหน้า|โปรไฟล์ |ใช้เวลา 1 นาที",
                "The admin area handles money and orders, so it needs a 6-digit code from an authenticator app. Set it up in your profile (1 minute).",
              )}
            </Nw>
          </p>
          <Link to="/profile" className="btn btn-primary">
            {tx("ไปตั้ง 2FA ที่โปรไฟล์", "Set up 2FA in profile")}
          </Link>
        </>
      ) : (
        <form onSubmit={submit}>
          <h2>{tx("ปลดล็อกหลังร้าน", "Unlock the admin area")}</h2>
          <p className="muted">
            <Nw>
              {tx(
                `ใส่|รหัส 6 หลัก|จากแอป|ยืนยันตัวตน |ปลดล็อกได้ |${hours} ชั่วโมง|บนเครื่องนี้`,
                `Type the 6-digit code from your authenticator app. Stays unlocked ${hours} hours on this device.`,
              )}
            </Nw>
          </p>
          <input
            className="admin-lock-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={7}
            aria-label={tx("รหัส 6 หลัก", "6-digit code")}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
            autoFocus
          />
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="btn btn-primary" type="submit" disabled={busy || code.length !== 6}>
            {busy ? tx("กำลังตรวจ…", "Checking…") : tx("ปลดล็อก", "Unlock")}
          </button>
        </form>
      )}
      <OtherDevices sessions={sessions} />
    </section>
  );
}

/** "Signed in on N devices" + sign out the others (Better Auth revokeOtherSessions). */
export function OtherDevices({ sessions }: { sessions: number }) {
  const { tx } = useLang();
  const [left, setLeft] = useState(sessions);
  const [busy, setBusy] = useState(false);
  if (left <= 1) return null;
  const revoke = async () => {
    setBusy(true);
    try {
      await authClient.revokeOtherSessions();
      setLeft(1);
    } finally {
      setBusy(false);
    }
  };
  return (
    <p className="admin-lock-devices">
      {tx(`บัญชีนี้ยังล็อกอินค้างอยู่ ${left} เครื่อง`, `Signed in on ${left} devices`)}{" "}
      <button type="button" className="btn btn-sm" onClick={revoke} disabled={busy}>
        {tx("ออกจากระบบเครื่องอื่นทั้งหมด", "Sign out other devices")}
      </button>
    </p>
  );
}

/** Small "ล็อก" button for the admin header: locks this session again. */
export function LockNowButton({ onLocked }: { onLocked: () => void }) {
  const { tx } = useLang();
  return (
    <button
      type="button"
      className="btn btn-sm admin-lock-now"
      onClick={() => void adminLockNow().then(onLocked)}
    >
      🔒 {tx("ล็อกหลังร้าน", "Lock admin")}
    </button>
  );
}
