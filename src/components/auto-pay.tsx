import { BUSY_TEXT } from "@/lib/rate-limit";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { useCallback, useEffect, useRef, useState } from "react";
import { MissionTimer, RadarLoader } from "@/components/magic/mission-timer";
import { useLang } from "@/lib/i18n";
import { getOrder, renewPayment, submitSlip } from "@/lib/shop/orders";
import { secondsLeft } from "@/lib/shop/plernpay";
import { slipPayload } from "@/lib/shop/slip-upload";
import type { OrderView } from "@/lib/shop/types";
import type { AutoOrderState } from "@/lib/shop/use-auto-order";

/** How long the site waits for PlernPay before asking for a slip (owner: 3-5 minutes). */
export const CHECK_SECONDS = 5 * 60;
/** PlernPay QRs live 15 minutes. */
const QR_SECONDS = 15 * 60;

const baht = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Automatic payment: QR with price + satang, a countdown, and a "checking"
 * state that ends by itself when PlernPay sees the money in the shop's bank.
 */
export function AutoPay({ orderId, onPaid }: { orderId: string; onPaid?: () => void }) {
  const { tx } = useLang();
  const [view, setView] = useState<OrderView | null | undefined>(undefined);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const paidOnce = useRef(false);

  const load = useCallback(() => {
    getOrder({ data: { id: orderId } })
      .then((v) => {
        setView(v);
        if (v) setSkew(new Date(v.serverNow).getTime() - Date.now());
      })
      .catch(() => undefined);
  }, [orderId]);
  useEffect(load, [load]);

  const order = view?.order;
  const paid = Boolean(order && order.status !== "pending" && order.status !== "rejected");
  // A slip sent for the admin to check also lets the customer go on (owner's rule).
  const slipSent = Boolean(order && order.status === "pending" && order.slipReceived);
  const proceed = paid || slipSent;
  useEffect(() => {
    if (proceed && !paidOnce.current) {
      paidOnce.current = true;
      onPaid?.();
    }
  }, [proceed, onPaid]);

  // Check every 5 seconds while waiting; tick the countdown every second.
  useEffect(() => {
    if (paid || !order) return;
    const poll = window.setInterval(load, 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [paid, order, load]);

  if (view === undefined) return <div className="qr qr-loading" aria-label={tx("กำลังโหลด QR", "Loading QR")} />;
  if (!view || !order) return <p className="error">{tx("ไม่พบออเดอร์", "Order not found")}</p>;

  if (slipSent)
    return (
      <div className="auto-pay auto-pay-done" role="status">
        <span className="auto-pay-check">✓</span>
        <strong>{tx("ได้รับสลิปแล้ว", "Slip received")}</strong>
        <span className="muted">{tx("แอดมินจะตรวจยอดในบัญชีแล้วเติมให้", "An admin will check the bank and top you up")}</span>
      </div>
    );
  if (paid)
    return (
      <div className="auto-pay auto-pay-done" role="status">
        <span className="auto-pay-check">✓</span>
        <strong>{tx("ได้รับเงินแล้ว", "Payment received")}</strong>
        <span className="muted">
          {tx(`ยอด ฿${baht(order.payAmount ?? order.price)} เข้าบัญชีร้านแล้ว`, `฿${baht(order.payAmount ?? order.price)} arrived`)}
        </span>
      </div>
    );

  const left = secondsLeft(order.payExpiresAt, now + skew);
  const expired = left === 0;
  const checkLeft = Math.max(0, CHECK_SECONDS - (QR_SECONDS - left));
  const checking = !expired && checkLeft > 0;
  const amount = order.payAmount ?? order.price;

  async function renew() {
    setBusy(true);
    setMessage("");
    const r = await renewPayment({ data: { id: orderId } }).catch(() => null);
    if (r?.ok === false && r.error === "busy") setMessage(tx(BUSY_TEXT.th, BUSY_TEXT.en));
    else if (r?.ok === false && r.error === "closed") setMessage(tx(CLOSED_TEXT.th, CLOSED_TEXT.en));
    else if (!r?.ok) setMessage(tx("ขอ QR ใหม่ไม่สำเร็จ ลองอีกครั้ง", "Couldn't make a new QR. Try again."));
    setBusy(false);
    load();
  }

  async function onSlip(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const payload = await slipPayload(file);
      const r = await submitSlip({ data: { id: orderId, ...payload } });
      if (!r.ok && r.error !== "amount" && r.error !== "manual")
        setMessage(
          r.error === "busy"
            ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
            : r.error === "duplicate"
            ? tx("สลิปนี้เคยใช้แล้ว", "This slip was already used.")
            : r.error === "receiver"
              ? tx("สลิปนี้โอนเข้าบัญชีอื่น ไม่ใช่บัญชีร้าน", "This slip was paid to another account.")
              : tx("ส่งสลิปไม่สำเร็จ ลองรูปสลิปเต็มใบจากแอปธนาคาร", "Couldn't send the slip. Try the full slip from your bank app."),
        );
    } catch {
      setMessage(tx("ส่งสลิปไม่สำเร็จ", "Couldn't send the slip."));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
      load();
    }
  }


  return (
    <div className="pay-grid">
      <div className="pay-qr">
        {view.qr && !expired ? (
          <img src={view.qr} alt={tx("QR PromptPay", "PromptPay QR")} className="qr" />
        ) : (
          <div className="qr qr-expired">{tx("QR หมดอายุ", "QR expired")}</div>
        )}
        <div className="pay-amount">
          <span className="muted">{tx("ยอดที่ต้องโอน (ตรงทุกสตางค์)", "Pay exactly")}</span>
          <strong className="pay-exact">฿{baht(amount)}</strong>
          <span className="muted">{order.packageLabel}</span>
          {view.payeeName ? (
            <span className="muted">
              {tx("ชื่อบัญชี", "Account")}: {view.payeeName}
            </span>
          ) : null}
        </div>
      </div>
      <div className={checking ? "auto-pay is-checking" : "auto-pay"} aria-live="polite">
        {checking ? (
          <>
            <MissionTimer left={checkLeft} total={CHECK_SECONDS} label={tx("ตรวจเงินเข้า", "checking")} tone="gold" />
            <strong>{tx("กำลังตรวจเงินเข้า…", "Checking for your payment…")}</strong>
            <span className="muted">
              {tx(
                "สแกน QR แล้วโอนให้ตรงทุกสตางค์ ไม่ต้องแนบสลิป เงินเข้าแล้วจะไปขั้นต่อไปให้เอง",
                "Scan and pay the exact amount. No slip needed: we move on as soon as the money arrives.",
              )}
            </span>
          </>
        ) : (
          <>
            <strong>{tx("ระบบยังไม่เห็นเงินเข้า", "We haven't seen the payment yet")}</strong>
            <span className="muted">
              {tx(
                "ถ้าโอนแล้ว แนบสลิปให้แอดมินตรวจเอง แล้วไปขั้นต่อไปได้เลย (ระบบยังเช็กเงินเข้าให้ต่อ)",
                "Already paid? Attach the slip and an admin will check it. We keep watching for the money too.",
              )}
            </span>
            <label className="btn btn-primary auto-pay-slip">
              {busy ? tx("กำลังส่ง…", "Sending…") : tx("แนบสลิปให้แอดมินตรวจ", "Attach slip for an admin")}
              <input ref={fileRef} type="file" accept="image/*" hidden disabled={busy} onChange={(e) => void onSlip(e.target.files?.[0])} />
            </label>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void renew()} disabled={busy}>
              {tx("ยังไม่ได้โอน? ขอ QR ใหม่", "Not paid yet? New QR")}
            </button>
          </>
        )}
        {message ? (
          <p className="error" role="alert">
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function AutoPayStep({ auto }: { auto: AutoOrderState }) {
  const { tx } = useLang();
  const { start } = auto;
  useEffect(start, [start]);
  if (!auto.orderId)
    return (
      <div className="auto-pay is-checking">
        <RadarLoader label={tx("กำลังสร้าง QR", "Making your QR")} />
        <span className="muted">{tx("กำลังสร้าง QR…", "Making your QR…")}</span>
      </div>
    );
  return <AutoPay orderId={auto.orderId} onPaid={auto.onPaid} />;
}
