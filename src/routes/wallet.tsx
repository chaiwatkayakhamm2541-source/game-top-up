import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { LoginLink } from "@/components/login-link";
import { ShopShell } from "@/components/shop-shell";
import { RCoin } from "@/components/space/globe";
import { RCoinAmount } from "@/components/rcoin-amount";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { createWalletTopup, getMyWallet } from "@/lib/shop/wallet-fns";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { useShopHours } from "@/lib/shop/use-shop-hours";
import { ShopClosedNotice } from "@/components/shop-hours";
import { parseTopupAmount, WALLET_MAX, WALLET_MIN, WALLET_PRESETS } from "@/lib/shop/wallet";

/** R coin top-up (owner 2026-12-07): pick 50 / 100 / 300 / 500 / 1000 or type an amount, then OK → pay page. */
export const Route = createFileRoute("/wallet")({
  validateSearch: (search: Record<string, unknown>): { amount?: number } => {
    const amount = parseTopupAmount(search.amount);
    return amount ? { amount } : {};
  },
  component: WalletPage,
});

type MyWallet = Awaited<ReturnType<typeof getMyWallet>>;

const STATUS: Record<string, [string, string]> = {
  pending: ["รอตรวจเงิน", "Waiting"],
  credited: ["เติมแล้ว", "Credited"],
  rejected: ["ไม่ผ่าน", "Rejected"],
};

