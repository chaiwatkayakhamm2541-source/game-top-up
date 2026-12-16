import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminGamesdropQuote, adminGamesdropTest, adminSaveFulfilSettings, adminSupplierStatus } from "@/lib/shop/fulfil-fns";
import type { FulfilMode } from "@/lib/shop/fulfil";
import type { SupplierStatus } from "@/lib/shop/fulfil.server";

/**
 * Shop settings → "ส่งออเดอร์ให้ SuperSix อัตโนมัติ": connection state, credit,
 * on/off switch (off by default), when to send, low-credit alert.
 */
export function AutoFulfilCard() {
  const { tx } = useLang();
  const [status, setStatus] = useState<SupplierStatus | null>(null);
  const [on, setOn] = useState(false);
  const [mode, setMode] = useState<FulfilMode>("admin");
  const [min, setMin] = useState(500);
  const [rate, setRate] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback((balance: boolean) => {
    adminSupplierStatus({ data: { balance } })
      .then((s) => {
        setStatus(s);
        setOn(s.settings.autoFulfil);
        setMode(s.settings.autoFulfilMode);
        setMin(s.settings.supplierMinBalance);
        setRate(s.gamesdrop.rate);
      })
      .catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [tx]);
  useEffect(() => load(true), [load]);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const r = await adminSaveFulfilSettings({ data: { autoFulfil: on, autoFulfilMode: mode, supplierMinBalance: min, gamesdropRate: rate } });
      setMessage(
        r.ok
          ? tx("บันทึกแล้ว", "Saved")
          : tx("ยังเปิดไม่ได้: ยังไม่ได้เชื่อม SuperSix หรือ GamesDrop", "Can't switch on: neither SuperSix nor GamesDrop is connected"),
      );
      if (!r.ok) setOn(false);
    } catch {
      setMessage(tx("บันทึกไม่สำเร็จ", "Could not save"));
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <p className="muted">{message || tx("กำลังโหลด…", "Loading…")}</p>;

  const tone = status.ready ? "ok" : "warn";
  const anyReady = status.ready || status.gamesdrop.ready;
  return (
    <fieldset className="card">
      <legend>{tx("ส่งออเดอร์ให้ซัพพลายเออร์เติมอัตโนมัติ (SuperSix / GamesDrop)", "Automatic top-up through suppliers (SuperSix / GamesDrop)")}</legend>
      <p className="muted">
        {tx(
          "เมื่อเปิด ระบบจะส่งลิงก์ Razer / UID ของลูกค้าไปซื้อที่ SuperSix ให้เอง (ตัดเครดิตที่เติมไว้) สำเร็จแล้วออเดอร์เป็น \"เติมสำเร็จ\" และส่งอีเมลให้ลูกค้า ถ้าไม่สำเร็จหรือเครดิตไม่พอ ออเดอร์จะค้างให้แอดมินเติมเองและแจ้งเตือนใน Discord ระบบกันส่งซ้ำ: แพ็กเดียวจะไม่ถูกซื้อสองครั้ง",
          "When on, the shop buys each paid pack from SuperSix with the customer's Razer link / UID (from your prepaid credit). Success marks the order done and emails the customer; a failure or low credit leaves it for an admin with a Discord alert. A pack is never bought twice.",
        )}
      </p>
      <div className={`slip-check slip-check-${tone}`} style={{ maxWidth: "none" }}>
        <b>
          {status.ready
            ? tx(`✓ เชื่อม ${status.supplier} แล้ว`, `✓ ${status.supplier} connected`)
            : tx("! ยังไม่ได้เชื่อม SuperSix", "! SuperSix not connected")}
        </b>
        {!status.ready ? <small>{status.reason}</small> : null}
        {status.mock ? <small>{tx("โหมดทดสอบ (SUPPLIER_MOCK) ไม่ได้ซื้อจริง", "Test mode (SUPPLIER_MOCK), nothing is bought")}</small> : null}
        <small>
          {tx("คีย์ SUPERSIX_API_KEY ใน Cloudflare:", "SUPERSIX_API_KEY in Cloudflare:")}{" "}
          {status.keySet ? tx("ใส่แล้ว", "set") : tx("ยังไม่ได้ใส่", "not set")}
        </small>
        {status.ready ? (
          <small>
            {tx("เครดิตคงเหลือ:", "Credit left:")}{" "}
            {status.balance == null ? tx("ดูไม่ได้", "unavailable") : `฿${status.balance.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}{" "}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => load(true)}>
              {tx("เช็กเครดิต", "Check credit")}
            </button>
          </small>
        ) : null}
      </div>
      <GamesdropBox status={status} rate={rate} setRate={setRate} onCheck={() => load(true)} />
      <label className="check">
        <input type="checkbox" checked={on} disabled={!anyReady && !on} onChange={(e) => setOn(e.target.checked)} />
        <b>{tx("เปิดส่งออเดอร์ให้ซัพพลายเออร์อัตโนมัติ", "Send orders to suppliers automatically")}</b>
      </label>
      <label className="field">
        {tx("ส่งเมื่อไหร่", "When to send")}
        <select value={mode} onChange={(e) => setMode(e.target.value === "payment" ? "payment" : "admin")}>
          <option value="admin">
            {tx("แอดมินติ๊ก \"เงินเข้าบัญชีแล้ว\" แล้วกด \"ส่ง SuperSix\" (แนะนำ)", "Admin ticks money-in-bank, then presses Send (recommended)")}
          </option>
          <option value="payment">
            {tx("ส่งทันทีเมื่อ PlernPay / SlipOK ยืนยันเงินเข้า (ไม่ต้องรอแอดมิน)", "Right after PlernPay / SlipOK confirms the money (no admin step)")}
          </option>
        </select>
        <small className="muted">
          {tx(
            "แบบแรกตรงกับกฎเดิมของร้าน (แอดมินเช็กเงินเข้าก่อน) แบบที่สองเร็วที่สุด แต่สลิปที่ระบบอ่านจากรูปเฉยๆ จะไม่ถูกส่งอัตโนมัติ ต้องเป็นเงินที่ธนาคารยืนยันแล้วเท่านั้น",
            "The first keeps the rule that an admin checks the bank. The second is fastest; only bank-confirmed payments go out, never a slip that was only read from the image.",
          )}
        </small>
      </label>
      <label className="field">
        {tx("แจ้งเตือน Discord เมื่อเครดิตต่ำกว่า (บาท)", "Discord alert when credit is below (THB)")}
        <input type="number" min={0} step={1} value={min} onChange={(e) => setMin(Number(e.target.value) || 0)} />
      </label>
      <div className="admin-save">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save()}>
          {busy ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึกการส่งอัตโนมัติ", "Save automatic top-up")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
      <small className="muted">
        {tx(
          "รหัสสินค้าของแต่ละแพ็ก ใส่ที่ เกมและราคา → ช่องรหัสสินค้า: รหัส SuperSix ส่งไป SuperSix, ขึ้นต้นด้วย gd: (เช่น gd:1234) ส่งไป GamesDrop แพ็กที่ไม่มีรหัสจะตกมาให้แอดมินเติมเอง",
          "Set each pack's product code in Games and prices: a SuperSix code goes to SuperSix, gd:<offerId> (e.g. gd:1234) goes to GamesDrop. Packs without a code stay with the admins.",
        )}
      </small>
    </fieldset>
  );
}

/** GamesDrop: connection, balance, the owner's baht-per-USD rate, and a price check for one offer. */
function GamesdropBox({
  status,
  rate,
  setRate,
  onCheck,
}: {
  status: SupplierStatus;
  rate: number;
  setRate: (n: number) => void;
  onCheck: () => void;
}) {
  const { tx } = useLang();
  const gd = status.gamesdrop;
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState("");
  const [checking, setChecking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState("");

  async function runTest() {
    setTesting(true);
    setTestMsg("");
    try {
      const r = await adminGamesdropTest();
      setTestMsg(
        r.ok
          ? tx(`✓ ทดสอบผ่าน: สั่งสินค้าทดสอบ 999 ได้ (${"status" in r ? r.status : ""}) ไม่เสียเงิน`, "✓ Test passed: offer 999 ordered, nothing charged")
          : tx(`✗ ไม่ผ่านที่ขั้น ${r.step}: ${"error" in r ? r.error : "status" in r ? r.status : ""}`, `✗ Failed at ${r.step}`),
      );
    } catch {
      setTestMsg(tx("ทดสอบไม่สำเร็จ", "Test failed"));
    } finally {
      setTesting(false);
    }
  }

  async function check() {
    setChecking(true);
    setQuote("");
    try {
      const r = await adminGamesdropQuote({ data: { code } });
      if (!r.ok) setQuote(r.error);
      else {
        const notes = [
          r.returnsCode ? tx("เป็นโค้ด (ส่งอัตโนมัติไม่ได้)", "returns a code (can't auto-send)") : "",
          r.needsServer ? tx("ต้องมีเซิร์ฟเวอร์", "needs a server") : "",
        ].filter(Boolean);
        setQuote(
          `gd:${r.offerId} = ${r.price} ${r.currency}` +
            (r.baht != null ? ` ≈ ฿${r.baht.toLocaleString("en-US")}` : tx(" (ใส่เรทก่อนถึงจะเห็นเป็นบาท)", " (set the rate to see baht)")) +
            (notes.length ? ` · ${notes.join(" · ")}` : ""),
        );
      }
    } catch {
      setQuote(tx("เช็กไม่สำเร็จ", "Check failed"));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={`slip-check slip-check-${gd.ready ? "ok" : "warn"}`} style={{ maxWidth: "none" }}>
      <b>{gd.ready ? tx("✓ เชื่อม GamesDrop แล้ว", "✓ GamesDrop connected") : tx("! ยังไม่ได้เชื่อม GamesDrop", "! GamesDrop not connected")}</b>
      {!gd.ready ? <small>{gd.reason}</small> : null}
      <small className="muted">
        {tx(
          "GamesDrop ใช้ได้เฉพาะเกมที่เติมด้วย UID (ไม่รับลิงก์ Razer และ ID/PASS) ระบบเช็กราคาล่าสุดและตรวจ UID ก่อนซื้อทุกครั้ง และจะไม่ซื้อถ้าทุนสูงกว่าราคาที่ลูกค้าจ่าย",
          "GamesDrop is for UID games only (no Razer links, no ID/PASS). Every buy checks today's price and the player ID first, and never buys above what the customer paid.",
        )}
      </small>
      {gd.ready ? (
        <small>
          {tx("ยอดเงินคงเหลือ:", "Balance:")}{" "}
          {gd.balance ? `${gd.balance.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${gd.balance.currency}` : tx("ดูไม่ได้", "unavailable")}
          {gd.balance && rate > 0 && gd.balance.currency === "USD"
            ? ` ≈ ฿${(gd.balance.amount * rate).toLocaleString("en-US", { maximumFractionDigits: 0 })}`
            : ""}{" "}
          <button type="button" className="btn btn-outline btn-sm" onClick={onCheck}>
            {tx("เช็กยอด", "Check balance")}
          </button>{" "}
          <button type="button" className="btn btn-outline btn-sm" disabled={testing} onClick={() => void runTest()}>
            {testing ? tx("กำลังทดสอบ…", "Testing…") : tx("ทดสอบการเชื่อมต่อ (ฟรี)", "Test connection (free)")}
          </button>
          {testMsg ? <span role="status"> {testMsg}</span> : null}
        </small>
      ) : null}
      <label className="field">
        {tx("เรทที่คุณจ่ายจริง (บาท ต่อ 1 USD ในบัญชี GamesDrop)", "Rate you really pay (THB per 1 USD of GamesDrop balance)")}
        <input type="number" min={0} step={0.01} value={rate || ""} placeholder={tx("เช่น 33.20", "e.g. 33.20")} onChange={(e) => setRate(Number(e.target.value) || 0)} />
        <small className="muted">
          {tx(
            "รวมค่าแลกเงินและค่าโอนแล้ว ใช้คิดทุนเป็นบาทและกันขายขาดทุน (กด \"บันทึกการส่งอัตโนมัติ\" ด้านล่างเพื่อบันทึก)",
            "Include exchange and transfer fees. Used for costs in baht and the no-loss check (saved with the button below).",
          )}
        </small>
      </label>
      {gd.ready ? (
        <div className="field">
          {tx("เช็กราคาทุนวันนี้", "Check today's cost")}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="gd:1234" style={{ maxWidth: 160 }} />
            <button type="button" className="btn btn-outline btn-sm" disabled={checking || !code.trim()} onClick={() => void check()}>
              {checking ? tx("กำลังเช็ก…", "Checking…") : tx("เช็กราคา", "Check price")}
            </button>
          </div>
          {quote ? <small role="status">{quote}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
