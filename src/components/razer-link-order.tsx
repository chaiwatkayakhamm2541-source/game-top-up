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
import { checkRazerLink, createOrder, getOrder, getPayQr, payWithCoins, submitSlip } from "@/lib/shop/orders";
import { useAutoOrder } from "@/lib/shop/use-auto-order";
import { useShopHours } from "@/lib/shop/use-shop-hours";
import { ShopClosedNotice } from "@/components/shop-hours";
import { extractRazerLink, LINK_FRESH_MINUTES, LINK_PROBLEM_TEXT, razerLinkProblem } from "@/lib/shop/razer-link";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { slipPayload } from "@/lib/shop/slip-upload";
import { TOPUP_MINUTES, type Game, type OrderView, type Package } from "@/lib/shop/types";

const RAZER_LINK_EXAMPLE = "https://pay.gold.razer.com/order/AbC123xYz…";

/** The pasted link, kept in this tab (the customer leaves for the game site and the bank app). */
type KeptLink = { link: string; at: number; pack: string };
const linkKey = (gameId: string) => `rts-razer-link:${gameId}`;
function readKeptLink(gameId: string): KeptLink | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(linkKey(gameId)) ?? "null") as KeptLink | null;
    return raw && typeof raw.link === "string" && typeof raw.at === "number" ? raw : null;
  } catch {
    return null;
  }
}
function keepLink(gameId: string, value: KeptLink | null) {
  try {
    if (value) sessionStorage.setItem(linkKey(gameId), JSON.stringify(value));
    else sessionStorage.removeItem(linkKey(gameId));
  } catch {
    /* private mode: nothing kept */
  }
}

type LinkCheck = "idle" | "checking" | "ok" | "used" | "busy" | "offline";

