import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { GameBadge } from "@/components/shop-shell";
import { useLang } from "@/lib/i18n";
import {
  adminDeleteGame,
  adminDeletePackage,
  adminGetCatalog,
  adminGetSettings,
  adminSaveGame,
  adminSavePackage,
} from "@/lib/shop/store";
import { fieldsToText } from "@/lib/shop/game-fields";
import type { CostSettings, Game, Package } from "@/lib/shop/types";

/** Cost of one pack: fixed cost, else USD x rate + fee (same as the sheet). */
export function packCost(pack: Package, rates: CostSettings) {
  if (pack.cost != null) return pack.cost;
  if (pack.usdValue == null || !rates.usdRate) return null;
  return Math.round((pack.usdValue * rates.usdRate + rates.feePerPack) * 100) / 100;
}

const NEW_GAME: Game = {
  id: "",
  name: "",
  badge: "",
  color: "#6d5dfc",
  playerIdLabelTh: "ไอดีผู้เล่น",
  playerIdLabelEn: "Player ID",
  needsServer: false,
  fields: [],
  image: "",
  topupUrl: "",
  guideImage: "",
  shareImage: "",
  category: "",
  topupType: "uid",
  active: true,
  sort: 0,
  packages: [],
};

export function CatalogTab() {
  const { tx } = useLang();
  const router = useRouter();
  const [games, setGames] = useState<Game[] | null>(null);
  const [rates, setRates] = useState<CostSettings>({ usdRate: 0, feePerPack: 0 });
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [catalog, settings] = await Promise.all([adminGetCatalog(), adminGetSettings()]);
    setGames(catalog);
    setRates({ usdRate: settings.usdRate, feePerPack: settings.feePerPack });
  }, []);
  useEffect(() => {
    void load().catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [load, tx]);

  async function afterChange(text: string) {
    setMessage(text);
    await load();
    await router.invalidate();
  }

  if (!games) return <p className="muted">{message || tx("กำลังโหลด…", "Loading…")}</p>;

  return (
    <div className="catalog">
      <p className="hint">
        {tx(
          "ก่อนเพิ่มเกม ตรวจเงื่อนไขของผู้พัฒนาเกมว่าอนุญาตให้ขายเติมเงินต่อหรือไม่ ปิด \"แสดงในร้าน\" เพื่อซ่อนโดยไม่ลบ",
          "Before adding a game, check its publisher allows reselling top-ups. Untick \"Visible\" to hide without deleting.",
        )}
      </p>
      {message ? (
        <p className="notice-inline" role="status">
          {message}
        </p>
      ) : null}
      <p className="hint">
        {rates.usdRate
          ? tx(
              `ต้นทุนคิดจาก USD × ${rates.usdRate} บาท + ค่าธรรมเนียม ${rates.feePerPack} บาท/แพ็ก (แก้ได้ที่ ตั้งค่าร้าน) หรือใส่ต้นทุนคงที่เองต่อแพ็ก`,
              `Cost = USD × ${rates.usdRate} + ${rates.feePerPack} fee per pack (change in Shop settings), or a fixed cost per pack`,
            )
          : tx(
              "ยังไม่ได้ใส่เรท USD ที่ ตั้งค่าร้าน → ต้นทุน ระบบจึงยังคำนวณกำไรไม่ได้",
              "Set the USD rate in Shop settings → Costs to see profit",
            )}
      </p>
      {games.map((game) => (
        <GameEditor key={game.id} game={game} rates={rates} onChanged={afterChange} />
      ))}
      <GameEditor
        key={`new-${games.length}`}
        game={{ ...NEW_GAME, sort: games.length + 1 }}
        rates={rates}
        onChanged={afterChange}
      />
    </div>
  );
}

