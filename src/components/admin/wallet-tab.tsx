import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminAdjustCoins, adminDecideTopup, adminFindUsers, adminListAdjustments, adminListTopups, adminTopupSlip } from "@/lib/shop/wallet-fns";
import { parseAdjustAmount, WALLET_MAX, type AdminAdjustment, type AdminTopup, type AdminUserHit, type WalletTopupStatus } from "@/lib/shop/wallet";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { slipCheckLabel } from "@/lib/shop/slipok";

type Filter = WalletTopupStatus | "all";

const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Manual credit / deduction (owner 2026-12-14): for a QR that failed or money
 * that arrived outside the system. Find the account, type amount + reason,
 * check the summary, confirm. Every line is kept with the admin's email.
 */
function ManualAdjust() {
  const { tx } = useLang();
  const { user } = useCurrentUserState();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<AdminUserHit[] | null>(null);
  const [target, setTarget] = useState<AdminUserHit | null>(null);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [recent, setRecent] = useState<AdminAdjustment[] | null>(null);

  const loadRecent = async () => setRecent(await adminListAdjustments().catch(() => []));
  useEffect(() => {
    void loadRecent();
  }, []);

  async function search(text = q) {
    setMsg(null);
    setHits(await adminFindUsers({ data: { q: text } }).catch(() => []));
  }
  const value = parseAdjustAmount(amount);
  const signed = value == null ? null : mode === "add" ? Math.abs(value) : -Math.abs(value);
  const noteOk = note.trim().length >= 3;

  async function submit() {
    if (!target || signed == null) return;
    setBusy(true);
    const r = await adminAdjustCoins({ data: { userId: target.id, amount: signed, note: note.trim(), requestId } }).catch(() => null);
    setBusy(false);
    setConfirming(false);
    if (!r) return setMsg({ ok: false, text: tx("บันทึกไม่สำเร็จ ลองอีกครั้ง (ตรวจรายการด้านล่างก่อน กันเติมซ้ำ)", "Couldn't save. Check the list below before retrying.") });
    if (!r.ok)
      return setMsg({
        ok: false,
        text:
          r.error === "coins"
            ? tx("หักไม่ได้ เหรียญในบัญชีไม่พอ", "Can't deduct: balance too low")
            : r.error === "done"
              ? tx("รายการนี้บันทึกไปแล้ว", "Already recorded")
              : r.error === "user"
                ? tx("ไม่พบบัญชีนี้", "Account not found")
                : r.error === "note"
                  ? tx("ใส่เหตุผลอย่างน้อย 3 ตัวอักษร", "Reason is required")
                  : tx("ยอดไม่ถูกต้อง", "Invalid amount"),
      });
    setMsg({ ok: true, text: tx(`${signed > 0 ? "เติม" : "หัก"} ${fmt(Math.abs(signed))} R ให้ ${target.name || target.email} แล้ว ยอดใหม่ ${fmt(r.balance)} R`, `Done. New balance ${fmt(r.balance)} R`) });
    setTarget({ ...target, balance: r.balance });
    setAmount("");
    setNote("");
    setRequestId(crypto.randomUUID());
    await loadRecent();
  }

  return (
    <section className="card manual-adjust" style={{ marginBottom: "1.2rem" }}>
      <h2>{tx("เติม / หัก R coin ด้วยมือ", "Add / deduct R coin by hand")}</h2>
      <p className="muted">
        {tx(
          "ใช้เมื่อ QR มีปัญหา หรือเงินเข้าจากนอกระบบ ค้นหาบัญชี (อีเมล ชื่อ หรือรหัส SPACE-…) ใส่ยอดและเหตุผล ทุกรายการบันทึกชื่อแอดมินและเหตุผลไว้ และลูกค้าเห็นในประวัติ R coin",
          "For a failed QR or money received outside the system. Every change is logged with your email and reason.",
        )}
      </p>
      {!target ? (
        <>
          <form
            className="manual-search"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input
              className="topup-credit"
              style={{ minWidth: "min(320px, 100%)" }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx("อีเมล / ชื่อ / รหัส SPACE-100001", "Email / name / SPACE-100001")}
              aria-label={tx("ค้นหาบัญชี", "Find account")}
            />
            <button className="btn btn-sm" type="submit">
              {tx("ค้นหา", "Search")}
            </button>
            {user?.primaryEmail ? (
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  setQ(user.primaryEmail ?? "");
                  void search(user.primaryEmail ?? "");
                }}
              >
                {tx("บัญชีของฉัน", "My account")}
              </button>
            ) : null}
          </form>
          {hits && !hits.length ? <p className="muted">{tx("ไม่พบบัญชี", "No account found")}</p> : null}
          {hits?.length ? (
            <ul className="admin-list">
              {hits.map((h) => (
                <li key={h.id} style={{ display: "flex", justifyContent: "space-between", gap: ".6rem", flexWrap: "wrap", alignItems: "center" }}>
                  <span>
                    <b>{h.name || "-"}</b> <small className="muted">{h.uid}</small>
                    <br />
                    <small className="muted">{h.email} · {tx("มี", "balance")} {fmt(h.balance)} R</small>
                  </span>
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => setTarget(h)}>
                    {tx("เลือก", "Select")}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <div>
          <p>
            <b>{target.name || target.email}</b> <small className="muted">{target.uid} · {target.email}</small>
            <br />
            {tx("ยอดตอนนี้", "Balance")} <b>{fmt(target.balance)} R</b>{" "}
            <button className="btn btn-sm" type="button" onClick={() => { setTarget(null); setConfirming(false); }}>
              {tx("เปลี่ยนบัญชี", "Change")}
            </button>
          </p>
          <div className="filters">
            <button type="button" className={`chip ${mode === "add" ? "is-selected" : ""}`} onClick={() => { setMode("add"); setConfirming(false); }}>
              {tx("เติมเหรียญ (+)", "Add (+)")}
            </button>
            <button type="button" className={`chip ${mode === "remove" ? "is-selected" : ""}`} onClick={() => { setMode("remove"); setConfirming(false); }}>
              {tx("หักเหรียญ (−)", "Deduct (−)")}
            </button>
          </div>
          <label className="field">
            {tx(`จำนวน R (ไม่เกิน ${WALLET_MAX.toLocaleString("en-US")})`, `Amount in R (max ${WALLET_MAX.toLocaleString("en-US")})`)}
            <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setConfirming(false); }} placeholder="100" />
          </label>
          <label className="field">
            {tx("เหตุผล (จำเป็น)", "Reason (required)")}
            <input value={note} maxLength={200} onChange={(e) => { setNote(e.target.value); setConfirming(false); }} placeholder={tx("เช่น โอนเข้าบัญชีตรง ไม่ผ่าน QR", "e.g. transferred outside the QR")} />
          </label>
          {!confirming ? (
            <button className="btn btn-primary" type="button" style={{ marginTop: ".8rem" }} disabled={value == null || !noteOk} onClick={() => setConfirming(true)}>
              {tx("ตรวจสอบก่อนยืนยัน", "Review")}
            </button>
          ) : (
            <div className="card" role="alert" style={{ marginTop: ".8rem" }}>
              <p>
                {signed != null && signed > 0 ? tx("จะเติม", "Add") : tx("จะหัก", "Deduct")} <b>{fmt(Math.abs(signed ?? 0))} R</b> {tx("ให้", "for")} <b>{target.name || target.email}</b>
                <br />
                {tx("ยอดใหม่", "New balance")} <b>{fmt(target.balance + (signed ?? 0))} R</b> · {tx("เหตุผล", "Reason")}: {note.trim()}
              </p>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void submit()}>
                {busy ? tx("กำลังบันทึก…", "Saving…") : tx("ยืนยัน", "Confirm")}
              </button>{" "}
              <button className="btn" type="button" onClick={() => setConfirming(false)}>
                {tx("ยกเลิก", "Cancel")}
              </button>
            </div>
          )}
        </div>
      )}
      {msg ? (
        <p className="card" role="status" style={{ marginTop: ".8rem", borderColor: msg.ok ? undefined : "#e5484d" }}>
          {msg.text}
        </p>
      ) : null}
      {recent?.length ? (
        <>
          <h3 style={{ marginTop: "1rem" }}>{tx("รายการปรับยอดล่าสุด", "Recent manual changes")}</h3>
          <div className="table-wrap">
            <table className="admin-table">
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {new Date(r.createdAt).toLocaleString("th-TH")}
                      <br />
                      <small className="muted">{r.by}</small>
                    </td>
                    <td>
                      {r.userName || r.userEmail}
                      <br />
                      <small className="muted">{r.note}</small>
                    </td>
                    <td>
                      <b className={r.delta < 0 ? "coin-minus" : "coin-plus"}>
                        {r.delta < 0 ? "−" : "+"}
                        {fmt(Math.abs(r.delta))} R
                      </b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}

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
      <ManualAdjust />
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
