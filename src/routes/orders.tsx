import { createFileRoute, Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useEffect, useMemo, useState } from "react";
import { DateField } from "@/components/date-field";
import { bangkokDayKey, ymdKey, type Ymd } from "@/lib/date-input";
import { Baht, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { listMyOrders } from "@/lib/shop/orders";
import { STATUS_TEXT, type Order } from "@/lib/shop/types";

export const Route = createFileRoute("/orders")({ component: OrdersPage });

function OrdersPage() {
  const { tx } = useLang();
  usePageTitle("ออเดอร์ของฉัน", "My orders");
  return (
    <ShopShell>
      <h1 className="section-title">{tx("ออเดอร์ของฉัน", "My orders")}</h1>
      <SignInGate
        allowGuest
        fallback={<LoginLink className="btn btn-primary">{tx("เข้าสู่ระบบ", "Sign in")}</LoginLink>}
      >
        <GuestOrdersNote />
        <OrderList />
      </SignInGate>
    </ShopShell>
  );
}

/** Guests see their orders made on this device, and how to keep them. */
function GuestOrdersNote() {
  const { tx } = useLang();
  const { guest } = useCurrentUserState();
  if (!guest) return null;
  return (
    <p className="guest-note">
      {tx("ออเดอร์ที่สั่งแบบไม่สมัครจากเครื่องนี้ ", "Orders you placed as a guest on this device. ")}
      <LoginLink className="guest-note-link">
        {tx("เข้าสู่ระบบเพื่อย้ายออเดอร์เข้าบัญชีและดูได้ทุกเครื่อง", "Sign in to move them to your account and see them anywhere")}
      </LoginLink>
    </p>
  );
}

function OrderList() {
  const { tx, lang } = useLang();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState<Ymd | null>(null);
  const [to, setTo] = useState<Ymd | null>(null);
  useEffect(() => {
    listMyOrders()
      .then(setOrders)
      .catch(() => setOrders([]));
  }, []);
  // Search like the home page box (order number), plus game / pack names; then the date range.
  const shown = useMemo(() => {
    if (!orders) return [];
    const q = query.trim().toLowerCase().replace(/\s+/g, " ");
    const lo = from ? ymdKey(from) : null;
    const hi = to ? ymdKey(to) : null;
    return orders.filter((o) => {
      if (
        q &&
        ![o.id, o.gameName ?? o.gameId, o.packageLabel].some((t) => t.toLowerCase().includes(q))
      )
        return false;
      const day = bangkokDayKey(o.createdAt);
      return (lo == null || day >= lo) && (hi == null || day <= hi);
    });
  }, [orders, query, from, to]);
  const filtering = Boolean(query.trim() || from || to);

  if (!orders) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (!orders.length)
    return (
      <div className="card empty-card">
        <p>{tx("ยังไม่มีออเดอร์", "No orders yet.")}</p>
        <Link to="/" className="btn btn-primary">
          {tx("เลือกเกม", "Choose a game")}
        </Link>
      </div>
    );
  return (
    <>
      <form className="card order-search" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="order-search-q">
          <span>{tx("ค้นหาคำสั่งซื้อ", "Search orders")}</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx(
              "เลขคำสั่งซื้อ เช่น ORD-W-2612-00001 หรือชื่อเกม",
              "Order no. e.g. ORD-W-2612-00001, or a game",
            )}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <DateField label={tx("ตั้งแต่วันที่", "From")} value={from} onChange={setFrom} />
        <DateField label={tx("ถึงวันที่", "To")} value={to} onChange={setTo} min={from} />
        {filtering ? (
          <button
            type="button"
            className="btn btn-sm order-search-clear"
            onClick={() => {
              setQuery("");
              setFrom(null);
              setTo(null);
            }}
          >
            {tx("ล้างตัวกรอง", "Clear")}
          </button>
        ) : null}
        <p className="order-search-count muted" aria-live="polite">
          {filtering
            ? tx(
                `พบ ${shown.length} จาก ${orders.length} รายการ`,
                `${shown.length} of ${orders.length} orders`,
              )
            : tx(`ทั้งหมด ${orders.length} รายการ`, `${orders.length} orders`)}
        </p>
      </form>
      {!shown.length ? (
        <p className="card empty-card">{tx("ไม่พบคำสั่งซื้อตามที่ค้นหา", "No orders match.")}</p>
      ) : null}
      <ul className="order-list">
        {shown.map((order) => (
          <li key={order.id}>
            <Link to="/order/$orderId" params={{ orderId: order.id }} className="card order-row">
              <span>
                <strong>{order.gameName ?? order.gameId}</strong> · {order.packageLabel}
                <br />
                <small className="muted">
                  {order.id} ·{" "}
                  {new Date(order.createdAt).toLocaleString(lang === "th" ? "th-TH" : "en-GB")}
                </small>
              </span>
              <span className="order-row-end">
                <Baht value={order.price} />
                <span className={`status status-${order.status}`}>
                  {tx(STATUS_TEXT[order.status].th, STATUS_TEXT[order.status].en)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
