import { Link } from "@tanstack/react-router";
import { ContactAdmin } from "@/components/contact-admin";
import { Nw } from "@/components/nw";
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
          "เลือกแพ็ก จ่าย QR หรือ R coin แล้วรอรับในเกม ไม่ต้องสมัครก็ซื้อได้ ดูสถานะได้ตลอด",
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
        <h2>
          <Nw>{tx("เติมเสร็จ|ใน 15 นาที", "Done in 15 minutes")}</Nw>
        </h2>
        <p>
          <Nw>{tx(
            "จ่ายแล้ว|ระบบ|เช็กยอด|เอง |แอดมิน|เห็น|ทันที|ผ่าน|แจ้งเตือน |มี|นาฬิกา|นับถอยหลัง|บน|หน้า|ออเดอร์",
            "The site checks your payment, the admin is alerted at once, and the order page counts down.",
          )}</Nw>
        </p>
        <div className="ls-meter">
          <i />
        </div>
      </article>
      <article className="ls-card">
        <small>SAFE</small>
        <h2>
          <Nw>{tx("ไอดี|ปลอดภัย", "Your account stays safe")}</Nw>
        </h2>
        <p>
          <Nw>{tx(
            "ใช้แค่ UID |หรือ|ลิงก์ Razer |ถ้า|ต้องใช้|รหัส |เรา|เข้ารหัส|และ|ลบทิ้ง|หลังเติม",
            "UID or Razer link only. Any password is encrypted, then deleted.",
          )}</Nw>
        </p>
      </article>
      <article className="ls-card">
        <small>PAY</small>
        <h2>QR PromptPay</h2>
        <p>
          <Nw>{tx("สแกน|จ่าย|ได้|ทุกธนาคาร", "Scan and pay from any bank")}</Nw>
        </p>
      </article>
      <Link to="/wallet" className="ls-card ls-coin">
        <small>WALLET</small>
        <h2>
          <RCoin size={28} /> R coin
        </h2>
        <p>
          <Nw>{tx("เติม|เก็บไว้ |1 R = 1 บาท", "Keep a balance, 1 R = 1 baht")}</Nw>
        </p>
      </Link>
      <article className="ls-card ls-link">
        <small>SUPPORT</small>
        <h2>
          <ContactAdmin className="ls-stretch">
            <Nw>{tx("แชทกับ|แอดมิน", "Chat with us")}</Nw> <span aria-hidden="true">→</span>
          </ContactAdmin>
        </h2>
        <p>
          <Nw>{tx("ตอบไว |กดเปิดแชท|ได้เลย", "Tap to open the chat")}</Nw>
        </p>
      </article>
    </section>
  );
}
