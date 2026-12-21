import { PAUSED_TEXT } from "@/lib/shop/game-status";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RCoinAmount } from "@/components/rcoin-amount";
import { RCoin } from "@/components/space/globe";
import { useLang } from "@/lib/i18n";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { walletChanged } from "@/lib/shop/use-wallet";
import { getMyWallet } from "@/lib/shop/wallet-fns";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { LoginLink } from "@/components/login-link";

export type PayMethod = "qr" | "rcoin";

/** What the server said after "pay with R coin". */
export type CoinPayReply = { ok: true; id: string } | { ok: false; error: string; balance?: number | null; price?: number };

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Pay step, top part (owner 2026-12-11): choose QR (bank app) or R coin. With
 * R coin and enough coins the order is paid at once, no slip; short = how much
 * is missing and a button to top up exactly that.
 */
export function PayMethodPicker({
  price,
  method,
  onMethod,
  onPay,
  disabled,
}: {
  price: number;
  method: PayMethod;
  onMethod: (m: PayMethod) => void;
  /** Make + pay the order with coins. Return the server's answer. */
  onPay: () => Promise<CoinPayReply>;
  disabled?: boolean;
}) {
  const { tx } = useLang();
  // Guest checkout: R coin belongs to an account, so a guest is asked to sign in for it.
  const { guest } = useCurrentUserState();
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    const load = () =>
      getMyWallet()
        .then((w) => live && setBalance(w.balance))
        .catch(() => live && setBalance(0));
    void load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, []);

  const enough = balance != null && balance + 0.0001 >= price;
  const short = balance == null ? 0 : Math.max(0, Math.ceil(price - balance));
  const topupAmount = Math.max(10, short);

  async function pay() {
    setError("");
    setBusy(true);
    try {
      const r = await onPay();
      if (r.ok) {
        walletChanged();
        return;
      }
      if (typeof r.balance === "number") setBalance(r.balance);
      setError(
        r.error === "coins"
          ? tx("R coin ไม่พอสำหรับแพ็กนี้ เติมเพิ่มก่อนนะ", "Not enough R coin for this pack. Top up first.")
          : r.error === "busy"
            ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
            : r.error === "closed"
              ? tx(CLOSED_TEXT.th, CLOSED_TEXT.en)
              : r.error === "paused"
                ? tx(PAUSED_TEXT.th, PAUSED_TEXT.en)
              : r.error === "account"
                ? tx("เข้าสู่ระบบก่อนจึงจะใช้ R coin ได้", "Sign in to pay with R coin.")
              : r.error === "maintenance"
                ? tx("ร้านกำลังปรับปรุง ยังสั่งซื้อไม่ได้", "The shop is under maintenance.")
              : r.error === "linkUsed"
                ? tx("ลิงก์ Razer นี้มีออเดอร์อื่นใช้ไปแล้ว กลับไปขั้นที่ 2 สร้างลิงก์ใหม่", "This Razer link is already on another order. Go back to step 2 and make a new one.")
              : r.error === "link"
                ? tx("ยังไม่มีลิงก์ Razer กลับไปวางลิงก์ในขั้นที่ 2", "No Razer link yet. Paste it in step 2.")
              : r.error === "pay"
                ? tx(
                    "ยังยืนยันกับธนาคารไม่ได้ว่า QR นี้ยังไม่ถูกจ่าย จึงยังไม่หัก R coin (กันจ่ายซ้ำ) ถ้าโอนไปแล้วไม่ต้องทำอะไร รอสักครู่ ถ้ายังไม่โอน ลองกดอีกครั้งใน 1 นาที",
                    "We couldn't confirm this QR is unpaid yet, so no R coin was taken (to avoid paying twice). If you already transferred, just wait; otherwise try again in a minute.",
                  )
                : tx("จ่ายด้วย R coin ไม่สำเร็จ ลองอีกครั้ง", "Couldn't pay with R coin. Try again."),
      );
    } catch {
      setError(tx("จ่ายด้วย R coin ไม่สำเร็จ ลองอีกครั้ง", "Couldn't pay with R coin. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="paymethod">
      <p className="paymethod-title">{tx("เลือกช่องทางชำระเงิน", "Choose how to pay")}</p>
      <div className="paymethod-options" role="radiogroup" aria-label={tx("ช่องทางชำระเงิน", "Payment method")}>
        <button
          type="button"
          role="radio"
          aria-checked={method === "qr"}
          className={`paymethod-option ${method === "qr" ? "is-on" : ""}`}
          onClick={() => onMethod("qr")}
        >
          <span className="paymethod-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" />
            </svg>
          </span>
          <b>{tx("QR พร้อมเพย์", "PromptPay QR")}</b>
          <small>{tx("สแกนจ่ายจากแอปธนาคาร", "Scan with a bank app")}</small>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={method === "rcoin"}
          className={`paymethod-option ${method === "rcoin" ? "is-on" : ""}`}
          onClick={() => onMethod("rcoin")}
        >
          <span className="paymethod-icon" aria-hidden="true">
            <RCoin size={28} />
          </span>
          <b>R coin</b>
          <small>
            {guest
              ? tx("สำหรับสมาชิก", "Members only")
              : `${tx("คงเหลือ", "Balance")} ${balance == null ? "…" : `${money(balance)} R`}`}
          </small>
        </button>
      </div>

      {method === "rcoin" && guest ? (
        <div className="coinpay">
          <p>{tx("R coin ใช้ได้กับบัญชีสมาชิก เข้าสู่ระบบหรือสมัครฟรี แล้วกลับมาจ่ายต่อได้เลย", "R coin needs an account. Sign in or sign up free, then come back to pay.")}</p>
          <LoginLink className="btn btn-primary">{tx("เข้าสู่ระบบ / สมัคร", "Sign in / Sign up")}</LoginLink>
        </div>
      ) : method === "rcoin" ? (
        <div className="coinpay">
          <dl className="coinpay-math">
            <div>
              <dt>{tx("ยอดเหรียญของคุณ", "Your R coin")}</dt>
              <dd>{balance == null ? "…" : <RCoinAmount>{money(balance)}</RCoinAmount>}</dd>
            </div>
            <div>
              <dt>{tx("ราคาแพ็ก", "Pack price")}</dt>
              <dd>
                <RCoinAmount>{money(price)}</RCoinAmount>
              </dd>
            </div>
            <div className={enough ? "" : "is-short"}>
              <dt>{enough ? tx("คงเหลือหลังจ่าย", "Left after paying") : tx("ยังขาดอีก", "Still missing")}</dt>
              <dd>
                {balance == null ? "…" : <RCoinAmount>{money(enough ? balance - price : price - balance)}</RCoinAmount>}
              </dd>
            </div>
          </dl>
          {balance == null ? null : enough ? (
            <>
              <button type="button" className="btn btn-primary btn-lg coinpay-btn" disabled={busy || disabled} onClick={() => void pay()}>
                {busy ? tx("กำลังจ่าย…", "Paying…") : tx(`จ่ายด้วย R coin ${money(price)} R`, `Pay ${money(price)} R`)}
              </button>
              <p className="hint">
                {tx(
                  "กดแล้วหักเหรียญทันที ไม่ต้องโอนเงินหรือแนบสลิป ถ้าออเดอร์ถูกยกเลิก เหรียญจะคืนเข้าบัญชีเอง",
                  "Coins are taken at once, no transfer or slip. If the order is cancelled the coins come back.",
                )}
              </p>
            </>
          ) : (
            <>
              <p className="coinpay-short">
                {tx(`R coin ไม่พอ ขาดอีก ${short.toLocaleString("en-US")} R`, `Not enough R coin: ${short.toLocaleString("en-US")} R short`)}
              </p>
              <Link to="/wallet" search={{ amount: topupAmount }} className="btn btn-primary btn-lg coinpay-btn">
                {tx(`เติม R coin ${topupAmount.toLocaleString("en-US")} บาท`, `Top up ${topupAmount.toLocaleString("en-US")} baht`)}
              </Link>
              <p className="hint">{tx("หรือเลือก \"QR พร้อมเพย์\" เพื่อโอนจ่ายแพ็กนี้ตรงๆ", "Or choose \"PromptPay QR\" to pay for this pack directly.")}</p>
            </>
          )}
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
