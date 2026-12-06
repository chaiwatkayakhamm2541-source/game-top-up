import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { SHOP } from "@/lib/shop/config";

export function LegalFooter() {
  const { tx, lang } = useLang();
  return (
    <footer className="footer">
      <span>© {new Date().getFullYear()} {lang === "en" ? SHOP.name : SHOP.nameTh}</span>
      <Link to="/privacy">{tx("นโยบายความเป็นส่วนตัว", "Privacy policy")}</Link>
      <Link to="/terms">{tx("เงื่อนไขการใช้บริการ", "Terms")}</Link>
      {SHOP.contactUrl ? (
        <a href={SHOP.contactUrl} target="_blank" rel="noopener noreferrer">
          {tx("ติดต่อร้าน", "Contact")}
        </a>
      ) : null}
    </footer>
  );
}
