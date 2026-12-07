import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { blurFade } from "@/components/magic/blur-fade";
import { Marquee } from "@/components/magic/marquee";
import { ShineBorder } from "@/components/magic/shine-border";
import { GameBadge, Highlighted, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import type { Game } from "@/lib/shop/types";

export const Route = createFileRoute("/")({ component: HomePage });

function HomePage() {
  const { tx } = useLang();
  const { settings, games } = useShop();
  usePageTitle(settings.nameTh, settings.nameEn);
  const main = games.find((g) => g.packages.length) ?? null;

  return (
    <ShopShell wide>
      <section className="hero-x">
        <div className="hero-copy">
          {main ? (
            <p className="eyebrow mu-blur-fade" style={blurFade(0)}>
              {main.name}
            </p>
          ) : null}
          <h1 className="mu-blur-fade" style={blurFade(1)}>
            <Highlighted text={tx(settings.taglineTh, settings.taglineEn)} />
          </h1>
          <p className="hero-sub mu-blur-fade" style={blurFade(2)}>
            {tx(
              "เลือกแพ็ก โอนผ่าน QR ส่งลิงค์ Razer Gold แอดมินเติมให้ภายใน 15 นาที ไม่ต้องให้รหัสเกม",
              "Pick a pack, pay by QR and send a Razer Gold link. We top up within 15 minutes. No password needed.",
            )}
          </p>
          <div className="hero-actions mu-blur-fade" style={blurFade(3)}>
            <a href="#games" className="btn btn-primary mu-sheen">
              {tx("เลือกเกม", "Choose a game")} →
            </a>
            <Link to="/orders" className="btn btn-ghost-light">
              {tx("ติดตามคำสั่งซื้อ", "Track order")}
            </Link>
          </div>
          <dl className="hero-stats mu-blur-fade" style={blurFade(4)}>
            <div>
              <dt>8–10%</dt>
              <dd>{tx("ยิ่งเติมเยอะยิ่งถูก", "the more you top up, the cheaper")}</dd>
            </div>
            <div>
              <dt>{games.length}</dt>
              <dd>{tx("เกมในร้าน", "games")}</dd>
            </div>
          </dl>
        </div>
        <div className="hero-art">
          <img src="/mascot.webp" alt={settings.nameTh} width={715} height={720} />
        </div>
      </section>

      <PromoStrip />

      <div className="page-inner">
        <GameGrid games={games} />
        <HowTo />
      </div>
    </ShopShell>
  );
}

/** Red strip under the hero: the shop's selling points scroll by (Magic UI marquee). */
function PromoStrip() {
  const { tx } = useLang();
  const points = [
    tx("ราคาถูกกว่า 8 - 10%", "8–10% cheaper"),
    tx("ไม่ต้องให้รหัสเกมส์", "No game password needed"),
    tx("ใช้เพียง UID และ Razer link", "Just your UID and Razer link"),
    tx("แอดมินเติมให้ภายใน 15 นาที", "Topped up within 15 minutes"),
    tx("จ่ายง่ายผ่าน QR พร้อมเพย์", "Pay by PromptPay QR"),
  ];
  return (
    <div className="promo-strip">
      <Marquee>
        {points.map((point) => (
          <span key={point} className="promo-item">
            {point}
          </span>
        ))}
      </Marquee>
    </div>
  );
}

function GameGrid({ games }: { games: Game[] }) {
  const { tx } = useLang();
  return (
    <section id="games" aria-labelledby="games-title" className="section">
      <div className="section-head">
        <h2 id="games-title">{tx("เลือกเกม", "Choose a game")}</h2>
        <p className="muted">{tx("กดที่เกม แล้วเลือกแพ็กที่ต้องการ", "Tap a game, then pick a pack")}</p>
      </div>
      {!games.length ? <p className="card muted">{tx("ยังไม่มีเกมในร้าน", "No games yet.")}</p> : null}
      <ul className="cover-grid">
        {games.map((game, i) => (
          <li key={game.id} className="mu-blur-fade" style={blurFade(i, 0.05, 0.15)}>
            <GameCover game={game} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Portrait cover card: art fills the card, a black fade rises from the bottom, the name sits in bold white text. */
function GameCover({ game }: { game: Game }) {
  const { tx } = useLang();
  const from = minPrice(game);
  const body = (
    <>
      {game.image ? (
        <img className="cover-img" src={game.image} alt="" loading="lazy" />
      ) : (
        <span className="cover-img cover-blank">
          <GameBadge game={game} className="game-badge-lg" />
        </span>
      )}
      <span className="cover-fade" aria-hidden="true" />
      {from === null ? (
        <span className="cover-chip is-soon">{tx("เร็วๆ นี้", "Coming soon")}</span>
      ) : (
        <span className="cover-chip">
          {tx("เริ่ม", "from")} ฿{from.toLocaleString("en-US")}
        </span>
      )}
      <span className="cover-plate">
        <span className="cover-name">{game.name}</span>
      </span>
    </>
  );
  if (from === null) {
    return (
      <div className="cover-card is-soon" aria-disabled="true" aria-label={`${game.name} · ${tx("เร็วๆ นี้", "coming soon")}`}>
        {body}
      </div>
    );
  }
  return (
    <Link to="/game/$gameId" params={{ gameId: game.id }} className="cover-card is-live" aria-label={game.name}>
      {body}
      <ShineBorder width={2} duration={10} />
    </Link>
  );
}

function minPrice(game: Game): number | null {
  if (!game.packages.length) return null;
  return Math.min(...game.packages.map((p) => p.price));
}

function HowTo() {
  const { tx } = useLang();
  const { settings } = useShop();
  const navigate = useNavigate();
  const [orderNo, setOrderNo] = useState("");
  const steps = [
    [tx("เลือกเกมและแพ็ก", "Pick a game and pack"), tx("กดที่เกม แล้วเลือกขนาดแพ็กที่ต้องการ", "Tap a game, then choose a pack")],
    [tx("โอนเงิน + แนบสลิป", "Pay + attach slip"), tx("สแกน QR ที่ใส่ยอดตามแพ็กไว้แล้ว", "Scan the QR with the pack price built in")],
    [tx("ส่งลิงค์ Razer Gold", "Send a Razer Gold link"), tx("สร้างลิงค์ในเว็บเติมทางการตามวิธีเติม แล้ววางส่ง", "Make the link on the official site and paste it")],
    [tx("รับโทเคนใน 15 นาที", "Tokens within 15 min"), tx("แอดมินเติมให้ หน้าออเดอร์ขึ้น \"เติมสำเร็จ\"", "We top up and your order shows \"Completed\"")],
  ];

  function track(event: FormEvent) {
    event.preventDefault();
    const id = orderNo.trim().toUpperCase();
    if (id) void navigate({ to: "/order/$orderId", params: { orderId: id } });
  }

  return (
    <section id="how" aria-labelledby="how-title" className="section how-grid">
      <div>
        <div className="section-head">
          <h2 id="how-title">{tx("วิธีเติม", "How it works")}</h2>
        </div>
        <ol className="how-steps">
          {steps.map(([title, text], i) => (
            <li key={title}>
              <span className="how-num">{i + 1}</span>
              <span>
                <strong>{title}</strong>
                <span className="muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <aside className="side-stack">
        <form className="card track-card" onSubmit={track}>
          <h3>{tx("ติดตามคำสั่งซื้อ", "Track an order")}</h3>
          <div className="track-row">
            <input
              aria-label={tx("เลขคำสั่งซื้อ", "Order number")}
              placeholder={tx("เลขคำสั่งซื้อ เช่น ORD-W-2612-00001", "e.g. ORD-W-2612-00001")}
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              {tx("ค้นหา", "Find")}
            </button>
          </div>
          <Link to="/orders" className="muted small-link">
            {tx("ดูคำสั่งซื้อทั้งหมดของฉัน", "See all my orders")}
          </Link>
        </form>
        {settings.contactUrl ? (
          <a className="help-card" href={settings.contactUrl} target="_blank" rel="noopener noreferrer">
            <strong>{tx("ติดปัญหา? คุยกับแอดมิน", "Need help? Talk to us")}</strong>
            <span>{tx("ตอบไวในแชท", "We reply fast")} →</span>
          </a>
        ) : null}
      </aside>
    </section>
  );
}
