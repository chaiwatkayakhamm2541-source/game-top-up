import { PAUSED_TEXT } from "@/lib/shop/game-status";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RadarLoader } from "@/components/magic/mission-timer";
import { RocketCountdown } from "@/components/magic/rocket-countdown";
import { useLang } from "@/lib/i18n";
import { adminSkipPayment, getOrder, renewPayment, submitSlip } from "@/lib/shop/orders";
import { secondsLeft } from "@/lib/shop/plernpay";
import { slipPayload } from "@/lib/shop/slip-upload";
import { useIsAdmin } from "@/lib/shop/use-admin";
import type { OrderView } from "@/lib/shop/types";
import type { AutoOrderState } from "@/lib/shop/use-auto-order";

/** How long the site waits for PlernPay before asking for a slip (owner: 3-5 minutes). */
export const CHECK_SECONDS = 5 * 60;
/** PlernPay QRs live 15 minutes. */
const QR_SECONDS = 15 * 60;

const baht = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Pay step (owner 2026-12-08): the QR sits in the middle, no slip box at first.
 * After paying the customer watches the "orbit launch" countdown while the
 * system checks the bank. Only when that check doesn't see the money does the
 * slip upload appear, and the slip goes to an admin.
 */
export function AutoPay({ orderId, onPaid }: { orderId: string; onPaid?: () => void }) {
  const { tx } = useLang();
  const admin = useIsAdmin();
  const [view, setView] = useState<OrderView | null | undefined>(undefined);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
    // Hidden tab = no checks (saves server work on Cloudflare); coming back checks at once.
    const poll = window.setInterval(() => !document.hidden && load(), 5000);
    const onShow = () => !document.hidden && load();
    document.addEventListener("visibilitychange", onShow);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [paid, order, load]);

  if (view === undefined)
    return (
      <div className="qr qr-loading pay-center-qr" aria-label={tx("กำลังโหลด QR", "Loading QR")} />
    );
  if (!view || !order) return <p className="error">{tx("ไม่พบออเดอร์", "Order not found")}</p>;

  if (slipSent)
    return (
      <div className="auto-pay auto-pay-done" role="status">
        <span className="auto-pay-check">✓</span>
        <strong>{tx("ได้รับสลิปแล้ว", "Slip received")}</strong>
        <span className="muted">
          {tx("แอดมินจะตรวจยอดในบัญชีแล้วเติมให้", "An admin will check the bank and top you up")}
        </span>
      </div>
    );
  if (paid)
    return (
      <div className="auto-pay auto-pay-done" role="status">
        <span className="auto-pay-check">✓</span>
        <strong>
          {order.isTest
            ? tx("ข้ามการจ่ายเงินแล้ว (ออเดอร์ทดสอบ)", "Paying skipped (test order)")
            : tx("ได้รับเงินแล้ว", "Payment received")}
        </strong>
        {order.isTest ? null : (
          <span className="muted">
            {tx(
              `ยอด ฿${baht(order.payAmount ?? order.price)} เข้าบัญชีร้านแล้ว`,
              `฿${baht(order.payAmount ?? order.price)} arrived`,
            )}
          </span>
        )}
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
    else if (r?.ok === false && r.error === "closed")
      setMessage(tx(CLOSED_TEXT.th, CLOSED_TEXT.en));
    else if (r?.ok === false && r.error === "paused") setMessage(tx(PAUSED_TEXT.th, PAUSED_TEXT.en));
    else if (!r?.ok)
      setMessage(tx("ขอ QR ใหม่ไม่สำเร็จ ลองอีกครั้ง", "Couldn't make a new QR. Try again."));
    setBusy(false);
    load();
  }

  async function onSlip(file: File) {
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
                ? tx(
                    "สลิปนี้โอนเข้าบัญชีอื่น ไม่ใช่บัญชีร้าน",
                    "This slip was paid to another account.",
                  )
                : tx(
                    "ส่งสลิปไม่สำเร็จ ลองรูปสลิปเต็มใบจากแอปธนาคาร",
                    "Couldn't send the slip. Try the full slip from your bank app.",
                  ),
        );
    } catch {
      setMessage(tx("ส่งสลิปไม่สำเร็จ", "Couldn't send the slip."));
    } finally {
      setBusy(false);
      load();
    }
  }

  async function skip() {
    setBusy(true);
    const r = await adminSkipPayment({ data: { id: orderId } }).catch(() => null);
    if (!r?.ok)
      setMessage(
        tx("ข้ามไม่สำเร็จ ออเดอร์นี้อาจจ่ายแล้ว", "Couldn't skip. The order may be paid already."),
      );
    setBusy(false);
    load();
  }

  return (
    <div className="pay-center">
      <QrCard
        qr={expired ? null : view.qr}
        expired={expired}
        amount={amount}
        exact
        label={order.packageLabel}
        payee={view.payeeName}
      />
      {checking ? (
        <div className="pay-wait" aria-live="polite">
          <RocketCountdown
            left={checkLeft}
            total={CHECK_SECONDS}
            label={tx("ระบบกำลังตรวจเงินเข้า", "Checking the bank")}
          />
          <strong>
            {tx(
              "โอนแล้วรอได้เลย ระบบตรวจเงินเข้าให้อัตโนมัติ",
              "Paid? Just wait, we check the bank for you",
            )}
          </strong>
          <span className="muted">
            {tx(
              "ไม่ต้องแนบสลิป เงินเข้าเมื่อไหร่จะไปขั้นต่อไปให้เอง โอนให้ตรงทุกสตางค์",
              "No slip needed. We move on as soon as the money arrives. Pay the exact amount.",
            )}
          </span>
        </div>
      ) : (
        <SlipFallback
          busy={busy}
          onSlip={(file) => void onSlip(file)}
          title={
            expired
              ? tx("QR หมดเวลาแล้ว", "The QR has expired")
              : tx("ระบบยังไม่เห็นเงินเข้า", "We haven't seen the payment yet")
          }
          text={tx(
            "ถ้าโอนแล้ว แนบสลิปให้แอดมินตรวจ แล้วไปขั้นต่อไปได้เลย (ระบบยังตรวจเงินเข้าให้ต่อ)",
            "Already paid? Attach the slip for an admin to check and carry on. We keep watching for the money too.",
          )}
        >
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void renew()}
            disabled={busy}
          >
            {tx("ยังไม่ได้โอน? ขอ QR ใหม่", "Not paid yet? New QR")}
          </button>
        </SlipFallback>
      )}
      {admin ? <AdminSkip busy={busy} onSkip={() => void skip()} /> : null}
      {message ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** The QR card in the middle of the pay step. */
export function QrCard({
  qr,
  loading = false,
  expired = false,
  amount,
  exact = false,
  label,
  payee,
}: {
  qr: string | null | undefined;
  loading?: boolean;
  expired?: boolean;
  amount: number;
  exact?: boolean;
  label: string;
  payee?: string | null;
}) {
  const { tx } = useLang();
  return (
    <div className="pay-qr-card">
      {loading ? (
        <div className="qr qr-loading" aria-label={tx("กำลังโหลด QR", "Loading QR")} />
      ) : qr ? (
        <img
          src={qr}
          alt={tx("QR PromptPay", "PromptPay QR")}
          className="qr"
          width={280}
          height={280}
        />
      ) : expired ? (
        <div className="qr qr-expired">{tx("QR หมดอายุ", "QR expired")}</div>
      ) : (
        <p className="error">
          {tx(
            "ร้านยังไม่ได้ตั้งค่าบัญชีรับเงิน",
            "The shop hasn't set up its payment account yet.",
          )}
        </p>
      )}
      <div className="pay-qr-amount">
        <span className="muted">
          {exact
            ? tx("ยอดที่ต้องโอน (ตรงทุกสตางค์)", "Pay exactly")
            : tx("ยอดที่ต้องโอน", "Amount")}
        </span>
        <strong className="pay-exact">฿{baht(amount)}</strong>
        <span className="muted">
          {label}
          {payee ? ` · ${tx("ชื่อบัญชี", "Account")}: ${payee}` : ""}
        </span>
      </div>
    </div>
  );
}

/** Shown only when the automatic check didn't see the money: send the slip to an admin. */
export function SlipFallback({
  title,
  text,
  busy,
  onSlip,
  preview,
  children,
}: {
  title: string;
  text: string;
  busy: boolean;
  onSlip: (file: File) => void;
  preview?: string;
  children?: ReactNode;
}) {
  const { tx } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="pay-fallback" role="status">
      <strong>{title}</strong>
      <span className="muted">{text}</span>
      {preview ? (
        <img src={preview} alt={tx("สลิปที่แนบ", "Attached slip")} className="slip-preview" />
      ) : null}
      <label className="btn btn-primary">
        {busy
          ? tx("กำลังส่ง…", "Sending…")
          : preview
            ? tx("เปลี่ยนรูปสลิป", "Change slip")
            : tx("แนบสลิปให้แอดมินตรวจ", "Attach slip for an admin")}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSlip(file);
            if (fileRef.current) fileRef.current.value = "";
          }}
        />
      </label>
      {children}
    </div>
  );
}

