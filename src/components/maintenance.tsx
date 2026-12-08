import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { LoginLink } from "@/components/login-link";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang } from "@/lib/i18n";
import { amIAdmin } from "@/lib/shop/orders";
import { useShop } from "@/lib/shop/use-shop";

/** Pages that stay open in maintenance so admins can sign in and switch it off. */
const OPEN_PATHS = ["/login", "/reset-password", "/admin"];

/** Is the signed-in user an admin? `checked` = the answer is known. */
function useIsAdmin() {
  const { user, isPending } = useCurrentUserState();
  const [state, setState] = useState<{ id: string; admin: boolean } | null>(null);
  useEffect(() => {
    if (!user || user.isDevFallback) return;
    let live = true;
    amIAdmin()
      .then((admin) => live && setState({ id: user.id, admin }))
      .catch(() => live && setState({ id: user.id, admin: false }));
    return () => {
      live = false;
    };
  }, [user]);
  if (isPending) return { admin: false, checked: false };
  if (!user || user.isDevFallback) return { admin: false, checked: true };
  if (state?.id !== user.id) return { admin: false, checked: false };
  return { admin: state.admin, checked: true };
}

/**
 * Maintenance mode (owner 2026-12-08, /admin → ตั้งค่าร้าน): customers see only the
 * "กำลังปรับปรุง" screen; admins see the shop with a banner. Sign-in and /admin
 * always stay open. The server also refuses new orders and payments (paymentBlock).
 */
export function MaintenanceGate({ children, shell }: { children: ReactNode; shell: (content: ReactNode) => ReactNode }) {
  const { settings } = useShop();
  const { tx } = useLang();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { admin } = useIsAdmin();
  const on = settings.maintenance === "on";
  const open = OPEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (!on) return <>{shell(children)}</>;
  if (admin || open) {
    return (
      <>
        <p className="maint-banner" role="status">
          {admin
            ? tx("โหมดปิดปรับปรุงเปิดอยู่ ลูกค้าเห็นหน้า \"กำลังปรับปรุง\"", "Maintenance mode is on: customers see the maintenance page")
            : tx("ร้านกำลังปรับปรุง ตอนนี้เข้าใช้งานได้เฉพาะแอดมิน", "We're under maintenance: admins only for now")}
          {admin ? (
            <>
              {" · "}
              <Link to="/admin">{tx("ปิดได้ที่ หลังร้าน → ตั้งค่าร้าน", "Turn it off in Admin → Settings")}</Link>
            </>
          ) : null}
        </p>
        {shell(children)}
      </>
    );
  }
  return <MaintenanceScreen />;
}

function MaintenanceScreen() {
  const { settings } = useShop();
  const { tx, lang, setLang } = useLang();
  const message = (lang === "en" ? settings.maintenanceEn : settings.maintenanceTh) || settings.maintenanceTh;
  return (
    <main className="maint">
      <div className="maint-card">
        <img className="maint-logo" src="/brand/logo-v1-640.webp" alt={lang === "en" ? settings.nameEn : settings.nameTh} width={220} height={123} />
        <p className="maint-kick">
          <i aria-hidden="true" /> SYSTEM UPGRADE
        </p>
        <h1>{tx("กำลังปรับปรุง", "Under maintenance")}</h1>
        <p className="maint-text">{message}</p>
        <div className="maint-bar" aria-hidden="true">
          <span />
        </div>
        <div className="maint-actions">
          {settings.contactUrl ? (
            <a className="btn btn-primary" href={settings.contactUrl} target="_blank" rel="noopener noreferrer">
              {tx("ติดต่อแอดมิน", "Contact us")}
            </a>
          ) : null}
          <button className="lang-btn" type="button" onClick={() => setLang(lang === "th" ? "en" : "th")}>
            {lang === "th" ? "EN" : "TH"}
          </button>
        </div>
        <LoginLink next="/admin" className="maint-admin">
          {tx("สำหรับแอดมิน: เข้าสู่ระบบ", "Admins: sign in")}
        </LoginLink>
      </div>
    </main>
  );
}
