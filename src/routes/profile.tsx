import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ShopShell } from "@/components/shop-shell";
import { LoginLink } from "@/components/login-link";
import { InstallAppCard } from "@/components/pwa-install";
import { NumberTicker } from "@/components/magic/number-ticker";
import { RCoin } from "@/components/space/globe";
import { SignOutButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { amIAdmin } from "@/lib/shop/orders";
import { useShop } from "@/lib/shop/use-shop";
import { useWalletBalance } from "@/lib/shop/use-wallet";

export const Route = createFileRoute("/profile")({ component: ProfilePage });

/** Profile (owner 2026-12-07): the middle button of the phone menu. Works on desktop too. */
function ProfilePage() {
  const { tx } = useLang();
  usePageTitle("โปรไฟล์", "Profile");
  const { user, isPending } = useCurrentUserState();
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!user || user.isDevFallback) return setAdmin(false);
    amIAdmin()
      .then(setAdmin)
      .catch(() => setAdmin(false));
  }, [user]);

  if (isPending)
    return (
      <ShopShell>
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      </ShopShell>
    );

  const label = user?.displayName ?? user?.primaryEmail ?? "";
  return (
    <ShopShell>
      <div className="profile mu-blur-fade">
        {user ? (
          <>
            <section className="card profile-card profile-head">
              <span className="profile-avatar">
                {user.profileImageUrl ? (
                  <img src={user.profileImageUrl} alt="" referrerPolicy="no-referrer" />
                ) : (
                  <b aria-hidden="true">{label.charAt(0).toUpperCase()}</b>
                )}
              </span>
              <div className="profile-who">
                <h1>{user.displayName ?? tx("สมาชิก", "Member")}</h1>
                {user.primaryEmail ? <p className="muted">{user.primaryEmail}</p> : null}
              </div>
            </section>
            <WalletCard />
          </>
        ) : (
          <section className="card profile-card profile-guest">
            <img src="/brand/logo-v1-640.webp" alt="" width={640} height={357} className="profile-logo" />
            <p>{tx("เข้าสู่ระบบเพื่อดูยอด R coin และติดตามคำสั่งซื้อของคุณ", "Sign in to see your R coin and your orders.")}</p>
            <LoginLink next="/profile" className="btn btn-primary btn-lg">
              {tx("เข้าสู่ระบบ / สมัครสมาชิก", "Sign in / Register")}
            </LoginLink>
          </section>
        )}
        <InstallAppCard />
        <ProfileMenu signedIn={!!user} admin={admin} />
      </div>
    </ShopShell>
  );
}

function WalletCard() {
  const { tx } = useLang();
  const balance = useWalletBalance();
  return (
    <section className="card profile-card profile-wallet">
      <div className="profile-balance">
        <RCoin size={44} />
        <div>
          <small className="muted">{tx("ยอด R coin", "R coin balance")}</small>
          <NumberTicker value={balance} className="profile-amount" />
        </div>
      </div>
      <Link to="/wallet" className="btn btn-primary">
        {tx("เติม R coin", "Top up R coin")}
      </Link>
    </section>
  );
}

function ProfileMenu({ signedIn, admin }: { signedIn: boolean; admin: boolean }) {
  const { tx, lang, setLang } = useLang();
  const { settings } = useShop();
  return (
    <nav className="card profile-card profile-menu" aria-label={tx("เมนูโปรไฟล์", "Profile menu")}>
      {signedIn ? (
        <Link to="/orders" className="profile-link">
          <Row icon="📦" text={tx("คำสั่งซื้อของฉัน", "My orders")} />
        </Link>
      ) : null}
      <Link to="/cart" className="profile-link">
        <Row icon="🛒" text={tx("ตะกร้าสินค้า", "Cart")} />
      </Link>
      <Link to="/" hash="how" className="profile-link">
        <Row icon="📖" text={tx("วิธีเติม", "How it works")} />
      </Link>
      <button type="button" className="profile-link" onClick={() => setLang(lang === "th" ? "en" : "th")}>
        <Row icon="🌐" text={tx("ภาษา", "Language")} end={lang === "th" ? "ไทย" : "English"} />
      </button>
      {settings.contactUrl ? (
        <a className="profile-link" href={settings.contactUrl} target="_blank" rel="noopener noreferrer">
          <Row icon="💬" text={tx("ติดต่อแอดมิน", "Contact us")} />
        </a>
      ) : null}
      {admin ? (
        <Link to="/admin" className="profile-link">
          <Row icon="🛠️" text={tx("หลังร้าน", "Admin")} />
        </Link>
      ) : null}
      {signedIn ? <SignOutButton className="profile-link profile-out" /> : null}
    </nav>
  );
}

function Row({ icon, text, end }: { icon: string; text: string; end?: ReactNode }) {
  return (
    <>
      <span className="profile-ico" aria-hidden="true">
        {icon}
      </span>
      <span className="profile-text">{text}</span>
      {end ? <span className="profile-end">{end}</span> : null}
      <span className="profile-chev" aria-hidden="true">
        ›
      </span>
    </>
  );
}
