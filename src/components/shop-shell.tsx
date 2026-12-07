import { Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useWalletBalance } from "@/lib/shop/use-wallet";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { amIAdmin } from "@/lib/shop/orders";
import { RCoin } from "@/components/space/globe";
import { CartButton } from "@/components/cart-button";

export function ShopShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="shell">
      <ShopNotice />
      <ShopHeader />
      <main className={wide ? "page page-wide" : "page"}>{children}</main>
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
      <div className="topbar-inner">
        <Link to="/" className="brand">
          <img src="/logo.webp" alt="" className="brand-logo" width={44} height={44} />
          <span className="brand-text">
            <BrandName name={lang === "en" ? settings.nameEn : settings.nameTh} />
            <span className="brand-sub">
              {tx(`ร้านเติมเกมส์ ${settings.nameTh}`, `${settings.nameEn} game top-ups`)}
            </span>
          </span>
        </Link>
        <nav className="topnav" aria-label={tx("เมนูหลัก", "Main menu")}>
          <Link to="/" activeOptions={{ exact: true, includeHash: false }}>
            {tx("หน้าแรก", "Home")}
          </Link>
          <Link to="/" hash="games" activeOptions={{ exact: true, includeHash: true }}>
            {tx("เติมเกม", "Top up")}
          </Link>
          <Link to="/orders">{tx("ติดตามคำสั่งซื้อ", "Track order")}</Link>
          <Link to="/" hash="how" activeOptions={{ exact: true, includeHash: true }}>
            {tx("วิธีเติม", "How it works")}
          </Link>
          {admin ? <Link to="/admin">{tx("หลังร้าน", "Admin")}</Link> : null}
        </nav>
        <div className="topbar-tools">
          {settings.contactUrl ? (
            <a className="btn btn-outline btn-sm hide-sm" href={settings.contactUrl} target="_blank" rel="noopener noreferrer">
              {tx("ติดต่อแอดมิน", "Contact us")}
            </a>
          ) : null}
          <WalletButton />
          <CartButton />
          <button className="lang-btn" type="button" onClick={() => setLang(lang === "th" ? "en" : "th")}>
            {lang === "th" ? "EN" : "TH"}
          </button>
          {user ? (
            <UserButton />
          ) : isPending ? null : (
            <LoginLink className="btn btn-outline btn-sm">
              {tx("เข้าสู่ระบบ", "Sign in")}
            </LoginLink>
          )}
        </div>
      </div>
    </header>
  );
}

/** Shop name with the first word white and the rest gold ("RTS" + "GAME-TOP UP"). */
function BrandName({ name }: { name: string }) {
  const cut = name.indexOf(" ");
  if (cut < 0) return <span className="brand-name">{name}</span>;
  return (
    <span className="brand-name">
      {name.slice(0, cut)} <em>{name.slice(cut + 1)}</em>
    </span>
  );
}

export function Baht({ value }: { value: number }) {
  return <>฿{value.toLocaleString("en-US", { maximumFractionDigits: 2 })}</>;
}

/** Renders text where `*words*` are highlighted (used for the owner-editable tagline). */
export function Highlighted({ text }: { text: string }) {
  const parts = text.split("*");
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="hl">
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function ShopNotice() {
  const { settings } = useShop();
  if (!settings.noticeTh) return null;
  return <p className="shop-notice">{settings.noticeTh}</p>;
}

/** Game tile: cover art when the game has one, else the short text on its color. */
export function GameBadge({
  game,
  className = "",
}: {
  game: { name: string; badge: string; color: string; image?: string };
  className?: string;
}) {
  if (game.image) {
    return <img className={`game-badge game-badge-img ${className}`} src={game.image} alt={game.name} loading="lazy" />;
  }
  return (
    <span className={`game-badge ${className}`} style={{ background: game.color }}>
      {game.badge}
    </span>
  );
}

/** "R 0.00 +": the whole thing is one button to the top-up page (owner 2026-12-07). */
function WalletButton() {
  const { tx } = useLang();
  const balance = useWalletBalance();
  return (
    <Link to="/wallet" className="wallet" aria-label={tx(`R coin ${balance.toFixed(2)} · เติมเครดิต`, `R coin ${balance.toFixed(2)} · top up`)}>
      <RCoin size={30} />
      <b>{balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
      <span className="wallet-plus" aria-hidden="true">
        +
      </span>
    </Link>
  );
}
