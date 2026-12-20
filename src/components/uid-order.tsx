import { PAUSED_TEXT } from "@/lib/shop/game-status";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { LoginLink } from "@/components/login-link";
import { readDraft, writeDraft } from "@/lib/form-draft";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AutoPayStep } from "@/components/auto-pay";
import { PayMethodPicker, type PayMethod } from "@/components/coin-pay";
import { PackSummary, PayBox, StepHead, StepNav } from "@/components/razer-link-order";
import { useAutoOrder } from "@/lib/shop/use-auto-order";
import { useShopHours } from "@/lib/shop/use-shop-hours";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { ShopClosedNotice } from "@/components/shop-hours";
import { Baht } from "@/components/shop-shell";
import { useBuyer } from "@/lib/auth/use-buyer";
import { GuestNote } from "@/components/guest-note";
import { useLang } from "@/lib/i18n";
import { GameFieldInput } from "./game-field-input";
import { SECRET_MASK, checkFieldValues, gameFields, hasSecretField } from "@/lib/shop/game-fields";
import { createOrder, payWithCoins, submitSlip } from "@/lib/shop/orders";
import { slipPayload } from "@/lib/shop/slip-upload";
import { TOPUP_MINUTES, type Game } from "@/lib/shop/types";

/**
 * Order flow for games topped up by UID / player ID:
 * 1 choose pack → 2 enter the UID (and server...) and confirm it → 3 pay the QR + slip and send.
 */
