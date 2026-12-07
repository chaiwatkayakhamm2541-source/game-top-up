import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LoginLink } from "@/components/login-link";
import { MissionTimer } from "@/components/magic/mission-timer";
import { NotFoundPage } from "@/components/not-found";
import { ShopShell } from "@/components/shop-shell";
import { RCoin } from "@/components/space/globe";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { slipPayload } from "@/lib/shop/slip-upload";
import { walletChanged } from "@/lib/shop/use-wallet";
import { getWalletTopup, submitWalletSlip } from "@/lib/shop/wallet-fns";
import type { WalletTopupView } from "@/lib/shop/wallet";

/** Pay page of one R coin top-up: QR for the chosen amount, slip, then wait for the admin. */
export const Route = createFileRoute("/topup/$topupId")({ component: TopupPage });

function TopupPage() {
  const { tx } = useLang();
  usePageTitle("จ่ายเงินเติม R coin", "Pay for R coin");
  return (
    <ShopShell>
      <div className="narrow-page">
        <SignInGate
          fallback={
            <div className="card">
              <p>{tx("เข้าสู่ระบบเพื่อดูรายการเติม", "Sign in to see this top-up.")}</p>
              <LoginLink className="btn btn-primary">{tx("เข้าสู่ระบบ", "Sign in")}</LoginLink>
            </div>
          }
        >
          <TopupBody />
        </SignInGate>
      </div>
    </ShopShell>
  );
}

