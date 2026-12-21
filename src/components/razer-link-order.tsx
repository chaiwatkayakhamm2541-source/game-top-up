import { PAUSED_TEXT } from "@/lib/shop/game-status";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { LoginLink } from "@/components/login-link";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Baht } from "@/components/shop-shell";
import { useBuyer } from "@/lib/auth/use-buyer";
import { GuestNote } from "@/components/guest-note";
import { useLang } from "@/lib/i18n";
import { AdminSkip, AutoPayStep, QrCard, SlipFallback } from "@/components/auto-pay";
import { PayMethodPicker, type PayMethod } from "@/components/coin-pay";
import { useIsAdmin } from "@/lib/shop/use-admin";
import { TopupStatus } from "@/components/topup-status";
import { createOrder, getOrder, getPayQr, payWithCoins, setOrderLink, submitSlip } from "@/lib/shop/orders";
import { useAutoOrder } from "@/lib/shop/use-auto-order";
import { useShopHours } from "@/lib/shop/use-shop-hours";
import { ShopClosedNotice } from "@/components/shop-hours";
import { razerLinkOf } from "@/lib/shop/razer-link";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { slipPayload } from "@/lib/shop/slip-upload";
import { TOPUP_MINUTES, type Game, type OrderView, type Package } from "@/lib/shop/types";

const RAZER_LINK_EXAMPLE = "https://pay.gold.razer.com/order/AbC123xYz…";

/**
 * Order flow for games the shop tops up with a Razer Gold link:
 * 1 choose pack → 2 pay the QR (amount fixed) + slip → 3 send the link (how to make it right
 * under the link box, owner 2026-12-11) → 4 done: live order status until "เติมสำเร็จ".
 */
