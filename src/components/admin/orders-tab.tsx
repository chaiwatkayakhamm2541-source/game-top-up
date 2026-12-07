import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Baht } from "@/components/shop-shell";
import { useLang } from "@/lib/i18n";
import { CHANNELS } from "@/lib/shop/order-number";
import { slipCheckLabel, type SlipCheck } from "@/lib/shop/slipok";
import { adminExportCsv, adminSlipImage, adminListOrders, adminSetBonus, adminSetStatus } from "@/lib/shop/orders";
import { ORDER_STATUSES, STATUS_TEXT, type Channel, type Order, type OrderStatus } from "@/lib/shop/types";
import { ManualOrderForm } from "./manual-order";

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function AdminOrders() {
  const { tx } = useLang();
  const [filter, setFilter] = useState<OrderStatus | "all">("slip_ok");
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});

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
    const timer = window.setInterval(load, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function setStatus(order: Order, status: OrderStatus) {
    const note =
      status === "rejected" ? (window.prompt(tx("เหตุผล (ลูกค้าจะเห็น)", "Reason (customer sees this)")) ?? "") : "";
    await adminSetStatus({ data: { id: order.id, status, note, bankChecked: checked[order.id] === true } });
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

  if (denied) return <p className="card">{tx("บัญชีนี้ไม่ใช่แอดมิน", "This account isn't an admin.")}</p>;

  return (
    <>
      <div className="admin-toolbar">
        <button className="btn btn-primary btn-sm" type="button" onClick={() => setShowForm(!showForm)}>
          {showForm ? tx("ปิดฟอร์ม", "Close form") : tx("+ บันทึกออเดอร์ LINE / Discord", "+ Record LINE / Discord order")}
        </button>
        <button className="btn btn-sm" type="button" onClick={() => void exportCsv()}>
          {tx("ส่งออก CSV (วางในชีตได้)", "Export CSV for the sheet")}
        </button>
      </div>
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
            {status === "all" ? tx("ทุกสถานะ", "All statuses") : tx(STATUS_TEXT[status].th, STATUS_TEXT[status].en)}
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
            {id === "all" ? tx("ทุกช่องทาง", "All channels") : `${id} · ${CHANNELS.find((c) => c.id === id)?.th}`}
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
                    <br />
                    <small className="muted">{new Date(order.createdAt).toLocaleString("th-TH")}</small>
                  </td>
                  <td>
                    {order.customerName ?? order.accountName ?? "-"}
                    <br />
                    <small className="muted">{order.accountEmail ?? order.customerContact ?? ""}</small>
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
                        <div key={`${line.gameId}-${line.packageId}-${i}`} className="cart-admin-line">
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
                            <div className="muted">{tx("รอลูกค้าส่งลิงค์", "Waiting for the link")}</div>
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
                  </td>
                  <td>
                    <Baht value={order.price} />
                    <br />
                    <small className={order.slipAmount != null && order.slipAmount !== (order.payAmount ?? order.price) ? "error" : "muted"}>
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
                          void adminSetBonus({ data: { id: order.id, bonusCredit: e.target.checked } }).then(load)
                        }
                      />
                      +1 {tx("เครดิต", "credit")}
                    </label>
                  </td>
                  <td className="actions">
                    {order.status !== "done" ? (
                      <>
                        <label className="bank-check">
                          <input
                            type="checkbox"
                            checked={checked[order.id] === true}
                            onChange={(e) => setChecked((prev) => ({ ...prev, [order.id]: e.target.checked }))}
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
                    {order.status !== "rejected" && order.status !== "done" ? (
                      <button className="btn btn-sm" type="button" onClick={() => void setStatus(order, "rejected")}>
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
          "SlipOK ตรวจสลิปกับธนาคารให้ (ยอด, บัญชีผู้รับ, สลิปซ้ำ) แต่ยังต้องเปิดแอปธนาคารเช็กว่าเงินเข้าจริงแล้วติ๊กช่องก่อน ถึงจะกด \"เติมแล้ว\" ได้ ถ้าขึ้น \"SlipOK ตรวจไม่ได้\" ระบบแค่อ่านยอดจากรูป ซึ่งปลอมได้",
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
    check.result !== "verified" && check.message ? `${check.code ?? ""} ${check.message}`.trim() : "",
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
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void open()} disabled={state === "loading"}>
          {state === "loading" ? tx("กำลังโหลด…", "Loading…") : tx("ดูสลิป", "View slip")}
        </button>
      )}
      {state === "none" ? <small className="muted">{tx("ไม่มีรูปสลิป (ออเดอร์เก่า)", "No image (older order)")}</small> : null}
    </div>
  );
}
