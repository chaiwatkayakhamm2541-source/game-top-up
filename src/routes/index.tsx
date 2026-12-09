import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ContactAdmin } from "@/components/contact-admin";
import { ROCKET_PATH } from "@/components/space/icons";
import { useState, type FormEvent } from "react";
import { blurFade } from "@/components/magic/blur-fade";
import { Meteors, SpaceGlobe } from "@/components/space/globe";
import { GameBadge, Highlighted, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import type { Game } from "@/lib/shop/types";
import { topupKind, type TopupKind } from "@/lib/shop/game-fields";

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
        <span className="hero-orb" aria-hidden="true">
          <img src="/brand/mascot-thumbs-v1.webp" alt="" width={900} height={878} />
        </span>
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

/** Red strip under the hero: the shop's own message, standing still (owner 2026-12-07). Text in /admin → ตั้งค่าร้าน. */
function PromoStrip() {
  const { lang } = useLang();
  const { settings } = useShop();
  const text = (lang === "en" ? settings.promoEn : settings.promoTh).trim() || settings.promoTh.trim();
  if (!text) return null;
  const points = text.split("•").map((p) => p.trim()).filter(Boolean);
  return (
    <div className="promo-strip promo-static">
      {points.map((point, i) => (
        <span key={`${i}-${point}`} className="promo-item">
          {point}
        </span>
      ))}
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

/** Top-up type chips (owner 2026-12-09: "เติมแบบ UID" / "เติมแบบ ID-PASS"); link games get a chip only when there are any. */
const KIND_LABEL: Record<TopupKind, [string, string]> = {
  uid: ["เติมแบบ UID", "By UID"],
  idpass: ["เติมแบบ ID-PASS", "By ID + password"],
  link: ["เติมผ่านลิงก์ Razer", "By Razer link"],
};

function GameGrid({ games: allGames }: { games: Game[] }) {
  const { tx } = useLang();
  const [view, setView] = useState<GameView>("all");
  const [kind, setKind] = useState<TopupKind | "any">("any");
  const kinds: TopupKind[] = ["uid", "idpass", ...(allGames.some((g) => topupKind(g) === "link") ? (["link"] as const) : [])];
  const games = kind === "any" ? allGames : allGames.filter((g) => topupKind(g) === kind);
  const groups = groupGames(games);
  const catLabel = (key: string) => key || "OTHER";
  const unitList = (list: Game[]) => (
    <ul className="unit-grid">
      {list.map((game, i) => (
        <li key={game.id} className="mu-blur-fade" style={blurFade(i, 0.04, 0.05)}>
          <UnitCard game={game} />
        </li>
      ))}
    </ul>
  );
  // A category chip that has no games under the chosen top-up type falls back to the whole grid.
  const picked = view !== "all" && view !== "grouped" ? groups.find(([key]) => key === view) : undefined;
  const shownView = view !== "all" && view !== "grouped" && !picked ? "all" : view;

  return (
    <section id="games" aria-labelledby="games-title" className="section">
      <div className="space-head">
        <h2 id="games-title">{tx("เลือกเกม", "Choose a game")}</h2>
        <span className="space-line" />
      </div>
      {!allGames.length ? <p className="card muted">{tx("ยังไม่มีเกมในร้าน", "No games yet.")}</p> : null}
      {allGames.length ? (
        <div className="cat-filter kind-filter" role="group" aria-label={tx("เลือกวิธีเติม", "Filter by top-up type")}>
          <span className="kind-filter-label">{tx("วิธีเติม", "Top-up")}</span>
          <button type="button" aria-pressed={kind === "any"} onClick={() => setKind("any")}>
            {tx("ทุกแบบ", "Any")} <small>{allGames.length}</small>
          </button>
          {kinds.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {tx(...KIND_LABEL[k])} <small>{allGames.filter((g) => topupKind(g) === k).length}</small>
            </button>
          ))}
        </div>
      ) : null}
      {allGames.length && !games.length ? (
        <p className="card muted kind-empty">
          {tx(`ยังไม่มีเกม${KIND_LABEL[kind as TopupKind][0]} เร็วๆ นี้`, `No games ${KIND_LABEL[kind as TopupKind][1].toLowerCase()} yet. Coming soon.`)}
        </p>
      ) : null}
      {games.length ? (
        <div className="cat-filter" role="group" aria-label={tx("เลือกหมวด", "Filter by category")}>
          <button type="button" aria-pressed={shownView === "all"} onClick={() => setView("all")}>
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

      {shownView === "all" ? <div className="unit-all">{unitList(games)}</div> : null}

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

/** Game card like an RTS unit card: cover art, name, and a ready / coming-soon status bar (no hotkey letter, owner 2026-12-07). */
function UnitCard({ game }: { game: Game }) {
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

/** "วิธีเติม": 4 big picture cards, one emoji each (owner 2026-12-07). */
function HowTo() {
  const { tx } = useLang();
  const { settings } = useShop();
  // RTS SPACE mission route (owner 2026-12-07): 4 phases on one flight path.
  const steps: { icon: keyof typeof HOW_ICONS; title: string; text: string; chip: string }[] = [
    { icon: "target", title: tx("เลือกเกมและแพ็ก", "Pick a game and pack"), text: tx("กดที่เกม แล้วเลือกขนาดแพ็กที่ต้องการ", "Tap a game, then choose a pack"), chip: tx("ใช้เวลา ~1 นาที", "About 1 min") },
    { icon: "link", title: tx("กรอกข้อมูลตามที่เกมถาม", "Fill in what the game asks"), text: tx("เกม UID: กรอก UID (บางเกมเลือกเซิร์ฟเวอร์ด้วย) ใต้ช่องมีบอกว่ากรอกอะไร · เกมลิงก์: วางลิงก์ Razer Gold หลังโอน", "UID games: your UID (and server for some games), with a hint under each box. Link games: paste a Razer Gold link after paying"), chip: tx("เกม UID ไม่ต้องให้รหัสเกม", "UID games: no password") },
    { icon: "qr", title: tx("โอนเงิน + แนบสลิป", "Pay + attach slip"), text: tx("สแกน QR ที่ใส่ยอดตามแพ็กไว้แล้ว", "Scan the QR with the pack price built in"), chip: tx("QR ใส่ยอดให้แล้ว", "Amount pre-filled") },
    { icon: "rocket", title: tx("รับของใน 15 นาที", "Delivered within 15 min"), text: tx("แอดมินเติมให้ หน้าออเดอร์ขึ้น \"เติมสำเร็จ\"", "We top up and your order shows \"Completed\""), chip: tx("ภารกิจสำเร็จ", "Mission complete") },
  ];

  return (
    <section id="how" aria-labelledby="how-title" className="section how-mission">
      <div className="section-head">
        <h2 id="how-title">{tx("วิธีเติม", "How it works")}</h2>
      </div>
      <p className="how-kick">
        <span>MISSION BRIEFING</span> · 4 PHASES · ETA 15 MIN
      </p>
      <ol className="how-route">
        {steps.map((step, i) => (
          <li key={step.title} className={i === steps.length - 1 ? "how-phase is-goal mu-blur-fade" : "how-phase mu-blur-fade"} style={blurFade(i, 0.08, 0.05)}>
            <span className="how-node" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d={HOW_ICONS[step.icon]} />
              </svg>
              <b>{String(i + 1).padStart(2, "0")}</b>
            </span>
            <div className="how-panel">
              <span className="how-tag">PHASE {String(i + 1).padStart(2, "0")}</span>
              <strong>{step.title}</strong>
              <span className="how-text">{step.text}</span>
              <span className="how-chip">{step.chip}</span>
            </div>
          </li>
        ))}
      </ol>
      <ContactAdmin className="help-card how-help" href={settings.contactUrl}>
        <strong>{tx("ติดปัญหา? คุยกับแอดมิน", "Need help? Talk to us")}</strong>
        <span>{tx("ตอบไวในแชท", "We reply fast")} →</span>
      </ContactAdmin>
    </section>
  );
}

/** Line icons for the mission route (24px grid, stroke only). */
const HOW_ICONS = {
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-13v4m0 10v4M3 12h4m10 0h4",
  qr: "M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3M8 8h3v3H8zm5 0h3v3h-3zm-5 5h3v3H8zm5 0h3v3h-3zM3 12h18",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1m2 3.7a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  rocket: ROCKET_PATH,
} as const;
