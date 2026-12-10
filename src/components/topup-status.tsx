import { Link } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties } from "react";
import { ContactAdmin } from "@/components/contact-admin";
import { RocketCountdown } from "@/components/magic/rocket-countdown";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { TOPUP_MINUTES, type Order, type OrderView } from "@/lib/shop/types";

/** The customer is waiting for the admin to top up. */
function isWaiting(order: Order) {
  return order.status === "slip_ok" || (order.status === "pending" && order.slipReceived);
}

export function TopupStatus({ view }: { view: OrderView }) {
  const { tx } = useLang();
  const { settings } = useShop();
  const { order } = view;
  // Offset between the server clock and this device, so the countdown is right on any phone.
  const [skew] = useState(() => new Date(view.serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + skew);
  const waiting = isWaiting(order);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now() + skew), 1000);
    return () => window.clearInterval(timer);
  }, [waiting, skew]);

  if (order.status === "done") {
    return (
      <section className="card topup-status is-done" role="status">
        <span className="topup-icon" aria-hidden="true">
          ✓
          <span className="mu-confetti">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ "--i": i } as CSSProperties} />
            ))}
          </span>
        </span>
        <h2>{tx("เติมสำเร็จ", "Top-up complete")}</h2>
        <p>
          {tx(
            `${order.packageLabel} เข้าเกมแล้ว เข้าเกมไปเช็กได้เลย`,
            `${order.packageLabel} is in your account. Check in game.`,
          )}
        </p>
        <Link to="/" className="btn btn-outline">
          {tx("เติมเพิ่ม", "Top up again")}
        </Link>
      </section>
    );
  }
  if (order.status === "rejected") {
    return (
      <section className="card topup-status is-rejected" role="status">
        <span className="topup-icon" aria-hidden="true">
          !
        </span>
        <h2>{tx("ออเดอร์ถูกปฏิเสธ", "Order rejected")}</h2>
        <p>{order.adminNote ?? tx("ติดต่อแอดมินเพื่อสอบถาม", "Please contact us.")}</p>
        <ContactAdmin className="btn btn-primary" href={settings.contactUrl} message={tx(`สอบถามออเดอร์ ${order.id}`, `About order ${order.id}`)}>
          {tx("ติดต่อแอดมิน", "Contact us")}
        </ContactAdmin>
      </section>
    );
  }

  const total = TOPUP_MINUTES * 60;
  const left = Math.max(
    0,
    Math.round((new Date(order.createdAt).getTime() + total * 1000 - now) / 1000),
  );
  const slipChecked = order.status === "slip_ok";
  return (
    <section className="card topup-status is-waiting" role="status" aria-live="polite">
      <RocketCountdown left={left} total={total} label={tx("แอดมินกำลังเติม", "Topping up")} tone="red" />
      <h2>
        {left > 0
          ? tx("แอดมินกำลังเติมให้", "We're topping you up")
          : tx("ใกล้เสร็จแล้ว", "Almost there")}
      </h2>
      <p className="muted">
        {left > 0
          ? tx(
              'ไม่ต้องรีเฟรช หน้านี้จะขึ้น "เติมสำเร็จ" ให้เองเมื่อเติมเสร็จ',
              "No need to refresh. This page updates when it's done.",
            )
          : tx(
              "ใช้เวลานานกว่าปกติเล็กน้อย ถ้ารีบทักแอดมินได้เลย",
              "Taking a little longer than usual. Message us if you're in a hurry.",
            )}
      </p>
      <ol className="topup-track">
        <li className="is-done">{tx("ส่งออเดอร์", "Order sent")}</li>
        <li className={slipChecked ? "is-done" : "is-current"}>
          {slipChecked
            ? order.slipCheck?.provider === "rcoin"
              ? tx("จ่ายด้วย R coin แล้ว", "Paid with R coin")
              : tx("ยอดสลิปตรง", "Slip matches")
            : tx("แอดมินตรวจยอดเงิน", "Checking payment")}
        </li>
        <li className={slipChecked ? "is-current" : ""}>{tx("แอดมินเติม", "Topping up")}</li>
        <li>{tx("เติมสำเร็จ", "Done")}</li>
      </ol>
      {left === 0 ? (
        <ContactAdmin className="btn btn-outline" href={settings.contactUrl} message={tx(`สอบถามออเดอร์ ${order.id}`, `About order ${order.id}`)}>
          {tx("ทักแอดมิน", "Message us")}
        </ContactAdmin>
      ) : null}
    </section>
  );
}
