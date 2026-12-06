import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AuthPanel, PasswordField } from "@/components/auth-panel";
import { ShopShell } from "@/components/shop-shell";
import { authClient } from "@/lib/auth/client";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

/** Landing page of the "forgot password" email link (?token=… or ?error=INVALID_TOKEN). */
export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => ({ meta: [{ title: "ตั้งรหัสผ่านใหม่" }] }),
});

function ResetPasswordPage() {
  const { tx } = useLang();
  const { settings } = useShop();
  usePageTitle(`ตั้งรหัสผ่านใหม่ · ${settings.nameTh}`, `Reset password · ${settings.nameEn}`);
  const [token, setToken] = useState<string | null>(null);
  const [badLink, setBadLink] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token"));
    setBadLink(Boolean(params.get("error")) || !params.get("token"));
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 8) return setError(tx("รหัสผ่านต้องมีอย่างน้อย 8 ตัว", "Password must be at least 8 characters"));
    if (password !== confirm) return setError(tx("รหัสผ่านสองช่องไม่ตรงกัน", "The two passwords don't match"));
    if (!token) return setBadLink(true);
    setPending(true);
    const result = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (result.error) {
      if (/token/i.test(result.error.message ?? "")) setBadLink(true);
      else setError(tx("ตั้งรหัสผ่านไม่สำเร็จ ลองอีกครั้ง", "Could not reset the password. Try again"));
      return;
    }
    setDone(true);
  }

  return (
    <ShopShell>
      <AuthPanel>
        <h1 className="auth-title">{tx("ตั้งรหัสผ่านใหม่", "Set a new password")}</h1>
        {done ? (
          <>
            <div className="auth-ok" role="status">
              {tx("เปลี่ยนรหัสผ่านเรียบร้อย ใช้รหัสใหม่เข้าสู่ระบบได้เลย", "Password changed. Sign in with your new password.")}
            </div>
            <Link to="/login" className="btn btn-primary btn-block auth-submit">
              {tx("ไปหน้าเข้าสู่ระบบ", "Go to sign in")}
            </Link>
          </>
        ) : badLink ? (
          <>
            <p className="auth-error" role="alert">
              {tx("ลิงก์นี้หมดอายุหรือใช้ไปแล้ว ขอลิงก์ใหม่จากหน้าเข้าสู่ระบบ → ลืมรหัสผ่าน", "This link has expired or was already used. Ask for a new one from Sign in → Forgot password.")}
            </p>
            <Link to="/login" className="btn btn-primary btn-block auth-submit">
              {tx("ไปหน้าเข้าสู่ระบบ", "Go to sign in")}
            </Link>
          </>
        ) : (
          <form className="auth-form" onSubmit={onSubmit} noValidate>
            <PasswordField id="new-password" label={tx("รหัสผ่านใหม่", "New password")} value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordField id="confirm-password" label={tx("ยืนยันรหัสผ่านใหม่", "Confirm new password")} value={confirm} onChange={setConfirm} autoComplete="new-password" />
            {error ? (
              <p className="auth-error" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={pending}>
              {pending ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึกรหัสผ่านใหม่", "Save new password")}
            </button>
          </form>
        )}
      </AuthPanel>
    </ShopShell>
  );
}
