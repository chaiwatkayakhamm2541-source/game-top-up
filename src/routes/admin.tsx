import { createFileRoute, Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useEffect, useState } from "react";
import { AdminsTab } from "@/components/admin/admins-tab";
import { ChatTab } from "@/components/admin/chat-tab";
import { CatalogTab } from "@/components/admin/catalog-tab";
import { AdminOrders } from "@/components/admin/orders-tab";
import { SettingsTab } from "@/components/admin/settings-tab";
import { RateChangeBanner } from "@/components/admin/supplier-rate-card";
import { DashboardTab } from "@/components/admin/dashboard-tab";
import { SummaryTab } from "@/components/admin/summary-tab";
import { WalletTab } from "@/components/admin/wallet-tab";
import { ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { AdminLockGate, LockNowButton } from "@/components/admin/admin-lock";
import { adminChatUnread } from "@/lib/chat/chat-fns";
import { usePoll } from "@/components/chat/chat-bits";

type Tab = "dashboard" | "orders" | "chat" | "wallet" | "summary" | "settings" | "catalog" | "admins";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = search.tab;
    return tab === "dashboard" || tab === "chat" || tab === "wallet" || tab === "summary" || tab === "settings" || tab === "catalog" || tab === "admins" ? { tab } : {};
  },
});

function AdminPage() {
  const { tx } = useLang();
  usePageTitle("หลังร้าน", "Admin");
  return (
    <ShopShell>
      <h1 className="section-title">{tx("หลังร้าน", "Admin")}</h1>
      <SignInGate
        fallback={
          <LoginLink className="btn btn-primary">
            {tx("เข้าสู่ระบบ", "Sign in")}
          </LoginLink>
        }
      >
        <AdminBody />
      </SignInGate>
    </ShopShell>
  );
}

function AdminBody() {
  const { tx } = useLang();
  const [key, setKey] = useState(0);
  return (
    <AdminLockGate
      key={key}
      notAdmin={
        <p className="card">
          {tx(
            "บัญชีนี้ไม่ใช่แอดมิน ให้แอดมินเพิ่มอีเมลคุณในแท็บ \"แอดมิน\" หรือใส่ใน ADMIN_EMAILS ของไฟล์ .env",
            "This account isn't an admin. Ask an admin to add your email, or put it in ADMIN_EMAILS in .env.",
          )}
        </p>
      }
    >
      {() => <AdminTools onLocked={() => setKey((k) => k + 1)} />}
    </AdminLockGate>
  );
}

function AdminTools({ onLocked }: { onLocked: () => void }) {
  const { tx } = useLang();
  const { tab = "orders" } = Route.useSearch();

  // Unread chats on the แชท tab (checked every 20 s while this page is visible).
  const [unread, setUnread] = useState(0);
  const checkUnread = () => adminChatUnread().then((c) => setUnread(c.unread));
  useEffect(() => {
    void checkUnread().catch(() => {});
  }, []);
  usePoll(checkUnread, 20000, tab !== "chat");
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "dashboard", label: tx("แดชบอร์ด", "Dashboard") },
    { id: "orders", label: tx("ออเดอร์", "Orders") },
    { id: "chat", label: tx("แชท", "Chat"), badge: tab === "chat" ? 0 : unread },
    { id: "wallet", label: tx("เติม R coin", "R coin top-ups") },
    { id: "summary", label: tx("สรุปยอดขาย", "Sales summary") },
    { id: "catalog", label: tx("เกมและราคา", "Games & prices") },
    { id: "settings", label: tx("ตั้งค่าร้าน", "Shop settings") },
    { id: "admins", label: tx("แอดมิน", "Admins") },
  ];

  return (
    <>
      <nav className="tabs" aria-label={tx("เมนูหลังร้าน", "Admin menu")}>
        {tabs.map((item) => (
          <Link
            key={item.id}
            to="/admin"
            search={item.id === "orders" ? {} : { tab: item.id }}
            className={`tab ${tab === item.id ? "is-selected" : ""}`}
            aria-current={tab === item.id ? "page" : undefined}
          >
            {item.label}
            {item.badge ? <em className="tab-badge">{item.badge}</em> : null}
          </Link>
        ))}
        <LockNowButton onLocked={onLocked} />
      </nav>
      <RateChangeBanner />
      {tab === "orders" ? <AdminOrders /> : null}
      {tab === "dashboard" ? <DashboardTab /> : null}
      {tab === "chat" ? <ChatTab /> : null}
      {tab === "wallet" ? <WalletTab /> : null}
      {tab === "summary" ? <SummaryTab /> : null}
      {tab === "catalog" ? <CatalogTab /> : null}
      {tab === "settings" ? <SettingsTab /> : null}
      {tab === "admins" ? <AdminsTab /> : null}
    </>
  );
}
