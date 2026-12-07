import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { adminGetSettings, adminSaveSettings } from "@/lib/shop/store";
import { SlipOkCard } from "./slipok-card";
import { SupplierRateCard } from "./supplier-rate-card";
import type { BadgeSettings } from "@/lib/shop/pack-sales";
import type { CostSettings, PaymentSettings, ShopSettings } from "@/lib/shop/types";

type Form = ShopSettings & PaymentSettings & CostSettings & BadgeSettings;
type TextKey = Exclude<keyof Form, "showSold" | "autoBadges">;

export function SettingsTab() {
  const { tx } = useLang();
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminGetSettings()
      .then(setForm)
      .catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [tx]);

  if (!form) return <p className="muted">{message || tx("กำลังโหลด…", "Loading…")}</p>;

  const field = (key: TextKey, label: string, hint?: string, long?: boolean, numeric?: boolean) => (
    <label className="field">
      {label}
      {long ? (
        <textarea rows={3} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      ) : (
        <input
          type={numeric ? "number" : "text"}
          step={numeric ? (key === "badgeMinSold" || key === "soldShowMin" ? "1" : "0.0001") : undefined}
          value={form[key]}
          onChange={(e) => setForm({ ...form, [key]: numeric ? Number(e.target.value) : e.target.value })}
        />
      )}
      {hint ? <small className="muted">{hint}</small> : null}
    </label>
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await adminSaveSettings({ data: form });
      if (result.ok) {
        setMessage(tx("บันทึกแล้ว", "Saved"));
        await router.invalidate();
      } else if (result.error === "promptpay") {
        setMessage(tx("PromptPay ต้องเป็นเบอร์ 10 หลัก หรือเลข 13 หลัก", "PromptPay must be a 10-digit phone or 13-digit ID"));
      } else {
        setMessage(tx("ลิงก์ติดต่อต้องขึ้นต้นด้วย https://", "Contact link must start with https://"));
      }
    } catch {
      setMessage(tx("บันทึกไม่สำเร็จ", "Could not save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-form" onSubmit={onSubmit}>
      <fieldset className="card">
        <legend>{tx("ข้อมูลร้าน", "Shop details")}</legend>
        {field("nameTh", tx("ชื่อร้าน (ไทย)", "Shop name (Thai)"))}
        {field("nameEn", tx("ชื่อร้าน (อังกฤษ)", "Shop name (English)"))}
        {field("taglineTh", tx("คำโปรยหน้าแรก (ไทย) ใส่ *คำ* เพื่อทำเป็นสีแดง", "Tagline (Thai), wrap *words* to make them red"))}
        {field("taglineEn", tx("คำโปรยหน้าแรก (อังกฤษ)", "Tagline (English)"))}
        {field("contactUrl", tx("ลิงก์ติดต่อร้าน (LINE / Facebook)", "Contact link"), "https://...")}
        {field("noticeTh", tx("ประกาศบนสุดของเว็บ", "Banner notice"), tx("เว้นว่างถ้าไม่ต้องการ", "Leave empty for none"), true)}
      </fieldset>
      <fieldset className="card">
        <legend>{tx("บัญชีรับเงิน PromptPay", "PromptPay account")}</legend>
        {field(
          "promptPayId",
          tx("เบอร์ PromptPay หรือเลขบัตร", "PromptPay phone or ID"),
          tx("ต้องเป็นบัญชีของร้านนี้ ไม่ใช่ของเว็บเดิม", "Must be this shop's own account"),
        )}
        {field("promptPayName", tx("ชื่อบัญชี (แสดงใต้ QR)", "Account name (shown under the QR)"))}
        <SlipOkCard />
      </fieldset>
      <fieldset className="card">
        <legend>{tx("ยอดขายใต้แพ็ก + ป้ายขายดี/แนะนำ", "Sold counts + automatic badges")}</legend>
        <p className="muted">
          {tx(
            "นับจากออเดอร์ที่ \"เติมสำเร็จ\" ทุกช่องทาง (รวมตะกร้า) ในแต่ละเกม แพ็กที่ขายมากสุดได้ป้าย \"ขายดี\" อันดับ 2 ได้ \"แนะนำ\" อัตโนมัติ ถ้ายังขายไม่ถึงขั้นต่ำ จะใช้ป้ายที่ตั้งเองใน เกมและราคา",
            "Counts completed orders from every channel (carts included). In each game the top seller gets \"Best seller\" and the runner-up \"Recommended\". Below the minimum, the tags you set in Games & prices are shown.",
          )}
        </p>
        <label className="check">
          <input type="checkbox" checked={form.showSold} onChange={(e) => setForm({ ...form, showSold: e.target.checked })} />
          {tx("แสดง \"ขายแล้ว N แพ็ก\" ใต้แพ็ก", "Show \"N sold\" under each pack")}
        </label>
        {field(
          "soldShowMin",
          tx("เริ่มแสดงยอดขายเมื่อขายได้อย่างน้อย (แพ็ก)", "Show the count from (packs sold)"),
          tx("เช่น 5 = แพ็กที่ขายไม่ถึง 5 จะยังไม่แสดงตัวเลข", "e.g. 5 = packs under 5 sold show no number"),
          false,
          true,
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={form.autoBadges}
            onChange={(e) => setForm({ ...form, autoBadges: e.target.checked })}
          />
          {tx("ให้ป้าย \"ขายดี\" / \"แนะนำ\" อัตโนมัติจากยอดขาย", "Automatic \"Best seller\" / \"Recommended\" badges")}
        </label>
        {field(
          "badgeMinSold",
          tx("ขั้นต่ำที่แพ็กต้องขายได้ก่อนได้ป้าย (แพ็ก)", "Packs sold before a badge (minimum)"),
          undefined,
          false,
          true,
        )}
      </fieldset>
      <fieldset className="card">
        <legend>{tx("ต้นทุน (เห็นเฉพาะแอดมิน)", "Costs (admins only)")}</legend>
        {field(
          "usdRate",
          tx("เรทต้นทุน (บาท / 1 USD)", "Cost rate (THB per USD)"),
          tx("เรทที่จ่ายจริงตอนซื้อโทเคน ใช้คำนวณต้นทุนจากมูลค่า USD ของแต่ละแพ็ก", "What you actually pay per USD"),
          false,
          true,
        )}
        {field(
          "feePerPack",
          tx("ค่าธรรมเนียม/ต้นทุนแฝงต่อแพ็ก (บาท)", "Fee per pack (THB)"),
          undefined,
          false,
          true,
        )}
        <SupplierRateCard onRateChanged={(rate) => setForm((prev) => (prev ? { ...prev, usdRate: rate } : prev))} />
      </fieldset>
      <div className="admin-save">
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึก", "Save")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
    </form>
  );
}
