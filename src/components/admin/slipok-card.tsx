import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminSlipOkStatus, adminTestEmail, adminTestPlernPay } from "@/lib/shop/store";
import type { SlipOkStatus } from "@/lib/shop/slipok.server";

/** In Shop settings → PromptPay: shows whether SlipOK slip checking is on. */
export function SlipOkCard() {
  const { tx } = useLang();
  const [status, setStatus] = useState<SlipOkStatus | null | undefined>(undefined);
  const [plernPay, setPlernPay] = useState<boolean | null>(null);
  const [plernTest, setPlernTest] = useState("");
  const [testing, setTesting] = useState(false);

  async function testPlern() {
    setTesting(true);
    setPlernTest("");
    const r = await adminTestPlernPay().catch(() => null);
    setTesting(false);
    if (!r) return setPlernTest(tx("ทดสอบไม่สำเร็จ (เชื่อมต่อเว็บไม่ได้)", "Test failed"));
    if (r.ok) return setPlernTest(tx("✓ PlernPay ใช้งานได้ สร้าง QR ทดสอบได้แล้ว (ยกเลิกให้อัตโนมัติ)", "✓ PlernPay works"));
    setPlernTest(
      tx(
        `✗ PlernPay ตอบกลับว่า: ${r.code ?? ""} ${r.error} ${plernHint(r.code)}`,
        `✗ PlernPay said: ${r.code ?? ""} ${r.error}`,
      ),
    );
  }
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true);
    adminSlipOkStatus()
      .then((r) => {
        setStatus(r.slipOk);
        setPlernPay(r.plernPay);
      })
      .catch(() => setStatus(null))
      .finally(() => setBusy(false));
  }, []);
  useEffect(load, [load]);

  let line: { text: string; tone: "ok" | "bad" | "warn" };
  if (status === undefined) line = { text: tx("กำลังเช็ก…", "Checking…"), tone: "warn" };
  else if (status === null) line = { text: tx("เช็กไม่สำเร็จ", "Could not check"), tone: "bad" };
  else if (!status.configured)
    line = {
      text: tx(
        `ยังไม่ได้เปิด: ${slipOkProblemText(status.problem)} ใน Vercel → Settings → Environment Variables (ติ๊ก Production) แล้ว Redeploy (ระหว่างนี้ระบบอ่านยอดจากรูป และคุณเช็กแอปธนาคารเอง)`,
        "Off: add SLIPOK_BRANCH_ID and SLIPOK_API_KEY in Vercel → Settings → Environment Variables, then Redeploy.",
      ),
      tone: "warn",
    };
  else if (status.ok)
    line = {
      text: tx(
        `เชื่อม SlipOK แล้ว ใช้งานได้${status.quota != null ? ` · โควตาเหลือ ${status.quota} สลิป` : ""}${status.overQuota ? ` · เกินโควตา ${status.overQuota}` : ""}`,
        `SlipOK connected${status.quota != null ? ` · ${status.quota} checks left` : ""}`,
      ),
      tone: "ok",
    };
  else
    line = {
      text: tx(
        `ใส่คีย์แล้วแต่ SlipOK ตอบว่าใช้ไม่ได้ (${status.code ?? ""} ${status.message}) เช็กว่า Branch ID และ API key ถูกต้อง`,
        `SlipOK refused (${status.code ?? ""} ${status.message}). Check the Branch ID and API key.`,
      ),
      tone: "bad",
    };

  return (
    <>
      <EmailTestCard />
      <div
        className={`slip-check slip-check-${plernPay ? "ok" : "warn"} slipok-card`}
        style={{ maxWidth: "none" }}
      >
        <b>
          {tx(
            "ตรวจเงินเข้าอัตโนมัติ ไม่ต้องแนบสลิป (PlernPay)",
            "Automatic payment check, no slip (PlernPay)",
          )}
        </b>
        <small>
          {plernPay === null
            ? tx("กำลังเช็ก…", "Checking…")
            : plernPay
              ? tx(
                  "ใส่คีย์แล้ว: ลูกค้าสแกน QR ยอดเศษสตางค์ แล้วระบบรอเงินเข้า 5 นาที ถ้าไม่เข้าค่อยให้แนบสลิปให้แอดมินตรวจ",
                  "Keys set: customers pay a QR with extra satang; the site waits 5 minutes, then asks for a slip.",
                )
              : tx(
                  "ยังไม่ได้เปิด: ใส่ PLERNPAY_CLIENT_ID และ PLERNPAY_CLIENT_SECRET ใน Vercel แล้ว Redeploy (ระหว่างนี้ลูกค้าแนบสลิปแบบเดิม)",
                  "Off: add PLERNPAY_CLIENT_ID and PLERNPAY_CLIENT_SECRET in Vercel, then Redeploy.",
                )}
        </small>
        {plernPay ? (
          <div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void testPlern()} disabled={testing}>
              {testing ? tx("กำลังทดสอบ…", "Testing…") : tx("ทดสอบการเชื่อมต่อ PlernPay", "Test PlernPay")}
            </button>
          </div>
        ) : null}
        {plernTest ? <small role="status">{plernTest}</small> : null}
      </div>
      <div
        className={`slip-check slip-check-${line.tone} slipok-card`}
        style={{ maxWidth: "none" }}
      >
        <b>{tx("ตรวจสลิปอัตโนมัติ (SlipOK)", "Automatic slip check (SlipOK)")}</b>
        <small>{line.text}</small>
        <small>
          {tx(
            "SlipOK เช็กกับธนาคารว่า ยอดตรง โอนเข้าบัญชีร้าน และสลิปไม่เคยใช้ ตั้งบัญชีหลักร้านในหน้า SlipOK ให้ตรงกับ PromptPay ด้านบนด้วย",
            "SlipOK checks the amount, the receiver and reuse with the bank. Set the shop's main account in SlipOK to match the PromptPay above.",
          )}
        </small>
        <div>
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={busy}>
            {tx("เช็กอีกครั้ง", "Check again")}
          </button>
        </div>
      </div>
    </>
  );
}

