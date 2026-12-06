import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { amIAdmin } from "@/lib/shop/orders";

export function ShopShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <ShopHeader />
      <ShopNotice />
      <main className="page">{children}</main>
    </div>
  );
}

function ShopHeader() {
  const { tx, lang, setLang } = useLang();
  const { settings } = useShop();
  const { user, isPending } = useCurrentUserState();
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!user || user.isDevFallback) return setAdmin(false);
    amIAdmin()
      .then(setAdmin)
      .catch(() => setAdmin(false));
  }, [user]);

  return (
    <header className="topbar">
      <Link to="/" className="brand">
        <img src="/favicon.svg" alt="" className="brand-logo" />
        <span>{lang === "en" ? settings.nameEn : settings.nameTh}</span>
      </Link>
      <nav className="topnav">
        <Link to="/" activeOptions={{ exact: true }}>
          {tx("เติมเกม", "Top up")}
        </Link>
        {user ? <Link to="/orders">{tx("ออเดอร์ของฉัน", "My orders")}</Link> : null}
        {admin ? <Link to="/admin">{tx("หลังร้าน", "Admin")}</Link> : null}
      </nav>
      <div className="topbar-tools">
        <button className="lang-btn" type="button" onClick={() => setLang(lang === "th" ? "en" : "th")}>
          {lang === "th" ? "EN" : "TH"}
        </button>
        {user ? (
          <UserButton />
        ) : isPending ? null : (
          <Link to="/login" className="btn btn-primary btn-sm">
            {tx("เข้าสู่ระบบ", "Sign in")}
          </Link>
        )}
      </div>
    </header>
  );
}

export function Baht({ value }: { value: number }) {
  return <>฿{value.toLocaleString("en-US", { maximumFractionDigits: 2 })}</>;
}

function ShopNotice() {
  const { settings } = useShop();
  if (!settings.noticeTh) return null;
  return <p className="shop-notice">{settings.noticeTh}</p>;
}
