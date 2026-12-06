import { createFileRoute, Link } from "@tanstack/react-router";
import { ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { GAMES } from "@/lib/shop/catalog";
import { SHOP } from "@/lib/shop/config";

export const Route = createFileRoute("/")({ component: HomePage });

function HomePage() {
  const { tx } = useLang();
  usePageTitle(SHOP.nameTh, SHOP.name);
  return (
    <ShopShell>
      <section className="hero">
        <h1>{tx(SHOP.taglineTh, SHOP.taglineEn)}</h1>
        <p>
          {tx(
            "เลือกเกม ใส่ไอดี จ่ายผ่าน PromptPay แล้วอัปโหลดสลิป ทีมงานเติมให้ทันที",
            "Pick a game, enter your ID, pay with PromptPay and upload the slip. We top up right away.",
          )}
        </p>
      </section>
      <section aria-labelledby="games-title">
        <h2 id="games-title" className="section-title">
          {tx("เลือกเกม", "Choose a game")}
        </h2>
        <ul className="game-grid">
          {GAMES.map((game) => {
            const from = Math.min(...game.packages.map((p) => p.price));
            return (
              <li key={game.id}>
                <Link to="/game/$gameId" params={{ gameId: game.id }} className="game-card">
                  <span className="game-badge" style={{ background: game.color }}>
                    {game.badge}
                  </span>
                  <span className="game-name">{game.name}</span>
                  <span className="game-from">
                    {tx("เริ่มต้น", "From")} ฿{from}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="steps">
        {[
          tx("1. เลือกแพ็กเกจ", "1. Pick a package"),
          tx("2. สแกนจ่าย PromptPay", "2. Pay with PromptPay"),
          tx("3. อัปโหลดสลิป รอรับของ", "3. Upload slip, get your top-up"),
        ].map((text) => (
          <div key={text} className="step">
            {text}
          </div>
        ))}
      </section>
    </ShopShell>
  );
}
