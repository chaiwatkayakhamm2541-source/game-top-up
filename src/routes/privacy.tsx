import { createFileRoute } from "@tanstack/react-router";
import { ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

export const Route = createFileRoute("/privacy")({ component: PrivacyPage });

// DRAFT — have this reviewed before launch (Thai PDPA applies to customer data).
function PrivacyPage() {
  const { tx } = useLang();
  const { settings } = useShop();
  usePageTitle(`นโยบายความเป็นส่วนตัว · ${settings.nameTh}`, `Privacy policy · ${settings.nameEn}`);
  return (
    <ShopShell>
      <article className="card legal">
        <h1>{tx("นโยบายความเป็นส่วนตัว", "Privacy policy")}</h1>
        <h2>{tx("ข้อมูลที่เราเก็บ", "What we collect")}</h2>
        <ul>
          <li>{tx("ชื่อและอีเมลจากการเข้าสู่ระบบ", "Your name and email from sign-in")}</li>
          <li>{tx("ไอดีผู้เล่นและเซิร์ฟเวอร์ที่คุณกรอกเพื่อเติมเกม", "The player ID and server you enter for a top-up")}</li>
          <li>{tx("รูปสลิปโอนเงินและยอดที่อ่านได้ เพื่อตรวจการชำระเงิน", "Payment slip images and the amount read from them, to check payment")}</li>
        </ul>
        <h2>{tx("เราใช้ข้อมูลทำอะไร", "How we use it")}</h2>
        <p>
          {tx(
            "ใช้เพื่อดำเนินออเดอร์ ตรวจการชำระเงิน และติดต่อเมื่อมีปัญหาเท่านั้น ไม่ขายหรือส่งต่อให้บุคคลอื่น",
            "Only to fulfil orders, check payments and contact you about problems. We never sell or share it.",
          )}
        </p>
        <h2>{tx("การลบข้อมูล", "Deleting your data")}</h2>
        <p>
          {tx("ติดต่อร้านเพื่อขอดูหรือลบข้อมูลของคุณได้", "Contact the shop to see or delete your data.")}
        </p>
      </article>
    </ShopShell>
  );
}