/** What the owner should do for PlernPay's error codes (docs: plernpay.com/docs). */
function plernHint(code: number | null) {
  switch (code) {
    case 1000:
    case 1001:
      return "→ Client ID / Secret ผิด ก๊อปจาก PlernPay มาใส่ใน Vercel ใหม่ แล้ว Redeploy";
    case 1002:
    case 1003:
      return "→ Application หรือบัญชี PlernPay ยังไม่เปิดใช้งาน";
    case 1011:
      return "→ ยังไม่ได้ตั้งเบอร์ PromptPay ในหน้า PlernPay";
    case 1012:
      return "→ เครดิต PlernPay ไม่พอ เติมเครดิตก่อน";
    case 1022:
      return "→ ยังไม่ได้เชื่อมบอทแจ้งเงินเข้าในหน้า PlernPay";
    case 1030:
      return "→ เรียกบ่อยเกินไป รอสักครู่แล้วลองใหม่";
    case 1050:
      return "→ PlernPay ปิดปรับปรุง รอสักครู่";
    default:
      return "";
  }
}

/** "ส่งเมลทดสอบ": a sample receipt to the signed-in admin, to check the Gmail sender. */
function EmailTestCard() {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function send() {
    setBusy(true);
    setResult("");
    const r = await adminTestEmail().catch(() => null);
    setBusy(false);
    if (!r) return setResult(tx("✗ ส่งไม่สำเร็จ ลองอีกครั้ง", "✗ Couldn't send. Try again."));
    if (r.ok) return setResult(tx(`✓ ส่งใบเสร็จตัวอย่างไปที่ ${r.to} แล้ว (ดูในสแปมด้วย)`, `✓ Sample receipt sent to ${r.to}`));
    if (r.error === "off")
      return setResult(
        tx(
          "✗ ยังไม่ได้ตั้งเมลผู้ส่ง: ใส่ SMTP_USER และ SMTP_PASS ใน Vercel แล้ว Redeploy",
          "✗ No sender yet: add SMTP_USER and SMTP_PASS in Vercel, then Redeploy.",
        ),
      );
    setResult(
      tx(
        `✗ Gmail ไม่ยอมส่ง: ${r.error} (เช็กว่า SMTP_PASS เป็นรหัสผ่านแอป 16 ตัว ไม่ใช่รหัส Gmail ปกติ)`,
        `✗ Gmail refused: ${r.error}`,
      ),
    );
  }
  return (
    <div className="slip-check slip-check-ok slipok-card" style={{ maxWidth: "none" }}>
      <b>{tx("อีเมลใบเสร็จ / ลืมรหัสผ่าน", "Receipt / password emails")}</b>
      <small>
        {tx(
          "กดเพื่อส่งใบเสร็จตัวอย่างไปที่อีเมลแอดมินที่ล็อกอินอยู่",
          "Sends a sample receipt to the admin email you're signed in with.",
        )}
      </small>
      <div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void send()} disabled={busy}>
          {busy ? tx("กำลังส่ง…", "Sending…") : tx("ส่งเมลทดสอบ", "Send test email")}
        </button>
      </div>
      {result ? <small role="status">{result}</small> : null}
    </div>
  );
}

/** Which SlipOK env var is missing or wrong, in Thai, for the status line. */
function slipOkProblemText(problems: string[]) {
  const parts: string[] = [];
  if (problems.includes("branch-missing")) parts.push("ไม่พบ SLIPOK_BRANCH_ID");
  if (problems.includes("branch-format"))
    parts.push("SLIPOK_BRANCH_ID รูปแบบไม่ถูก (ใส่แค่เลข Branch ID เช่น 12345 ไม่ต้องมีชื่อหรือลิงก์)");
  if (problems.includes("key-missing")) parts.push("ไม่พบ SLIPOK_API_KEY");
  return parts.length ? parts.join(", ") + " แก้" : "ใส่ SLIPOK_BRANCH_ID และ SLIPOK_API_KEY";
}