/**
 * Order flow for games the shop tops up with a Razer Gold link (owner 2026-12-21: link first,
 * then pay, so a wrong or used link is caught BEFORE money moves):
 * 1 choose pack → 2 make + paste the link (guide, checks, "pack matches" tick) → 3 pay the QR
 * (the order is made WITH the link) → 4 done: live order status until "เติมสำเร็จ".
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
  // Step 2: what the customer pasted, when the link was first seen, and the "pack matches" tick.
  const [link, setLink] = useState("");
  const [linkAt, setLinkAt] = useState(0);
  const [packOk, setPackOk] = useState(false);
  const [check, setCheck] = useState<LinkCheck>("idle");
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

  const cleanLink = extractRazerLink(link);
  const problem = razerLinkProblem(link);
  // A network hiccup on the check doesn't block: the server checks the link again when paying.
  const linkReady = Boolean(cleanLink) && (check === "ok" || check === "offline") && packOk;

  // Back from the game site / bank app / sign-in: the link pasted earlier is still here.
  useEffect(() => {
    const kept = readKeptLink(game.id);
    if (kept && kept.pack === packageId && Date.now() - kept.at < 2 * 60 * 60_000) {
      setLink(kept.link);
      setLinkAt(kept.at);
    }
    // Only when the page opens (or the pack changes).
  }, [game.id, packageId]);

  // Every new link is checked at once (format here, "already used" on the server).
  useEffect(() => {
    setPackOk(false);
    if (!cleanLink) return setCheck("idle");
    setCheck("checking");
    let live = true;
    const timer = window.setTimeout(() => {
      checkRazerLink({ data: { link: cleanLink } })
        .then((r) => live && setCheck(r.ok ? "ok" : r.error === "used" ? "used" : r.error === "busy" ? "busy" : "offline"))
        .catch(() => live && setCheck("offline"));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [cleanLink]);

  function onLink(value: string) {
    const clean = extractRazerLink(value);
    // Pasted "title + link" or a link without https: keep only the clean link in the box.
    setLink(clean || value);
    setError("");
    const at = clean && clean === cleanLink && linkAt ? linkAt : clean ? Date.now() : 0;
    setLinkAt(at);
    keepLink(game.id, clean ? { link: clean, at, pack: packageId } : null);
  }

  useEffect(() => {
    if (!slip) return setSlipUrl("");
    const url = URL.createObjectURL(slip);
    setSlipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [slip]);

  // One step per screen. A step opens only when the ones before it are done.
  const [step, setStep] = useState(1);
  // Guest checkout: reaching the pay step makes a guest session when nobody is signed in.
  const { guest, buyer, isPending, failed: guestFailed } = useBuyer(step === 3 && Boolean(selected) && linkReady);
  const auto = useAutoOrder(game.id, selected?.id ?? null, [], buyer && linkReady, cleanLink);
  const payDone = Boolean(coinOrder) || (auto.on ? auto.paid : Boolean(slip) || testSkip);
  // Outside open hours: choose packs only. An order already started keeps going.
  const hours = useShopHours();
  const locked = (!hours.open || auto.closed) && !auto.orderId && !payDone;
  const maxStep = sentOrder ? 4 : !selected || locked ? 1 : !linkReady ? 2 : 3;
  const doneSteps = [Boolean(selected), linkReady, payDone || Boolean(sentOrder), orderDone];
  const stale = Boolean(linkAt) && Date.now() - linkAt > LINK_FRESH_MINUTES * 60_000;

  function finish(id: string) {
    keepLink(game.id, null);
    setSentOrder(id);
    setStep(4);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  // Money seen in the bank, or paid with R coin: the order already holds the link, so it is sent.
  useEffect(() => {
    if (sentOrder) return;
    if (auto.paid && auto.orderId) finish(auto.orderId);
    else if (coinOrder) finish(coinOrder);
    // finish only changes state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto.paid, auto.orderId, coinOrder, sentOrder]);
  // The server found the link on another order while making the QR: back to step 2.
  useEffect(() => {
    if (auto.linkUsed) {
      setCheck("used");
      setStep(2);
    }
  }, [auto.linkUsed]);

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
  // Picking a pack finishes step 1: move on to the link.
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
  // The link stopped being ready (changed, found used): never stay on the pay step.
  useEffect(() => {
    if (step === 3 && !linkReady && !payDone && !sentOrder) setStep(2);
  }, [step, linkReady, payDone, sentOrder]);

  async function pasteLink() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) onLink(text.trim());
    } catch {
      // Clipboard permission denied: the customer can still paste by hand.
      document.getElementById("razer-link-input")?.focus();
    }
  }

  // Slip flow (PlernPay off) and admin test orders: the order is made here, with the link.
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!selected) return setError(tx("เลือกแพ็กก่อน", "Pick a pack first"));
    if (!linkReady) return go(2);
    if (!slip && !testSkip) return setError(tx("แนบสลิปโอนเงินก่อน", "Attach your transfer slip first"));
    setBusy(true);
    try {
      const payload = slip ? await slipPayload(slip).catch(() => null) : null;
      if (!payload && !testSkip) {
        setError(tx("อ่านไฟล์สลิปไม่ได้ ลองรูปอื่น", "Couldn't read the slip image. Try another one."));
        return;
      }
      const result = await createOrder({
        data: { gameId: game.id, packageId: selected.id, fields: [], razerLink: cleanLink, test: testSkip && !slip },
      });
      if (!result.ok) {
        if (result.error === "busy") return setError(tx(BUSY_TEXT.th, BUSY_TEXT.en));
        if (result.error === "closed") return setError(tx(CLOSED_TEXT.th, CLOSED_TEXT.en));
        if (result.error === "paused") return setError(tx(PAUSED_TEXT.th, PAUSED_TEXT.en));
        if (result.error === "linkUsed") {
          setCheck("used");
          return setError(tx(USED_TEXT.th, USED_TEXT.en));
        }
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
    tx("วางลิงก์", "Paste link"),
    tx("ชำระเงิน", "Pay"),
    tx("เสร็จสิ้น", "Done"),
  ];
  const linkStatus =
    !link.trim()
      ? null
      : problem
        ? { bad: true, text: tx(LINK_PROBLEM_TEXT[problem].th, LINK_PROBLEM_TEXT[problem].en) }
        : check === "checking"
          ? { bad: false, text: tx("กำลังตรวจลิงก์…", "Checking the link…") }
          : check === "used"
            ? { bad: true, text: tx(USED_TEXT.th, USED_TEXT.en) }
            : check === "busy"
              ? { bad: true, text: tx(BUSY_TEXT.th, BUSY_TEXT.en) }
              : { bad: false, text: "✓ " + tx("รูปแบบลิงก์ถูกต้อง และยังไม่เคยใช้กับร้านนี้", "Link format is right and not used here yet") };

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
            sub={tx("แตะแพ็กที่ต้องการ แล้วไปสร้างลิงก์ชำระเงิน", "Tap a pack, then make the payment link")}
          />
          {packageGrid}
          {locked ? <ShopClosedNotice {...hours} /> : null}
          <StepNav
            next={selected && !locked ? () => go(2) : undefined}
            nextLabel={tx("ถัดไป: วางลิงก์", "Next: paste link")}
            waiting={locked ? tx("ร้านปิด ชำระได้เมื่อร้านเปิด", "Closed: pay when we open") : undefined}
            summary={selected ? <PackSummary label={selected.label} price={selected.price} /> : undefined}
          />
        </section>
      ) : null}

      {step === 2 ? (
        <section className="card flow-card">
          <StepHead
            n={2}
            title={tx("สร้างและวางลิงก์ Razer Gold", "Make and paste the Razer Gold link")}
            sub={tx(
              "สร้างลิงก์จากเว็บเติมทางการของเกม แล้ววางที่นี่ ระบบตรวจก่อนให้จ่ายเงิน",
              "Make the link on the game's official top-up site and paste it here. We check it before you pay.",
            )}
          />
          <LinkGuide game={game} packLabel={selected?.label ?? null} hasLink={Boolean(cleanLink) && check !== "used"}>
          <div className="link-box" id="link-box">
            <label className="field">
              {tx("ลิงก์ Razer Gold", "Razer Gold link")}
              <span className="link-input">
                <input
                  id="razer-link-input"
                  value={link}
                  onChange={(e) => onLink(e.target.value)}
                  placeholder={RAZER_LINK_EXAMPLE}
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(linkStatus?.bad)}
                  aria-describedby="razer-link-status"
                />
                {link ? (
                  <button type="button" className="btn btn-sm" onClick={() => onLink("")}>
                    {tx("ล้าง", "Clear")}
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void pasteLink()}>
                  {tx("วางลิงก์", "Paste")}
                </button>
              </span>
            </label>
            <p id="razer-link-status" className={`hint ${linkStatus?.bad ? "error" : linkStatus ? "ok" : ""}`} role="status">
              {linkStatus ? linkStatus.text : tx("ตัวอย่าง: ", "Example: ") + RAZER_LINK_EXAMPLE}
            </p>
            {cleanLink && stale ? (
              <p className="link-stale" role="alert">
                ⏱ {tx(
                  `ลิงก์นี้วางไว้เกิน ${LINK_FRESH_MINUTES} นาทีแล้ว อาจหมดอายุที่ Razer แนะนำสร้างลิงก์ใหม่แล้ววางทับ`,
                  `This link was pasted over ${LINK_FRESH_MINUTES} minutes ago and may have expired at Razer. Make a new one and paste it here.`,
                )}
              </p>
            ) : null}
            {cleanLink && (check === "ok" || check === "offline") && selected ? (
              <label className="confirm-check link-confirm">
                <input type="checkbox" checked={packOk} onChange={(e) => setPackOk(e.target.checked)} />
                <span>
                  {tx("ลิงก์นี้สร้างจากแพ็ก ", "This link is for ")}
                  <b>{selected.label}</b>
                  {tx(" ในเกม ตรงกับที่เลือกในร้าน และเป็นตัวละครของฉัน", " in the game, the same pack I chose here, on my character")}
                </span>
              </label>
            ) : null}
          </div>

          </LinkGuide>

          <StepNav
            back={() => go(1)}
            next={linkReady ? () => go(3) : undefined}
            nextLabel={tx("ถัดไป: ชำระเงิน", "Next: pay")}
            waiting={
              !cleanLink
                ? tx("วางลิงก์ก่อน", "Paste the link first")
                : check === "used"
                  ? tx("สร้างลิงก์ใหม่", "Make a new link")
                  : tx("ติ๊กยืนยันแพ็กก่อน", "Tick the pack check first")
            }
          />
        </section>
      ) : null}

      {step === 3 ? (
        <section className="card flow-card">
          <StepHead
            n={3}
            title={tx("ชำระเงิน", "Pay")}
            sub={tx(
              "สแกน QR จากแอปธนาคารไหนก็ได้ หรือจ่ายด้วย R coin เงินเข้าแล้วออเดอร์ส่งให้แอดมินเติมทันที",
              "Scan the QR with any bank app, or pay with R coin. Once paid, the order goes to us at once.",
            )}
          />
          <div className="link-chip">
            <span>🔗 {tx("ลิงก์", "Link")}</span>
            <code>{cleanLink.replace("https://", "")}</code>
            {!payDone ? (
              <button type="button" className="btn btn-sm" onClick={() => go(2)}>
                {tx("เปลี่ยน", "Change")}
              </button>
            ) : null}
          </div>
          {stale && !payDone ? (
            <p className="link-stale" role="alert">
              ⏱ {tx(
                `ลิงก์นี้วางไว้เกิน ${LINK_FRESH_MINUTES} นาทีแล้ว ถ้าไม่แน่ใจว่ายังใช้ได้ กด "เปลี่ยน" แล้ววางลิงก์ใหม่ก่อนจ่าย`,
                `This link is over ${LINK_FRESH_MINUTES} minutes old. If unsure, tap "Change" and paste a fresh one before paying.`,
              )}
            </p>
          ) : null}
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
                <LoginLink next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=3`} className="btn btn-primary">
                  {tx("เข้าสู่ระบบ", "Sign in")}
                </LoginLink>
              )}
            </div>
          ) : !selected ? null : (
            <>
              <PayMethodPicker
                price={selected.price}
                method={method}
                onMethod={setMethod}
                disabled={locked}
                onPay={async () => {
                  const r = await payWithCoins({
                    data: { gameId: game.id, packageId: selected.id, fields: [], razerLink: cleanLink, orderId: auto.orderId ?? "" },
                  });
                  if (r.ok) setCoinOrder(r.id);
                  else if (r.error === "linkUsed") setCheck("used");
                  return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error, balance: "balance" in r ? r.balance : null };
                }}
              />
              {method === "rcoin" ? null : auto.on || auto.loading ? (
                <AutoPayStep auto={auto} />
              ) : (
                <>
                  <PayBox
                    gameId={game.id}
                    pack={selected}
                    slip={slip}
                    slipUrl={slipUrl}
                    onSlip={setSlip}
                    onSkip={() => setTestSkip(true)}
                    skipped={testSkip && !slip}
                  />
                  {slip || testSkip ? (
                    <div className="flow-summary">
                      <dl>
                        <div>
                          <dt>{tx("แพ็ก", "Pack")}</dt>
                          <dd>{selected.label}</dd>
                        </div>
                        <div>
                          <dt>{tx("ยอดชำระ", "Paid")}</dt>
                          <dd className="total">
                            <Baht value={selected.price} />
                          </dd>
                        </div>
                      </dl>
                      <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
                        {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งออเดอร์ให้แอดมินเติม", "Send order")}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </>
          )}
          {guest && !payDone ? <GuestNote next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=3`} /> : null}
          <p className="hint">
            {tx(
              `จ่ายแล้วแอดมินเติมให้ภายใน ${TOPUP_MINUTES} นาที ขั้นที่ 4 จะขึ้น "เติมสำเร็จ" ให้เอง`,
              `We top up within ${TOPUP_MINUTES} minutes of payment. Step 4 changes to "Completed" on its own.`,
            )}
          </p>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <StepNav back={() => go(2)} />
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

const USED_TEXT = {
  th: "ลิงก์นี้เคยใช้กับออเดอร์อื่นแล้ว (1 ลิงก์ = 1 ครั้ง) สร้างลิงก์ใหม่จากเว็บเกมแล้ววางทับ",
  en: "This link was already used on another order (one link = one top-up). Make a new one and paste it here.",
};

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

/**
 * How to make the link (owner 2026-12-21: "ไปที่เว็บอะไร ลิงค์ที่กดไปหน้าเว็บนั้นได้ กดอะไร ตรงไหน
 * ยังไง เกิดอะไรขึ้นต้องทำยังไง"): one button straight to the official pay page, numbered steps
 * that say what to tap and what you will see, then fixes for the usual problems.
 */
