import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Baht, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { findGame } from "@/lib/shop/catalog";
import { adminListOrders, adminSetStatus } from "@/lib/shop/orders";
import { ORDER_STATUSES, STATUS_TEXT, type Order, type OrderStatus } from "@/lib/shop/types";

export const Route = createFileRoute("/admin")({ component: AdminPage });

function AdminPage() {
  const { tx } = useLang();
  usePageTitle("หลังร้าน", "Admin");
  return (
    <ShopShell>
      <h1 className="section-title">{tx("หลังร้าน: ออเดอร์", "Admin: orders")}</h1>
      <SignInGate
        fallback={
          <Link to="/login" className="btn btn-primary">
            {tx("เข้าสู่ระบบ", "Sign in")}
          </Link>
        }
      >
        <AdminOrders />
      </SignInGate>
    </ShopShell>
  );
}

function AdminOrders() {
  const { tx } = useLang();
  const [filter, setFilter] = useState<OrderStatus | "all">("slip_ok");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [denied, setDenied] = useState(false);

  const load = useCallback(() => {
    adminListOrders({ data: { status: filter } })
      .then((rows) => {
        setDenied(false);
        setOrders(rows);
      })
      .catch(() => setDenied(true));
  }, [filter]);
  useEffect(load, [load]);

  async function setStatus(order: Order, status: OrderStatus) {
    const note =
      status === "rejected" ? (window.prompt(tx("เหตุผล (ลูกค้าจะเห็น)", "Reason (customer sees this)")) ?? "") : "";
    await adminSetStatus({ data: { id: order.id, status, note } });
    load();
  }

  if (denied)
    return (
      <p className="card">
        {tx(
          "บัญชีนี้ไม่ใช่แอดมิน เพิ่มอีเมลใน ADMIN_EMAILS ของไฟล์ .env",
          "This account isn't an admin. Add its email to ADMIN_EMAILS in .env.",
        )}
      </p>
    );

  return (
    <>
      <div className="filters">
        {(["all", ...ORDER_STATUSES] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={`chip ${filter === status ? "is-selected" : ""}`}
            onClick={() => setFilter(status)}
          >
            {status === "all" ? tx("ทั้งหมด", "All") : tx(STATUS_TEXT[status].th, STATUS_TEXT[status].en)}
          </button>
        ))}
      </div>
      {!orders ? (
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      ) : !orders.length ? (
        <p className="card">{tx("ไม่มีออเดอร์ในสถานะนี้", "No orders with this status.")}</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{tx("ออเดอร์", "Order")}</th>
                <th>{tx("ลูกค้า", "Customer")}</th>
                <th>{tx("สินค้า", "Item")}</th>
                <th>{tx("ไอดีผู้เล่น", "Player ID")}</th>
                <th>{tx("ยอด / สลิป", "Price / slip")}</th>
                <th>{tx("สถานะ", "Status")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link to="/order/$orderId" params={{ orderId: order.id }}>
                      {order.id}
                    </Link>
                    <br />
                    <small className="muted">{new Date(order.createdAt).toLocaleString()}</small>
                  </td>
                  <td>
                    {order.accountName}
                    <br />
                    <small className="muted">{order.accountEmail}</small>
                  </td>
                  <td>
                    {findGame(order.gameId)?.name ?? order.gameId}
                    <br />
                    {order.packageLabel}
                  </td>
                  <td>
                    <code>{order.playerId}</code>
                    {order.serverId ? ` (${order.serverId})` : ""}
                  </td>
                  <td>
                    <Baht value={order.price} />
                    <br />
                    <small className={order.slipAmount != null && order.slipAmount !== order.price ? "error" : "muted"}>
                      {order.slipAmount != null ? `${tx("สลิป", "slip")} ฿${order.slipAmount}` : tx("ยังไม่มีสลิป", "no slip")}
                    </small>
                  </td>
                  <td>
                    <span className={`status status-${order.status}`}>
                      {tx(STATUS_TEXT[order.status].th, STATUS_TEXT[order.status].en)}
                    </span>
                  </td>
                  <td className="actions">
                    {order.status !== "done" ? (
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => void setStatus(order, "done")}>
                        {tx("เติมแล้ว", "Mark done")}
                      </button>
                    ) : null}
                    {order.status !== "rejected" ? (
                      <button className="btn btn-sm" type="button" onClick={() => void setStatus(order, "rejected")}>
                        {tx("ปฏิเสธ", "Reject")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">
        {tx(
          "ก่อนกด \"เติมแล้ว\" ให้เช็กว่าเงินเข้าบัญชีจริงในแอปธนาคาร ระบบอ่านยอดจากรูปสลิปเท่านั้น สลิปปลอมได้",
          "Before marking done, confirm the money arrived in your bank app. The system only reads the slip image, and slips can be faked.",
        )}
      </p>
    </>
  );
}
