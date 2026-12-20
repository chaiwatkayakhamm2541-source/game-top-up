import { LoginLink } from "@/components/login-link";
import { endGuestSession } from "@/lib/auth/client";
import { GUEST_TTL_HOURS } from "@/lib/auth/guest";
import { useLang } from "@/lib/i18n";

/**
 * Guest checkout (plan item 3, 2026-12-21): the quiet line for guests under the pay
 * step and on /orders. Guest orders stay on this device GUEST_TTL_HOURS after the latest order, not
 * moved into an account later, so the customer is told to sign in first if they want
 * the history, and can clear the device (shared phones / internet cafés).
 */
export function GuestNote({ next, clear = false }: { next?: string; clear?: boolean }) {
  const { tx } = useLang();
  return (
    <div className="guest-note">
      <p>
        {tx(
          `สั่งแบบไม่สมัครได้เลย ดูออเดอร์ได้ในเครื่องนี้ ${GUEST_TTL_HOURS} ชม. หลังสั่งล่าสุด จดเลขออเดอร์ไว้ด้วย `,
          `No sign-up needed. You can follow the order on this device for ${GUEST_TTL_HOURS} hours after your latest order; note the order number. `,
        )}
        <LoginLink next={next} className="guest-note-link">
          {tx("อยากเก็บประวัติและใช้ R coin? เข้าสู่ระบบก่อนสั่ง", "Want history and R coin? Sign in before ordering")}
        </LoginLink>
      </p>
      {clear ? (
        <button type="button" className="guest-note-clear" onClick={() => void endGuestSession()}>
          {tx("ล้างข้อมูลผู้ซื้อในเครื่องนี้", "Clear guest data on this device")}
        </button>
      ) : null}
    </div>
  );
}