function LinkGuide({
  game,
  packLabel,
  hasLink,
  children,
}: {
  game: Game;
  packLabel: string | null;
  hasLink: boolean;
  /** The paste box: right under the "open site" button, so a returning customer sees it first. */
  children: ReactNode;
}) {
  const { tx } = useLang();
  const site = game.topupUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const pack = packLabel ?? tx("แพ็กที่เลือก", "the pack you chose");
  const steps: [string, string][] = [
    [
      tx("กดปุ่ม \"เปิดหน้าเติมเงินของเกม\"", "Tap \"Open the game's top-up page\""),
      tx(
        `หน้า ${site} จะเปิดในแท็บใหม่ หน้านี้ยังเปิดค้างไว้ กลับมาวางลิงก์ได้`,
        `${site} opens in a new tab. This page stays open for pasting the link.`,
      ),
    ],
    [
      tx("ล็อกอินบัญชีเกม", "Log in to your game account"),
      tx(
        "กรอก Account กับ Password ของบัญชีเดียวกับที่เล่นเกม แล้วกด Login",
        "Type the Account and Password you play with, then tap Login",
      ),
    ],
    [
      tx("กด Top Up แล้วเลือก Thailand", "Tap Top Up, choose Thailand"),
      tx("เมนู Top Up อยู่มุมขวาบน เลือกประเทศ Thailand", "Top Up is at the top right; pick the country Thailand"),
    ],
    [
      tx("เลือกเซิร์ฟเวอร์ ตัวละคร และ Razer Gold", "Pick server, character and Razer Gold"),
      tx(
        "เลือก Server และ Character ที่จะรับของ ช่องวิธีจ่ายเลือก Razer Gold",
        "Choose the Server and Character to receive it; payment method: Razer Gold",
      ),
    ],
    [
      tx(`เลือกแพ็ก ${pack} แล้วกด Go to pay`, `Pick ${pack}, then tap Go to pay`),
      tx("ต้องเป็นแพ็กเดียวกับที่เลือกในร้านเรา", "It must be the same pack you chose in our shop"),
    ],
    [
      tx("ตรวจข้อมูล แล้วกด Confirm", "Check, then tap Confirm"),
      tx("ดูชื่อเซิร์ฟเวอร์ ตัวละคร และแพ็กให้ถูก", "Check the server, character and pack"),
    ],
    [
      tx("คัดลอกลิงก์หน้า Razer Gold", "Copy the Razer Gold page link"),
      tx(
        "เว็บจะพาไปหน้า Razer Gold ที่อยู่ขึ้นต้น pay.gold.razer.com/order/ ไม่ต้องจ่าย ไม่ต้องล็อกอิน Razer แตะแถบที่อยู่ด้านบน แล้วกด คัดลอก (Copy)",
        "You land on a Razer Gold page starting pay.gold.razer.com/order/. Don't pay or log in there: tap the address bar and Copy",
      ),
    ],
    [
      tx("กลับมาที่หน้านี้ แล้วกด \"วางลิงก์\"", "Come back here and tap \"Paste\""),
      tx("ระบบตรวจลิงก์ให้ทันที ถ้าถูกจะขึ้น ✓ สีเขียว", "We check it at once; a green ✓ means it's good"),
    ],
  ];
  const fixes: [string, string][] = [
    [
      tx("ไม่เห็นตัวเลือก Razer Gold", "No Razer Gold option"),
      tx("ตรวจว่าเลือกประเทศ Thailand ในเมนู Top Up แล้ว", "Make sure Thailand is chosen in the Top Up menu"),
    ],
    [
      tx("ล็อกอินไม่ได้ / ลืมรหัส", "Can't log in / forgot password"),
      tx(
        "ใช้ปุ่มลืมรหัสผ่านบนเว็บเกม หรือทักแชทแอดมินมุมขวาล่าง",
        "Use the game site's forgot-password link, or chat with us (bottom right)",
      ),
    ],
    [
      tx("หน้า Razer ให้ล็อกอินหรือจ่ายเงิน", "Razer asks me to log in or pay"),
      tx("ไม่ต้องทำ คัดลอกแค่ลิงก์จากแถบที่อยู่ ร้านเป็นคนจ่ายให้", "Don't. Just copy the link from the address bar; we pay it"),
    ],
    [
      tx("คัดลอกลิงก์บนมือถือยังไง", "How to copy on a phone"),
      tx(
        "iPhone (Safari): แตะแถบที่อยู่ให้ลิงก์ขึ้นแถบสีฟ้า แล้วกด คัดลอก · Android (Chrome): แตะแถบที่อยู่ แล้วกดไอคอนคัดลอก ⧉",
        "iPhone (Safari): tap the address bar so the link turns blue, then Copy · Android (Chrome): tap the address bar, then the copy icon ⧉",
      ),
    ],
    [
      tx("ราคาในหน้า Razer สูงกว่าที่ร้าน", "The Razer price is higher than ours"),
      tx("ปกติ ร้านจ่ายส่วนนั้นให้ คุณจ่ายแค่ราคาในร้าน", "That's normal. You pay only our price"),
    ],
    [
      tx("ขึ้นว่าลิงก์เคยใช้แล้ว / เลือกแพ็กผิด", "Link already used / wrong pack"),
      tx("สร้างลิงก์ใหม่ (ขั้นที่ 3-7) แล้ววางทับลิงก์เดิม", "Make a new link (steps 3-7) and paste it over the old one"),
    ],
  ];
  return (
    <div className="guide" id="link-guide">
      <a className="btn btn-primary btn-lg guide-site" href={game.topupUrl} target="_blank" rel="noopener noreferrer">
        {tx("เปิดหน้าเติมเงินของเกม", "Open the game's top-up page")} ↗<small>{site}</small>
      </a>
      {children}
      <details className="guide-how" open={!hasLink}>
        <summary>{tx("ยังไม่มีลิงก์? ดูวิธีสร้าง 8 ขั้น", "No link yet? See the 8 steps")}</summary>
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
            <a className="guide-image" href={game.guideImage} target="_blank" rel="noopener noreferrer">
              <img
                src={game.guideImage}
                alt={tx("ภาพขั้นตอนสร้างลิงก์ชำระเงิน", "Picture guide to making the payment link")}
                loading="lazy"
              />
              <span>{tx("แตะเพื่อดูภาพใหญ่", "Tap to enlarge")}</span>
            </a>
          ) : null}
        </div>
      </details>
      <details className="guide-fixes">
        <summary>{tx("ติดปัญหา? ดูวิธีแก้", "Stuck? See fixes")}</summary>
        <dl>
          {fixes.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </details>
      <ul className="guide-warn is-compact">
        <li>
          <b>!</b>
          {tx("ห้ามจ่ายในหน้า Razer เอง ร้านจ่ายให้", "Don't pay on the Razer page. We pay it.")}
        </li>
        <li>
          <b>!</b>
          {tx(
            `ลิงก์มีอายุ สร้างแล้ววางและจ่ายภายใน ${LINK_FRESH_MINUTES} นาที`,
            `Links expire: paste and pay within ${LINK_FRESH_MINUTES} minutes`,
          )}
        </li>
        <li>
          <b>!</b>
          {tx("1 ลิงก์ ใช้ได้ 1 ออเดอร์", "One link, one order")}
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