function GameEditor({
  game,
  rates,
  onChanged,
}: {
  game: Game;
  rates: CostSettings;
  onChanged: (message: string) => Promise<void>;
}) {
  const { tx } = useLang();
  const [form, setForm] = useState(game);
  const [fieldsText, setFieldsText] = useState(() => fieldsToText(game.fields));
  const [busy, setBusy] = useState(false);
  const isNew = !game.id;
  const set = <K extends keyof Game>(key: K, value: Game[K]) => setForm({ ...form, [key]: value });

  async function save() {
    setBusy(true);
    try {
      const result = await adminSaveGame({ data: { ...form, fieldsText, packages: undefined } });
      await onChanged(result.ok ? tx(`บันทึก "${form.name}" แล้ว`, `Saved "${form.name}"`) : tx("ใส่ชื่อเกมก่อน", "Enter a game name"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(tx(`ลบ "${game.name}" และแพ็กเกจทั้งหมด? ออเดอร์เก่ายังอยู่`, `Delete "${game.name}" and its packages? Old orders stay.`)))
      return;
    await adminDeleteGame({ data: { id: game.id } });
    await onChanged(tx("ลบแล้ว", "Deleted"));
  }

  return (
    <details className="card game-editor" open={isNew ? false : undefined}>
      <summary>
        <GameBadge game={{ ...form, badge: form.badge || "+" }} className="game-badge-sm" />
        <strong>{isNew ? tx("เพิ่มเกมใหม่", "Add a game") : game.name}</strong>
        {!isNew && !game.active ? <span className="status status-rejected">{tx("ซ่อนอยู่", "Hidden")}</span> : null}
        {!isNew ? (
          <span className="muted">
            {game.packages.length} {tx("แพ็กเกจ", "packages")}
          </span>
        ) : null}
      </summary>
      <div className="editor-grid">
        <label className="field">
          {tx("ชื่อเกม", "Game name")}
          <input value={form.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="field">
          {tx("ตัวย่อบนไอคอน", "Icon text")}
          <input value={form.badge} maxLength={4} onChange={(e) => set("badge", e.target.value)} />
        </label>
        <label className="field">
          {tx("สีไอคอน", "Icon color")}
          <input type="color" value={form.color} onChange={(e) => set("color", e.target.value)} />
        </label>
        <label className="field">
          {tx("ลำดับ", "Order")}
          <input type="number" value={form.sort} onChange={(e) => set("sort", Number(e.target.value))} />
        </label>
        <label className="field">
          {tx("ชื่อช่องไอดี (ไทย)", "ID field label (Thai)")}
          <input value={form.playerIdLabelTh} onChange={(e) => set("playerIdLabelTh", e.target.value)} />
        </label>
        <label className="field">
          {tx("ชื่อช่องไอดี (อังกฤษ)", "ID field label (English)")}
          <input value={form.playerIdLabelEn} onChange={(e) => set("playerIdLabelEn", e.target.value)} />
        </label>
        <label className="field field-wide">
          {tx(
            "ช่องที่ลูกค้ากรอก (บรรทัดละ 1 ช่อง: ชื่อช่อง | ตัวอย่าง | ตัวเลือก คั่นด้วย , | คำอธิบายใต้ช่อง | ตัวเลข 12-18) ใส่ตัวเลือก = ช่องเลือก, ใส่ \"ตัวเลข 12-18\" = รับเฉพาะตัวเลข 12 ถึง 18 หลัก",
            "Boxes the customer fills in (one per line: label | example | options separated by , | help line | digits 12-18). Options make a dropdown; \"digits 12-18\" accepts numbers only, 12 to 18 long",
          )}
          <textarea
            rows={3}
            value={fieldsText}
            onChange={(e) => setFieldsText(e.target.value)}
            placeholder={"UID | 1234567890 | | กรอกเฉพาะตัวเลข · UID มักมี 12–18 หลัก | ตัวเลข 12-18\nเซิร์ฟเวอร์ | | Asia, America, Europe | ดูได้ในเกม"}
          />
        </label>
        <label className="field">
          {tx("ประเภทการเติม (ตัวกรองหน้าแรก)", "Top-up type (home page filter)")}
          <select value={form.topupType} onChange={(e) => set("topupType", e.target.value === "idpass" ? "idpass" : "uid")}>
            <option value="uid">{tx("เติมแบบ UID", "By UID")}</option>
            <option value="idpass">{tx("เติมแบบ ID-PASS", "By ID + password")}</option>
          </select>
        </label>
        <label className="field">
          {tx("หมวดหมู่ (หัวข้อบนหน้าแรก เช่น FPS, MOBA)", "Category (home page heading, e.g. FPS, MOBA)")}
          <input
            value={form.category}
            onChange={(e) => set("category", e.target.value.toUpperCase())}
            placeholder="FPS"
            list="game-categories"
          />
          <datalist id="game-categories">
            {["FPS", "MOBA", "STRATEGY", "RPG", "CASUAL"].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field field-wide">
          {tx("รูปปกเกม (เช่น /games/ชื่อ.webp หรือ https://…)", "Cover image (/games/name.webp or https://…)")}
          <input value={form.image} onChange={(e) => set("image", e.target.value)} placeholder="/games/…webp" />
        </label>
        <label className="field field-wide">
          {tx(
            "เว็บเติมทางการ (ใส่แล้ว ลูกค้าจะส่งลิงค์ Razer Gold แทนไอดี)",
            "Official top-up site (when set, customers send a Razer Gold link instead of an ID)",
          )}
          <input value={form.topupUrl} onChange={(e) => set("topupUrl", e.target.value)} placeholder="https://…" />
        </label>
        <label className="field field-wide">
          {tx("รูปวิธีสร้างลิงค์", "Link guide image")}
          <input value={form.guideImage} onChange={(e) => set("guideImage", e.target.value)} placeholder="/guides/…webp" />
        </label>
        <label className="field field-wide">
          {tx("รูปตอนแชร์ลิงก์ (1200x630)", "Link-share image (1200x630)")}
          <input value={form.shareImage} onChange={(e) => set("shareImage", e.target.value)} placeholder="/og/game-…-v1.jpg" />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.needsServer} onChange={(e) => set("needsServer", e.target.checked)} />
          {tx("ต้องกรอกเซิร์ฟเวอร์ด้วย", "Needs a server / zone")}
        </label>
        <label className="check">
          <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
          {tx("แสดงในร้าน", "Visible")}
        </label>
      </div>
      <div className="admin-save">
        <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void save()}>
          {isNew ? tx("เพิ่มเกม", "Add game") : tx("บันทึกเกม", "Save game")}
        </button>
        {!isNew ? (
          <button className="btn btn-sm btn-danger" type="button" onClick={() => void remove()}>
            {tx("ลบเกม", "Delete game")}
          </button>
        ) : null}
      </div>
      {!isNew ? (
        <div className="package-editor">
          <h3>{tx("แพ็กเกจและราคา", "Packages and prices")}</h3>
          <div className="package-row package-row-head" aria-hidden="true">
            <span>{tx("ชื่อแพ็กเกจ", "Package")}</span>
            <span>{tx("หมวด", "Group")}</span>
            <span>{tx("ราคาขาย ฿", "Price ฿")}</span>
            <span>{tx("ราคาเว็บทางการ ฿", "Official ฿")}</span>
            <span>{tx("ป้าย", "Tag")}</span>
            <span>{tx("รูปแพ็ก", "Pack image")}</span>
            <span>{tx("มูลค่า USD", "USD value")}</span>
            <span>{tx("ต้นทุนคงที่ ฿", "Fixed cost ฿")}</span>
            <span>{tx("ต้นทุน / กำไร", "Cost / profit")}</span>
            <span>{tx("รหัส SuperSix", "SuperSix code")}</span>
            <span>{tx("ลำดับ", "Order")}</span>
            <span>{tx("แสดง", "Visible")}</span>
            <span />
          </div>
          {game.packages.map((pack) => (
            <PackageRow key={pack.id} pack={pack} rates={rates} onChanged={onChanged} />
          ))}
          <PackageRow
            key={`new-${game.packages.length}`}
            pack={{
              id: "",
              gameId: game.id,
              label: "",
              price: 0,
              fullPrice: null,
              tag: "",
              image: "",
              sold: 0,
              category: "",
              usdValue: null,
              cost: null,
              supplierCode: "",
              active: true,
              sort: game.packages.length + 1,
            }}
            rates={rates}
            onChanged={onChanged}
          />
        </div>
      ) : null}
    </details>
  );
}

function PackageRow({
  pack,
  rates,
  onChanged,
}: {
  pack: Package;
  rates: CostSettings;
  onChanged: (message: string) => Promise<void>;
}) {
  const { tx } = useLang();
  const [form, setForm] = useState(pack);
  const [busy, setBusy] = useState(false);
  const isNew = !pack.id;

  async function save() {
    setBusy(true);
    try {
      const result = await adminSavePackage({ data: form });
      await onChanged(
        result.ok
          ? tx(`บันทึก "${form.label}" แล้ว`, `Saved "${form.label}"`)
          : result.error === "price"
            ? tx("ราคาต้องมากกว่า 0", "Price must be above 0")
            : tx("ใส่ชื่อแพ็กเกจก่อน", "Enter a package name"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(tx(`ลบ "${pack.label}"?`, `Delete "${pack.label}"?`))) return;
    await adminDeletePackage({ data: { id: pack.id } });
    await onChanged(tx("ลบแล้ว", "Deleted"));
  }

  return (
    <div className="package-row">
      <input
        aria-label={tx("ชื่อแพ็กเกจ", "Package")}
        placeholder={isNew ? tx("แพ็กเกจใหม่ เช่น 100 เพชร", "New package, e.g. 100 gems") : ""}
        value={form.label}
        onChange={(e) => setForm({ ...form, label: e.target.value })}
      />
      <input
        aria-label={tx("หมวด", "Group")}
        placeholder={tx("เช่น เพชร", "e.g. Diamonds")}
        maxLength={40}
        value={form.category}
        onChange={(e) => setForm({ ...form, category: e.target.value })}
      />
      <input
        aria-label={tx("ราคาขาย", "Price")}
        type="number"
        min={1}
        value={form.price || ""}
        onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
      />
      <input
        aria-label={tx("ราคาเว็บทางการ", "Official price")}
        type="number"
        min={1}
        value={form.fullPrice ?? ""}
        onChange={(e) => setForm({ ...form, fullPrice: e.target.value ? Number(e.target.value) : null })}
      />
      <input
        aria-label={tx("ป้ายบนการ์ด", "Card tag")}
        placeholder={tx("เช่น คุ้มค่า", "e.g. Best value")}
        title={tx(
          `ขายแล้ว ${pack.sold ?? 0} แพ็ก · "ขายดี" / "แนะนำ" ใส่ให้อัตโนมัติจากยอดขาย`,
          `${pack.sold ?? 0} sold · "Best seller" / "Recommended" are set from sales`,
        )}
        maxLength={20}
        value={form.tag}
        onChange={(e) => setForm({ ...form, tag: e.target.value })}
      />
      <span className="package-image-cell">
        {form.image ? <img src={form.image} alt="" width={40} height={30} /> : null}
        <input
          aria-label={tx("รูปแพ็ก", "Pack image")}
          title={tx(
            "ที่อยู่รูปบนการ์ดแพ็ก เช่น /packs/c9k-token-3-v1.svg (มี c9k-token-1…11 และ rov-coupon-1…11) เว้นว่าง = ไม่มีรูป",
            "Picture on the pack card, e.g. /packs/c9k-token-3-v1.svg (c9k-token-1…11, rov-coupon-1…11). Empty = none",
          )}
          placeholder="/packs/…"
          maxLength={200}
          value={form.image}
          onChange={(e) => setForm({ ...form, image: e.target.value })}
        />
      </span>
      <input
        aria-label={tx("มูลค่า USD", "USD value")}
        type="number"
        step="0.01"
        min={0}
        value={form.usdValue ?? ""}
        onChange={(e) => setForm({ ...form, usdValue: e.target.value ? Number(e.target.value) : null })}
      />
      <input
        aria-label={tx("ต้นทุนคงที่", "Fixed cost")}
        type="number"
        step="0.01"
        min={0}
        placeholder={tx("อัตโนมัติ", "auto")}
        value={form.cost ?? ""}
        onChange={(e) => setForm({ ...form, cost: e.target.value ? Number(e.target.value) : null })}
      />
      <CostCell pack={form} rates={rates} />
      <input
        aria-label={tx("รหัสสินค้า SuperSix", "SuperSix product code")}
        title={tx("ใช้ส่งออเดอร์ให้ SuperSix เติมอัตโนมัติ เว้นว่าง = แอดมินเติมเอง", "For automatic top-up; empty = admins top up by hand")}
        placeholder={tx("ไม่มี", "none")}
        maxLength={64}
        value={form.supplierCode ?? ""}
        onChange={(e) => setForm({ ...form, supplierCode: e.target.value })}
      />
      <input
        aria-label={tx("ลำดับ", "Order")}
        type="number"
        value={form.sort}
        onChange={(e) => setForm({ ...form, sort: Number(e.target.value) })}
      />
      <input
        aria-label={tx("แสดง", "Visible")}
        type="checkbox"
        checked={form.active}
        onChange={(e) => setForm({ ...form, active: e.target.checked })}
      />
      <span className="package-actions">
        <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => void save()}>
          {isNew ? tx("เพิ่ม", "Add") : tx("บันทึก", "Save")}
        </button>
        {!isNew ? (
          <button className="btn btn-sm btn-danger" type="button" onClick={() => void remove()}>
            {tx("ลบ", "Delete")}
          </button>
        ) : null}
      </span>
    </div>
  );
}

function CostCell({ pack, rates }: { pack: Package; rates: CostSettings }) {
  const cost = packCost(pack, rates);
  if (cost == null || !pack.price) return <span className="muted cost-cell">—</span>;
  const profit = Math.round((pack.price - cost) * 100) / 100;
  const pct = pack.price ? (profit / pack.price) * 100 : 0;
  return (
    <span className="cost-cell">
      ฿{cost.toLocaleString("en-US", { maximumFractionDigits: 2 })}
      <br />
      <b className={profit > 0 ? "profit-pos" : "profit-neg"}>
        {profit > 0 ? "+" : ""}
        {profit.toLocaleString("en-US", { maximumFractionDigits: 2 })} ({pct.toFixed(1)}%)
      </b>
    </span>
  );
}
