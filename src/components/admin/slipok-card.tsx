import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminSlipOkStatus } from "@/lib/shop/store";
import type { SlipOkStatus } from "@/lib/shop/slipok.server";

/** In Shop settings → PromptPay: shows whether SlipOK slip checking is on. */
export function SlipOkCard() {
  const { tx } = useLang();
  const [status, setStatus] = useState<SlipOkStatus | null | undefined>(undefined);
  const [plernPay, setPlernPay] = useState<boolean | null>(null);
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
        "ยังไม่ได้เปิด: ใส่ SLIPOK_BRANCH_ID และ SLIPOK_API_KEY ใน Vercel → Settings → Environment Variables แล้ว Redeploy (ระหว่างนี้ระบบอ่านยอดจากรูป และคุณเช็กแอปธนาคารเอง)",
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
                  "เปิดอยู่: ลูกค้าสแกน QR ยอดเศษสตางค์ แล้วระบบรอเงินเข้า 15 นาที ไม่ต้องแนบสลิป",
                  "On: customers pay a QR with extra satang and the site waits up to 15 minutes. No slip.",
                )
              : tx(
                  "ยังไม่ได้เปิด: ใส่ PLERNPAY_CLIENT_ID และ PLERNPAY_CLIENT_SECRET ใน Vercel แล้ว Redeploy (ระหว่างนี้ลูกค้าแนบสลิปแบบเดิม)",
                  "Off: add PLERNPAY_CLIENT_ID and PLERNPAY_CLIENT_SECRET in Vercel, then Redeploy.",
                )}
        </small>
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
