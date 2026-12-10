import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { ContactAdmin } from "@/components/contact-admin";
import { DesktopViewLink } from "@/components/desktop-view";

export function LegalFooter() {
  const { tx, lang } = useLang();
  const { settings } = useShop();
  return (
    <footer className="footer">
      <span>© {new Date().getFullYear()} {lang === "en" ? settings.nameEn : settings.nameTh}</span>
      <Link to="/privacy">{tx("นโยบายความเป็นส่วนตัว", "Privacy policy")}</Link>
      <Link to="/terms">{tx("เงื่อนไขการใช้บริการ", "Terms")}</Link>
      <ContactAdmin className="footer-link" href={settings.contactUrl}>
        {tx("ติดต่อร้าน", "Contact")}
      </ContactAdmin>
      <DesktopViewLink />
    </footer>
  );
}
