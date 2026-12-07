import { Link } from "@tanstack/react-router";
import { ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";

/** Shown for unknown links (and unknown games), inside the normal shop header and footer. */
export function NotFoundPage({ what }: { what?: "game" }) {
  const { tx } = useLang();
  usePageTitle(what === "game" ? "ไม่พบเกม" : "ไม่พบหน้านี้", what === "game" ? "Game not found" : "Page not found");
  return (
    <ShopShell>
      <section className="card not-found">
        <p className="not-found-code">404</p>
        <h1>{what === "game" ? tx("ไม่พบเกมนี้", "This game was not found") : tx("ไม่พบหน้านี้", "Page not found")}</h1>
        <p className="muted">
          {tx(
            "ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว เลือกไปต่อได้จากปุ่มด้านล่าง",
            "The link may be mistyped or the page has moved. Pick where to go next.",
          )}
        </p>
        <div className="not-found-actions">
          <Link to="/" hash="games" className="btn btn-primary btn-lg">
            {tx("ดูเกมทั้งหมด", "See all games")}
          </Link>
          <Link to="/orders" className="btn btn-lg">
            {tx("ออเดอร์ของฉัน", "My orders")}
          </Link>
        </div>
      </section>
    </ShopShell>
  );
}