export function UidOrder({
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
  const navigate = useNavigate();
  const fields = gameFields(game);
  const selected = game.packages.find((p) => p.id === packageId) ?? null;
  const [values, setValues] = useState<string[]>(() => fields.map(() => ""));
  const [confirmed, setConfirmed] = useState(false);
  const [slip, setSlip] = useState<File | null>(null);
  const [slipUrl, setSlipUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Admin skipped paying (no PlernPay): the order is sent as a test order.
  const [testSkip, setTestSkip] = useState(false);
  // Pay with the QR (default) or R coin (owner 2026-12-11).
  const [method, setMethod] = useState<PayMethod>("qr");
  // Keep what the customer typed if they leave to sign in and come back.
  const draftName = `uid:${game.id}`;
  const restored = useRef(false);
  useEffect(() => {
    const draft = readDraft<{ values: string[]; confirmed: boolean }>(draftName);
    if (draft && Array.isArray(draft.values) && draft.values.length === fields.length) {
      setValues(draft.values.map((v) => String(v ?? "")));
      setConfirmed(Boolean(draft.confirmed));
    }
    restored.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftName]);
  useEffect(() => {
    // Passwords are never written to the browser's storage.
    if (restored.current) writeDraft(draftName, { values: values.map((v, i) => (fields[i]?.secret ? "" : v)), confirmed });
  }, [draftName, values, confirmed]);
  const valuesOk = checkFieldValues(fields, values) !== null;
  const accountOk = valuesOk && confirmed;
  // Guest checkout: reaching the pay step (3) makes a guest session when nobody is signed in.
  const [step, setStep] = useState(1);
  const { guest, buyer, isPending, failed: guestFailed } = useBuyer(step === 3 && Boolean(selected) && accountOk);
  const auto = useAutoOrder(game.id, selected?.id ?? null, values, buyer && accountOk);
  // Money seen in the bank: the order is complete, show it.
  useEffect(() => {
    if (auto.paid && auto.orderId) void navigate({ to: "/order/$orderId", params: { orderId: auto.orderId } });
  }, [auto.paid, auto.orderId, navigate]);

  useEffect(() => {
    if (!slip) return setSlipUrl("");
    const url = URL.createObjectURL(slip);
    setSlipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [slip]);

  // One step per screen (step state above). A step opens only when the ones before it are done.
  // Outside open hours: choose a pack and fill the UID, no paying. An order already started keeps going.
  const hours = useShopHours();
  const locked = (!hours.open || auto.closed) && !auto.orderId && !slip;
  const maxStep = !selected ? 1 : !accountOk || locked ? 2 : 3;
  const doneSteps = [Boolean(selected), accountOk, false];
  function go(n: number) {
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
  // Closed while on the pay step with nothing started: back to the UID step.
  useEffect(() => {
    if (locked && step > 2) setStep(2);
  }, [locked, step]);
  // Picking a pack finishes step 1: move on to the UID.
  const lastPack = useRef(packageId);
  useEffect(() => {
    if (packageId && packageId !== lastPack.current && step === 1) {
      setStep(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    lastPack.current = packageId;
  }, [packageId, step]);

  function setValue(i: number, value: string) {
    setValues((old) => old.map((v, j) => (j === i ? value : v)));
    setConfirmed(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!selected) return setError(tx("เลือกแพ็กก่อน", "Pick a pack first"));
    if (!accountOk) return setError(tx("กรอกข้อมูลและติ๊กยืนยันในขั้นที่ 2", "Fill in your details and tick the confirmation in step 2"));
    if (!slip && !testSkip) return setError(tx("กด \"โอนเงินแล้ว\" แล้วแนบสลิปก่อน", "Tap \"I've paid\" and attach the slip first"));
    setBusy(true);
    try {
      const payload = slip ? await slipPayload(slip).catch(() => null) : null;
      if (!payload && !testSkip) {
        setError(tx("อ่านไฟล์สลิปไม่ได้ ลองรูปอื่น", "Couldn't read the slip image. Try another one."));
        return;
      }
      const result = await createOrder({
        data: { gameId: game.id, packageId: selected.id, fields: values, razerLink: "", test: testSkip && !slip },
      });
      if (!result.ok) {
        if (result.error === "busy") return setError(tx(BUSY_TEXT.th, BUSY_TEXT.en));
        if (result.error === "closed") return setError(tx(CLOSED_TEXT.th, CLOSED_TEXT.en));
        if (result.error === "paused") return setError(tx(PAUSED_TEXT.th, PAUSED_TEXT.en));
        if (result.error === "secret")
          return setError(tx("ตอนนี้รับรหัสผ่านเกมไม่ได้ ทักแชทแอดมินก่อนนะครับ", "We can't take game passwords right now. Please chat with us."));
        setError(tx("ส่งออเดอร์ไม่สำเร็จ ตรวจ UID แล้วลองอีกครั้ง", "Could not send the order. Check your UID and try again."));
        return;
      }
      // The order exists now; a slip problem is shown and fixed on the order page.
      if (payload) await submitSlip({ data: { id: result.id, ...payload } }).catch(() => null);
      await navigate({ to: "/order/$orderId", params: { orderId: result.id } });
    } catch {
      setError(tx("ส่งออเดอร์ไม่สำเร็จ ลองอีกครั้ง", "Could not send the order. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const idpass = game.topupType === "idpass";
  const fillLabel = idpass ? tx("กรอกข้อมูลบัญชี", "Your account") : tx("กรอก UID", "Your UID");
  const steps = [tx("เลือกแพ็ก", "Pack"), fillLabel, tx("ชำระเงิน", "Pay")];

  return (
    <form className="order-form" onSubmit={onSubmit}>
      <ol className="flow-bar flow-bar-3" aria-label={tx("ขั้นตอน", "Steps")}>
        {steps.map((label, i) => (
          <li
            key={label}
            className={
              i + 1 === step ? "is-current" : doneSteps[i] ? "is-done" : i + 1 > maxStep ? "is-locked" : ""
            }
          >
            <button
              type="button"
              onClick={() => go(i + 1)}
              disabled={i + 1 > maxStep}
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
            sub={
              idpass
                ? tx("แตะแพ็กที่ต้องการ แล้วไปหน้ากรอกข้อมูลบัญชีอัตโนมัติ", "Tap a pack to go on to your account details")
                : tx("แตะแพ็กที่ต้องการ แล้วไปหน้ากรอก UID อัตโนมัติ", "Tap a pack to go on to your UID")
            }
          />
          {game.packages.length ? packageGrid : <p className="flow-empty">{tx("เกมนี้ยังไม่มีแพ็ก", "No packs yet")}</p>}
          <StepNav
            next={selected ? () => go(2) : undefined}
            nextLabel={idpass ? tx("ถัดไป: กรอกข้อมูลบัญชี", "Next: your account") : tx("ถัดไป: กรอก UID", "Next: your UID")}
            summary={selected ? <PackSummary label={selected.label} price={selected.price} /> : undefined}
          />
        </section>
      ) : null}

      {step === 2 ? (
        <section className="card flow-card">
          <StepHead
            n={2}
            title={
              game.topupType === "idpass"
                ? tx("เติมแบบ ID-PASS", "Top up by game login")
                : tx("เติมแบบ UID / Player ID", "Top up by UID / Player ID")
            }
            sub={
              game.topupType === "idpass"
                ? tx(`กรอก ${fields.map((f) => f.label).join(" + ")}`, `Fill in ${fields.map((f) => f.label).join(" + ")}`)
                : tx(
                    `กรอก ${fields.map((f) => f.label).join(" + ")} ร้านเติมเข้าไอดีที่กรอกเท่านั้น ไม่ต้องให้รหัสผ่านเกม`,
                    `Fill in ${fields.map((f) => f.label).join(" + ")}. We top up exactly this account and never need your password.`,
                  )
            }
          />
          {hasSecretField(fields) ? (
            <div className="secret-notice">
              <b>🔒 {tx("รหัสผ่านของคุณปลอดภัย", "How we keep your password")}</b>
              <ul>
                <li>{tx("เข้ารหัสก่อนเก็บ แอดมินเท่านั้นที่เปิดดูได้ตอนเติม", "Encrypted before it is stored; only an admin can open it to top up.")}</li>
                <li>{tx("ลบทิ้งอัตโนมัติเมื่อเติมเสร็จหรือยกเลิก (ช้าสุด 3 วัน)", "Deleted automatically when the order is done or cancelled (3 days at most).")}</li>
                <li>{tx("แนะนำให้เปลี่ยนรหัสผ่านหลังเติมเสร็จ", "We suggest changing your password after the top-up.")}</li>
                <li>{tx("บัญชีที่ล็อกอินผ่าน Google / Apple / Facebook หรือเปิดยืนยันตัวตน 2 ชั้น ทักแอดมินก่อนสั่ง", "Accounts that sign in with Google / Apple / Facebook or use 2-step sign-in: chat with us before ordering.")}</li>
              </ul>
            </div>
          ) : null}
          {selected ? (
            <p className="uid-pack">
              {tx("แพ็กที่เลือก", "Selected")}: <b>{selected.label}</b> · <Baht value={selected.price} />
            </p>
          ) : null}
          {fields.map((field, i) => (
            <GameFieldInput key={`${field.label}-${i}`} field={field} value={values[i]} onChange={(v) => setValue(i, v)} />
          ))}
          <label className="confirm-check">
            <input type="checkbox" checked={confirmed} disabled={!valuesOk} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>
              {tx(
                "ฉันยืนยันว่าข้อมูลด้านบนถูกต้อง ร้านจะเติมตามที่กรอก เติมผิดไอดีแล้วเรียกคืนไม่ได้",
                "I confirm the details above are correct. We top up exactly what you enter and a wrong ID can't be refunded.",
              )}
            </span>
          </label>
          {locked ? <ShopClosedNotice {...hours} /> : null}
          <StepNav
            back={() => go(1)}
            next={accountOk && !locked ? () => go(3) : undefined}
            nextLabel={tx("ถัดไป: ชำระเงิน", "Next: pay")}
            waiting={
              locked
                ? tx("ร้านปิด ชำระได้เมื่อร้านเปิด", "Closed: pay when we open")
                : tx("กรอกให้ครบและติ๊กยืนยันก่อน", "Fill everything in and tick the box")
            }
          />
        </section>
      ) : null}

      {step === 3 ? (
        <section className="card flow-card">
          <StepHead
            n={3}
            title={tx("ชำระเงิน", "Pay")}
            sub={tx("สแกน QR จากแอปธนาคารไหนก็ได้ หรือจ่ายด้วย R coin ในบัญชี", "Scan the QR with any bank app, or pay with your R coin.")}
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
                <LoginLink next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=3`} className="btn btn-primary">
                  {tx("เข้าสู่ระบบ", "Sign in")}
                </LoginLink>
              )}
            </div>
          ) : selected ? (
            <PayMethodPicker
              price={selected.price}
              method={method}
              onMethod={setMethod}
              disabled={locked}
              onPay={async () => {
                const r = await payWithCoins({
                  data: { gameId: game.id, packageId: selected.id, fields: values, razerLink: "", orderId: auto.orderId ?? "" },
                });
                if (r.ok) await navigate({ to: "/order/$orderId", params: { orderId: r.id } });
                return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error, balance: "balance" in r ? r.balance : null };
              }}
            />
          ) : null}
          {!buyer || method === "rcoin" ? null : selected && (auto.on || auto.loading) ? (
            <AutoPayStep auto={auto} />
          ) : selected ? (
            <PayBox
              gameId={game.id}
              pack={selected}
              slip={slip}
              slipUrl={slipUrl}
              onSlip={setSlip}
              onSkip={() => setTestSkip(true)}
              skipped={testSkip && !slip}
            />
          ) : null}
          {guest ? <GuestNote next={`/game/${game.id}?pack=${encodeURIComponent(packageId)}&step=3`} /> : null}
          <div className="flow-summary">
            <dl>
              <div>
                <dt>{tx("แพ็ก", "Pack")}</dt>
                <dd>{selected?.label ?? "—"}</dd>
              </div>
              {fields.map((field, i) => (
                <div key={`${field.label}-${i}`}>
                  <dt>{field.label}</dt>
                  <dd>{field.secret && values[i] ? SECRET_MASK : values[i] || "—"}</dd>
                </div>
              ))}
              <div>
                <dt>{tx("ยอดชำระ", "Total")}</dt>
                <dd className="total">{selected ? <Baht value={selected.price} /> : "—"}</dd>
              </div>
            </dl>
            {buyer && !auto.on && method === "qr" ? (
              <button className="btn btn-primary btn-lg" type="submit" disabled={busy || (!slip && !testSkip)}>
                {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งออเดอร์ให้แอดมินเติม", "Send order")}
              </button>
            ) : null}
          </div>
          <p className="hint">
            {method === "rcoin"
              ? tx(
                  `จ่ายด้วย R coin แล้วออเดอร์ส่งให้แอดมินทันที เติมให้ภายใน ${TOPUP_MINUTES} นาที`,
                  `Paid with R coin, the order goes straight to us. We top up within ${TOPUP_MINUTES} minutes.`,
                )
              : auto.on
              ? tx(
                  `เงินเข้าแล้วระบบจะส่งออเดอร์ให้เอง แอดมินเติมให้ภายใน ${TOPUP_MINUTES} นาที`,
                  `Once the money arrives the order is sent by itself. We top up within ${TOPUP_MINUTES} minutes.`,
                )
              : tx(
              `แนบสลิปแล้วกดส่ง แอดมินจะตรวจยอดและเติมให้ภายใน ${TOPUP_MINUTES} นาที`,
              `Attach the slip and send. We check the payment and top up within ${TOPUP_MINUTES} minutes.`,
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
    </form>
  );
}