export function RazerLinkOrder({
  game,
  packageId,
  packageGrid,
  resumeStep,
}: {
  game: Game;
  packageId: string;
  packageGrid: ReactNode;
  resumeStep?: number;
}) {
  const { tx } = useLang();
  const selected = game.packages.find((p) => p.id === packageId) ?? null;
  const [slip, setSlip] = useState<File | null>(null);
  const [slipUrl, setSlipUrl] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Admin skipped paying (no PlernPay): the order is sent as a test order.
  const [testSkip, setTestSkip] = useState(false);
  // Pay with the QR (default) or R coin (owner 2026-12-11); coinOrder = the order paid with coins.
  const [method, setMethod] = useState<PayMethod>("qr");
  const [coinOrder, setCoinOrder] = useState<string | null>(null);
  // Step 4: the order that was sent, and whether the admin finished it.
  const [sentOrder, setSentOrder] = useState<string | null>(null);
  const [orderDone, setOrderDone] = useState(false);
  const linkOk = razerLinkOf(link) !== "";
  
  useEffect(() => {
    if (!slip) return setSlipUrl("");
    const url = URL.createObjectURL(slip);
    setSlipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [slip]);

  // One step per screen. A step opens only when the ones before it are done.
  const [step, setStep] = useState(1);
  // Guest checkout: reaching the pay step makes a guest session when nobody is signed in.
  const { guest, buyer, isPending, failed: guestFailed } = useBuyer(step === 2 && Boolean(selected));
  const auto = useAutoOrder(game.id, selected?.id ?? null, [], buyer);
  const payDone = Boolean(coinOrder) || (auto.on ? auto.paid : Boolean(slip) || testSkip);
  // Outside open hours: choose packs only. An order already started keeps going.
  const hours = useShopHours();
  const locked = (!hours.open || auto.closed) && !auto.orderId && !payDone;
  const maxStep = sentOrder ? 4 : !selected || locked ? 1 : !payDone || !buyer ? 2 : 3;
  const doneSteps = [Boolean(selected), payDone, Boolean(sentOrder) || linkOk, orderDone];
  // Money seen in the bank (or an admin skipped paying): go on to sending the link by itself.
  useEffect(() => {
    if ((auto.paid || testSkip || coinOrder) && step === 2) {
      setStep(3);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [auto.paid, testSkip, coinOrder, step]);
  function go(n: number) {
    // Sent: the order can't be changed any more, only followed in step 4.
    if (sentOrder) n = 4;
    setError("");
    setStep(Math.max(1, Math.min(n, maxStep)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  // Back from /login (?step=N): reopen that step once the earlier ones are done again.
  const resume = useRef(resumeStep ?? 0);
  useEffect(() => {
    if (resume.current && maxStep >= resume.current) {
      setStep(resume.current);
      resume.current = 0;
    }
  }, [maxStep]);
  useEffect(() => {
    const timer = window.setTimeout(() => (resume.current = 0), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  // Picking a pack finishes step 1: move on to paying.
  const lastPack = useRef(packageId);
  useEffect(() => {
    if (packageId && packageId !== lastPack.current && step === 1 && !locked) {
      setStep(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    lastPack.current = packageId;
  }, [packageId, step, locked]);
  // Closed while on the pay step with nothing started: back to choosing.
  useEffect(() => {
    if (locked && step > 1 && !sentOrder) setStep(1);
  }, [locked, step, sentOrder]);
  function finish(id: string) {
    setSentOrder(id);
    setStep(4);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function pasteLink() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setLink(text.trim());
    } catch {
      // Clipboard permission denied: the customer can still paste by hand.
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!selected) return setError(tx("เลือกแพ็กก่อน", "Pick a pack first"));
    if (!payDone)
      return setError(
        auto.on
          ? tx("รอระบบเช็กเงินเข้าในขั้นที่ 2 ก่อน", "Wait for the payment check in step 2")
          : tx("แนบสลิปโอนเงินในขั้นที่ 2", "Attach your transfer slip in step 2"),
      );
    if (!linkOk)
      return setError(
        tx(
          "ลิงค์ต้องขึ้นต้นด้วย https://pay.gold.razer.com/",
          "The link must start with https://pay.gold.razer.com/",
        ),
      );
    setBusy(true);
    const paidOrder = coinOrder ?? (auto.on ? auto.orderId : null);
    if (paidOrder) {
      const saved = await setOrderLink({ data: { id: paidOrder, link } }).catch(() => null);
      setBusy(false);
      if (saved?.ok === false && saved.error === "busy") return setError(tx(BUSY_TEXT.th, BUSY_TEXT.en));
      if (!saved?.ok) return setError(tx("ส่งลิงค์ไม่สำเร็จ ลองอีกครั้ง", "Could not send the link. Try again."));
      finish(paidOrder);
      return;
    }
    if (!slip && !testSkip) return setBusy(false);
    try {
      const payload = slip ? await slipPayload(slip).catch(() => null) : null;
      if (!payload && !testSkip) {
        setError(
          tx("อ่านไฟล์สลิปไม่ได้ ลองรูปอื่น", "Couldn't read the slip image. Try another one."),
        );
        return;
      }
      const result = await createOrder({
        data: { gameId: game.id, packageId: selected.id, fields: [], razerLink: link, test: testSkip && !slip },
      });
      if (!result.ok) {
        if (result.error === "busy") return setError(tx(BUSY_TEXT.th, BUSY_TEXT.en));
        if (result.error === "closed") return setError(tx(CLOSED_TEXT.th, CLOSED_TEXT.en));
        if (result.error === "paused") return setError(tx(PAUSED_TEXT.th, PAUSED_TEXT.en));
        setError(tx("ส่งออเดอร์ไม่สำเร็จ ลองอีกครั้ง", "Could not send the order. Try again."));
        return;
      }
      // The order exists now; a slip problem is shown and fixed on the order page.
      if (payload) await submitSlip({ data: { id: result.id, ...payload } }).catch(() => null);
      finish(result.id);
    } catch {
      setError(tx("ส่งออเดอร์ไม่สำเร็จ ลองอีกครั้ง", "Could not send the order. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    tx("เลือกแพ็ก", "Pack"),
    tx("ชำระเงิน", "Pay"),
    tx("ส่งลิงค์", "Send link"),
    tx("เสร็จสิ้น", "Done"),
  ];

  return (
    <form className="order-form" onSubmit={onSubmit}>
      <ol className="flow-bar" aria-label={tx("ขั้นตอน", "Steps")}>
        {steps.map((label, i) => (
          <li
            key={label}
            className={
              i + 1 === step
                ? "is-current"
                : doneSteps[i]
                  ? "is-done"
                  : i + 1 > maxStep
                    ? "is-locked"
                    : ""
            }
          >
            <button
              type="button"
              onClick={() => go(i + 1)}
              disabled={i + 1 > maxStep || (Boolean(sentOrder) && i + 1 !== 4)}
              aria-current={i + 1 === step ? "step" : undefined}
            >
              <span className="flow-num">{doneSteps[i] && i + 1 !== step ? "✓" : i + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="card flow-card">
          <StepHead
            n={1}
            title={tx("เลือกแพ็ก", "Choose a pack")}
            sub={tx(
              "แตะแพ็กที่ต้องการ แล้วไปหน้าโอนเงินอัตโนมัติ",
              "Tap a pack to go on to paying",
            )}
          />
          {packageGrid}
          {locked ? <ShopClosedNotice {...hours} /> : null}
          <StepNav
            next={selected && !locked ? () => go(2) : undefined}
            nextLabel={tx("ถัดไป: ชำระเงิน", "Next: pay")}
            waiting={locked ? tx("ร้านปิด ชำระได้เมื่อร้านเปิด", "Closed: pay when we open") : undefined}
            summary={selected ? <PackSummary label={selected.label} price={selected.price} /> : undefined}
          />
        </section>
      ) : null}

      {step === 2 ? (
        <section className="card flow-card">
          <StepHead
            n={2}
            title={tx("ชำระเงิน", "Pay")}
            sub={tx(
              "สแกน QR จากแอปธนาคารไหนก็ได้ หรือจ่ายด้วย R coin ในบัญชี",
              "Scan the QR with any bank app, or pay with your R coin.",
            )}
          />
          {!buyer ? (
            <div className="flow-empty">
              <p>
                {guestFailed
                  ? tx(
                      "ตอนนี้สั่งแบบไม่สมัครไม่ได้ (มีคนสั่งจากเครือข่ายนี้เยอะ) เข้าสู่ระบบเพื่อสั่งต่อได้เลย",
                      "Guest checkout is busy on this network right now. Sign in to go on.",
                    )
                  : tx("กำลังเตรียม QR…", "Getting your QR ready…")}
              </p>
              {isPending || !guestFailed ? null : (
                <LoginLink next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=2`} className="btn btn-primary">
                  {tx("เข้าสู่ระบบ", "Sign in")}
                </LoginLink>
              )}
            </div>
          ) : !selected ? (
            <p className="flow-empty">
              {tx(
                "เลือกแพ็กในขั้นที่ 1 แล้ว QR จะขึ้นพร้อมยอดเงิน",
                "Pick a pack in step 1 to get the QR.",
              )}
            </p>
          ) : coinOrder ? (
            <p className="flow-empty">✓ {tx(`จ่ายด้วย R coin แล้ว (ออเดอร์ ${coinOrder}) ไปขั้นต่อไปเพื่อส่งลิงค์`, `Paid with R coin (${coinOrder}). Go on to send the link.`)}</p>
          ) : (
            <>
              <PayMethodPicker
                price={selected.price}
                method={method}
                onMethod={setMethod}
                disabled={locked}
                onPay={async () => {
                  const r = await payWithCoins({
                    data: { gameId: game.id, packageId: selected.id, fields: [], razerLink: "", orderId: auto.orderId ?? "" },
                  });
                  if (r.ok) setCoinOrder(r.id);
                  return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error, balance: "balance" in r ? r.balance : null };
                }}
              />
              {method === "rcoin" ? null : auto.on || auto.loading ? (
                <AutoPayStep auto={auto} />
              ) : (
            <PayBox
              gameId={game.id}
              pack={selected}
              slip={slip}
              slipUrl={slipUrl}
              onSlip={setSlip}
              onSkip={() => setTestSkip(true)}
              skipped={testSkip && !slip}
            />
              )}
            </>
          )}
          {guest && !payDone ? <GuestNote next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=2`} /> : null}
          <StepNav
            back={() => go(1)}
            next={payDone && buyer ? () => go(3) : undefined}
            nextLabel={tx("ถัดไป: ส่งลิงค์", "Next: send link")}
            waiting={
              auto.on
                ? tx("รอระบบเช็กเงินเข้า แล้วจะไปต่อให้เอง", "We'll move on once the money arrives")
                : tx("โอนเงินแล้วกด \"โอนเงินแล้ว\"", "Pay, then tap \"I've paid\"")
            }
          />
        </section>
      ) : null}

      {step === 3 ? (
        <section className="card flow-card">
          <StepHead
            n={3}
            title={tx("ส่งลิงค์ Razer Gold", "Send the Razer Gold link")}
            sub={tx(
              "วางลิงค์ชำระเงินที่สร้างจากเว็บเติมทางการ",
              "Paste the payment link from the official site",
            )}
          />
          <label className="field">
            {tx("ลิงค์ Razer Gold", "Razer Gold link")}
            <span className="link-input">
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={RAZER_LINK_EXAMPLE}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={link !== "" && !linkOk}
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void pasteLink()}
              >
                {tx("วาง", "Paste")}
              </button>
            </span>
          </label>
          <p className={`hint ${link && !linkOk ? "error" : ""}`}>
            {link && linkOk
              ? "✓ " + tx("ลิงค์ถูกต้อง", "Link looks right")
              : link
                ? tx(
                    "ลิงค์ต้องขึ้นต้นด้วย https://pay.gold.razer.com/",
                    "Must start with https://pay.gold.razer.com/",
                  )
                : tx("ตัวอย่าง: ", "Example: ") + RAZER_LINK_EXAMPLE}
          </p>

          <LinkGuide game={game} packLabel={selected?.label ?? null} />

          <div className="flow-summary">
            <dl>
              <div>
                <dt>{tx("แพ็ก", "Pack")}</dt>
                <dd>{selected?.label ?? "—"}</dd>
              </div>
              <div>
                <dt>{tx("ยอดชำระ", "Paid")}</dt>
                <dd className="total">{selected ? <Baht value={selected.price} /> : "—"}</dd>
              </div>
              <div>
                <dt>{auto.on || coinOrder ? tx("การชำระ", "Payment") : tx("สลิป", "Slip")}</dt>
                <dd>
                  {coinOrder
                    ? "✓ " + tx("จ่ายด้วย R coin", "paid with R coin")
                    : auto.on
                    ? auto.paid
                      ? "✓ " + tx("ชำระแล้ว", "paid")
                      : tx("ยังไม่เข้า", "not yet")
                    : slip
                      ? "✓ " + tx("แนบแล้ว", "attached")
                      : testSkip
                        ? tx("ข้าม (ทดสอบ)", "skipped (test)")
                        : tx("ยังไม่แนบ", "missing")}
                </dd>
              </div>
            </dl>
            {buyer ? (
              <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
                {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งออเดอร์ให้แอดมินเติม", "Send order")}
              </button>
            ) : null}
          </div>
          <p className="hint">
            {tx(
              `ส่งแล้วแอดมินจะเติมให้ภายใน ${TOPUP_MINUTES} นาที ขั้นที่ 4 จะขึ้น "เติมสำเร็จ" ให้เอง`,
              `We top up within ${TOPUP_MINUTES} minutes. Step 4 changes to "Completed" on its own.`,
            )}
          </p>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="step-nav">
            <button type="button" className="btn" onClick={() => go(2)}>
              ← {tx("ย้อนกลับ", "Back")}
            </button>
          </div>
        </section>
      ) : null}
      {step === 4 && sentOrder ? (
        <section className="card flow-card">
          <StepHead
            n={4}
            title={orderDone ? tx("เสร็จสิ้น", "Done") : tx("ส่งออเดอร์แล้ว", "Order sent")}
            sub={tx(
              "ไม่ต้องรีเฟรช ขั้นนี้จะอัปเดตให้เองจนเติมสำเร็จ",
              "No need to refresh. This step updates until the top-up is done.",
            )}
          />
          <SentOrderStatus orderId={sentOrder} onDone={() => setOrderDone(true)} />
          {guest ? <GuestNote clear /> : null}
        </section>
      ) : null}
    </form>
  );
}

export function StepNav({
  back,
  backLabel,
  next,
  nextLabel,
  waiting,
  summary,
}: {
  back?: () => void;
  backLabel?: string;
  next?: () => void;
  nextLabel?: string;
  waiting?: string;
  /** Chosen pack + price. When set, the bar sticks to the bottom of the screen on phones. */
  summary?: ReactNode;
}) {
  const { tx } = useLang();
  return (
    <div className={summary ? "step-nav is-sticky" : "step-nav"}>
      {summary ? <span className="step-summary">{summary}</span> : null}
      {back ? (
        <button type="button" className={backLabel ? "btn btn-primary" : "btn"} onClick={back}>
          ← {backLabel ?? tx("ย้อนกลับ", "Back")}
        </button>
      ) : (
        <span />
      )}
      {nextLabel ? (
        <span className="step-next">
          {!next && waiting ? <small className="muted">{waiting}</small> : null}
          <button type="button" className="btn btn-primary" onClick={next} disabled={!next}>
            {nextLabel} →
          </button>
        </span>
      ) : null}
    </div>
  );
}

export function PackSummary({ label, price }: { label: string; price: number }) {
  return (
    <>
      <b>{label}</b> <Baht value={price} />
    </>
  );
}

export function StepHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <header className="flow-head">
      <span className="flow-step">{n}</span>
      <div>
        <h2>{title}</h2>
        {sub ? <p className="muted">{sub}</p> : null}
      </div>
    </header>
  );
}

/**
 * Pay step when the automatic bank check (PlernPay) is off or refused: QR in the
 * middle, no slip box at first (owner 2026-12-08). "โอนแล้ว" opens the slip box,
 * because without PlernPay only an admin (or SlipOK) can check the payment.
 */
export function PayBox({
  gameId,
  pack,
  slip,
  slipUrl,
  onSlip,
  onSkip,
  skipped = false,
}: {
  gameId: string;
  pack: Package;
  slip: File | null;
  slipUrl: string;
  onSlip: (file: File | null) => void;
  /** Admins: skip paying (test order). */
  onSkip?: () => void;
  skipped?: boolean;
}) {
  const { tx } = useLang();
  const admin = useIsAdmin();
  const [paidClicked, setPaidClicked] = useState(false);
  const [qr, setQr] = useState<{ qr: string | null; payeeName: string | null } | null | undefined>(
    undefined,
  );

  useEffect(() => {
    let live = true;
    setQr(undefined);
    getPayQr({ data: { gameId, packageId: pack.id } })
      .then((r) => live && setQr(r))
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [gameId, pack.id]);

  if (skipped)
    return (
      <div className="auto-pay auto-pay-done" role="status">
        <span className="auto-pay-check">✓</span>
        <strong>{tx("ข้ามการจ่ายเงินแล้ว (ออเดอร์ทดสอบ)", "Paying skipped (test order)")}</strong>
      </div>
    );

  return (
    <div className="pay-center">
      <QrCard qr={qr?.qr} loading={qr === undefined} amount={pack.price} label={pack.label} payee={qr?.payeeName} />
      {paidClicked || slip ? (
        <SlipFallback
          busy={false}
          preview={slipUrl || undefined}
          onSlip={(file) => onSlip(file)}
          title={slip ? tx("แนบสลิปแล้ว ✓", "Slip attached ✓") : tx("ระบบตรวจเงินอัตโนมัติยังไม่พร้อม", "Automatic check isn't available right now")}
          text={
            slip
              ? tx("กด ถัดไป เพื่อไปต่อ แอดมินจะเช็กยอดกับธนาคารอีกครั้ง", "Tap next to carry on. An admin checks the bank too.")
              : tx("แนบสลิปที่โอนแล้วให้แอดมินตรวจ จากนั้นไปขั้นต่อไปได้เลย", "Attach the slip for an admin to check, then carry on.")
          }
        />
      ) : (
        <div className="pay-wait">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => setPaidClicked(true)} disabled={!qr?.qr}>
            {tx("โอนเงินแล้ว", "I've paid")} →
          </button>
          <span className="muted">
            {tx("สแกน QR จากแอปธนาคารไหนก็ได้ ยอดเงินใส่ไว้ให้แล้ว", "Scan with any bank app. The amount is built in.")}
          </span>
        </div>
      )}
      {admin && onSkip ? <AdminSkip busy={false} onSkip={onSkip} /> : null}
    </div>
  );
}

function LinkGuide({ game, packLabel }: { game: Game; packLabel: string | null }) {
  const { tx } = useLang();
  const site = game.topupUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const steps: [string, string][] = [
    [
      tx("เข้าเว็บทางการ + ล็อกอิน", "Open the official site and log in"),
      tx(
        `เปิด ${site} แล้วล็อกอินด้วยบัญชีเกมของคุณ`,
        `Open ${site} and log in with your game account`,
      ),
    ],
    [
      tx("กดเมนู Top up", "Tap Top up"),
      tx("มุมขวาบน เลือกประเทศ Thailand", "Top right, choose Thailand"),
    ],
    [
      tx("เลือกเซิร์ฟเวอร์ + ตัวละคร", "Pick server + character"),
      tx("ช่องทางชำระ เลือก Razer-Gold-TH เท่านั้น", "Payment method: Razer-Gold-TH only"),
    ],
    [
      packLabel
        ? tx(`เลือกแพ็ก ${packLabel} ให้ตรงกับที่โอน`, `Pick ${packLabel}, the pack you paid for`)
        : tx("เลือกแพ็กให้ตรงกับที่โอน", "Pick the same pack you paid for"),
      tx("แล้วกด Go to pay", "then tap Go to pay"),
    ],
    [
      tx("ตรวจข้อมูลอีกครั้ง", "Check the details"),
      tx("ชื่อเซิร์ฟเวอร์ ตัวละคร แพ็ก แล้วกด Confirm", "Server, character, pack, then Confirm"),
    ],
    [
      tx("กด Copy ลิงค์", "Copy the link"),
      tx(
        "คัดลอกลิงค์ pay.gold.razer.com/order/… มาวางในช่องด้านบน",
        "Copy the pay.gold.razer.com/order/… link into the box above",
      ),
    ],
  ];
  return (
    <div className="guide" id="link-guide">
      <h3 className="guide-title">
        {tx("ยังไม่มีลิงค์? ทำตาม 6 ขั้นนี้", "No link yet? Follow these 6 steps")}
      </h3>
      <a
        className="btn btn-primary guide-site"
        href={game.topupUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {tx("เปิดเว็บเติมทางการ", "Open the official top-up site")} ↗<small>{site}</small>
      </a>
      <div className="guide-grid">
        <ol className="guide-steps">
          {steps.map(([title, text], i) => (
            <li key={title}>
              <span className="how-num">{i + 1}</span>
              <span>
                <strong>{title}</strong>
                <span className="muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        {game.guideImage ? (
          <a
            className="guide-image"
            href={game.guideImage}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={game.guideImage}
              alt={tx("ภาพขั้นตอนสร้างลิงค์ชำระเงิน", "Picture guide to making the payment link")}
              loading="lazy"
            />
            <span>{tx("แตะเพื่อดูภาพใหญ่", "Tap to enlarge")}</span>
          </a>
        ) : null}
      </div>
      <ul className="guide-warn">
        <li>
          <b>!</b>
          {tx("ห้ามจ่ายในลิงค์เอง แอดมินจ่ายให้", "Don't pay in the link yourself. We pay it.")}
        </li>
        <li>
          <b>!</b>
          {tx(
            "ราคาในลิงค์สูงกว่ายอดโอน = ปกติ",
            "The link price is higher than what you paid. That's normal.",
          )}
        </li>
        <li>
          <b>!</b>
          {tx("ลิงค์มีอายุ สร้างแล้วส่งทันที", "Links expire. Send it right away.")}
        </li>
      </ul>
    </div>
  );
}


/** Step 4: the sent order, followed live (every 5 s) until the admin marks it done. */
function SentOrderStatus({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const { tx } = useLang();
  const [view, setView] = useState<OrderView | null>(null);
  const load = useCallback(() => {
    getOrder({ data: { id: orderId } })
      .then((v) => v && setView(v))
      .catch(() => undefined);
  }, [orderId]);
  useEffect(load, [load]);
  const status = view?.order.status;
  const waiting = !view || status === "pending" || status === "slip_ok";
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);
  useEffect(() => {
    if (status === "done") onDone();
  }, [status, onDone]);
  return (
    <div className="sent-order">
      {view ? <TopupStatus view={view} /> : <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>}
      <p className="sent-order-id">
        {tx("เลขออเดอร์", "Order no.")} <b>{orderId}</b>
      </p>
      <Link to="/order/$orderId" params={{ orderId }} className="btn btn-outline">
        {tx("ดูรายละเอียดออเดอร์", "See order details")}
      </Link>
    </div>
  );
}
