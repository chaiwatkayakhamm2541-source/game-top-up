import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

export function LegalFooter() {
  const { tx, lang } = useLang();
  const { settings } = useShop();
  return (
    <footer className="footer">
      <span>© {new Date().getFullYear()} {lang === "en" ? settings.nameEn : settings.nameTh}</span>
      <Link to="/privacy">{tx("นโยบายความเป็นส่วนตัว", "Privacy policy")}</Link>
      <Link to="/terms">{tx("เงื่อนไขการใช้บริการ", "Terms")}</Link>
      {settings.contactUrl ? (
        <a href={settings.contactUrl} target="_blank" rel="noopener noreferrer">
          {tx("ติดต่อร้าน", "Contact")}
        </a>
      ) : null}
    </footer>
  );
}
