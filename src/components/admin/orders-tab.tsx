import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Baht } from "@/components/shop-shell";
import { useLang } from "@/lib/i18n";
import { CHANNELS } from "@/lib/shop/order-number";
import { slipCheckLabel, type SlipCheck } from "@/lib/shop/slipok";
import {
  adminCreateTestOrder,
  adminExportCsv,
  adminSlipImage,
  adminListOrders,
  adminSetBonus,
  adminSetStatus,
} from "@/lib/shop/orders";
import { useShop } from "@/lib/shop/use-shop";
import {
  ORDER_STATUSES,
  STATUS_TEXT,
  type Channel,
  type Order,
  type OrderStatus,
} from "@/lib/shop/types";
import { ManualOrderForm } from "./manual-order";
import { SECRET_MASK } from "@/lib/shop/game-fields";
import { adminRevealSecrets } from "@/lib/shop/orders";
import { ATTEMPT_TEXT, FULFIL_TEXT } from "@/lib/shop/fulfil";
import {
  adminFulfilLog,
  adminMarkAttemptFailed,
  adminRefreshFulfil,
  adminSendToSupplier,
  adminSupplierStatus,
} from "@/lib/shop/fulfil-fns";
import type { FulfilAttempt } from "@/lib/shop/fulfil.server";

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function AdminOrders() {
  const { tx } = useLang();
  const [filter, setFilter] = useState<OrderStatus | "all">("slip_ok");
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showTest, setShowTest] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  // Automatic top-up through SuperSix: buttons only when it's connected and switched on.
  const [autoOn, setAutoOn] = useState(false);
  useEffect(() => {
    adminSupplierStatus({ data: { balance: false } })
      .then((s) => setAutoOn(s.ready && s.settings.autoFulfil))
      .catch(() => setAutoOn(false));
  }, []);

  const load = useCallback(() => {
    adminListOrders({ data: { status: filter, channel } })
      .then((rows) => {
        setDenied(false);
        setOrders(rows);
      })
      .catch(() => setDenied(true));
  }, [filter, channel]);
  useEffect(load, [load]);
  // New web orders arrive while the tab is open: refresh every 20 seconds.
  useEffect(() => {
    const timer = window.setInterval(() => !document.hidden && load(), 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function setStatus(order: Order, status: OrderStatus) {
    const coins = order.slipCheck?.provider === "rcoin";
    let note = "";
    if (status === "rejected") {
      const answer = window.prompt(
        coins
          ? tx("เหตุผล (ลูกค้าจะเห็น) · ออเดอร์นี้จ่ายด้วย R coin เหรียญจะคืนให้ลูกค้าเอง", "Reason (customer sees this) · paid with R coin, the coins go back")
          : tx("เหตุผล (ลูกค้าจะเห็น)", "Reason (customer sees this)"),
      );
      if (answer === null) return;
      note = answer;
    }
    const r = await adminSetStatus({
      data: { id: order.id, status, note, bankChecked: checked[order.id] === true || coins },
    });
    if (!r.ok && r.error === "delivered")
      window.alert(tx("ออเดอร์นี้เติมสำเร็จแล้ว ยกเลิก/คืน R coin ไม่ได้", "Already done: can't cancel or refund."));
    else if (!r.ok && r.error === "supplier")
      window.alert(tx("SuperSix กำลังเติม/เติมแล้ว หรือยังไม่รู้ผล ยกเลิกไม่ได้จนกว่าจะรู้ผล", "SuperSix is sending or sent this order; can't cancel yet."));
    else if (!r.ok && r.error === "refunded")
      window.alert(tx("ออเดอร์นี้คืน R coin ให้ลูกค้าไปแล้ว เปลี่ยนสถานะไม่ได้", "The R coin was already refunded; the status can't change."));
    else if (r.ok && "refunded" in r && r.refunded)
      window.alert(tx(`คืน ${r.refunded.toLocaleString("en-US")} R ให้ลูกค้าแล้ว`, `${r.refunded} R refunded`));
    load();
  }

  async function exportCsv() {
    const csv = await adminExportCsv({ data: { status: filter, channel } });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (denied)
    return <p className="card">{tx("บัญชีนี้ไม่ใช่แอดมิน", "This account isn't an admin.")}</p>;

  return (
    <>
      <div className="admin-toolbar">
        <button
          className="btn btn-primary btn-sm"
          type="button"
          onClick={() => setShowForm(!showForm)}
        >
          {showForm
            ? tx("ปิดฟอร์ม", "Close form")
            : tx("+ บันทึกออเดอร์ LINE / Discord", "+ Record LINE / Discord order")}
        </button>
        <button
          className="btn btn-sm btn-test"
          type="button"
          onClick={() => setShowTest(!showTest)}
        >
          🧪 {showTest ? tx("ปิด", "Close") : tx("ส่งออเดอร์ทดสอบ", "Send a test order")}
        </button>
        <button className="btn btn-sm" type="button" onClick={() => void exportCsv()}>
          {tx("ส่งออก CSV (วางในชีตได้)", "Export CSV for the sheet")}
        </button>
      </div>
      {showTest ? (
        <TestOrderForm
          onCreated={() => {
            setFilter("all");
            load();
          }}
        />
      ) : null}
      {showForm ? (
        <ManualOrderForm
          onCreated={() => {
            setShowForm(false);
            setFilter("all");
            load();
          }}
        />
      ) : null}
      <div className="filters">
        {(["all", ...ORDER_STATUSES] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={`chip ${filter === status ? "is-selected" : ""}`}
            onClick={() => setFilter(status)}
          >
            {status === "all"
              ? tx("ทุกสถานะ", "All statuses")
              : tx(STATUS_TEXT[status].th, STATUS_TEXT[status].en)}
          </button>
        ))}
      </div>
      <div className="filters">
        {(["all", ...CHANNELS.map((c) => c.id)] as const).map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${channel === id ? "is-selected" : ""}`}
            onClick={() => setChannel(id)}
          >
            {id === "all"
              ? tx("ทุกช่องทาง", "All channels")
              : `${id} · ${CHANNELS.find((c) => c.id === id)?.th}`}
          </button>
        ))}
      </div>
      {!orders ? (
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      ) : !orders.length ? (
        <p className="card">{tx("ไม่มีออเดอร์ตามที่เลือก", "No matching orders.")}</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{tx("ออเดอร์", "Order")}</th>
                <th>{tx("ลูกค้า", "Customer")}</th>
                <th>{tx("สินค้า", "Item")}</th>
                <th>{tx("ไอดี / ลิงค์ Razer", "Player ID / Razer link")}</th>
                <th>{tx("ยอด / สลิป", "Price / slip")}</th>
                <th>{tx("ต้นทุน / กำไร", "Cost / profit")}</th>
                <th>{tx("สถานะ", "Status")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link to="/order/$orderId" params={{ orderId: order.id }}>
                      <code>{order.id}</code>
                    </Link>
                    {order.isTest ? (
                      <span className="test-badge">🧪 {tx("ทดสอบ", "Test")}</span>
                    ) : null}
                    <br />
                    <small className="muted">
                      {new Date(order.createdAt).toLocaleString("th-TH")}
                    </small>
                  </td>
                  <td>
                    {order.customerName ?? order.accountName ?? "-"}
                    <br />
                    <small className="muted">
                      {order.accountEmail ?? order.customerContact ?? ""}
                    </small>
                    {order.orderRoom ? (
                      <>
                        <br />
                        <a href={order.orderRoom} target="_blank" rel="noopener noreferrer">
                          {tx("ห้องออเดอร์", "Order room")}
                        </a>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {order.gameName ?? order.gameId}
                    <br />
                    {order.packageLabel}
                    {order.quantity > 1 ? ` × ${order.quantity}` : ""}
                  </td>
                  <td>
                    {order.items ? (
                      // Cart order: every line, with its UID boxes or one Razer link per pack.
                      order.items.map((line, i) => (
                        <div
                          key={`${line.gameId}-${line.packageId}-${i}`}
                          className="cart-admin-line"
                        >
                          <small className="muted">
                            {line.gameName} · {line.packageLabel} ×{line.qty}
                          </small>
                          {line.fields ? (
                            <div>
                              <code>{line.fields.map((f) => f.value).join(" · ")}</code>
                            </div>
                          ) : line.links.length ? (
                            line.links.map((link) => <RazerLinkCell key={link} link={link} />)
                          ) : (
                            <div className="muted">
                              {tx("รอลูกค้าส่งลิงค์", "Waiting for the link")}
                            </div>
                          )}
                        </div>
                      ))
                    ) : order.razerLink ? (
                      <RazerLinkCell link={order.razerLink} />
                    ) : order.accountInfo ? (
                      order.accountInfo.map((item) => (
                        <div key={item.label}>
                          <small className="muted">{item.label}:</small> <code>{item.value}</code>
                        </div>
                      ))
                    ) : (
                      <>
                        <code>{order.playerId}</code>
                        {order.serverId ? ` (${order.serverId})` : ""}
                      </>
                    )}
                    {hasMaskedSecret(order) ? <SecretReveal orderId={order.id} open={order.status !== "done" && order.status !== "rejected"} /> : null}
                  </td>
                  <td>
                    <Baht value={order.price} />
                    <br />
                    <small
                      className={
                        order.slipAmount != null &&
                        order.slipAmount !== (order.payAmount ?? order.price)
                          ? "error"
                          : "muted"
                      }
                    >
                      {order.channel !== "W"
                        ? tx("บันทึกโดยแอดมิน", "entered by admin")
                        : order.slipAmount != null
                          ? `${tx("สลิป", "slip")} ฿${order.slipAmount}`
                          : order.slipReceived
                            ? tx("มีสลิป รอตรวจ", "slip to check")
                            : tx("ยังไม่มีสลิป", "no slip")}
                    </small>
                    {order.slipCheck ? <SlipCheckBadge check={order.slipCheck} /> : null}
                    {order.slipReceived ? <SlipImageButton orderId={order.id} /> : null}
                  </td>
                  <td>
                    {order.cost != null ? (
                      <>
                        ฿{money(order.cost)}
                        <br />
                        <b className={(order.profit ?? 0) > 0 ? "profit-pos" : "profit-neg"}>
                          {(order.profit ?? 0) > 0 ? "+" : ""}
                          {money(order.profit ?? 0)}
                        </b>
                      </>
                    ) : (
                      <small className="muted">{tx("ยังไม่ตั้งต้นทุน", "no cost")}</small>
                    )}
                  </td>
                  <td>
                    <span className={`status status-${order.status}`}>
                      {tx(STATUS_TEXT[order.status].th, STATUS_TEXT[order.status].en)}
                    </span>
                    <label className="bonus">
                      <input
                        type="checkbox"
                        checked={order.bonusCredit}
                        onChange={(e) =>
                          void adminSetBonus({
                            data: { id: order.id, bonusCredit: e.target.checked },
                          }).then(load)
                        }
                      />
                      +1 {tx("เครดิต", "credit")}
                    </label>
                  </td>
                  <td className="actions">
                    {order.status !== "done" && order.isTest ? (
                      // Test orders have no money to check: an admin may skip straight to done.
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        onClick={() => void setStatus(order, "done")}
                      >
                        ⏭ {tx("ข้ามไปเติมแล้ว (ทดสอบ)", "Skip to done (test)")}
                      </button>
                    ) : order.status !== "done" && order.slipCheck?.provider === "rcoin" ? (
                      // Paid with R coin: the money came in with the top-up, no bank check needed.
                      <>
                        <small className="slip-check slip-check-ok">💰 {tx("จ่ายด้วย R coin แล้ว", "Paid with R coin")}</small>
                        {order.status !== "rejected" ? (
                          <button className="btn btn-primary btn-sm" type="button" onClick={() => void setStatus(order, "done")}>
                            {tx("เติมแล้ว", "Mark done")}
                          </button>
                        ) : null}
                      </>
                    ) : order.status !== "done" ? (
                      <>
                        <label className="bank-check">
                          <input
                            type="checkbox"
                            checked={checked[order.id] === true}
                            onChange={(e) =>
                              setChecked((prev) => ({ ...prev, [order.id]: e.target.checked }))
                            }
                          />
                          {tx("เช็กแล้ว เงินเข้าบัญชีจริง", "Money is in the bank")}
                        </label>
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          disabled={checked[order.id] !== true}
                          onClick={() => void setStatus(order, "done")}
                        >
                          {tx("เติมแล้ว", "Mark done")}
                        </button>
                      </>
                    ) : (
                      <small className="muted">
                        {tx("เติมโดย", "Done by")} {order.fulfilledBy ?? order.bankCheckedBy ?? "-"}
                      </small>
                    )}
                    {autoOn || order.fulfilState ? (
                      <FulfilCell
                        order={order}
                        canSend={autoOn}
                        bankChecked={checked[order.id] === true || order.slipCheck?.provider === "rcoin"}
                        onChanged={load}
                      />
                    ) : null}
                    {order.status !== "rejected" && order.status !== "done" ? (
                      <button
                        className="btn btn-sm"
                        type="button"
                        onClick={() => void setStatus(order, "rejected")}
                      >
                        {tx("ปฏิเสธ", "Reject")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">
        {tx(
          'SlipOK ตรวจสลิปกับธนาคารให้ (ยอด, บัญชีผู้รับ, สลิปซ้ำ) แต่ยังต้องเปิดแอปธนาคารเช็กว่าเงินเข้าจริงแล้วติ๊กช่องก่อน ถึงจะกด "เติมแล้ว" ได้ ถ้าขึ้น "SlipOK ตรวจไม่ได้" ระบบแค่อ่านยอดจากรูป ซึ่งปลอมได้',
          "SlipOK checks slips with the bank (amount, receiver, reuse), but you still check your bank app and tick the box before marking done. When it says SlipOK was unavailable, the amount was only read from the image, which can be faked.",
        )}
      </p>
    </>
  );
}

function RazerLinkCell({ link }: { link: string }) {
  const { tx } = useLang();
  const [copied, setCopied] = useState(false);
  return (
    <div className="razer-cell">
      <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
        {tx("เปิดลิงค์ Razer", "Open Razer link")} ↗
      </a>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() =>
          void navigator.clipboard.writeText(link).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          })
        }
      >
        {copied ? tx("คัดลอกแล้ว", "Copied") : tx("คัดลอก", "Copy")}
      </button>
      <small className="muted link-cell">{link.replace(/^https:\/\//, "")}</small>
    </div>
  );
}

function SlipCheckBadge({ check }: { check: SlipCheck }) {
  const { tx } = useLang();
  const label = slipCheckLabel(check);
  const details = [
    check.sender ? `${tx("ผู้โอน", "From")}: ${check.sender}` : "",
    check.receiver || check.receiverAccount
      ? `${tx("ผู้รับ", "To")}: ${[check.receiver, check.receiverAccount].filter(Boolean).join(" ")}`
      : "",
    check.transferredAt ? `${tx("เวลาโอน", "Sent")}: ${check.transferredAt}` : "",
    check.transRef ? `Ref: ${check.transRef}` : "",
    check.result !== "verified" && check.message
      ? `${check.code ?? ""} ${check.message}`.trim()
      : "",
  ].filter(Boolean);
  return (
    <div className={`slip-check slip-check-${label.tone}`}>
      <b>
        {label.tone === "ok" ? "✓ " : label.tone === "bad" ? "✗ " : "! "}
        {tx(label.th, label.en)}
      </b>
      {details.map((line) => (
        <small key={line}>{line}</small>
      ))}
    </div>
  );
}

/** Opens the customer's slip so the admin can check it by hand. */
function SlipImageButton({ orderId }: { orderId: string }) {
  const { tx } = useLang();
  const [src, setSrc] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "none">("idle");
  async function open() {
    setState("loading");
    const image = await adminSlipImage({ data: { id: orderId } }).catch(() => null);
    setSrc(image);
    setState(image ? "idle" : "none");
  }
  return (
    <div className="slip-view">
      {src ? (
        <a href={src} target="_blank" rel="noopener noreferrer">
          <img src={src} alt={tx("สลิปของลูกค้า", "Customer's slip")} />
        </a>
      ) : (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => void open()}
          disabled={state === "loading"}
        >
          {state === "loading" ? tx("กำลังโหลด…", "Loading…") : tx("ดูสลิป", "View slip")}
        </button>
      )}
      {state === "none" ? (
        <small className="muted">
          {tx("ไม่มีรูปสลิป (ออเดอร์เก่า)", "No image (older order)")}
        </small>
      ) : null}
    </div>
  );
}

/** SuperSix automatic top-up: state, send / send again / check, and the log of attempts. */
function FulfilCell({
  order,
  canSend,
  bankChecked,
  onChanged,
}: {
  order: Order;
  canSend: boolean;
  bankChecked: boolean;
  onChanged: () => void;
}) {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<FulfilAttempt[] | null>(null);
  const state = order.fulfilState;

  async function loadLog() {
    setLog(await adminFulfilLog({ data: { id: order.id } }).catch(() => []));
  }

  async function send() {
    setBusy(true);
    setMessage("");
    try {
      const r = await adminSendToSupplier({ data: { id: order.id, bankChecked } });
      if (r.ok) setMessage(r.state ? tx(FULFIL_TEXT[r.state].th, FULFIL_TEXT[r.state].en) : "");
      else setMessage(SEND_ERROR[r.error] ?? r.error);
      onChanged();
      if (log) await loadLog();
    } catch {
      setMessage(tx("ส่งไม่สำเร็จ", "Could not send"));
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    await adminRefreshFulfil({ data: { id: order.id } }).catch(() => null);
    setBusy(false);
    onChanged();
    if (log) await loadLog();
  }

  async function notBought(attempt: FulfilAttempt) {
    const ok = window.confirm(
      tx(
        "ยืนยันว่าเช็กที่เว็บ SuperSix แล้ว ร้านไม่ได้เติมแพ็กนี้และไม่ได้ตัดเครดิต? (หลังจากนี้กดส่งใหม่ได้)",
        "Confirm you checked SuperSix and this pack was NOT topped up or charged? (Then it can be sent again.)",
      ),
    );
    if (!ok) return;
    await adminMarkAttemptFailed({ data: { attemptId: attempt.id } });
    await loadLog();
    onChanged();
  }

  const open = order.status === "slip_ok";
  return (
    <div className="fulfil-cell">
      {state ? (
        <small className={`fulfil-state fulfil-${state}`}>
          {tx(FULFIL_TEXT[state].th, FULFIL_TEXT[state].en)}
        </small>
      ) : null}
      {canSend && open && (state == null || state === "failed") ? (
        <button
          className="btn btn-outline btn-sm"
          type="button"
          disabled={busy || !bankChecked}
          title={bankChecked ? "" : tx('ติ๊ก "เงินเข้าบัญชีจริง" ก่อน', "Tick money-in-bank first")}
          onClick={() => void send()}
        >
          {busy
            ? tx("กำลังส่ง…", "Sending…")
            : state === "failed"
              ? tx("ส่ง SuperSix ใหม่", "Send again")
              : tx("ส่ง SuperSix", "Send to SuperSix")}
        </button>
      ) : null}
      {open && (state === "processing" || state === "sending" || state === "failed") ? (
        <button className="btn btn-sm" type="button" disabled={busy} onClick={() => void refresh()}>
          {tx("เช็กสถานะ", "Check status")}
        </button>
      ) : null}
      {message ? <small role="status">{message}</small> : null}
      {state ? (
        <details onToggle={(e) => (e.currentTarget.open && !log ? void loadLog() : undefined)}>
          <summary>{tx("ประวัติส่ง SuperSix", "SuperSix log")}</summary>
          {!log ? (
            <small className="muted">{tx("กำลังโหลด…", "Loading…")}</small>
          ) : (
            <ul className="fulfil-log">
              {log.map((a) => (
                <li key={a.id}>
                  <b>{tx(ATTEMPT_TEXT[a.status].th, ATTEMPT_TEXT[a.status].en)}</b>{" "}
                  <small className="muted">
                    {tx("แพ็ก", "pack")} {a.line + 1}.{a.unit + 1} · {tx("ครั้งที่", "try")}{" "}
                    {a.attempt} · {a.productCode}
                    {a.supplierRef ? ` · #${a.supplierRef}` : ""} ·{" "}
                    {new Date(a.updatedAt).toLocaleString("th-TH")}
                  </small>
                  {a.message ? <small className="muted"> · {a.message}</small> : null}
                  {a.status === "unknown" ? (
                    <button className="btn btn-sm" type="button" onClick={() => void notBought(a)}>
                      {tx("ร้านไม่ได้เติม (ส่งใหม่ได้)", "Not topped up (allow resend)")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </details>
      ) : null}
    </div>
  );
}

const SEND_ERROR: Record<string, string> = {
  off: "ยังไม่ได้เปิดการส่งอัตโนมัติ (ตั้งค่าร้าน)",
  supplier: "ยังไม่ได้เชื่อม API ของ SuperSix",
  status: "ออเดอร์นี้ยังไม่ได้จ่าย หรือปิดไปแล้ว",
  payment: "ต้องติ๊กเงินเข้าบัญชีก่อน",
  bank: "ต้องติ๊กเงินเข้าบัญชีก่อน",
  link: "รอลูกค้าส่งลิงก์ Razer ให้ครบก่อน",
  target: "ออเดอร์ไม่มี UID / ลิงก์",
  code: "บางแพ็กยังไม่ได้ใส่รหัส SuperSix (เกมและราคา)",
  credit: "เครดิต SuperSix ไม่พอ",
  busy: "กำลังส่งอยู่แล้ว",
};

/** Send a paid test order for one pack: tries the Discord alert, order page and receipt email (owner 2026-12-08). */
function TestOrderForm({ onCreated }: { onCreated: () => void }) {
  const { tx } = useLang();
  const { games } = useShop();
  const buyable = games.filter((g) => g.packages.length > 0);
  const [gameId, setGameId] = useState(buyable[0]?.id ?? "");
  const game = buyable.find((g) => g.id === gameId);
  const [packageId, setPackageId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; id?: string } | null>(null);
  const pack = game?.packages.find((p) => p.id === packageId) ?? game?.packages[0];

  async function send() {
    if (!game || !pack) return;
    setBusy(true);
    const r = await adminCreateTestOrder({ data: { gameId: game.id, packageId: pack.id } }).catch(
      () => null,
    );
    setBusy(false);
    setResult(r?.ok ? { ok: true, id: r.id } : { ok: false });
    if (r?.ok) onCreated();
  }

  return (
    <div className="card test-order">
      <p className="muted">
        {tx(
          "สร้างออเดอร์ทดสอบที่ถือว่าจ่ายแล้ว (ไม่มีเงินเข้า) เพื่อลองแจ้งเตือน Discord หน้าออเดอร์ และอีเมลใบเสร็จ ออเดอร์ทดสอบไม่ส่ง SuperSix และไม่นับยอดขาย / CSV / ขายแล้ว",
          "Makes a paid test order (no money) to try the Discord alert, order page and receipt email. Test orders never go to SuperSix and don't count in sales, CSV or sold counts.",
        )}
      </p>
      <div className="test-order-row">
        <select
          value={gameId}
          onChange={(e) => {
            setGameId(e.target.value);
            setPackageId("");
          }}
          aria-label={tx("เกม", "Game")}
        >
          {buyable.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          value={pack?.id ?? ""}
          onChange={(e) => setPackageId(e.target.value)}
          aria-label={tx("แพ็ก", "Pack")}
        >
          {game?.packages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} · ฿{money(p.price)}
            </option>
          ))}
        </select>
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled={busy || !pack}
          onClick={() => void send()}
        >
          {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งออเดอร์ทดสอบ", "Send test order")}
        </button>
      </div>
      {result?.ok && result.id ? (
        <p className="profile-ok">
          ✓ {tx("สร้างแล้ว", "Created")}{" "}
          <Link to="/order/$orderId" params={{ orderId: result.id }}>
            <code>{result.id}</code>
          </Link>{" "}
          {tx(
            '(กดเปิดหน้าออเดอร์ หรือกด "ข้ามไปเติมแล้ว" ในตารางเพื่อลองอีเมลใบเสร็จ)',
            '(open it, or press "Skip to done" below to try the receipt email)',
          )}
        </p>
      ) : result ? (
        <p className="error">{tx("สร้างไม่สำเร็จ", "Couldn't create it")}</p>
      ) : null}
    </div>
  );
}

function hasMaskedSecret(order: Order) {
  const values = [...(order.accountInfo ?? []), ...(order.items ?? []).flatMap((line) => line.fields ?? [])];
  return values.some((f) => f.value.includes(SECRET_MASK));
}

/**
 * ID/PASS games: the password is stored encrypted and only shown here, on demand,
 * for 60 seconds. Deleted by the server once the order is done or rejected.
 */
function SecretReveal({ orderId, open }: { orderId: string; open: boolean }) {
  const { tx } = useLang();
  const [shown, setShown] = useState<{ gameId: string; label: string; value: string }[] | null>(null);
  const [state, setState] = useState<"" | "busy" | "gone">("");
  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(() => setShown(null), 60_000);
    return () => window.clearTimeout(t);
  }, [shown]);
  if (!open) return <div className="muted secret-note">🔒 {tx("ลบรหัสผ่านแล้ว", "Password deleted")}</div>;
  if (shown) {
    return (
      <div className="secret-box">
        {shown.map((s) => (
          <div key={`${s.gameId}-${s.label}`}>
            <small className="muted">{s.label}:</small> <code className="secret-value">{s.value}</code>{" "}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void navigator.clipboard?.writeText(s.value)}>
              {tx("คัดลอก", "Copy")}
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setShown(null)}>
          {tx("ซ่อน", "Hide")}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-outline btn-sm secret-btn"
      disabled={state === "busy"}
      onClick={() => {
        setState("busy");
        adminRevealSecrets({ data: { id: orderId } })
          .then((list) => {
            if (list?.length) {
              setShown(list);
              setState("");
            } else setState("gone");
          })
          .catch(() => setState(""));
      }}
    >
      {state === "gone" ? `🔒 ${tx("ไม่พบรหัส (ลบแล้ว)", "No password (deleted)")}` : `🔒 ${tx("ดูรหัสผ่าน", "Show password")}`}
    </button>
  );
}
