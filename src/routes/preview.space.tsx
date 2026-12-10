import { createFileRoute, Link } from "@tanstack/react-router";
import { CrystalMoonScene, TokenRiftScene } from "@/components/space/lab-scenes";
import { Meteors, RCoin, SpaceGlobe } from "@/components/space/globe";
import { Highlighted, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

/**
 * Background samples for the owner to pick from (2026-12-09). Not linked from the shop and
 * not indexed; the live pages stay as they are until the owner chooses one.
 */
type Style = 1 | 2 | 3 | 4;

export const Route = createFileRoute("/preview/space")({
  validateSearch: (s: Record<string, unknown>): { style?: Style } => {
    const n = Number(s.style);
    return n === 1 || n === 2 || n === 3 || n === 4 ? { style: n } : {};
  },
  head: () => ({ meta: [{ title: "ตัวอย่างพื้นหลัง" }, { name: "robots", content: "noindex" }] }),
  component: PreviewPage,
});

const STYLES: [Style, string, string][] = [
  [1, "แบบ 1 · ดวงจันทร์คริสตัล", "หน้าแรก"],
  [2, "แบบ 2 · รอยแยก + วงแหวนเหรียญ", "หน้าล็อกอิน / R coin"],
  [3, "แบบ 3 · จัดวางแบบสตูดิโอ", "โครงหน้าแรก"],
  [4, "แบบ 4 · สตูดิโอ + โลก + ดาวตก", "แบบ 3 ผสมพื้นหลังเดิม"],
];

function PreviewPage() {
  const style = Route.useSearch().style ?? 1;
  usePageTitle("ตัวอย่างพื้นหลัง", "Background samples");
  return (
    <ShopShell wide>
      <nav className="lab-switch" aria-label="เลือกตัวอย่าง">
        <span className="lab-note">ตัวอย่างเท่านั้น ยังไม่ได้ใช้บนหน้าจริง</span>
        {STYLES.map(([key, label, where]) => (
          <Link key={key} to="/preview/space" search={{ style: key }} className={key === style ? "is-on" : ""}>
            <b>
              {label.split(" · ")[0]}
              <span> · {label.split(" · ")[1]}</span>
            </b>
            <small>{where}</small>
          </Link>
        ))}
      </nav>
      {style === 1 && <CrystalHero />}
      {style === 2 && <RiftLogin />}
      {style === 3 && <StudioLayout />}
      {style === 4 && <StudioLayout mix />}
    </ShopShell>
  );
}

function Brief() {
  const { tx } = useLang();
  const { settings } = useShop();
  return (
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
          "Pick a pack, pay by QR, send your UID or a Razer Gold link. We top up within 15 minutes.",
        )}
      </p>
      <div className="brief-actions">
        <Link to="/" hash="games" className="btn-space go cut">
          {tx("เลือกเกม", "Choose a game")}
        </Link>
        <Link to="/orders" className="btn-space cut">
          {tx("ติดตามคำสั่งซื้อ", "Track order")}
        </Link>
      </div>
    </div>
  );
}

/* 1 — animated crystal moon behind the home hero */
function CrystalHero() {
  return (
    <section className="space-hero lab-crystal">
      <div className="lab-aurora" aria-hidden="true" />
      <CrystalMoonScene />
      <Meteors />
      <Brief />
    </section>
  );
}

/* 2 — obsidian rift with a ring of R coins, behind a sign-in card */
function RiftLogin() {
  return (
    <section className="lab-rift">
      <TokenRiftScene />
      <div className="lab-rift-card cut mu-blur-fade">
        <p className="brief-kick">ACCESS · <em>เข้าสู่ระบบ</em></p>
        <h1>ยินดีต้อนรับกลับ</h1>
        <label>
          อีเมล
          <input type="email" placeholder="you@email.com" disabled />
        </label>
        <label>
          รหัสผ่าน
          <input type="password" placeholder="••••••••" disabled />
        </label>
        <Link to="/login" className="btn-space go cut">
          เข้าสู่ระบบ
        </Link>
        <div className="lab-rift-wallet">
          <RCoin size={34} />
          <span>
            ยอด R coin <b>1,250.00</b>
          </span>
          <Link to="/wallet">+ เติม</Link>
        </div>
        <p className="lab-hint">ตัวอย่างหน้าตาเท่านั้น ช่องกรอกยังกดไม่ได้</p>
      </div>
    </section>
  );
}

