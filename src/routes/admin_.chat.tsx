import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AdminInbox } from "@/components/chat/admin-inbox";
import { isIos, isStandalone, PushToggle, registerChatWorker, useInstall } from "@/components/chat/chat-app-tools";
import { LoginLink } from "@/components/login-link";
import { SignInGate } from "@/lib/auth/gates";
import { useLang } from "@/lib/i18n";
import { adminAccess } from "@/lib/auth/admin-guard-fns";
import { AdminLockGate } from "@/components/admin/admin-lock";

/**
 * Admin chat app (owner 2026-12-08): its own installable app (manifest scope
 * /admin/chat, its own chat logo) with phone alerts for new customer messages.
 * The shop's own app keeps the shop logo. Downloaded from /admin → แชท.
 */
export const Route = createFileRoute("/admin_/chat")({
  validateSearch: (search: Record<string, unknown>): { t?: number } => {
    const t = Math.floor(Number(search.t));
    return Number.isFinite(t) && t > 0 ? { t } : {};
  },
  head: () => ({
    meta: [
      { title: "SPACE แชทแอดมิน" },
      { name: "theme-color", content: "#05070c" },
      { name: "robots", content: "noindex" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "SPACE แชท" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      { rel: "manifest", href: "/chat/manifest-v5.webmanifest" },
      { rel: "apple-touch-icon", href: "/chat/app-apple-v5-180.png" },
    ],
  }),
  component: ChatApp,
});

function ChatApp() {
  const { tx } = useLang();
  return (
    <div className="chatapp">
      <SignInGate
        fallback={
          <div className="chatapp-gate">
            <img src="/chat/app-icon-v5-192.png" alt="" width={96} height={96} />
            <h1>SPACE แชทแอดมิน</h1>
            <p>{tx("เข้าสู่ระบบด้วยบัญชีแอดมินเพื่อตอบแชทลูกค้า", "Sign in with an admin account")}</p>
            <LoginLink className="btn btn-primary">{tx("เข้าสู่ระบบ", "Sign in")}</LoginLink>
          </div>
        }
      >
        <ChatAppBody />
      </SignInGate>
    </div>
  );
}

function ChatAppBody() {
  const { tx } = useLang();
  const { t } = Route.useSearch();
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | "locked" | null>(null);
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);
  const { canPrompt, installed, install } = useInstall();
  const [ios, setIos] = useState(false);

  useEffect(() => {
    adminAccess()
      .then((a) => setAllowed(!a.admin ? false : a.lock === "ok" ? true : "locked"))
      .catch(() => setAllowed(false));
    setIos(isIos() && !isStandalone());
    void registerChatWorker()?.catch(() => {});
  }, []);

  // A tapped alert while the app is open: jump to that chat.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      const data = e.data as { type?: string; url?: string } | null;
      if (data?.type !== "open-thread" || !data.url) return;
      const id = Number(new URL(data.url).searchParams.get("t"));
      if (id > 0) void navigate({ to: "/admin/chat", search: { t: id } });
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [navigate]);

  // Unread on the tab title and the app icon (where the phone supports badges).
  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) SPACE แชทแอดมิน` : "SPACE แชทแอดมิน";
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (unread > 0) void nav.setAppBadge?.(unread).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
  }, [unread]);

  const onCounts = useCallback((c: { messages: number }) => setUnread(c.messages), []);
  const onSelect = useCallback((id: number) => void navigate({ to: "/admin/chat", search: id ? { t: id } : {}, replace: true }), [navigate]);

  if (allowed === null) return <p className="chatapp-gate">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (allowed === "locked") {
    return (
      <div className="chatapp-gate chatapp-lock">
        <AdminLockGate notAdmin={null}>{() => <UnlockedReload onDone={() => setAllowed(true)} />}</AdminLockGate>
      </div>
    );
  }
  if (!allowed) {
    return (
      <div className="chatapp-gate">
        <p>{tx("บัญชีนี้ไม่ใช่แอดมิน", "This account isn't an admin")}</p>
        <Link className="btn" to="/">
          {tx("กลับหน้าร้าน", "Back to the shop")}
        </Link>
      </div>
    );
  }

  return (
    <>
      <header className="chatapp-bar">
        <img src="/chat/app-icon-v5-64.png" alt="" width={34} height={34} />
        <b>
          SPACE <span>แชทแอดมิน</span>
        </b>
        {unread > 0 ? <em className="chatapp-unread">{unread}</em> : null}
        <span className="chatapp-grow" />
        {ios && !menu ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setMenu(true)}>
            ⬇ {tx("ติดตั้งแอป", "Install app")}
          </button>
        ) : null}
        {!installed && canPrompt ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void install()}>
            ⬇ {tx("ติดตั้งแอป", "Install app")}
          </button>
        ) : null}
        <button type="button" className="chatapp-menu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={tx("ตั้งค่า", "Settings")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M12 3a6 6 0 0 0-6 6v3.5L4 16h16l-2-3.5V9a6 6 0 0 0-6-6Zm-2 16a2 2 0 0 0 4 0" />
          </svg>
        </button>
      </header>
      {menu ? (
        <div className="chatapp-tools">
          {ios ? (
            <p className="chatapp-ios">
              {tx(
                "iPhone: กดปุ่มแชร์ (สี่เหลี่ยมมีลูกศรขึ้น) ใน Safari → \"เพิ่มไปยังหน้าจอโฮม\" → เปิดแอป SPACE แชท จากหน้าจอโฮม แล้วกดเปิดแจ้งเตือน",
                "iPhone: Safari Share → Add to Home Screen → open SPACE แชท from the home screen, then turn on alerts",
              )}
            </p>
          ) : null}
          <PushToggle />
          <Link className="btn btn-sm" to="/admin">
            {tx("ไปหลังร้าน", "Admin")}
          </Link>
        </div>
      ) : null}
      <AdminInbox app initialThread={t ?? 0} onCounts={onCounts} onSelect={onSelect} />
    </>
  );
}

/** After the 2FA unlock card succeeds: show the inbox. */
function UnlockedReload({ onDone }: { onDone: () => void }) {
  useEffect(() => onDone(), [onDone]);
  return null;
}
