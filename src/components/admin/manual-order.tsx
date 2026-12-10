import { useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { CHANNELS } from "@/lib/shop/order-number";
import { adminCreateOrder } from "@/lib/shop/orders";
import { adminGetCatalog } from "@/lib/shop/store";
import type { Channel, Game } from "@/lib/shop/types";

/** Record an order that came in through LINE or Discord (or in person). */
export function ManualOrderForm({ onCreated }: { onCreated: () => void }) {
  const { tx } = useLang();
  const [games, setGames] = useState<Game[]>([]);
  const [form, setForm] = useState({
    channel: "D" as Channel,
    gameId: "",
    packageId: "",
    quantity: 1,
    unitPrice: "",
    playerId: "",
    serverId: "",
    customerName: "",
    customerContact: "",
    orderRoom: "",
    note: "",
    done: true,
    bankChecked: false,
    bonusCredit: false,
  });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminGetCatalog()
      .then((list) => {
        setGames(list);
        const first = list.find((g) => g.active) ?? list[0];
        if (first) setForm((f) => ({ ...f, gameId: first.id, packageId: first.packages[0]?.id ?? "" }));
      })
      .catch(() => setGames([]));
  }, []);

  const game = games.find((g) => g.id === form.gameId);
  const pack = game?.packages.find((p) => p.id === form.packageId);
  const unit = form.unitPrice ? Number(form.unitPrice) : (pack?.price ?? 0);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    if (form.done && !form.bankChecked) {
      setMessage(tx("ติ๊กว่าเช็กเงินเข้าแล้วก่อน หรือเลือกสถานะ \"รอชำระ\"", "Confirm the money arrived, or save as pending"));
      return;
    }
    setBusy(true);
    try {
      const result = await adminCreateOrder({
        data: { ...form, unitPrice: form.unitPrice ? Number(form.unitPrice) : null },
      });
      if (result.ok) {
        setMessage(tx(`บันทึกแล้ว: ${result.id}`, `Saved: ${result.id}`));
        onCreated();
      } else {
        setMessage(tx("บันทึกไม่สำเร็จ ตรวจเกม/แพ็กเกจ", "Could not save. Check game/package."));
      }
    } catch {
      setMessage(tx("บันทึกไม่สำเร็จ", "Could not save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card manual-order" onSubmit={onSubmit}>
      <h2>{tx("บันทึกออเดอร์จากช่องทางอื่น", "Record an order from another channel")}</h2>
      <div className="editor-grid">
        <label className="field">
          {tx("ช่องทาง", "Channel")}
          <select value={form.channel} onChange={(e) => set({ channel: e.target.value as Channel })}>
            {CHANNELS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {tx(c.th, c.en)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {tx("เกม", "Game")}
          <select
            value={form.gameId}
            onChange={(e) => {
              const next = games.find((g) => g.id === e.target.value);
              set({ gameId: e.target.value, packageId: next?.packages[0]?.id ?? "" });
            }}
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.active ? "" : tx(" (ซ่อน)", " (hidden)")}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {tx("แพ็กเกจ", "Package")}
          <select value={form.packageId} onChange={(e) => set({ packageId: e.target.value })}>
            {game?.packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} · ฿{p.price}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {tx("จำนวนแพ็ก", "Quantity")}
          <input type="number" min={1} value={form.quantity} onChange={(e) => set({ quantity: Number(e.target.value) || 1 })} />
        </label>
        <label className="field">
          {tx("ราคาขาย/แพ็ก (เว้นว่าง = ราคาปกติ)", "Price per pack (blank = normal)")}
          <input type="number" min={1} placeholder={String(pack?.price ?? "")} value={form.unitPrice} onChange={(e) => set({ unitPrice: e.target.value })} />
        </label>
        <label className="field">
          {tx("ไอดีผู้เล่น", "Player ID")}
          <input value={form.playerId} onChange={(e) => set({ playerId: e.target.value })} />
        </label>
        {game?.fields.some((f) => f.secret) ? (
          <p className="hint">
            🔒{" "}
            {tx(
              "เกมนี้ต้องใช้รหัสผ่าน: อย่าพิมพ์รหัสผ่านลงช่องในฟอร์มนี้ (จะถูกเก็บแบบไม่เข้ารหัส) ให้ลูกค้าสั่งผ่านเว็บ หรือคุยรหัสในแชทแล้วเติมเอง",
              "This game needs a password: never type it in this form (it would be stored unencrypted). Have the customer order on the website.",
            )}
          </p>
        ) : null}
        <label className="field">
          {tx("ชื่อลูกค้า", "Customer name")}
          <input value={form.customerName} onChange={(e) => set({ customerName: e.target.value })} />
        </label>
        <label className="field">
          {tx("Discord ID / LINE ID", "Discord / LINE ID")}
          <input value={form.customerContact} onChange={(e) => set({ customerContact: e.target.value })} />
        </label>
        <label className="field">
          {tx("ลิงก์ห้องออเดอร์", "Order room link")}
          <input placeholder="https://discord.com/channels/..." value={form.orderRoom} onChange={(e) => set({ orderRoom: e.target.value })} />
        </label>
        <label className="field">
          {tx("หมายเหตุ", "Note")}
          <input value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
      </div>
      <div className="manual-flags">
        <label className="check">
          <input type="radio" name="manual-status" checked={form.done} onChange={() => set({ done: true })} />
          {tx("ลูกค้าได้รับแล้ว", "Delivered")}
        </label>
        <label className="check">
          <input type="radio" name="manual-status" checked={!form.done} onChange={() => set({ done: false, bankChecked: false })} />
          {tx("รอชำระ", "Awaiting payment")}
        </label>
        {form.done ? (
          <label className="check bank-check">
            <input type="checkbox" checked={form.bankChecked} onChange={(e) => set({ bankChecked: e.target.checked })} />
            {tx("เช็กแล้ว เงินเข้าบัญชีจริง", "Money is in the bank")}
          </label>
        ) : null}
        <label className="check">
          <input type="checkbox" checked={form.bonusCredit} onChange={(e) => set({ bonusCredit: e.target.checked })} />
          +1 {tx("เครดิต", "credit")}
        </label>
      </div>
      <div className="admin-save">
        <strong>
          {tx("ยอดรวม", "Total")} ฿{(unit * form.quantity).toLocaleString("en-US", { maximumFractionDigits: 2 })}
        </strong>
        <button className="btn btn-primary" type="submit" disabled={busy || !pack}>
          {busy ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึกออเดอร์", "Save order")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
      <p className="hint">
        {tx(
          "เลขออเดอร์ออกให้อัตโนมัติ เช่น ORD-D-2612-00001 (ตัวอักษร = ช่องทาง, 2612 = ปี-เดือน, เลขท้าย = ลำดับในเดือน)",
          "The order number is automatic, e.g. ORD-D-2612-00001",
        )}
      </p>
    </form>
  );
}
