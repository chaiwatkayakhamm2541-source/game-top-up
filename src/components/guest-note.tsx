import { LoginLink } from "@/components/login-link";
import { useLang } from "@/lib/i18n";

/** Guest checkout (plan item 3, 2026-12-21): a quiet line under the pay step for guests. */
export function GuestNote({ next }: { next?: string }) {
  const { tx } = useLang();
  return (
    <p className="guest-note">
      {tx(
        "สั่งแบบไม่ต้องสมัครได้เลย ดูออเดอร์ได้จากเครื่องนี้ที่เมนู ติดตาม ",
        "No sign-up needed. Follow your order on this device under Track. ",
      )}
      <LoginLink next={next} className="guest-note-link">
        {tx("เข้าสู่ระบบเพื่อเก็บประวัติและใช้ R coin", "Sign in to keep your history and use R coin")}
      </LoginLink>
    </p>
  );
}
