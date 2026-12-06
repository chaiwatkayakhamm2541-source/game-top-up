import { createFileRoute } from "@tanstack/react-router";
import { ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

export const Route = createFileRoute("/terms")({ component: TermsPage });

// DRAFT — have this reviewed before launch, and make sure each game's
// publisher allows reselling its in-game currency.
function TermsPage() {
  const { tx } = useLang();
  const { settings } = useShop();
  usePageTitle(`เงื่อนไขการใช้บริการ · ${settings.nameTh}`, `Terms · ${settings.nameEn}`);
  return (
    <ShopShell>
      <article className="card legal">
        <h1>{tx("เงื่อนไขการใช้บริการ", "Terms of service")}</h1>
        <ul>
          <li>{tx("ลูกค้าต้องกรอกไอดีผู้เล่นให้ถูกต้อง ร้านเติมตามไอดีที่กรอก", "You must enter the correct player ID. We top up the ID you enter.")}</li>
          <li>{tx("ออเดอร์จะดำเนินการหลังร้านยืนยันว่าได้รับเงินแล้ว", "Orders are fulfilled after we confirm the payment arrived.")}</li>
          <li>{tx("สลิปปลอมหรือสลิปซ้ำ ออเดอร์จะถูกยกเลิก", "Fake or reused slips cancel the order.")}</li>
          <li>{tx("ร้านนี้ไม่ใช่ผู้พัฒนาเกม ชื่อเกมเป็นของเจ้าของแต่ละราย", "This shop is not the game developer. Game names belong to their owners.")}</li>
        </ul>
      </article>
    </ShopShell>
  );
}
