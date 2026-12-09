import { Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useWalletBalance } from "@/lib/shop/use-wallet";
import { Fragment, type ReactNode } from "react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { useIsAdmin } from "@/lib/shop/use-admin";
import { RCoinAmount } from "@/components/rcoin-amount";
import { CartButton } from "@/components/cart-button";
import { MobileTabBar } from "@/components/mobile-tabbar";
import { NumberTicker } from "@/components/magic/number-ticker";
import { ShopHoursBadge } from "@/components/shop-hours";
import { MaintenanceGate } from "@/components/maintenance";
import { ContactWidget } from "@/components/contact-widget";

export function ShopShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <MaintenanceGate
      shell={(content) => (
        <div className="shell">
          <ShopNotice />
          <ShopHeader />
          <main className={wide ? "page page-wide" : "page"}>{content}</main>
          <ContactWidget />
          <MobileTabBar />
        </div>
      )}
    >
      {children}
    </MaintenanceGate>
  );
}

function ShopHeader() {
  const { tx, lang, setLang } = useLang();
  const { settings } = useShop();
  const { user, isPending } = useCurrentUserState();
  const admin = useIsAdmin();

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="brand" aria-label={lang === "en" ? settings.nameEn : settings.nameTh}>
          {/* Owner's logo (2026-12-07). New file name = no stale week-long cache. */}
          {/* 260 px copy (27 KB instead of 121 KB) is sharp at the 118 px header size on 2x screens. */}
          <img src="/brand/logo-v2-260.webp" alt={lang === "en" ? settings.nameEn : settings.nameTh} className="brand-logo-full" width={118} height={66} fetchPriority="high" />
        </Link>
        {/* Owner 2026-12-08: bigger tabs that stand out (same colours), one active tab only. */}
        <nav className="topnav" aria-label={tx("เมนูหลัก", "Main menu")}>
          <Link to="/" activeOptions={{ exact: true, includeHash: true }}>
            <NavIcon d="M3 10.5 12 3l9 7.5M5.5 9v11h4.5v-6h4v6h4.5V9" />
            {tx("หน้าแรก", "Home")}
          </Link>
          <Link to="/" hash="games" activeOptions={{ exact: true, includeHash: true }}>
            <NavIcon d="M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4Zm1 2.5v3M5.5 12h3M16 11h.01M18 13h.01" />
            {tx("เติมเกม", "Top up")}
          </Link>
          <Link to="/orders">
            <NavIcon d="M9 5h10M9 12h10M9 19h10M4.5 5h.01M4.5 12h.01M4.5 19h.01" />
            {tx("ติดตามคำสั่งซื้อ", "Track order")}
          </Link>
          <Link to="/" hash="how" activeOptions={{ exact: true, includeHash: true }}>
            <NavIcon d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13ZM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" />
            {tx("วิธีเติม", "How it works")}
          </Link>
          {admin ? (
            <Link to="/admin">
              <NavIcon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" />
              {tx("หลังร้าน", "Admin")}
            </Link>
          ) : null}
        </nav>
        {/* Owner 2026-12-09: logo + tabs on the left, tools on the right in groups
            (hours | R coin + cart | language + account | Facebook at the far right). */}
        <div className="topbar-tools">
          {/* Open / closed (owner 2026-12-08). */}
          <ShopHoursBadge />
          <span className="tool-sep" aria-hidden="true" />
          <WalletButton />
          <CartButton />
          <span className="tool-sep" aria-hidden="true" />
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
          {/* Facebook page, far right (owner 2026-12-09). */}
          {settings.facebookUrl || settings.contactUrl ? (
            <>
              <span className="tool-sep tool-sep-fb" aria-hidden="true" />
              <a
                className="fb-btn"
                href={settings.facebookUrl || settings.contactUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tx("เพจ Facebook ของร้าน", "Our Facebook page")}
                title="Facebook"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6V21h3Z" />
                </svg>
              </a>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function NavIcon({ d }: { d: string }) {
  return (
    <svg className="topnav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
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
      <RCoinAmount>
        <NumberTicker value={balance} />
      </RCoinAmount>
      <span className="wallet-plus" aria-hidden="true">
        +
      </span>
    </Link>
  );
}
