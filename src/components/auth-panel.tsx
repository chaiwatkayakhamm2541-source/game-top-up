import { useState, type ReactNode } from "react";
import { ShineBorder } from "@/components/magic/shine-border";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

/** Dark two-column frame shared by /login and /reset-password. */
export function AuthPanel({ children }: { children: ReactNode }) {
  const { tx, lang } = useLang();
  const { settings } = useShop();
  return (
    <div className="auth-wrap mu-blur-fade">
      <ShineBorder width={1} duration={16} color={["#ffffff", "#9fd8ff", "#ffffff55"]} />
      {/* Neon tubes on the card edges (owner 2026-12-08). Styles: `.auth-neon` in styles.css. */}
      <i className="auth-neon auth-neon-top" aria-hidden="true" />
      <i className="auth-neon auth-neon-side" aria-hidden="true" />
      <i className="auth-neon auth-neon-bottom" aria-hidden="true" />
      <aside className="auth-side" aria-hidden="true">
        <img src="/brand/logo-v1-640.webp" alt="" className="auth-mascot auth-logo" width={640} height={357} />
        <p className="auth-side-name">{lang === "en" ? settings.nameEn : settings.nameTh}</p>
        <ul className="auth-perks">
          <li>{tx("เติมเกมราคาถูก ได้ของไว", "Cheap top-ups, fast delivery")}</li>
          <li>{tx("ดูประวัติและติดตามออเดอร์ได้ทุกเมื่อ", "Track every order any time")}</li>
          <li>{tx("ล็อกอินครั้งเดียว อยู่ในระบบยาวๆ", "Sign in once, stay signed in")}</li>
        </ul>
      </aside>
      <section className="auth-card">{children}</section>
    </div>
  );
}

/** Password input with a show/hide button. */
export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  id,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  id: string;
}) {
  const { tx } = useLang();
  const [show, setShow] = useState(false);
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-pass">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          minLength={8}
          placeholder={tx("อย่างน้อย 8 ตัว", "At least 8 characters")}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="auth-eye" onClick={() => setShow(!show)} aria-pressed={show}>
          {show ? tx("ซ่อน", "Hide") : tx("แสดง", "Show")}
        </button>
      </div>
    </div>
  );
}