const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function TopupBody() {
  const { tx } = useLang();
  const { topupId } = Route.useParams();
  const [view, setView] = useState<WalletTopupView | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [slip, setSlip] = useState<File | null>(null);
  const [slipUrl, setSlipUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const credited = useRef(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      getWalletTopup({ data: { id: topupId } })
        .then((v) => {
          if (!live) return;
          setView(v);
          if (v?.status === "credited" && !credited.current) {
            credited.current = true;
            walletChanged();
          }
        })
        .catch(() => live && setView((old) => old ?? null));
    void load();
    const poll = window.setInterval(load, 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [topupId]);

  useEffect(() => {
    if (!slip) return setSlipUrl("");
    const url = URL.createObjectURL(slip);
    setSlipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [slip]);

  if (view === undefined) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (view === null) return <NotFoundPage />;

  async function sendSlip() {
    if (!slip || !view) return;
    setBusy(true);
    setError("");
    try {
      const payload = await slipPayload(slip);
      const r = await submitWalletSlip({ data: { id: view.id, ...payload } });
      if (r.ok) {
        setView({ ...view, slipSent: true, qr: null });
        setSlip(null);
      } else
        setError(
          r.error === "busy"
            ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
            : r.error === "duplicate"
              ? tx("สลิปนี้เคยใช้แล้ว", "This slip was already used")
              : r.error === "closed"
                ? tx("รายการนี้ปิดแล้ว", "This top-up is closed")
                : tx("รูปสลิปไม่ถูกต้อง ลองรูปอื่น", "That image didn't work. Try another."),
        );
    } catch {
      setError(tx("ส่งสลิปไม่สำเร็จ ลองอีกครั้ง", "Couldn't send the slip. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const left = view.expiresAt
    ? Math.max(0, Math.floor((new Date(view.expiresAt).getTime() - now) / 1000))
    : null;
  const expired = left === 0 && !view.paid && !view.slipSent;

  return (
    <>
      <h1 className="section-title">{tx("บัญชี R coin", "R coin account")}</h1>
      <section className="card wallet-card">
        <div className="wallet-balance">
          <RCoin size={44} />
          <span>
            <small className="muted">{tx("ยอดคงเหลือ", "Balance")}</small>
            <b>{money(view.balance)}</b>
          </span>
          <small className="muted wallet-rate">{view.id}</small>
        </div>

        {view.status === "credited" ? (
          <div className="wallet-done mu-pop">
            <span aria-hidden="true">🎉</span>
            <strong>
              {tx(
                `เติม ${view.amount.toLocaleString("en-US")} R สำเร็จ`,
                `${view.amount.toLocaleString("en-US")} R added`,
              )}
            </strong>
            <Link to="/" hash="games" className="btn btn-primary">
              {tx("ไปเลือกเกม", "Choose a game")}
            </Link>
          </div>
        ) : view.status === "rejected" ? (
          <div className="flow-empty">
            <p>
              {tx(
                "รายการนี้ไม่ผ่าน (ไม่พบเงินเข้า) ถ้าโอนแล้วติดต่อแอดมิน",
                "This top-up was rejected. If you paid, contact us.",
              )}
            </p>
            <Link to="/wallet" className="btn btn-primary">
              {tx("เติมใหม่", "Top up again")}
            </Link>
          </div>
        ) : view.paid || view.slipSent ? (
          <div className="topup-status is-waiting wallet-wait">
            <h2>
              {view.paid
                ? tx("เงินเข้าแล้ว รอแอดมินเติมเหรียญ", "Payment received, adding your coins")
                : tx("ได้รับสลิปแล้ว รอแอดมินตรวจ", "Slip received, we're checking")}
            </h2>
            <p className="muted">
              {tx(
                `แอดมินจะเติม ${view.amount.toLocaleString("en-US")} R เข้าบัญชีให้ หน้านี้จะอัปเดตเอง`,
                `We'll add ${view.amount.toLocaleString("en-US")} R. This page updates by itself.`,
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="pay-grid">
              <div className="pay-qr">
                {expired ? (
                  <p className="error">{tx("QR หมดเวลาแล้ว", "This QR has expired")}</p>
                ) : view.qr ? (
                  <img src={view.qr} alt={tx("QR PromptPay", "PromptPay QR")} className="qr" />
                ) : (
                  <p className="error">
                    {tx(
                      "ร้านยังไม่ได้ตั้งค่าบัญชีรับเงิน",
                      "The shop hasn't set up its payment account yet.",
                    )}
                  </p>
                )}
                <div className="pay-amount">
                  <span className="muted">{tx("ยอดที่ต้องโอน", "Amount")}</span>
                  <strong>฿{money(view.payAmount)}</strong>
                  <span className="muted">
                    {tx(
                      `ได้ ${view.amount.toLocaleString("en-US")} R`,
                      `You get ${view.amount.toLocaleString("en-US")} R`,
                    )}
                  </span>
                  {view.payeeName ? (
                    <span className="muted">
                      {tx("ชื่อบัญชี", "Account")}: {view.payeeName}
                    </span>
                  ) : null}
                </div>
              </div>
              {left !== null && !expired ? (
                <MissionTimer
                  left={left}
                  total={15 * 60}
                  label={tx("QR หมดเวลาใน", "QR expires in")}
                  tone="gold"
                />
              ) : null}
            </div>
            {view.payAmount !== view.amount ? (
              <p className="hint">
                {tx(
                  "โอนให้ตรงยอดรวมเศษสตางค์ ระบบจะเช็กเงินเข้าให้อัตโนมัติ",
                  "Pay the exact amount including satang; we detect it automatically.",
                )}
              </p>
            ) : null}
            {expired ? (
              <Link to="/wallet" search={{ amount: view.amount }} className="btn btn-primary">
                {tx("สร้าง QR ใหม่", "Make a new QR")}
              </Link>
            ) : (
              <div className="slip-box">
                <p className="slip-title">{tx("แนบสลิปหลังโอน", "Attach the slip after paying")}</p>
                {slipUrl ? (
                  <img
                    src={slipUrl}
                    alt={tx("สลิปที่แนบ", "Attached slip")}
                    className="slip-preview"
                  />
                ) : null}
                <label className="btn btn-outline">
                  {slip
                    ? tx("เปลี่ยนรูปสลิป", "Change slip")
                    : tx("เลือกรูปสลิป", "Choose slip image")}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => setSlip(e.target.files?.[0] ?? null)}
                  />
                </label>
                {slip ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void sendSlip()}
                  >
                    {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งสลิป", "Send slip")}
                  </button>
                ) : null}
                {error ? (
                  <p className="error" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
