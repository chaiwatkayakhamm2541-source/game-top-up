import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { adminGetSettings, adminSaveSettings, adminTestDiscord } from "@/lib/shop/store";
import { SlipOkCard } from "./slipok-card";
import { SupplierRateCard } from "./supplier-rate-card";
import { AutoFulfilCard } from "./auto-fulfil-card";
import type { BadgeSettings } from "@/lib/shop/pack-sales";
import type { AlertSettings, CostSettings, PaymentSettings, ShopSettings } from "@/lib/shop/types";

type Form = ShopSettings & PaymentSettings & CostSettings & BadgeSettings & AlertSettings & { discordFromEnv: boolean };
type TextKey = Exclude<keyof Form, "showSold" | "autoBadges" | "discordFromEnv" | "hoursOn" | "maintenance">;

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
      } else if (result.error === "discord") {
        setMessage(
          tx(
            "ลิงก์ Discord ไม่ถูกต้อง ต้องเป็น https://discord.com/api/webhooks/...",
            "Discord link must look like https://discord.com/api/webhooks/...",
          ),
        );
      } else if (result.error === "messenger") {
        setMessage(
          tx(
            "ลิงก์ Messenger ไม่ถูกต้อง ใส่แบบ https://m.me/ชื่อเพจ หรือแค่ชื่อเพจ",
            "Messenger link must look like https://m.me/yourpage (or just the page username)",
          ),
        );
      } else if (result.error === "zaapi") {
        setMessage(
          tx(
            "Zaapi widget ID ไม่ถูกต้อง วางเลข ID หรือโค้ด <script> ทั้งก้อนจาก Zaapi",
            "Zaapi widget ID looks wrong: paste the ID or Zaapi's whole <script> snippet",
          ),
        );
      } else if (result.error === "hours") {
        setMessage(tx("เวลาเปิด-ปิดต้องเป็น ชั่วโมง:นาที เช่น 23:00 และห้ามเป็นเวลาเดียวกัน", "Hours must be HH:MM, e.g. 23:00, and open ≠ close"));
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
      <fieldset className={form.maintenance === "on" ? "card maint-admin-card is-on" : "card maint-admin-card"}>
        <legend>{tx("ปิดปรับปรุงร้าน", "Maintenance mode")}</legend>
        <p className="muted">
          {tx(
            "เปิดแล้วลูกค้าจะเห็นแค่หน้า \"กำลังปรับปรุง\" ทุกหน้า สั่งซื้อ/จ่ายเงิน/เติม R coin ไม่ได้ (ล็อกฝั่งเซิร์ฟเวอร์ด้วย) แอดมินยังเข้าสู่ระบบ ใช้เว็บ และเข้าหลังร้านได้ตามปกติ กดบันทึกแล้วมีผลทันที",
            "When on, customers only see the maintenance page and can't order, pay or top up (blocked on the server too). Admins can still sign in, use the shop and reach Admin. Takes effect when you save.",
          )}
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={form.maintenance === "on"}
            onChange={(e) => setForm({ ...form, maintenance: e.target.checked ? "on" : "off" })}
          />
          <b>{tx("เปิดโหมดปิดปรับปรุง (ลูกค้าใช้งานไม่ได้)", "Maintenance mode on (customers locked out)")}</b>
        </label>
        {field("maintenanceTh", tx("ข้อความบนหน้ากำลังปรับปรุง (ไทย)", "Maintenance message (Thai)"), undefined, true)}
        {field("maintenanceEn", tx("ข้อความบนหน้ากำลังปรับปรุง (อังกฤษ)", "Maintenance message (English)"), undefined, true)}
      </fieldset>
      <fieldset className="card">
        <legend>{tx("ข้อมูลร้าน", "Shop details")}</legend>
        {field("nameTh", tx("ชื่อร้าน (ไทย)", "Shop name (Thai)"))}
        {field("nameEn", tx("ชื่อร้าน (อังกฤษ)", "Shop name (English)"))}
        {field("taglineTh", tx("คำโปรยหน้าแรก (ไทย) ใส่ *คำ* เพื่อทำเป็นสีแดง", "Tagline (Thai), wrap *words* to make them red"))}
        {field("taglineEn", tx("คำโปรยหน้าแรก (อังกฤษ)", "Tagline (English)"))}
        {field("contactUrl", tx("ลิงก์ติดต่อร้าน (LINE / Facebook)", "Contact link"), "https://...")}
        {field("facebookUrl", tx("ลิงก์เพจ Facebook (ไอคอน f มุมบนขวา)", "Facebook page link (the f icon in the header)"), "https://www.facebook.com/...")}
        {field(
          "messengerUrl",
          tx(
            "ลิงก์แชท Messenger ของเพจ (ปุ่ม \"แชทกับแอดมิน\" ทุกปุ่มจะเปิด Messenger) เว้นว่าง = ใช้แชท Zaapi",
            "Page Messenger link (every \"Chat with us\" button opens Messenger). Empty = Zaapi chat",
          ),
          tx("เช่น https://m.me/ชื่อเพจ หรือพิมพ์แค่ชื่อเพจ", "e.g. https://m.me/yourpage, or just the page username"),
        )}
        {field(
          "zaapiWidgetId",
          tx(
            "แชทสด Zaapi: widget ID (ปุ่ม \"ติดต่อแอดมิน\" มุมขวาล่าง) วางโค้ด <script> ทั้งก้อนได้ เว้นว่าง = ปิดแชท",
            "Zaapi live chat widget ID (the \"Contact us\" button, bottom right). You can paste the whole <script>. Empty = chat off",
          ),
          tx("หาได้ที่ Zaapi → Settings → Integrations → Chat Widget → Install", "Find it in Zaapi → Settings → Integrations → Chat Widget → Install"),
        )}
        {field(
          "promoTh",
          tx("ข้อความแถบแดงหน้าแรก (ไทย)", "Red strip text (Thai)"),
          tx("ข้อความอยู่นิ่ง ไม่วิ่ง ใช้ • คั่นแต่ละข้อ", "Static text; separate points with •"),
        )}
        {field("promoEn", tx("ข้อความแถบแดงหน้าแรก (อังกฤษ)", "Red strip text (English)"))}
        {field("noticeTh", tx("ประกาศบนสุดของเว็บ", "Banner notice"), tx("เว้นว่างถ้าไม่ต้องการ", "Leave empty for none"), true)}
      </fieldset>
      <fieldset className="card">
        <legend>{tx("เวลาปิดร้าน (เวลาไทย)", "Closed hours (Thai time)")}</legend>
        <p className="muted">
          {tx(
            "ช่วงเวลาปิดร้าน ลูกค้ายังดูเว็บ เลือกแพ็ก และใส่ตะกร้าได้ แต่กดชำระเงิน / เติม R coin ไม่ได้ (ล็อกทั้งหน้าเว็บและเซิร์ฟเวอร์) ป้ายมุมขวาล่างแสดง \"ร้านปิด 23:00 - 02:00 น.\" ข้ามเที่ยงคืนได้",
            "While closed, customers can browse and fill the cart but cannot pay or top up R coin (locked in the page and on the server). The badge at the bottom right shows the closed hours. Ranges may cross midnight, e.g. 23:00 - 02:00.",
          )}
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={form.hoursOn === "on"}
            onChange={(e) => setForm({ ...form, hoursOn: e.target.checked ? "on" : "off" })}
          />
          {tx("ใช้เวลาเปิด-ปิด (ไม่ติ๊ก = เปิดตลอด 24 ชม. และไม่แสดงป้าย)", "Use shop hours (unticked = open 24 h, no badge)")}
        </label>
        <div className="hours-admin">
          <label className="field">
            {tx("ปิดร้านตั้งแต่", "Closed from")}
            <input type="time" value={form.closeTime} onChange={(e) => setForm({ ...form, closeTime: e.target.value })} />
          </label>
          <label className="field">
            {tx("ถึง (เปิดอีกครั้ง)", "Until (opens again)")}
            <input type="time" value={form.openTime} onChange={(e) => setForm({ ...form, openTime: e.target.value })} />
          </label>
        </div>
      </fieldset>
      <fieldset className="card">
        <legend>{tx("แจ้งเตือนแอดมินเมื่อมีออเดอร์", "Order alerts for admins")}</legend>
        <p className="muted">
          {tx(
            "ส่งข้อความเข้าห้อง Discord ทันทีเมื่อ เงินเข้า / ลูกค้าแนบสลิป / ลูกค้าส่งลิงก์ Razer จะได้เติมทันใน 15 นาที วิธีเอาลิงก์: ห้อง Discord → แก้ไขช่อง (รูปเฟือง) → การเชื่อมต่อ (Integrations) → Webhooks → สร้าง Webhook → คัดลอก URL",
            "Posts to a Discord channel as soon as money arrives, a slip is attached or a Razer link is sent. Get the link: channel settings → Integrations → Webhooks → New Webhook → Copy URL.",
          )}
        </p>
        {field(
          "discordWebhook",
          tx("ลิงก์ Webhook ของห้อง Discord", "Discord channel webhook URL"),
          form.discordFromEnv && !form.discordWebhook
            ? tx("ตอนนี้ใช้ DISCORD_WEBHOOK_URL จาก Vercel อยู่", "Using DISCORD_WEBHOOK_URL from Vercel")
            : tx("เว้นว่าง = ไม่แจ้งเตือน (กดบันทึกก่อน แล้วค่อยกดทดสอบ)", "Empty = no alerts (save first, then test)"),
        )}
        <DiscordTest />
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
      <AutoFulfilCard />
      <div className="admin-save">
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? tx("กำลังบันทึก…", "Saving…") : tx("บันทึก", "Save")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
    </form>
  );
}

/** "ส่งทดสอบ": a sample alert to the saved Discord channel. */
function DiscordTest() {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function send() {
    setBusy(true);
    setResult("");
    const r = await adminTestDiscord().catch(() => null);
    setBusy(false);
    if (!r) return setResult(tx("✗ ส่งไม่สำเร็จ ลองอีกครั้ง", "✗ Couldn't send. Try again."));
    if (r.ok) return setResult(tx("✓ ส่งแล้ว ดูในห้อง Discord", "✓ Sent. Check the Discord channel."));
    if (r.error === "off")
      return setResult(tx("✗ ยังไม่มีลิงก์ Webhook ใส่ลิงก์แล้วกดบันทึกก่อน", "✗ No webhook yet. Paste it and save first."));
    setResult(tx(`✗ Discord ไม่รับ: ${r.error} (ลิงก์อาจถูกลบ ลองสร้าง Webhook ใหม่)`, `✗ Discord refused: ${r.error}`));
  }
  return (
    <div>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => void send()} disabled={busy}>
        {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งแจ้งเตือนทดสอบ", "Send a test alert")}
      </button>
      {result ? (
        <small role="status" className="hint" style={{ display: "block" }}>
          {result}
        </small>
      ) : null}
    </div>
  );
}
