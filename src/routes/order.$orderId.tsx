import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Baht, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { findGame } from "@/lib/shop/catalog";
import { getOrder, submitSlip } from "@/lib/shop/orders";
import { slipPayload } from "@/lib/shop/slip-upload";
import { STATUS_TEXT, type OrderView } from "@/lib/shop/types";

export const Route = createFileRoute("/order/$orderId")({ component: OrderPage });

function OrderPage() {
  return (
    <ShopShell>
      <SignInGate fallback={<SignInPrompt />}>
        <OrderDetail />
      </SignInGate>
    </ShopShell>
  );
}

function SignInPrompt() {
  const { tx } = useLang();
  return (
    <div className="card">
      <p>{tx("เข้าสู่ระบบเพื่อดูออเดอร์", "Sign in to see this order.")}</p>
      <Link to="/login" className="btn btn-primary">
        {tx("เข้าสู่ระบบ", "Sign in")}
      </Link>
    </div>
  );
}

function OrderDetail() {
  const { orderId } = Route.useParams();
  const { tx } = useLang();
  usePageTitle(`ออเดอร์ ${orderId}`, `Order ${orderId}`);
  const [view, setView] = useState<OrderView | null | undefined>(undefined);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    getOrder({ data: { id: orderId } })
      .then(setView)
      .catch(() => setView(null));
  }, [orderId]);
  useEffect(load, [load]);

  if (view === undefined) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (view === null) return <p className="card">{tx("ไม่พบออเดอร์นี้", "Order not found.")}</p>;
  const { order, qr, payeeName } = view;
  const game = findGame(order.gameId);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const payload = await slipPayload(file);
      const result = await submitSlip({ data: { id: order.id, ...payload } });
      if (result.ok) {
        setMessage(tx("ได้รับสลิปแล้ว ยอดตรง รอทีมงานเติมให้", "Slip received and the amount matches. We're topping you up."));
      } else if (result.error === "amount") {
        setMessage(
          tx(
            `ยอดในสลิป (฿${result.amount}) ไม่ตรงกับยอดออเดอร์ ทีมงานจะตรวจให้`,
            `The slip shows ฿${result.amount}, which doesn't match this order. We'll check it.`,
          ),
        );
      } else if (result.error === "duplicate") {
        setMessage(tx("สลิปนี้เคยใช้แล้ว", "This slip was already used."));
      } else if (result.error === "unread") {
        setMessage(tx("อ่านยอดในสลิปไม่ได้ ลองรูปที่ชัดกว่านี้", "Couldn't read the slip. Try a clearer image."));
      } else {
        setMessage(tx("ส่งสลิปไม่สำเร็จ ลองอีกครั้ง", "Couldn't send the slip. Try again."));
      }
      load();
    } catch {
      setMessage(tx("ส่งสลิปไม่สำเร็จ ลองอีกครั้ง", "Couldn't send the slip. Try again."));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="order-layout">
      <section className="card">
        <h1 className="order-title">
          {tx("ออเดอร์", "Order")} <code>{order.id}</code>
        </h1>
        <span className={`status status-${order.status}`}>{tx(STATUS_TEXT[order.status].th, STATUS_TEXT[order.status].en)}</span>
        <dl className="order-facts">
          <dt>{tx("เกม", "Game")}</dt>
          <dd>{game?.name ?? order.gameId}</dd>
          <dt>{tx("แพ็กเกจ", "Package")}</dt>
          <dd>{order.packageLabel}</dd>
          <dt>{tx("ไอดีผู้เล่น", "Player ID")}</dt>
          <dd>
            {order.playerId}
            {order.serverId ? ` (${order.serverId})` : ""}
          </dd>
          <dt>{tx("ยอดชำระ", "Total")}</dt>
          <dd className="total">
            <Baht value={order.price} />
          </dd>
        </dl>
        {order.adminNote ? <p className="hint">{order.adminNote}</p> : null}
      </section>

      {order.status === "pending" ? (
        <section className="card pay-card">
          <h2>{tx("สแกนจ่ายผ่าน PromptPay", "Pay with PromptPay")}</h2>
          {qr ? (
            <>
              <img src={qr} alt={tx("QR PromptPay", "PromptPay QR")} className="qr" />
              {payeeName ? (
                <p className="muted">
                  {tx("ชื่อบัญชี", "Account name")}: {payeeName}
                </p>
              ) : null}
              <p className="hint">
                {tx("QR นี้ใส่ยอดให้แล้ว โอนให้ตรงยอดเพื่อให้ระบบตรวจได้", "The amount is built into the QR. Pay the exact amount.")}
              </p>
            </>
          ) : (
            <p className="error">
              {tx("ร้านยังไม่ได้ตั้งค่าบัญชีรับเงิน", "The shop hasn't set up its payment account yet.")}
            </p>
          )}
          <label className="btn btn-primary upload">
            {busy ? tx("กำลังตรวจสลิป…", "Checking slip…") : tx("อัปโหลดสลิป", "Upload slip")}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              disabled={busy}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
        </section>
      ) : null}
      {message ? (
        <p className="card notice" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