/** Admins only: skip paying; the order becomes a test order (owner 2026-12-08). */
export function AdminSkip({ busy, onSkip }: { busy: boolean; onSkip: () => void }) {
  const { tx } = useLang();
  return (
    <div className="admin-skip">
      <span>
        <b>{tx("โหมดแอดมิน", "Admin")}</b>{" "}
        {tx(
          "ข้ามการจ่ายเงินได้ ออเดอร์จะเป็นออเดอร์ทดสอบ (ไม่ส่ง SuperSix ไม่นับยอดขาย)",
          "Skip paying: it becomes a test order (no supplier, not counted in sales)",
        )}
      </span>
      <button type="button" className="btn btn-sm" onClick={onSkip} disabled={busy}>
        {tx("ข้ามขั้นตอนนี้ (ทดสอบ)", "Skip this step (test)")} ⏭
      </button>
    </div>
  );
}

export function AutoPayStep({ auto }: { auto: AutoOrderState }) {
  const { tx } = useLang();
  const { start } = auto;
  useEffect(start, [start]);
  if (!auto.orderId)
    return (
      <div className="pay-center">
        <div className="pay-wait">
          <RadarLoader label={tx("กำลังสร้าง QR", "Making your QR")} />
          <span className="muted">{tx("กำลังสร้าง QR…", "Making your QR…")}</span>
        </div>
      </div>
    );
  return <AutoPay orderId={auto.orderId} onPaid={auto.onPaid} />;
}
