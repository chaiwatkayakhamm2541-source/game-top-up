import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminDecideTopup, adminListTopups, adminTopupSlip } from "@/lib/shop/wallet-fns";
import type { AdminTopup, WalletTopupStatus } from "@/lib/shop/wallet";
import { slipCheckLabel } from "@/lib/shop/slipok";

type Filter = WalletTopupStatus | "all";

/** /admin → เติม R coin: check the bank, then credit (or reject) each top-up. */
export function WalletTab() {
  const { tx } = useLang();
  const [filter, setFilter] = useState<Filter>("pending");
  const [rows, setRows] = useState<AdminTopup[] | null>(null);
  const [bank, setBank] = useState<Record<string, boolean>>({});
  // "As much as arrived" (owner 2026-12-11): the admin may type what the bank shows.
  const [credit, setCredit] = useState<Record<string, string>>({});
  const [slip, setSlip] = useState<{ id: string; src: string | null } | null>(null);
  const [message, setMessage] = useState("");

  async function load() {
    setRows(await adminListTopups({ data: { status: filter } }).catch(() => []));
  }
  useEffect(() => {
    setRows(null);
    void load();
    const timer = window.setInterval(() => !document.hidden && void load(), 20000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  async function decide(row: AdminTopup, approve: boolean) {
    setMessage("");
    const typed = credit[row.id]?.trim();
    const amount = typed ? Number(typed.replace(/,/g, "")) : null;
    if (approve && typed && !(amount != null && amount > 0)) return setMessage(tx("ใส่ยอดที่เข้าจริงเป็นตัวเลข", "Type the amount as a number"));
    if (approve && amount != null && amount !== row.amount && !window.confirm(tx(`ลูกค้าเลือกเติม ${row.amount} บาท แต่จะเติมให้ ${amount} R ตามยอดที่เข้าจริง ยืนยันไหม?`, `Customer chose ${row.amount}; credit ${amount} R?`)))
      return;
    const r = await adminDecideTopup({ data: { id: row.id, approve, bankConfirmed: Boolean(bank[row.id]), amount } }).catch(() => null);
    if (!r) return setMessage(tx("บันทึกไม่สำเร็จ ลองอีกครั้ง", "Couldn't save. Try again."));
    if (!r.ok)
      return setMessage(
        r.error === "bank"
          ? tx("ติ๊ก \"เงินเข้าบัญชีแล้ว\" ก่อนเติมเหรียญ", "Tick \"money is in the bank\" first")
          : r.error === "amount"
          ? tx("ยอดต้องมากกว่า 0 และไม่เกิน 50,000", "Amount must be 0-50,000")
          : tx("รายการนี้ถูกจัดการไปแล้ว", "Already handled"),
      );
    setMessage(approve ? tx(`เติม ${amount ?? row.amount} R ให้ ${row.userName || row.userEmail} แล้ว`, `Added ${row.amount} R`) : tx("ปฏิเสธแล้ว", "Rejected"));
    await load();
  }

  async function showSlip(id: string) {
    setSlip({ id, src: null });
    setSlip({ id, src: await adminTopupSlip({ data: { id } }).catch(() => null) });
  }

  const filters: [Filter, string][] = [
    ["pending", tx("รอตรวจ", "Waiting")],
    ["credited", tx("เติมแล้ว", "Credited")],
    ["rejected", tx("ปฏิเสธ", "Rejected")],
    ["all", tx("ทั้งหมด", "All")],
  ];

  return (
    <div>
      <p className="muted">
        {tx(
          "ลูกค้าเติม R coin ผ่าน QR (1 R = 1 บาท) ถ้า PlernPay หรือ SlipOK ยืนยันเงินเข้าแล้ว เหรียญจะเข้าบัญชีลูกค้าเอง ที่ค้างอยู่ในหน้านี้คือรายการที่ระบบตรวจไม่ผ่าน: เช็กเงินในแอปธนาคาร ติ๊กช่อง ใส่ยอดที่เข้าจริง (ถ้าไม่ตรงกับที่ลูกค้าเลือก) แล้วกด \"เติมเหรียญให้\"",
          "Customers top up R coin by QR (1 R = 1 baht). Check the bank, tick the box, then \"Add coins\".",
        )}
      </p>
      <div className="filters">
        {filters.map(([id, label]) => (
          <button key={id} type="button" className={`chip ${filter === id ? "is-selected" : ""}`} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      {message ? (
        <p className="card" role="status">
          {message}
        </p>
      ) : null}
      {rows === null ? (
        <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
      ) : !rows.length ? (
        <p className="card">{tx("ไม่มีรายการ", "Nothing here.")}</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{tx("รายการ", "Top-up")}</th>
                <th>{tx("ลูกค้า", "Customer")}</th>
                <th>{tx("จำนวน", "Amount")}</th>
                <th>{tx("การจ่ายเงิน", "Payment")}</th>
                <th>{tx("สถานะ", "Status")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <b>{row.id}</b>
                    <br />
                    <small className="muted">{new Date(row.createdAt).toLocaleString("th-TH")}</small>
                  </td>
                  <td>
                    {row.userName}
                    <br />
                    <small className="muted">{row.userEmail}</small>
                  </td>
                  <td>
                    <b>{row.amount.toLocaleString("en-US")} R</b>
                    {row.payAmount !== row.amount ? (
                      <>
                        <br />
                        <small className="muted">{tx("โอน", "paid")} ฿{row.payAmount.toFixed(2)}</small>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {row.paid ? <span className="status status-done">{tx("PlernPay: เงินเข้าแล้ว", "PlernPay: paid")}</span> : null}
                    {row.hasSlip ? (
                      <>
                        <button type="button" className="btn btn-sm" onClick={() => void showSlip(row.id)}>
                          {tx("ดูสลิป", "View slip")}
                        </button>
                        {row.slipCheck ? (
                          <>
                            <br />
                            <small className={`slip-check slip-check-${slipCheckLabel(row.slipCheck).tone}`}>
                              {tx(slipCheckLabel(row.slipCheck).th, slipCheckLabel(row.slipCheck).en)}
                            </small>
                          </>
                        ) : null}
                      </>
                    ) : !row.paid ? (
                      <small className="muted">{tx("ยังไม่จ่าย / ยังไม่แนบสลิป", "Not paid yet")}</small>
                    ) : null}
                  </td>
                  <td>
                    <span className={`status status-${row.status === "credited" ? "done" : row.status === "rejected" ? "rejected" : "pending"}`}>
                      {row.status === "credited" ? tx("เติมแล้ว", "Credited") : row.status === "rejected" ? tx("ปฏิเสธ", "Rejected") : tx("รอตรวจ", "Waiting")}
                    </span>
                    {row.decidedBy ? (
                      <>
                        <br />
                        <small className="muted">{row.decidedBy}</small>
                        {row.creditedAmount != null && row.creditedAmount !== row.amount ? (
                          <>
                            <br />
                            <small className="muted">{tx(`เติมจริง ${row.creditedAmount} R`, `Credited ${row.creditedAmount} R`)}</small>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </td>
                  <td className="actions">
                    {row.status === "pending" ? (
                      <>
                        <label className="bank-check">
                          <input
                            type="checkbox"
                            checked={Boolean(bank[row.id])}
                            onChange={(e) => setBank({ ...bank, [row.id]: e.target.checked })}
                          />
                          {tx("เงินเข้าบัญชีแล้ว", "Money is in the bank")}
                        </label>
                        <input
                          className="topup-credit"
                          inputMode="decimal"
                          placeholder={tx(`ยอดที่เข้าจริง (${row.amount})`, `Amount received (${row.amount})`)}
                          aria-label={tx("ยอดที่เข้าจริง", "Amount received")}
                          value={credit[row.id] ?? ""}
                          onChange={(e) => setCredit({ ...credit, [row.id]: e.target.value })}
                        />
                        <button className="btn btn-primary btn-sm" type="button" disabled={!bank[row.id]} onClick={() => void decide(row, true)}>
                          {tx("เติมเหรียญให้", "Add coins")}
                        </button>
                        <button className="btn btn-sm" type="button" onClick={() => void decide(row, false)}>
                          {tx("ปฏิเสธ", "Reject")}
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {slip ? (
        <div className="card" style={{ marginTop: "1rem" }}>
          <p>
            <b>{slip.id}</b>{" "}
            <button type="button" className="btn btn-sm" onClick={() => setSlip(null)}>
              {tx("ปิด", "Close")}
            </button>
          </p>
          {slip.src ? (
            <img src={slip.src} alt={tx("สลิป", "Slip")} style={{ maxWidth: "min(420px, 100%)" }} />
          ) : (
            <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
