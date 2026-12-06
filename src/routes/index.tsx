import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { Highlighted, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { saving, savingRange, splitLabel, tierOf, type Tier } from "@/lib/shop/pack-display";
import type { Game, Package } from "@/lib/shop/types";

export const Route = createFileRoute("/")({ component: HomePage });

function fmt(n: number) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function HomePage() {
  const { tx } = useLang();
  const { settings, games } = useShop();
  usePageTitle(settings.nameTh, settings.nameEn);
  const main = games[0] ?? null;
  const packs = main?.packages ?? [];
  const range = savingRange(packs);
  const rangeText = range ? `${fmt(range.min)}–${fmt(range.max)}%` : null;

  return (
    <ShopShell wide>
      <section className="hero-x">
        <div className="hero-copy">
          {main ? <p className="eyebrow">{main.name}</p> : null}
          <h1>
            <Highlighted text={tx(settings.taglineTh, settings.taglineEn)} />
          </h1>
          <p className="hero-sub">
            {tx(
              "เลือกแพ็ก โอนผ่าน PromptPay ส่งสลิป ระบบตรวจยอดกับธนาคาร แอดมินเติมเข้าไอดีให้ ไม่ต้องให้รหัสเกม",
              "Pick a pack, pay with PromptPay and send the slip. We check it with the bank and top up your ID. No password needed.",
            )}
          </p>
          <div className="hero-actions">
            <a href="#packs" className="btn btn-primary">
              {tx("เลือกแพ็ก", "Choose a pack")} →
            </a>
            <Link to="/orders" className="btn btn-ghost-light">
              {tx("ติดตามคำสั่งซื้อ", "Track order")}
            </Link>
          </div>
          <dl className="hero-stats">
            {rangeText ? (
              <div>
                <dt>{rangeText}</dt>
                <dd>{tx("ถูกกว่าเว็บทางการ", "cheaper than official")}</dd>
              </div>
            ) : null}
            <div>
              <dt>{packs.length}</dt>
              <dd>{tx("แพ็กให้เลือก", "packs")}</dd>
            </div>
            <div>
              <dt>PromptPay</dt>
              <dd>{tx("ตรวจสลิปอัตโนมัติ", "auto slip check")}</dd>
            </div>
          </dl>
        </div>
        <div className="hero-art">
          <img src="/mascot.webp" alt={settings.nameTh} width={715} height={720} />
        </div>
      </section>

      <p className="promo-strip">
        {rangeText ? tx(`ราคาถูกกว่าเว็บทางการ ${rangeText}`, `${rangeText} cheaper than official`) + " · " : ""}
        {tx("ตรวจสลิปกับธนาคาร", "Slips checked with the bank")} · {tx("ไม่ต้องให้รหัสเกม", "No game password needed")}
      </p>

      <div className="page-inner">
        <GameList games={games} />
        {main ? <PackSection game={main} /> : null}
        {main && packs.some((p) => p.fullPrice) ? <PriceTable game={main} /> : null}
        <HowTo />
      </div>
    </ShopShell>
  );
}

function GameList({ games }: { games: Game[] }) {
  const { tx } = useLang();
  return (
    <section aria-labelledby="games-title" className="section">
      <div className="section-head">
        <h2 id="games-title">{tx("หมวดหมู่", "Games")}</h2>
        <p className="muted">{tx("เลือกเกม แล้วเลือกขนาดแพ็ก", "Pick a game, then a pack")}</p>
      </div>
      {!games.length ? <p className="card muted">{tx("ยังไม่มีเกมในร้าน", "No games yet.")}</p> : null}
      <ul className="game-grid">
        {games.map((game) => (
          <li key={game.id}>
            <Link to="/game/$gameId" params={{ gameId: game.id }} className="game-card">
              <span className="game-badge" style={{ background: game.color }}>
                {game.badge}
              </span>
              <span>
                <span className="game-name">{game.name}</span>
                <span className="game-from">
                  {tx("โทเคน", "Tokens")} · {game.packages.length} {tx("แพ็ก", "packs")}
                </span>
              </span>
            </Link>
          </li>
        ))}
        <li>
          <div className="game-card is-soon" aria-disabled="true">
            <span className="game-badge game-badge-soon">?</span>
            <span>
              <span className="game-name">{tx("เกมถัดไป", "More games")}</span>
              <span className="game-from">{tx("เร็ว ๆ นี้", "Coming soon")}</span>
            </span>
          </div>
        </li>
      </ul>
    </section>
  );
}

const TIER_TEXT: Record<Tier, { th: string; en: string }> = {
  starter: { th: "แพ็กเริ่มต้น", en: "Starter" },
  popular: { th: "แพ็กยอดนิยม", en: "Popular" },
  value: { th: "แพ็กคุ้มค่า", en: "Best value" },
};

function PackSection({ game }: { game: Game }) {
  const { tx } = useLang();
  const [tier, setTier] = useState<Tier | "all">("all");
  const tiers = useMemo(() => tierOf(game.packages), [game.packages]);
  const ranges = useMemo(() => {
    const out = {} as Record<Tier, string>;
    for (const t of ["starter", "popular", "value"] as Tier[]) {
      const list = game.packages.filter((p) => tiers.get(p.id) === t);
      if (list.length) out[t] = `${splitLabel(list[0].label).amount}–${splitLabel(list[list.length - 1].label).amount}`;
    }
    return out;
  }, [game.packages, tiers]);
  const shown = tier === "all" ? game.packages : game.packages.filter((p) => tiers.get(p.id) === tier);

  return (
    <section id="packs" aria-labelledby="packs-title" className="section">
      <div className="section-head">
        <h2 id="packs-title">{tx("แพ็กแนะนำ", "Packs")}</h2>
        <p className="muted">{game.name}</p>
      </div>
      <div className="tier-chips" role="group" aria-label={tx("กรองแพ็ก", "Filter packs")}>
        <button type="button" className={`tier-chip ${tier === "all" ? "is-selected" : ""}`} aria-pressed={tier === "all"} onClick={() => setTier("all")}>
          <strong>{tx("ทั้งหมด", "All")}</strong>
          <span>{game.packages.length} {tx("แพ็ก", "packs")}</span>
        </button>
        {(["starter", "popular", "value"] as Tier[]).map((t) =>
          ranges[t] ? (
            <button key={t} type="button" className={`tier-chip ${tier === t ? "is-selected" : ""}`} aria-pressed={tier === t} onClick={() => setTier(t)}>
              <strong>{tx(TIER_TEXT[t].th, TIER_TEXT[t].en)}</strong>
              <span>{ranges[t]}</span>
            </button>
          ) : null,
        )}
      </div>
      <ul className="pack-grid">
        {shown.map((pack) => (
          <li key={pack.id}>
            <PackCard game={game} pack={pack} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PackCard({ game, pack }: { game: Game; pack: Package }) {
  const { tx } = useLang();
  const { amount, unit } = splitLabel(pack.label);
  const save = saving(pack);
  return (
    <div className="pack-card">
      {pack.tag ? <span className="pack-tag">{pack.tag}</span> : null}
      <p className="pack-amount">
        {amount} <span>{unit}</span>
      </p>
      <p className="pack-price">
        {pack.price.toLocaleString("en-US")} <span>{tx("บาท", "THB")}</span>
      </p>
      <p className="pack-compare">
        {save && pack.fullPrice ? (
          <>
            {tx("เว็บทางการ", "Official")} <s>{pack.fullPrice.toLocaleString("en-US")}</s> · {tx("ถูกกว่า", "save")}{" "}
            {save.baht.toLocaleString("en-US")} ฿
          </>
        ) : (
          " "
        )}
      </p>
      <Link to="/game/$gameId" params={{ gameId: game.id }} search={{ pack: pack.id }} className="btn btn-primary btn-block">
        {tx("เลือกแพ็กนี้", "Choose")}
      </Link>
    </div>
  );
}

function PriceTable({ game }: { game: Game }) {
  const { tx } = useLang();
  return (
    <section aria-labelledby="prices-title" className="section">
      <div className="section-head">
        <h2 id="prices-title">{tx("ราคาทั้งหมด", "All prices")}</h2>
        <p className="muted">{tx("เทียบราคากับเว็บทางการ", "Compared with the official store")}</p>
      </div>
      <div className="price-table-wrap">
        <table className="price-table">
          <thead>
            <tr>
              <th scope="col">{tx("แพ็ก", "Pack")}</th>
              <th scope="col" className="num">{tx("เว็บทางการ", "Official")}</th>
              <th scope="col" className="num">{tx("ราคาร้าน", "Our price")}</th>
              <th scope="col" className="num">{tx("ถูกกว่า", "Save")}</th>
              <th scope="col">
                <span className="sr-only">{tx("เลือก", "Choose")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {game.packages.map((pack) => {
              const save = saving(pack);
              return (
                <tr key={pack.id}>
                  <th scope="row">
                    {pack.label} {pack.tag ? <span className="pack-tag pack-tag-inline">{pack.tag}</span> : null}
                  </th>
                  <td className="num">{pack.fullPrice ? <s className="muted">{pack.fullPrice.toLocaleString("en-US")}</s> : "—"}</td>
                  <td className="num price-cell">{pack.price.toLocaleString("en-US")} ฿</td>
                  <td className="num save-cell">{save ? `−${fmt(save.pct)}%` : "—"}</td>
                  <td className="num">
                    <Link to="/game/$gameId" params={{ gameId: game.id }} search={{ pack: pack.id }} className="btn btn-primary btn-sm">
                      {tx("เลือก", "Choose")}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function HowTo() {
  const { tx } = useLang();
  const { settings } = useShop();
  const navigate = useNavigate();
  const [orderNo, setOrderNo] = useState("");
  const steps = [
    [tx("เลือกแพ็ก", "Pick a pack"), tx("เลือกขนาดแพ็กและกรอกไอดีผู้เล่น", "Choose a pack and enter your player ID")],
    [tx("โอน + ส่งสลิป", "Pay + send slip"), tx("สแกน QR PromptPay แล้วอัปโหลดสลิป", "Scan the PromptPay QR and upload the slip")],
    [tx("ตรวจยอด", "We check"), tx("ระบบอ่านยอดในสลิป แอดมินเช็กกับธนาคาร", "We read the slip and check the bank")],
    [tx("รับโทเคน", "Get tokens"), tx("แอดมินเติมเข้าไอดีของคุณ", "We top up your ID")],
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
