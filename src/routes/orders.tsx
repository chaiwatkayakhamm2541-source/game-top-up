import { createFileRoute, Link } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { useEffect, useState } from "react";
import { Baht, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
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
        fallback={
          <LoginLink className="btn btn-primary">
            {tx("เข้าสู่ระบบ", "Sign in")}
          </LoginLink>
        }
      >
        <OrderList />
      </SignInGate>
    </ShopShell>
  );
}

function OrderList() {
  const { tx } = useLang();
  const [orders, setOrders] = useState<Order[] | null>(null);
  useEffect(() => {
    listMyOrders()
      .then(setOrders)
      .catch(() => setOrders([]));
  }, []);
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
    <ul className="order-list">
      {orders.map((order) => (
        <li key={order.id}>
          <Link to="/order/$orderId" params={{ orderId: order.id }} className="card order-row">
            <span>
              <strong>{order.gameName ?? order.gameId}</strong> · {order.packageLabel}
              <br />
              <small className="muted">
                {order.id} · {new Date(order.createdAt).toLocaleString()}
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
  );
}