function WalletPage() {
  const { tx, lang } = useLang();
  usePageTitle("เติม R coin", "Top up R coin");
  const navigate = useNavigate();
  const { amount: fromUrl } = Route.useSearch();
  const { user, isPending } = useCurrentUserState();
  const [picked, setPicked] = useState<number | null>(fromUrl && (WALLET_PRESETS as readonly number[]).includes(fromUrl) ? fromUrl : null);
  const [custom, setCustom] = useState(fromUrl && !(WALLET_PRESETS as readonly number[]).includes(fromUrl) ? String(fromUrl) : "");
  const [wallet, setWallet] = useState<MyWallet | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    getMyWallet()
      .then(setWallet)
      .catch(() => undefined);
  }, [user]);

  const amount = custom.trim() ? parseTopupAmount(custom) : picked;
  const hours = useShopHours();
  const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!amount) return setError(tx(`ใส่จำนวน ${WALLET_MIN}–${WALLET_MAX.toLocaleString()} บาท (จำนวนเต็ม)`, `Enter ${WALLET_MIN}–${WALLET_MAX.toLocaleString()} baht (whole number)`));
    setBusy(true);
    try {
      const r = await createWalletTopup({ data: { amount } });
      if (r.ok) return void navigate({ to: "/topup/$topupId", params: { topupId: r.id } });
      setError(
        r.error === "busy"
          ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
          : r.error === "closed"
          ? tx(CLOSED_TEXT.th, CLOSED_TEXT.en)
          : r.error === "pay"
            ? tx("ร้านยังไม่ได้ตั้งค่าบัญชีรับเงิน ติดต่อแอดมิน", "The shop's payment account isn't set up yet")
            : tx("จำนวนไม่ถูกต้อง", "Invalid amount"),
      );
    } catch {
      setError(tx("สร้างรายการไม่สำเร็จ ลองอีกครั้ง", "Couldn't create the top-up. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ShopShell>
      <div className="wallet-page">
      <h1 className="section-title">{tx("เติม R coin", "Top up R coin")}</h1>
      <form className="card wallet-card" onSubmit={onSubmit}>
        <div className="wallet-balance balance-card">
          <span>
            <small className="muted">{tx("ยอดคงเหลือ", "Balance")}</small>
            <RCoinAmount>{money(wallet?.balance ?? 0)}</RCoinAmount>
          </span>
          <small className="muted wallet-rate">{tx("1 R = 1 บาท", "1 R = 1 baht")}</small>
        </div>

        <p className="wallet-label">{tx("เลือกจำนวนที่ต้องการเติม", "Choose an amount")}</p>
        <div className="wallet-presets" role="radiogroup" aria-label={tx("จำนวนเงิน", "Amount")}>
          {WALLET_PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={!custom.trim() && picked === n}
              className={`wallet-preset ${!custom.trim() && picked === n ? "is-on" : ""}`}
              onClick={() => {
                setPicked(n);
                setCustom("");
                setError("");
              }}
            >
              <RCoin size={22} />
              <b>{n.toLocaleString("en-US")}</b>
              <small>฿{n.toLocaleString("en-US")}</small>
            </button>
          ))}
        </div>

        <label className="field wallet-custom">
          {tx("หรือระบุจำนวน (บาท)", "Or enter an amount (baht)")}
          <input
            inputMode="numeric"
            pattern="[0-9,]*"
            placeholder={tx(`เช่น 250 (${WALLET_MIN}–${WALLET_MAX.toLocaleString()})`, `e.g. 250 (${WALLET_MIN}–${WALLET_MAX.toLocaleString()})`)}
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value);
              setError("");
            }}
          />
        </label>

        {error ? <p className="error" role="alert">{error}</p> : null}
        {!hours.open ? <ShopClosedNotice {...hours} /> : null}

        <div className="wallet-submit">
          <span>
            {tx("ยอดที่ต้องจ่าย", "You pay")} <b>{amount ? `฿${amount.toLocaleString("en-US")}` : "—"}</b>
            {amount ? <small className="muted"> → {tx(`ได้ ${amount.toLocaleString("en-US")} R`, `get ${amount.toLocaleString("en-US")} R`)}</small> : null}
          </span>
          {user ? (
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy || !amount || !hours.open}>
              {busy ? tx("กำลังสร้าง QR…", "Making the QR…") : hours.open ? tx("ตกลง", "OK") : tx("ร้านปิดอยู่", "Closed")}
            </button>
          ) : isPending ? null : (
            <LoginLink next={amount ? `/wallet?amount=${amount}` : "/wallet"} className="btn btn-primary btn-lg">
              {tx("เข้าสู่ระบบเพื่อเติม", "Sign in to top up")}
            </LoginLink>
          )}
        </div>
      </form>

      {wallet?.topups.length ? (
        <section className="section">
          <h2 className="section-title">{tx("รายการเติมล่าสุด", "Recent top-ups")}</h2>
          <ul className="order-list">
            {wallet.topups.map((t) => (
              <li key={t.id}>
                <Link to="/topup/$topupId" params={{ topupId: t.id }} className="card order-row">
                  <span>
                    <strong>
                      {t.amount.toLocaleString("en-US")} R
                    </strong>
                    <br />
                    <small className="muted">
                      {t.id} · {new Date(t.createdAt).toLocaleString(lang === "en" ? "en-GB" : "th-TH")}
                    </small>
                  </span>
                  <span className={`status status-${t.status === "credited" ? "done" : t.status === "rejected" ? "rejected" : "pending"}`}>
                    {tx(...(STATUS[t.status] ?? STATUS.pending))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {wallet?.ledger.length ? (
        <section className="section">
          <h2 className="section-title">{tx("ความเคลื่อนไหว R coin", "R coin history")}</h2>
          <ul className="order-list">
            {wallet.ledger.map((l, i) => (
              <li key={`${l.ref}-${i}`}>
                <div className="card order-row coin-move">
                  <span>
                    <strong>
                      {l.reason === "topup"
                        ? tx("เติม R coin", "Top-up")
                        : l.reason === "order"
                          ? tx("จ่ายค่าแพ็ก", "Paid an order")
                          : l.reason === "admin"
                            ? l.delta < 0
                              ? tx("แอดมินปรับยอด (หัก)", "Adjusted by admin (deduct)")
                              : tx("แอดมินเติมให้", "Added by admin")
                          : l.reason === "refund"
                            ? tx("คืนเหรียญ (ออเดอร์ยกเลิก)", "Refund (order cancelled)")
                            : l.reason}
                    </strong>
                    <br />
                    <small className="muted">
                      {l.note ? `${l.note} · ` : ""}{l.ref ? `${l.ref} · ` : ""}{new Date(l.createdAt).toLocaleString(lang === "en" ? "en-GB" : "th-TH")}
                    </small>
                  </span>
                  <b className={l.delta < 0 ? "coin-minus" : "coin-plus"}>
                    {l.delta < 0 ? "−" : "+"}
                    {Math.abs(l.delta).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} R
                  </b>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      </div>
    </ShopShell>
  );
}
