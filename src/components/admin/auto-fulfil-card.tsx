import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminSaveFulfilSettings, adminSupplierStatus } from "@/lib/shop/fulfil-fns";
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
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback((balance: boolean) => {
    adminSupplierStatus({ data: { balance } })
      .then((s) => {
        setStatus(s);
        setOn(s.settings.autoFulfil);
        setMode(s.settings.autoFulfilMode);
        setMin(s.settings.supplierMinBalance);
      })
      .catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [tx]);
  useEffect(() => load(true), [load]);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const r = await adminSaveFulfilSettings({ data: { autoFulfil: on, autoFulfilMode: mode, supplierMinBalance: min } });
      setMessage(
        r.ok
          ? tx("บันทึกแล้ว", "Saved")
          : tx("ยังเปิดไม่ได้: ยังไม่ได้เชื่อม API ของ SuperSix", "Can't switch on: SuperSix API not connected yet"),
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
  return (
    <fieldset className="card">
      <legend>{tx("ส่งออเดอร์ให้ SuperSix เติมอัตโนมัติ", "Automatic top-up through SuperSix")}</legend>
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
      <label className="check">
        <input type="checkbox" checked={on} disabled={!status.ready && !on} onChange={(e) => setOn(e.target.checked)} />
        <b>{tx("เปิดส่งออเดอร์ให้ SuperSix อัตโนมัติ", "Send orders to SuperSix automatically")}</b>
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
          "รหัสสินค้า SuperSix ของแต่ละแพ็ก ใส่ที่ เกมและราคา → ช่อง \"รหัส SuperSix\" แพ็กที่ไม่มีรหัสจะตกมาให้แอดมินเติมเอง",
          "Set each pack's SuperSix product code in Games and prices. Packs without a code stay with the admins.",
        )}
      </small>
    </fieldset>
  );
}
