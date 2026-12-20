import { Link } from "@tanstack/react-router";
import { Meteors, RCoin, SpaceGlobe } from "@/components/space/globe";
import { Fragment } from "react";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

/**
 * Home page "studio" layout (owner 2026-12-10 picked sample 3 mixed with the old Earth + meteors,
 * "แบบ 4"). Headline = the tagline from /admin → ตั้งค่าร้าน; *words* in it become the gradient line.
 */
/** pageGlobe: the Earth is drawn by `PageGlobe` behind the whole page instead of inside the hero. */
export function StudioHero({ globe = true, pageGlobe = false }: { globe?: boolean; pageGlobe?: boolean }) {
  const { tx } = useLang();
  const { settings } = useShop();
  return (
    <section className={globe ? `ls-hero ls-hero-mix${pageGlobe ? " ls-hero-page" : ""}` : "ls-hero"}>
      {globe && !pageGlobe && <SpaceGlobe placement="bottom" />}
      {globe && <Meteors />}
      <div className="ls-grid-bg" aria-hidden="true" />
      <p className="ls-chip">
        <i /> {tx("ระบบเติมเกมออนไลน์", "Online game top-up")} ·{" "}
        {tx(settings.nameTh, settings.nameEn)}
      </p>
      <h1>
        <HeroTitle text={tx(settings.taglineTh, settings.taglineEn)} />
      </h1>
      <p className="ls-sub">
        {tx(
          "เลือกแพ็ก จ่าย QR หรือ R coin แล้วรอรับในเกม ไม่ต้องสมัครสมาชิกก็ซื้อได้ ทุกขั้นตอนดูสถานะได้แบบเรียลไทม์",
          "Pick a pack, pay by QR or R coin and get it in game. No sign-up needed. Follow every step live.",
        )}
      </p>
      <div className="brief-actions ls-actions">
        <a href="/#games" className="btn-space go cut">
          {tx("เลือกเกม", "Choose a game")}
        </a>
        <Link to="/orders" className="btn-space cut">
          {tx("ติดตามคำสั่งซื้อ", "Track order")}
        </Link>
      </div>
    </section>
  );
}

/**
 * Headline: *words* = gradient line. Inside that line a space marks where a phone may wrap
 * ("สั่งเหมือนส่งยาน ขึ้นวงโคจร"): each piece stays whole and the space itself isn't shown,
 * so Thai words never split mid-word (owner 2026-12-10: "วงโคจร" broke onto its own line).
 */
const pieces = (text: string) => text.split(/\s+/).filter(Boolean);

function HeroTitle({ text }: { text: string }) {
  return (
    <>
      {text.split("*").map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="hl">
            {pieces(part).map((piece, j, all) => (
              <Fragment key={j}>
                {j > 0 && <wbr />}
                {/* one piece alone may still wrap anywhere, so a long line never runs off a phone */}
                <span className={all.length > 1 ? "hl-piece" : undefined}>{piece}</span>
              </Fragment>
            ))}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** Row of game covers that drifts sideways (paused for reduced motion). */
export function GameStrip() {
  const { tx } = useLang();
  const { games } = useShop();
  const covers = games.filter((g) => g.image).slice(0, 12);
  if (covers.length === 0) return null;
  return (
    <section className="ls-strip" aria-label={tx("เกมในร้าน", "Games in the shop")}>
      <p>{tx("เกมที่เติมได้ในร้าน", "Games you can top up")}</p>
      <div className="ls-strip-row">
        {[...covers, ...covers].map((g, i) => (
          <Link
            key={`${g.id}-${i}`}
            to="/game/$gameId"
            params={{ gameId: g.id }}
            tabIndex={i < covers.length ? 0 : -1}
            aria-hidden={i >= covers.length}
          >
            <img
              src={g.image}
              alt={i < covers.length ? g.name : ""}
              loading="lazy"
              width={92}
              height={122}
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function StudioBento() {
  const { tx } = useLang();
  return (
    <section className="ls-bento">
      <article className="ls-card ls-big">
        <small>SPEED</small>
        <h2>{tx("เติมเสร็จใน 15 นาที", "Done in 15 minutes")}</h2>
        <p>
          {tx(
            "จ่ายแล้วระบบเช็กยอดเอง แอดมินเห็นทันทีผ่านแจ้งเตือน มีนาฬิกานับถอยหลังบนหน้าออเดอร์",
            "The site checks your payment, the admin is alerted at once, and the order page counts down.",
          )}
        </p>
        <div className="ls-meter">
          <i />
        </div>
      </article>
      <article className="ls-card">
        <small>SAFE</small>
        <h2>{tx("ข้อมูลเกมปลอดภัย", "Your account stays safe")}</h2>
        <p>
          {tx(
            "ส่วนใหญ่ใช้แค่ UID หรือลิงก์ Razer Gold เกมที่ต้องใช้รหัส เราเข้ารหัสไว้และลบทิ้งเมื่อเติมเสร็จ",
            "Most games need only a UID or a Razer Gold link. Where a password is needed, it is encrypted and deleted once done.",
          )}
        </p>
      </article>
      <article className="ls-card">
        <small>PAY</small>
        <h2>QR PromptPay</h2>
        <p>{tx("สแกนจ่ายได้ทุกธนาคาร", "Scan and pay from any bank")}</p>
      </article>
      <Link to="/wallet" className="ls-card ls-coin">
        <small>WALLET</small>
        <h2>
          <RCoin size={28} /> R coin
        </h2>
        <p>{tx("เติมเก็บไว้ 1 R = 1 บาท", "Keep a balance, 1 R = 1 baht")}</p>
      </Link>
      <article className="ls-card">
        <small>SUPPORT</small>
        <h2>{tx("แชทกับแอดมิน", "Chat with us")}</h2>
        <p>{tx("ถามออเดอร์ได้ในหน้าเว็บ", "Ask about an order right here")}</p>
      </article>
    </section>
  );
}

export function StudioStats() {
  const { tx } = useLang();
  const { games } = useShop();
  return (
    <section className="ls-stats">
      <div>
        <b>{games.length}</b>
        <span>{tx("เกมในร้าน", "games")}</span>
      </div>
      <div>
        <b>15</b>
        <span>{tx("นาทีเติมเสร็จ", "minutes to top up")}</span>
      </div>
      <div>
        <b>24/7</b>
        <span>{tx("ติดตามออเดอร์ได้", "order tracking")}</span>
      </div>
      <div>
        <b>4</b>
        <span>{tx("ขั้นตอนจบ", "steps, done")}</span>
      </div>
    </section>
  );
}
