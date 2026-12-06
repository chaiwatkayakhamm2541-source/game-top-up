import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { adminAckRateChanges, adminCheckRateNow, adminGetRateStatus, adminSetRateAutoSync } from "@/lib/shop/store";
import type { RateStatus } from "@/lib/shop/supplier-rate.server";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" }) : "-";

/** Hook shared by the settings card and the admin-wide banner. */
export function useRateStatus() {
  const [status, setStatus] = useState<RateStatus | null>(null);
  const reload = useCallback(() => {
    adminGetRateStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);
  useEffect(reload, [reload]);
  return { status, reload };
}

/** Banner at the top of /admin while a supplier rate change is unread. */
export function RateChangeBanner() {
  const { tx } = useLang();
  const { status, reload } = useRateStatus();
  const latest = status?.open[0];
  if (!latest) return null;
  const from = latest.oldRate ?? 0;
  return (
    <div className="card rate-alert" role="status">
      <strong>
        {latest.applied
          ? tx(`เรท SuperSix เปลี่ยน: ${from} → ${latest.newRate} บาท (อัปเดตเรทต้นทุนให้แล้ว)`, `Supplier rate changed: ${from} → ${latest.newRate} (applied)`)
          : tx(`เรท SuperSix เปลี่ยนแรง: ${from} → ${latest.newRate} บาท ยังไม่ได้ใช้ รอคุณยืนยัน`, `Big supplier rate jump: ${from} → ${latest.newRate}, waiting for you`)}
      </strong>
      <span className="muted"> {when(latest.seenAt)}</span>
      <div className="rate-actions">
        {!latest.applied ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => adminAckRateChanges({ data: { applyId: latest.id } }).then(() => window.location.reload())}
          >
            {tx(`ใช้เรท ${latest.newRate}`, `Use ${latest.newRate}`)}
          </button>
        ) : null}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => adminAckRateChanges({ data: {} }).then(reload)}>
          {tx("รับทราบ", "Got it")}
        </button>
      </div>
    </div>
  );
}

/** In Shop settings → Costs: auto sync switch, check now, history. */
export function SupplierRateCard({ onRateChanged }: { onRateChanged: (rate: number) => void }) {
  const { tx } = useLang();
  const { status, reload } = useRateStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!status) return null;

  async function checkNow() {
    setBusy(true);
    setMessage("");
    try {
      const result = await adminCheckRateNow();
      if (!result.ok) setMessage(tx(`ดึงเรทไม่สำเร็จ: ${result.error}`, `Could not fetch: ${result.error}`));
      else if (result.decision === "apply") {
        setMessage(tx(`อัปเดตเรทเป็น ${result.rate} แล้ว`, `Rate updated to ${result.rate}`));
        onRateChanged(result.rate);
      } else if (result.decision === "hold")
        setMessage(tx(`เรทใหม่ ${result.rate} ต่างจากเดิมมาก รอคุณยืนยันด้านบน`, `New rate ${result.rate} is a big jump; confirm above`));
      else setMessage(tx(`เรท SuperSix ตอนนี้ ${result.rate} (ไม่เปลี่ยน)`, `Supplier rate is ${result.rate} (no change)`));
      reload();
    } catch {
      setMessage(tx("ดึงเรทไม่สำเร็จ", "Could not fetch"));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(on: boolean) {
    await adminSetRateAutoSync({ data: { on } });
    reload();
  }

  return (
    <div className="rate-sync">
      <label className="rate-toggle">
        <input type="checkbox" checked={status.autoSync} onChange={(e) => toggle(e.target.checked)} />
        {tx("ดึงเรทจาก SuperSix อัตโนมัติ (บาท/Gold = บาท/USD)", "Sync rate from SuperSix automatically")}
      </label>
      <small className="muted">
        {tx(
          `เช็กล่าสุด ${when(status.lastCheckedAt)} · เรท SuperSix ล่าสุด ${status.lastSeen ?? "-"} · ถ้าเรทขยับเกิน 15% จะรอคุณยืนยันก่อน · ถ้าพิมพ์เรทเอง ระบบจะไม่ทับจนกว่า SuperSix จะเปลี่ยนเรทอีกครั้ง`,
          `Last check ${when(status.lastCheckedAt)} · supplier rate ${status.lastSeen ?? "-"} · jumps over 15% wait for you · a rate you type stays until the supplier changes again`,
        )}
      </small>
      {status.lastError ? (
        <small className="rate-error">{tx(`ครั้งล่าสุดดึงไม่สำเร็จ: ${status.lastError}`, `Last check failed: ${status.lastError}`)}</small>
      ) : null}
      <div className="rate-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={checkNow} disabled={busy}>
          {busy ? tx("กำลังเช็ก…", "Checking…") : tx("เช็กเรทตอนนี้", "Check now")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
      {status.recent.length ? (
        <details>
          <summary>{tx("ประวัติเรท", "Rate history")}</summary>
          <ul className="rate-history">
            {status.recent.map((row) => (
              <li key={row.id}>
                {when(row.seenAt)}: {row.oldRate ?? "-"} → {row.newRate}{" "}
                <span className="muted">{row.applied ? tx("(ใช้แล้ว)", "(applied)") : tx("(ไม่ได้ใช้)", "(not applied)")}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
