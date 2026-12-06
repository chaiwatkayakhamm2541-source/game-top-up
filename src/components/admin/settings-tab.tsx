import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { adminGetSettings, adminSaveSettings } from "@/lib/shop/store";
import type { PaymentSettings, ShopSettings } from "@/lib/shop/types";

type Form = ShopSettings & PaymentSettings;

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

  const field = (key: keyof Form, label: string, hint?: string, long?: boolean) => (
    <label className="field">
      {label}
      {long ? (
        <textarea rows={3} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      ) : (
        <input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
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
        {field("taglineTh", tx("คำโปรยหน้าแรก (ไทย)", "Tagline (Thai)"))}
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