/* 3 — tech-studio style section layout for the home page */
function StudioLayout({ mix = false }: { mix?: boolean }) {
  const { games, settings } = useShop();
  const covers = games.filter((g) => g.image).slice(0, 10);
  return (
    <div className="lab-studio">
      <section className={mix ? "ls-hero ls-hero-mix" : "ls-hero"}>
        {mix && <SpaceGlobe placement="bottom" />}
        {mix && <Meteors />}
        <div className="ls-grid-bg" aria-hidden="true" />
        <p className="ls-chip">
          <i /> ระบบเติมเกมออนไลน์ · RTS SPACE TOPUP
        </p>
        <h1>
          เติมเกมไว ราคาถูก
          <br />
          <span>สั่งเหมือนส่งยานขึ้นวงโคจร</span>
        </h1>
        <p className="ls-sub">เลือกแพ็ก จ่าย QR ส่ง UID แล้วรอรับในเกม ไม่ต้องให้รหัสเกม ทุกขั้นตอนดูสถานะได้แบบเรียลไทม์</p>
        <div className="brief-actions ls-actions">
          <Link to="/" hash="games" className="btn-space go cut">
            เลือกเกม
          </Link>
          <Link to="/orders" className="btn-space cut">
            ติดตามคำสั่งซื้อ
          </Link>
        </div>
        <div className="ls-console cut">
          <div className="ls-console-bar">
            <i /> <i /> <i /> <span>{settings.nameEn || "RTS SPACE TOPUP"} · mission log</span>
          </div>
          <ol>
            <li className="ok">เลือกแพ็ก ROV 115 คูปอง</li>
            <li className="ok">จ่าย QR PromptPay · ยืนยันยอดอัตโนมัติ</li>
            <li className="run">กำลังเติมเข้าเกม UID 1234••••5678 <em>03:12</em></li>
            <li>ส่งใบเสร็จทางอีเมล</li>
          </ol>
        </div>
      </section>

      {covers.length > 0 && (
        <section className="ls-strip" aria-label="เกมในร้าน">
          <p>เกมที่เติมได้ในร้าน</p>
          <div className="ls-strip-row">
            {[...covers, ...covers].map((g, i) => (
              <img key={`${g.id}-${i}`} src={g.image} alt={i < covers.length ? g.name : ""} loading="lazy" />
            ))}
          </div>
        </section>
      )}

      <section className="ls-bento">
        <article className="ls-card ls-big">
          <small>SPEED</small>
          <h2>เติมเสร็จใน 15 นาที</h2>
          <p>จ่ายแล้วระบบเช็กยอดเอง แอดมินเห็นทันทีผ่านแจ้งเตือน มีนาฬิกานับถอยหลังบนหน้าออเดอร์</p>
          <div className="ls-meter"><i /></div>
        </article>
        <article className="ls-card">
          <small>SAFE</small>
          <h2>ไม่ต้องให้รหัสเกม</h2>
          <p>ใช้แค่ UID หรือลิงก์ Razer Gold</p>
        </article>
        <article className="ls-card">
          <small>PAY</small>
          <h2>QR PromptPay</h2>
          <p>สแกนจ่ายได้ทุกธนาคาร</p>
        </article>
        <article className="ls-card ls-coin">
          <small>WALLET</small>
          <h2>
            <RCoin size={28} /> R coin
          </h2>
          <p>เติมเก็บไว้ 1 R = 1 บาท</p>
        </article>
        <article className="ls-card">
          <small>SUPPORT</small>
          <h2>แชทกับแอดมิน</h2>
          <p>ถามออเดอร์ได้ในหน้าเว็บ</p>
        </article>
      </section>

      <section className="ls-stats">
        <div><b>{games.length}</b><span>เกมในร้าน</span></div>
        <div><b>15</b><span>นาทีเติมเสร็จ</span></div>
        <div><b>24/7</b><span>ติดตามออเดอร์ได้</span></div>
        <div><b>4</b><span>ขั้นตอนจบ</span></div>
      </section>
    </div>
  );
}
