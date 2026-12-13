import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameBadge } from "@/components/shop-shell";
import { useLang } from "@/lib/i18n";
import {
  adminDeleteGame,
  adminDeletePackage,
  adminGetCatalog,
  adminGetSettings,
  adminSaveGame,
  adminSavePackage,
  adminSetGamePaused,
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
  paused: false,
  sort: 0,
  packages: [],
};

export function CatalogTab() {
  const { tx } = useLang();
  const router = useRouter();
  const [games, setGames] = useState<Game[] | null>(null);
  const [rates, setRates] = useState<CostSettings>({ usdRate: 0, feePerPack: 0 });
  const [message, setMessage] = useState("");
  // Which game is open in the pop-up editor ("new" = add a game); version re-reads it after a save.
  const [editing, setEditing] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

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

  const open = editing === "new" ? { ...NEW_GAME, sort: games.length + 1 } : games.find((g) => g.id === editing) ?? null;

  return (
    <div className="catalog">
      <div className="catalog-top">
        <p className="hint">
          {tx(
            "ก่อนเพิ่มเกม ตรวจเงื่อนไขของผู้พัฒนาเกมว่าอนุญาตให้ขายเติมเงินต่อหรือไม่ · สวิตช์ \"เปิดขาย / ปิดปรับปรุง\" = โชว์เกมไว้แต่ลูกค้าซื้อไม่ได้ · ไม่ติ๊ก \"แสดงในร้าน\" = ซ่อนทั้งเกม",
            "Before adding a game, check its publisher allows reselling top-ups. \"On sale / Maintenance\" keeps the game on show but nobody can buy. Untick \"Visible\" to hide it.",
          )}
        </p>
        <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditing("new")}>
          + {tx("เพิ่มเกมใหม่", "Add a game")}
        </button>
      </div>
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
      <ul className="catalog-list">
        {games.map((game) => (
          <GameRow key={game.id} game={game} onEdit={() => setEditing(game.id)} onChanged={afterChange} />
        ))}
      </ul>
      {open ? (
        <GameDialog
          key={`${open.id || "new"}-${version}`}
          game={open}
          rates={rates}
          onClose={() => setEditing(null)}
          onSaved={async (text, id) => {
            await afterChange(text);
            setEditing(id);
            setVersion((v) => v + 1);
          }}
          onRefresh={afterChange}
          onDeleted={async (text) => {
            setEditing(null);
            await afterChange(text);
          }}
        />
      ) : null}
    </div>
  );
}

