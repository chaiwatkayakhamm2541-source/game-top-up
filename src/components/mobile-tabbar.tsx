import { Link, useRouterState } from "@tanstack/react-router";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { useLang } from "@/lib/i18n";

/**
 * Phone menu at the bottom of the screen (owner 2026-12-07): หน้าหลัก, เติมเกม,
 * โปรไฟล์ (raised in the middle), ติดตามคำสั่งซื้อ, วิธีเติม. Shown under 760px
 * only (CSS `.tabbar`); the header tabs are hidden there.
 */
export function MobileTabBar() {
  const { tx } = useLang();
  const user = useCurrentUser();
  const where = useRouterState({ select: (s) => `${s.location.pathname}#${s.location.hash}` });
  const [pathname, hash = ""] = where.split("#");
  const home = pathname === "/";
  const on = {
    home: home && hash !== "games" && hash !== "how",
    games: (home && hash === "games") || pathname.startsWith("/game/") || pathname === "/cart",
    me: pathname === "/profile" || pathname === "/wallet" || pathname.startsWith("/topup/") || pathname === "/login",
    track: pathname === "/orders" || pathname.startsWith("/order/"),
    how: home && hash === "how",
  };
  const label = user?.displayName ?? user?.primaryEmail ?? "";
  return (
    <nav className="tabbar" aria-label={tx("เมนูมือถือ", "Phone menu")}>
      <Link to="/" className={item(on.home)} aria-current={on.home ? "page" : undefined}>
        <Icon d="M3 10.5 12 3l9 7.5M5.5 9v11h4.5v-6h4v6h4.5V9" />
        <span>{tx("หน้าหลัก", "Home")}</span>
      </Link>
      <Link to="/" hash="games" className={item(on.games)} aria-current={on.games ? "page" : undefined}>
        <Icon d="M7 8h10a4 4 0 0 1 3.9 4.9l-.8 3.6a2.4 2.4 0 0 1-4.1 1.1L14.2 16H9.8L8 17.6a2.4 2.4 0 0 1-4.1-1.1l-.8-3.6A4 4 0 0 1 7 8ZM8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01" />
        <span>{tx("เติมเกม", "Top up")}</span>
      </Link>
      <Link to="/profile" className={`${item(on.me)} tabbar-me`} aria-current={on.me ? "page" : undefined}>
        <span className="tabbar-orb">
          {user?.profileImageUrl ? (
            <img src={user.profileImageUrl} alt="" referrerPolicy="no-referrer" />
          ) : user ? (
            <b aria-hidden="true">{label.charAt(0).toUpperCase()}</b>
          ) : (
            <Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5a7.5 7.5 0 0 1 15 0" />
          )}
        </span>
        <span>{tx("โปรไฟล์", "Profile")}</span>
      </Link>
      <Link to="/orders" className={item(on.track)} aria-current={on.track ? "page" : undefined}>
        <Icon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-4.5 5-5" />
        <span>{tx("ติดตาม", "Track")}</span>
      </Link>
      <Link to="/" hash="how" className={item(on.how)} aria-current={on.how ? "page" : undefined}>
        <Icon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.6-11.4a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.2-2.6 3.9M12 17h.01" />
        <span>{tx("วิธีเติม", "How to")}</span>
      </Link>
    </nav>
  );
}

const item = (on: boolean) => (on ? "tabbar-item is-on" : "tabbar-item");

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
