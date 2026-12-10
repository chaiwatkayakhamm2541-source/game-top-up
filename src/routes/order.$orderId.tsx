import { BUSY_TEXT } from "@/lib/rate-limit";
import { ContactAdmin } from "@/components/contact-admin";
import { LoginLink } from "@/components/login-link";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Baht, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { AutoPay } from "@/components/auto-pay";
import { RocketCountdown } from "@/components/magic/rocket-countdown";
import { getOrder, setCartLinks, setOrderLink, submitSlip } from "@/lib/shop/orders";
import { razerLinkOf } from "@/lib/shop/razer-link";
import { slipPayload } from "@/lib/shop/slip-upload";
import { useShop } from "@/lib/shop/use-shop";
import {
  STATUS_TEXT,
  TOPUP_MINUTES,
  type CartLine,
  type Order,
  type OrderView,
} from "@/lib/shop/types";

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
      <LoginLink className="btn btn-primary">
        {tx("เข้าสู่ระบบ", "Sign in")}
      </LoginLink>
    </div>
  );
}

function OrderDetail() {
  const { orderId } = Route.useParams();
  const { tx } = useLang();
  const { settings } = useShop();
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

  // Waiting for the admin: check every 5 seconds so "เติมสำเร็จ" shows up on its own.
  const waiting = view
    ? Boolean(view.order.razerLink || view.order.accountInfo) &&
      ["pending", "slip_ok"].includes(view.order.status)
    : false;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);

  if (view === undefined) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;
  if (view === null) return <p className="card">{tx("ไม่พบออเดอร์นี้", "Order not found.")}</p>;
  const { order, qr, payeeName } = view;
  const lastCheck = order.slipCheck?.result;
  const slipProblem =
    order.status === "pending" &&
    (lastCheck === "receiver" || lastCheck === "invalid" || lastCheck === "duplicate")
      ? lastCheck === "invalid"
        ? ("fake" as const)
        : lastCheck
      : null;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const payload = await slipPayload(file);
      const result = await submitSlip({ data: { id: order.id, ...payload } });
      if (result.ok) {
        setMessage(
          tx(
            "ได้รับสลิปแล้ว ยอดตรง รอทีมงานเติมให้",
            "Slip received and the amount matches. We're topping you up.",
          ),
        );
      } else if (result.error === "amount") {
        setMessage(
          result.amount != null
            ? tx(
                `ยอดในสลิป (฿${result.amount}) ไม่ตรงกับยอดออเดอร์ ทีมงานจะตรวจให้`,
                `The slip shows ฿${result.amount}, which doesn't match this order. We'll check it.`,
              )
            : tx(
                "ยอดในสลิปไม่ตรงกับยอดออเดอร์ ทีมงานจะตรวจให้",
                "The slip amount doesn't match this order. We'll check it.",
              ),
        );
      } else if (result.error === "duplicate") {
        setMessage(tx("สลิปนี้เคยใช้แล้ว", "This slip was already used."));
      } else if (result.error === "receiver" || result.error === "fake") {
        setMessage(slipProblemText(result.error, tx));
      } else if (result.error === "busy") {
        setMessage(tx(BUSY_TEXT.th, BUSY_TEXT.en));
      } else if (result.error === "manual") {
        setMessage(
          tx("ได้รับสลิปแล้ว แอดมินจะตรวจยอดให้", "Slip received. An admin will check it."),
        );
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

  // Cart orders with Razer link games: one link per pack, once the money is in (or a slip was sent).
  const needLinks =
    Boolean(order.items?.some((line) => line.linkFlow && line.links.length < line.qty)) &&
    (order.status === "slip_ok" || (order.status === "pending" && order.slipReceived));
  // A fresh cart order already lists its lines in accountInfo; that is not "details sent after paying".
  const showFacts = (order.status === "pending" && !order.slipReceived) || needLinks;
  const sentDetails = Boolean(order.razerLink || (order.accountInfo && !order.items));

  return (
    <div className="order-layout">
      {needLinks && order.items ? (
        <CartLinksCard orderId={order.id} lines={order.items} onSaved={load} />
      ) : null}
      {order.autoPay && !order.razerLink && !order.accountInfo && order.status === "slip_ok" ? (
        <SendLinkCard orderId={order.id} onSaved={load} />
      ) : null}
      {(order.razerLink || order.accountInfo) &&
      !needLinks &&
      (order.status !== "pending" || order.slipReceived) ? (
        <TopupStatus view={view} />
      ) : null}
      {/* Owner 2026-12-07: once paid, the order summary goes by email (receipt), not on this page. */}
      {showFacts ? (
        <section className="card">
          <h1 className="order-title">
            {tx("ออเดอร์", "Order")} <code>{order.id}</code>
          </h1>
          <span className={`status status-${order.status}`}>
            {tx(STATUS_TEXT[order.status].th, STATUS_TEXT[order.status].en)}
          </span>
          <dl className="order-facts">
            {order.items ? (
              order.items.map((line, i) => (
                <Fragment key={`${line.gameId}-${line.packageId}-${i}`}>
                  <dt>
                    {line.gameName} · {line.packageLabel} ×{line.qty}
                  </dt>
                  <dd>
                    <Baht value={line.unitPrice * line.qty} />
                    {line.fields ? (
                      <span className="muted">
                        {" "}
                        · {line.fields.map((f) => `${f.label}: ${f.value}`).join(" · ")}
                      </span>
                    ) : null}
                    {line.links.map((link) => (
                      <span key={link} className="link-cell">
                        {link}
                      </span>
                    ))}
                  </dd>
                </Fragment>
              ))
            ) : (
              <>
                <dt>{tx("เกม", "Game")}</dt>
                <dd>{order.gameName ?? order.gameId}</dd>
                <dt>{tx("แพ็กเกจ", "Package")}</dt>
                <dd>{order.packageLabel}</dd>
                {order.razerLink ? (
                  <>
                    <dt>{tx("ลิงค์ Razer Gold", "Razer Gold link")}</dt>
                    <dd className="link-cell">{order.razerLink}</dd>
                  </>
                ) : order.accountInfo ? (
                  order.accountInfo.map((item) => (
                    <Fragment key={item.label}>
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </Fragment>
                  ))
                ) : (
                  <>
                    <dt>{tx("ไอดีผู้เล่น", "Player ID")}</dt>
                    <dd>
                      {order.playerId}
                      {order.serverId ? ` (${order.serverId})` : ""}
                    </dd>
                  </>
                )}
              </>
            )}
            <dt>{tx("ยอดชำระ", "Total")}</dt>
            <dd className="total">
              <Baht value={order.price} />
            </dd>
          </dl>
          {order.adminNote ? <p className="hint">{order.adminNote}</p> : null}
        </section>
      ) : (
        <p className="order-receipt-note muted">
          {tx("ออเดอร์", "Order")} <code>{order.id}</code> ·{" "}
          {tx(
            "ใบเสร็จจะส่งไปทางอีเมลเมื่อเติมสำเร็จ",
            "The receipt is emailed when the top-up is done",
          )}
        </p>
      )}
      <div className="order-ask">
        <ContactAdmin className="btn btn-outline btn-sm" href={settings.contactUrl} message={tx(`สอบถามออเดอร์ ${order.id}`, `About order ${order.id}`)}>
          💬 {tx("สอบถามออเดอร์นี้", "Ask about this order")}
        </ContactAdmin>
      </div>

      {order.autoPay && order.status === "pending" && !order.slipReceived ? (
        <section className="card pay-card">
          <h2>{tx("โอนเงินแล้วรอระบบตรวจ", "Pay, then we check it")}</h2>
          <AutoPay orderId={order.id} onPaid={load} />
        </section>
      ) : order.status === "pending" && !order.slipReceived ? (
        <section className="card pay-card">
          <h2>
            {sentDetails
              ? tx("ยังไม่ได้รับสลิป แนบใหม่อีกครั้ง", "We still need your slip")
              : tx("สแกนจ่ายผ่าน PromptPay", "Pay with PromptPay")}
          </h2>
          {slipProblem ? (
            <p className="error" role="alert">
              {slipProblemText(slipProblem, tx)}
            </p>
          ) : sentDetails ? (
            <p className="hint">
              {tx(
                "ระบบอ่านสลิปไม่ได้หรือยังไม่ได้แนบ ถ้าโอนแล้วไม่ต้องโอนซ้ำ แนบรูปสลิปเดิมที่ชัดขึ้นได้เลย",
                "We couldn't read the slip or none was attached. If you already paid, don't pay again: just attach a clearer slip.",
              )}
            </p>
          ) : null}
          {qr ? (
            <>
              <img src={qr} alt={tx("QR PromptPay", "PromptPay QR")} className="qr" />
              {payeeName ? (
                <p className="muted">
                  {tx("ชื่อบัญชี", "Account name")}: {payeeName}
                </p>
              ) : null}
              <p className="hint">
                {tx(
                  "QR นี้ใส่ยอดให้แล้ว โอนให้ตรงยอดเพื่อให้ระบบตรวจได้",
                  "The amount is built into the QR. Pay the exact amount.",
                )}
              </p>
            </>
          ) : (
            <p className="error">
              {tx(
                "ร้านยังไม่ได้ตั้งค่าบัญชีรับเงิน",
                "The shop hasn't set up its payment account yet.",
              )}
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

type Tx = (th: string, en: string) => string;

/** Why the bank check (SlipOK) refused the slip, in words the customer can act on. */
function slipProblemText(problem: "receiver" | "fake" | "duplicate", tx: Tx) {
  if (problem === "receiver")
    return tx(
      "สลิปนี้โอนเข้าบัญชีอื่น ไม่ใช่บัญชีร้าน กรุณาสแกน QR ด้านล่างแล้วแนบสลิปใหม่",
      "This slip was paid to another account, not the shop's. Scan the QR below and attach the new slip.",
    );
  if (problem === "duplicate")
    return tx(
      "สลิปนี้เคยใช้แล้ว แนบสลิปของการโอนครั้งนี้",
      "This slip was already used. Attach the slip for this payment.",
    );
  return tx(
    "ตรวจกับธนาคารไม่พบรายการนี้ แนบรูปสลิปเต็มใบจากแอปธนาคาร (ต้องเห็น QR ที่มุมสลิป)",
    "The bank has no record of this slip. Attach the full slip from your bank app (the QR code must show).",
  );
}

/** The customer is waiting for the admin to top up. */
function isWaiting(order: Order) {
  return order.status === "slip_ok" || (order.status === "pending" && order.slipReceived);
}

function TopupStatus({ view }: { view: OrderView }) {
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

/** Paid automatically but the Razer link wasn't sent yet (customer left the game page). */
/** Cart orders: paste one Razer Gold link for every pack of a link game. */
function CartLinksCard({
  orderId,
  lines,
  onSaved,
}: {
  orderId: string;
  lines: CartLine[];
  onSaved: () => void;
}) {
  const { tx } = useLang();
  const [links, setLinks] = useState<string[][]>(() =>
    lines.map((line) => (line.linkFlow ? Array.from({ length: line.qty }, () => "") : [])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const all = links.flat();
  const ok =
    all.length > 0 &&
    all.every((link) => razerLinkOf(link) !== "") &&
    new Set(all.map((l) => l.trim())).size === all.length;

  async function save() {
    setBusy(true);
    setError("");
    const r = await setCartLinks({ data: { id: orderId, links } }).catch(() => null);
    setBusy(false);
    if (r?.ok) onSaved();
    else
      setError(
        r?.error === "busy"
          ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
          : r?.error === "same"
          ? tx(
              "มีลิงค์ซ้ำกัน ลิงค์ 1 อันใช้ได้ 1 แพ็ก",
              "Two links are the same: one link per pack",
            )
          : tx(
              "ส่งลิงค์ไม่สำเร็จ ตรวจลิงค์อีกครั้ง",
              "Couldn't send the links. Check them and try again.",
            ),
      );
  }

  return (
    <section className="card flow-card">
      <h2>{tx("วางลิงค์ Razer Gold ทีละแพ็ก", "Paste one Razer Gold link per pack")}</h2>
      <p className="hint">
        {tx(
          "ได้รับเงินแล้ว สร้างลิงค์ในเว็บเติมทางการตามแพ็กที่ซื้อ แล้ววางให้ครบทุกช่อง",
          "Payment received. Make a link on the official site for each pack you bought and paste them all.",
        )}
      </p>
      {lines.map((line, i) =>
        line.linkFlow
          ? Array.from({ length: line.qty }, (_, n) => (
              <label key={`${i}-${n}`} className="field">
                {line.gameName} · {line.packageLabel} {line.qty > 1 ? `(${n + 1}/${line.qty})` : ""}
                <input
                  value={links[i]?.[n] ?? ""}
                  onChange={(e) =>
                    setLinks((all) =>
                      all.map((row, r) =>
                        r === i ? row.map((v, c) => (c === n ? e.target.value : v)) : row,
                      ),
                    )
                  }
                  placeholder="https://pay.gold.razer.com/…"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            ))
          : null,
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary btn-lg"
        disabled={!ok || busy}
        onClick={() => void save()}
      >
        {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งลิงค์ทั้งหมด", "Send all links")}
      </button>
    </section>
  );
}

function SendLinkCard({ orderId, onSaved }: { orderId: string; onSaved: () => void }) {
  const { tx } = useLang();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const ok = razerLinkOf(link) !== "";
  async function save() {
    setError("");
    const r = await setOrderLink({ data: { id: orderId, link } }).catch(() => null);
    if (r?.ok) onSaved();
    else if (r?.error === "busy") setError(tx(BUSY_TEXT.th, BUSY_TEXT.en));
    else setError(tx("ส่งลิงค์ไม่สำเร็จ ลองอีกครั้ง", "Couldn't send the link. Try again."));
  }
  return (
    <section className="card">
      <h2>
        {tx("ได้รับเงินแล้ว ส่งลิงค์ Razer Gold เพื่อให้เติม", "Paid. Send your Razer Gold link")}
      </h2>
      <label className="field">
        {tx("ลิงค์ Razer Gold", "Razer Gold link")}
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://pay.gold.razer.com/…"
          inputMode="url"
        />
      </label>
      <button type="button" className="btn btn-primary" disabled={!ok} onClick={() => void save()}>
        {tx("ส่งลิงค์", "Send link")}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