/** One game in the list: cover, name, status, the open/maintenance switch and "แก้ไข". */
function GameRow({ game, onEdit, onChanged }: { game: Game; onEdit: () => void; onChanged: (message: string) => Promise<void> }) {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const paused = !game.paused;
    const ok = window.confirm(
      paused
        ? tx(
            `ปิดปรับปรุง "${game.name}"? เกมยังโชว์ในร้าน แต่ลูกค้าจะสั่งซื้อไม่ได้จนกว่าจะเปิดอีกครั้ง`,
            `Close "${game.name}" for maintenance? It stays on show but nobody can buy until you open it again.`,
          )
        : tx(`เปิดขาย "${game.name}" อีกครั้ง?`, `Open "${game.name}" for sale again?`),
    );
    if (!ok) return;
    setBusy(true);
    try {
      const r = await adminSetGamePaused({ data: { id: game.id, paused } });
      await onChanged(
        r.ok
          ? paused
            ? tx(`ปิดปรับปรุง "${game.name}" แล้ว`, `"${game.name}" is closed for maintenance`)
            : tx(`เปิดขาย "${game.name}" แล้ว`, `"${game.name}" is on sale again`)
          : tx("เปลี่ยนไม่สำเร็จ ลองอีกครั้ง", "Couldn't change it. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`card catalog-row ${game.paused ? "is-paused" : ""}`}>
      {game.image ? (
        <img className="catalog-thumb" src={game.image} alt="" width={44} height={58} loading="lazy" />
      ) : (
        <GameBadge game={{ ...game, badge: game.badge || "?" }} className="game-badge-sm" />
      )}
      <div className="catalog-name">
        <strong>{game.name}</strong>
        <span className="catalog-meta">
          {game.packages.length} {tx("แพ็กเกจ", "packages")}
          {!game.active ? <span className="status status-rejected">{tx("ซ่อนอยู่", "Hidden")}</span> : null}
          {game.paused ? <span className="paused-chip">🔧 {tx("ปิดปรับปรุง", "Maintenance")}</span> : null}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!game.paused}
        className={`sale-switch ${game.paused ? "is-off" : "is-on"}`}
        disabled={busy}
        onClick={() => void toggle()}
        title={tx("กดเพื่อสลับ เปิดขาย / ปิดปรับปรุง", "Switch between on sale and maintenance")}
      >
        <span className="sale-switch-track" aria-hidden="true">
          <span className="sale-switch-knob" />
        </span>
        {game.paused ? tx("ปิดปรับปรุง", "Maintenance") : tx("เปิดขาย", "On sale")}
      </button>
      <button className="btn btn-sm" type="button" onClick={onEdit}>
        ✏️ {tx("แก้ไข", "Edit")}
      </button>
    </li>
  );
}

const newPack = (gameId: string, sort: number): Package => ({
  id: "",
  gameId,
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
  sort,
});

/**
 * Pop-up editor (owner 2026-12-13: "ไม่อยากเลื่อนลงไปข้างล่าง ให้เด้งขึ้นมาที่หน้าจอ
 * และมีปุ่มบันทึกลอยตามหน้าจอ"): the game form and its packs in one window,
 * one save bar pinned to the bottom that saves everything that changed.
 */
function GameDialog({
  game,
  rates,
  onClose,
  onSaved,
  onRefresh,
  onDeleted,
}: {
  game: Game;
  rates: CostSettings;
  onClose: () => void;
  onSaved: (message: string, id: string) => Promise<void>;
  /** Re-read the list behind the window without resetting what is being typed. */
  onRefresh: (message: string) => Promise<void>;
  onDeleted: (message: string) => Promise<void>;
}) {
  const { tx } = useLang();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(game);
  const [fieldsText, setFieldsText] = useState(() => fieldsToText(game.fields));
  const [packs, setPacks] = useState<Package[]>(() => [...game.packages, newPack(game.id, game.packages.length + 1)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isNew = !game.id;
  const set = <K extends keyof Game>(key: K, value: Game[K]) => setForm({ ...form, [key]: value });

  const original = new Map(game.packages.map((p) => [p.id, JSON.stringify(p)]));
  const packDirty = (p: Package) => (p.id ? original.get(p.id) !== JSON.stringify(p) : p.label.trim() !== "");
  const gameDirty = isNew || JSON.stringify({ ...form, packages: [] }) !== JSON.stringify({ ...game, packages: [] }) || fieldsText !== fieldsToText(game.fields);
  const changed = (gameDirty ? 1 : 0) + packs.filter(packDirty).length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function close() {
    if (changed && !isNew && !window.confirm(tx("ยังไม่ได้บันทึก ปิดโดยไม่บันทึก?", "You have unsaved changes. Close without saving?"))) return;
    onClose();
  }

  async function saveAll() {
    setBusy(true);
    setError("");
    try {
      let id = game.id;
      if (gameDirty) {
        const result = await adminSaveGame({ data: { ...form, fieldsText, packages: undefined } });
        if (!result.ok) return setError(tx("ใส่ชื่อเกมก่อน", "Enter a game name"));
        id = result.id;
      }
      const problems: string[] = [];
      for (const pack of packs) {
        if (!packDirty(pack)) continue;
        const result = await adminSavePackage({ data: { ...pack, gameId: id } });
        if (!result.ok)
          problems.push(
            `${pack.label || tx("แพ็กใหม่", "new pack")}: ${
              result.error === "price" ? tx("ราคาต้องมากกว่า 0", "price must be above 0") : tx("ใส่ชื่อแพ็กเกจก่อน", "enter a name")
            }`,
          );
      }
      if (problems.length) {
        setError(problems.join(" · "));
        return;
      }
      await onSaved(tx(`บันทึก "${form.name}" แล้ว`, `Saved "${form.name}"`), id);
    } finally {
      setBusy(false);
    }
  }

  async function removeGame() {
    if (!window.confirm(tx(`ลบ "${game.name}" และแพ็กเกจทั้งหมด? ออเดอร์เก่ายังอยู่`, `Delete "${game.name}" and its packages? Old orders stay.`)))
      return;
    await adminDeleteGame({ data: { id: game.id } });
    await onDeleted(tx("ลบแล้ว", "Deleted"));
  }

  async function removePack(pack: Package) {
    if (!window.confirm(tx(`ลบ "${pack.label}"?`, `Delete "${pack.label}"?`))) return;
    await adminDeletePackage({ data: { id: pack.id } });
    setPacks((all) => all.filter((p) => p !== pack));
    await onRefresh(tx(`ลบ "${pack.label}" แล้ว`, `Deleted "${pack.label}"`));
  }

  return (
    <dialog
      ref={dialogRef}
      className="edit-dialog"
      aria-labelledby="edit-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="edit-dialog-head">
        <GameBadge game={{ ...form, badge: form.badge || "+" }} className="game-badge-sm" />
        <h2 id="edit-dialog-title">{isNew ? tx("เพิ่มเกมใหม่", "Add a game") : tx(`แก้ไข ${game.name}`, `Edit ${game.name}`)}</h2>
        <button className="edit-dialog-x" type="button" onClick={close} aria-label={tx("ปิด", "Close")}>
          ×
        </button>
      </header>
      <div className="edit-dialog-body">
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
          <label className="check">
            <input type="checkbox" checked={form.paused} onChange={(e) => set("paused", e.target.checked)} />
            🔧 {tx("ปิดปรับปรุง (โชว์เกมแต่ซื้อไม่ได้)", "Maintenance (shown, can't be bought)")}
          </label>
        </div>
        {!isNew ? (
          <div className="package-editor">
            <h3>{tx("แพ็กเกจและราคา", "Packages and prices")}</h3>
            <div className="package-scroll">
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
              {packs.map((pack, i) => (
                <PackageRow
                  key={pack.id || `new-${i}`}
                  pack={pack}
                  rates={rates}
                  dirty={packDirty(pack)}
                  onChange={(next) => setPacks((all) => all.map((p, j) => (j === i ? next : p)))}
                  onDelete={() => void removePack(pack)}
                />
              ))}
            </div>
            <button
              className="btn btn-sm"
              type="button"
              onClick={() => setPacks((all) => [...all, newPack(game.id, all.length + 1)])}
            >
              + {tx("เพิ่มแถวแพ็ก", "Add a pack row")}
            </button>
          </div>
        ) : (
          <p className="hint">{tx("บันทึกเกมก่อน แล้วเพิ่มแพ็กเกจได้ในหน้าต่างนี้", "Save the game first, then add its packs here")}</p>
        )}
      </div>
      <footer className="edit-dialog-foot">
        {error ? (
          <span className="edit-dialog-error" role="alert">
            {error}
          </span>
        ) : (
          <span className="muted">
            {changed
              ? tx(`มีการแก้ไข ${changed} รายการ ยังไม่ได้บันทึก`, `${changed} unsaved change(s)`)
              : tx("ยังไม่มีการแก้ไข", "No changes yet")}
          </span>
        )}
        {!isNew ? (
          <button className="btn btn-sm btn-danger" type="button" onClick={() => void removeGame()}>
            {tx("ลบเกม", "Delete game")}
          </button>
        ) : null}
        <button className="btn btn-sm" type="button" onClick={close}>
          {tx("ปิด", "Close")}
        </button>
        <button className="btn btn-primary" type="button" disabled={busy || !changed} onClick={() => void saveAll()}>
          {busy ? tx("กำลังบันทึก…", "Saving…") : isNew ? tx("เพิ่มเกม", "Add game") : tx("💾 บันทึก", "💾 Save")}
        </button>
      </footer>
    </dialog>
  );
}

function PackageRow({
  pack,
  rates,
  dirty,
  onChange,
  onDelete,
}: {
  pack: Package;
  rates: CostSettings;
  dirty: boolean;
  onChange: (pack: Package) => void;
  onDelete: () => void;
}) {
  const { tx } = useLang();
  const form = pack;
  const setForm = onChange;
  const isNew = !pack.id;

  return (
    <div className={`package-row ${dirty ? "is-dirty" : ""}`}>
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
        {!isNew ? (
          <button className="btn btn-sm btn-danger" type="button" onClick={onDelete}>
            {tx("ลบ", "Delete")}
          </button>
        ) : (
          <span className="muted">{tx("ใหม่", "new")}</span>
        )}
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
