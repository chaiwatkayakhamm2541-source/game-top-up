import { createFileRoute, Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useEffect, useState } from "react";
import { AdminsTab } from "@/components/admin/admins-tab";
import { CatalogTab } from "@/components/admin/catalog-tab";
import { AdminOrders } from "@/components/admin/orders-tab";
import { SettingsTab } from "@/components/admin/settings-tab";
import { RateChangeBanner } from "@/components/admin/supplier-rate-card";
import { SummaryTab } from "@/components/admin/summary-tab";
import { WalletTab } from "@/components/admin/wallet-tab";
import { ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { amIAdmin } from "@/lib/shop/orders";

type Tab = "orders" | "wallet" | "summary" | "settings" | "catalog" | "admins";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = search.tab;
    return tab === "wallet" || tab === "summary" || tab === "settings" || tab === "catalog" || tab === "admins" ? { tab } : {};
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
  const { tab = "orders" } = Route.useSearch();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    amIAdmin()
      .then(setAllowed)
      .catch(() => setAllowed(false));
  }, []);

  if (allowed === null) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (!allowed)
    return (
      <p className="card">
        {tx(
          "บัญชีนี้ไม่ใช่แอดมิน ให้แอดมินเพิ่มอีเมลคุณในแท็บ \"แอดมิน\" หรือใส่ใน ADMIN_EMAILS ของไฟล์ .env",
          "This account isn't an admin. Ask an admin to add your email, or put it in ADMIN_EMAILS in .env.",
        )}
      </p>
    );

  const tabs: { id: Tab; label: string }[] = [
    { id: "orders", label: tx("ออเดอร์", "Orders") },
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
          </Link>
        ))}
      </nav>
      <RateChangeBanner />
      {tab === "orders" ? <AdminOrders /> : null}
      {tab === "wallet" ? <WalletTab /> : null}
      {tab === "summary" ? <SummaryTab /> : null}
      {tab === "catalog" ? <CatalogTab /> : null}
      {tab === "settings" ? <SettingsTab /> : null}
      {tab === "admins" ? <AdminsTab /> : null}
    </>
  );
}
