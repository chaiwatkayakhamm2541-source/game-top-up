import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { blurFade } from "@/components/magic/blur-fade";
import { Marquee } from "@/components/magic/marquee";
import { Meteors, SpaceGlobe } from "@/components/space/globe";
import { GameBadge, Highlighted, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import type { Game } from "@/lib/shop/types";

export const Route = createFileRoute("/")({ component: HomePage });

function HomePage() {
  const { tx } = useLang();
  const { settings, games } = useShop();
  usePageTitle(settings.nameTh, settings.nameEn);

  return (
    <ShopShell wide>
      <section className="space-hero">
        <Meteors />
        <SpaceGlobe />
        <div className="brief cut mu-blur-fade">
          <p className="brief-kick">
            MISSION 01 <em>· {tx("ภารกิจเติมเกม", "game top-up mission")}</em>
          </p>
          <h1>
            <Highlighted text={tx(settings.taglineTh, settings.taglineEn)} />
          </h1>
          <p className="brief-sub">
            {tx(
              "เลือกแพ็ก โอนผ่าน QR ส่ง UID หรือลิงค์ Razer Gold แอดมินเติมให้ภายใน 15 นาที ไม่ต้องให้รหัสเกม",
              "Pick a pack, pay by QR, send your UID or a Razer Gold link. We top up within 15 minutes. No password needed.",
            )}
          </p>
          <ul className="brief-obj">
            <li>{tx("ไม่ต้องให้รหัสเกม ใช้แค่ UID หรือ Razer link", "No game password: just your UID or Razer link")}</li>
            <li>{tx("ยิ่งเติมเยอะยิ่งถูก 8–10%", "The more you top up, the cheaper: 8–10%")}</li>
          </ul>
          <div className="brief-actions">
            <a href="#games" className="btn-space go cut">
              {tx("เลือกเกม", "Choose a game")}
            </a>
            <Link to="/orders" className="btn-space cut">
              {tx("ติดตามคำสั่งซื้อ", "Track order")}
            </Link>
          </div>
        </div>
      </section>

      <PromoStrip />

      <div className="page-inner">
        <TrackBar />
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

/** Category headings in this order; any other category the owner types comes after, then "other". */
const CATEGORY_ORDER = ["FPS", "MOBA", "STRATEGY", "RPG", "CASUAL"];
const CATEGORY_TH: Record<string, [string, string]> = {
  FPS: ["ยิงปืน", "Shooters"],
  MOBA: ["แบทเทิลอารีน่า", "Battle arena"],
  STRATEGY: ["วางแผน", "Strategy"],
  RPG: ["ผจญภัย", "Role-playing"],
  CASUAL: ["ไลฟ์สไตล์ & แซนด์บ็อกซ์", "Life & sandbox"],
};
/** RTS-style hotkeys: press the key to open that game (games you can buy now only). */
const HOTKEYS = "QWERTYUIOPASDFGHJKL";

function groupGames(games: Game[]) {
  const groups = new Map<string, Game[]>();
  for (const game of games) {
    const key = game.category.trim().toUpperCase();
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  const rank = (key: string) => {
    const i = CATEGORY_ORDER.indexOf(key);
    return key === "" ? 999 : i < 0 ? 500 : i;
  };
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

/** "all" = every game in one grid (default, owner 2026-12-07), "grouped" = one block per category, else one category. */
type GameView = "all" | "grouped" | string;

function GameGrid({ games }: { games: Game[] }) {
  const { tx } = useLang();
  const navigate = useNavigate();
  const [view, setView] = useState<GameView>("all");
  const groups = groupGames(games);
  // Hotkeys follow the "all" order so a game keeps its key whatever the view.
  const keyOf = new Map(games.map((game, i) => [game.id, HOTKEYS[i] ?? ""]));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toUpperCase();
      const game = games.find((g) => keyOf.get(g.id) === key && g.packages.length);
      if (game) void navigate({ to: "/game/$gameId", params: { gameId: game.id } });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const catLabel = (key: string) => key || "OTHER";
  const unitList = (list: Game[]) => (
    <ul className="unit-grid">
      {list.map((game, i) => (
        <li key={game.id} className="mu-blur-fade" style={blurFade(i, 0.04, 0.05)}>
          <UnitCard game={game} hotkey={keyOf.get(game.id) ?? ""} />
        </li>
      ))}
    </ul>
  );
  const picked = view !== "all" && view !== "grouped" ? groups.find(([key]) => key === view) : undefined;

  return (
    <section id="games" aria-labelledby="games-title" className="section">
      <div className="space-head">
        <h2 id="games-title">{tx("เลือกเกม", "Choose a game")}</h2>
        <span className="space-line" />
      </div>
      {!games.length ? <p className="card muted">{tx("ยังไม่มีเกมในร้าน", "No games yet.")}</p> : null}
      {games.length ? (
        <div className="cat-filter" role="group" aria-label={tx("เลือกหมวด", "Filter by category")}>
          <button type="button" aria-pressed={view === "all"} onClick={() => setView("all")}>
            {tx("ทั้งหมด", "All")} <small>{games.length}</small>
          </button>
          <button type="button" aria-pressed={view === "grouped"} onClick={() => setView("grouped")}>
            {tx("แยกหมวด", "By category")}
          </button>
          <span className="cat-filter-sep" aria-hidden="true" />
          {groups.map(([key, list]) => (
            <button key={key || "other"} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
              {catLabel(key)} <small>{list.length}</small>
            </button>
          ))}
        </div>
      ) : null}

      {view === "all" ? <div className="unit-all">{unitList(games)}</div> : null}

      {view === "grouped" || picked ? (
        <div className="cats">
          {(picked ? [picked] : groups).map(([key, list], gi) => {
            const sub = CATEGORY_TH[key];
            return (
              <section key={key || "other"} className="cat mu-blur-fade" style={blurFade(gi, 0.08, 0.1)} aria-label={catLabel(key)}>
                <div className="cat-head">
                  <b>{catLabel(key)}</b>
                  <span>{sub ? tx(sub[0], sub[1]) : key ? "" : tx("อื่นๆ", "Other")}</span>
                  <i />
                  <small>
                    {list.length} {tx("เกม", list.length === 1 ? "game" : "games")}
                  </small>
                </div>
                {unitList(list)}
              </section>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

/** Game card like an RTS unit card: cover art, hotkey, name, and a ready / coming-soon status bar. */
function UnitCard({ game, hotkey }: { game: Game; hotkey: string }) {
  const { tx } = useLang();
  const from = minPrice(game);
  const body = (
    <span className="unit-in">
      {game.image ? (
        <img className="unit-img" src={game.image} alt="" loading="lazy" />
      ) : (
        <span className="unit-img unit-blank">
          <GameBadge game={game} className="game-badge-lg" />
        </span>
      )}
      {hotkey ? (
        <kbd className="unit-key" aria-hidden="true">
          {hotkey}
        </kbd>
      ) : null}
      <span className="unit-fade" aria-hidden="true" />
      <span className="unit-name">{game.name}</span>
      <span className="unit-status">
        {from === null ? (
          <span>{tx("เร็วๆ นี้", "Coming soon")}</span>
        ) : (
          <span>
            <i className="unit-pulse" aria-hidden="true" />
            {tx("พร้อมเติม", "Ready")} <b>{tx("เริ่ม", "from")} ฿{from.toLocaleString("en-US")}</b>
          </span>
        )}
        <span className="unit-bar" aria-hidden="true" />
      </span>
    </span>
  );
  if (from === null) {
    return (
      <div className="unit is-soon" aria-disabled="true" aria-label={`${game.name} · ${tx("เร็วๆ นี้", "coming soon")}`}>
        {body}
      </div>
    );
  }
  return (
    <Link
      to="/game/$gameId"
      params={{ gameId: game.id }}
      className="unit is-live"
      aria-label={game.name}
      aria-keyshortcuts={hotkey || undefined}
    >
      {body}
    </Link>
  );
}

function minPrice(game: Game): number | null {
  if (!game.packages.length) return null;
  return Math.min(...game.packages.map((p) => p.price));
}

/** Order lookup near the top of the home page (owner 2026-12-07: "ติดตามคำสั่งซื้อไว้ด้านบน"). */
function TrackBar() {
  const { tx } = useLang();
  const navigate = useNavigate();
  const [orderNo, setOrderNo] = useState("");

  function track(event: FormEvent) {
    event.preventDefault();
    const id = orderNo.trim().toUpperCase();
    if (id) void navigate({ to: "/order/$orderId", params: { orderId: id } });
  }

  return (
    <form className="track-bar cut" onSubmit={track} aria-labelledby="track-title">
      <h2 id="track-title">{tx("ติดตามคำสั่งซื้อ", "Track an order")}</h2>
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
      <Link to="/orders" className="small-link">
        {tx("ดูคำสั่งซื้อทั้งหมดของฉัน", "See all my orders")} →
      </Link>
    </form>
  );
}

function HowTo() {
  const { tx } = useLang();
  const { settings } = useShop();
  const steps = [
    [tx("เลือกเกมและแพ็ก", "Pick a game and pack"), tx("กดที่เกม แล้วเลือกขนาดแพ็กที่ต้องการ", "Tap a game, then choose a pack")],
    [tx("โอนเงิน + แนบสลิป", "Pay + attach slip"), tx("สแกน QR ที่ใส่ยอดตามแพ็กไว้แล้ว", "Scan the QR with the pack price built in")],
    [tx("ส่งลิงค์ Razer Gold", "Send a Razer Gold link"), tx("สร้างลิงค์ในเว็บเติมทางการตามวิธีเติม แล้ววางส่ง", "Make the link on the official site and paste it")],
    [tx("รับโทเคนใน 15 นาที", "Tokens within 15 min"), tx("แอดมินเติมให้ หน้าออเดอร์ขึ้น \"เติมสำเร็จ\"", "We top up and your order shows \"Completed\"")],
  ];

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
