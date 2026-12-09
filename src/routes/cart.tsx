import { BUSY_TEXT } from "@/lib/rate-limit";
import { LoginLink } from "@/components/login-link";
import { readDraft, writeDraft } from "@/lib/form-draft";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { QtyStepper } from "@/components/cart-button";
import { Baht, GameBadge, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { useLang, usePageTitle } from "@/lib/i18n";
import { cart, cartCount, useCart } from "@/lib/shop/cart";
import { gameFields, hasSecretField } from "@/lib/shop/game-fields";
import { checkoutCart } from "@/lib/shop/orders";
import { CLOSED_TEXT } from "@/lib/shop/shop-hours";
import { useShopHours } from "@/lib/shop/use-shop-hours";
import { ShopClosedNotice } from "@/components/shop-hours";
import type { Game, Package } from "@/lib/shop/types";
import { useShop } from "@/lib/shop/use-shop";

export const Route = createFileRoute("/cart")({ component: CartPage });

type Line = { game: Game; pack: Package; qty: number };

/**
 * Cart (owner 2026-12-07): every pack the customer added, from any game, paid
 * together with one QR and one order number. UID games ask their boxes once
 * per game here; link games ask one Razer link per pack after paying.
 */
function CartPage() {
  const { tx } = useLang();
  usePageTitle("ตะกร้า", "Cart");
  const { games } = useShop();
  const { items } = useCart();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<string, string[]>>({});
  const [confirmed, setConfirmed] = useState(false);
  // Keep the UID boxes if the customer leaves to sign in and comes back.
  const restored = useRef(false);
  useEffect(() => {
    const draft = readDraft<{ values: Record<string, string[]>; confirmed: boolean }>("cart");
    if (draft && draft.values && typeof draft.values === "object") {
      setValues(draft.values);
      setConfirmed(Boolean(draft.confirmed));
    }
    restored.current = true;
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    // Passwords (ID/PASS games) are never written to the browser's storage.
    const safe = Object.fromEntries(
      Object.entries(values).map(([gameId, list]) => {
        const fields = games.find((g) => g.id === gameId)?.fields ?? [];
        return [gameId, list.map((v, i) => (fields[i]?.secret ? "" : v))];
      }),
    );
    writeDraft("cart", { values: safe, confirmed });
  }, [values, confirmed, games]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Prices always come from the live catalog; packs that are gone drop out.
  const lines: Line[] = items.flatMap((item) => {
    const game = games.find((g) => g.id === item.gameId);
    const pack = game?.packages.find((p) => p.id === item.packageId);
    return game && pack ? [{ game, pack, qty: item.qty }] : [];
  });
  const byGame = new Map<string, Line[]>();
  for (const line of lines) byGame.set(line.game.id, [...(byGame.get(line.game.id) ?? []), line]);
  const total = Math.round(lines.reduce((sum, l) => sum + l.pack.price * l.qty, 0) * 100) / 100;
  const uidGames = [...byGame.values()].map((list) => list[0].game).filter((g) => !g.topupUrl);
  const linkCount = lines.filter((l) => l.game.topupUrl).reduce((sum, l) => sum + l.qty, 0);

  const valuesOf = (game: Game) => values[game.id] ?? gameFields(game).map(() => "");
  const filled = uidGames.every((game) =>
    valuesOf(game).every(
      (v, i) =>
        v.trim() &&
        (!gameFields(game)[i].options.length || gameFields(game)[i].options.includes(v)),
    ),
  );
  // Outside open hours the cart fills up but cannot be paid (owner 2026-12-08).
  const hours = useShopHours();
  const ready = lines.length > 0 && filled && confirmed && hours.open;

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const result = await checkoutCart({
        data: {
          lines: lines.map((l) => ({ gameId: l.game.id, packageId: l.pack.id, qty: l.qty })),
          fields: Object.fromEntries(uidGames.map((g) => [g.id, valuesOf(g)])),
        },
      });
      if (result.ok) {
        cart.clear();
        void navigate({ to: "/order/$orderId", params: { orderId: result.id } });
        return;
      }
      setError(
        result.error === "busy"
          ? tx(BUSY_TEXT.th, BUSY_TEXT.en)
          : result.error === "closed"
          ? tx(CLOSED_TEXT.th, CLOSED_TEXT.en)
          : result.error === "secret"
          ? tx("ตอนนี้รับรหัสผ่านเกมไม่ได้ ทักแชทแอดมินก่อนนะครับ", "We can't take game passwords right now. Please chat with us.")
          : result.error === "player"
          ? tx("กรอกข้อมูลไอดีให้ครบทุกเกม", "Fill in the account details for every game")
          : result.error === "package"
            ? tx(
                "มีแพ็กที่ปิดขายไปแล้ว ลองโหลดหน้าใหม่",
                "A pack is no longer on sale. Reload the page.",
              )
            : result.error === "pay"
              ? tx("สร้าง QR ไม่สำเร็จ ลองอีกครั้ง", "Couldn't make the QR. Try again.")
              : tx("ตะกร้าว่าง", "Your cart is empty"),
      );
    } catch {
      setError(tx("ส่งไม่สำเร็จ ลองอีกครั้ง", "Couldn't send. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ShopShell>
      <h1 className="section-title">
        {tx("ตะกร้า", "Cart")}{" "}
        {cartCount(items) ? <small className="muted">({cartCount(items)})</small> : null}
      </h1>
      {!lines.length ? (
        <div className="card empty-card">
          <p>{tx("ยังไม่มีของในตะกร้า", "Your cart is empty.")}</p>
          <Link to="/" hash="games" className="btn btn-primary">
            {tx("เลือกเกม", "Choose a game")}
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-games">
            {[...byGame.values()].map((list) => {
              const game = list[0].game;
              return (
                <section key={game.id} className="card cart-game">
                  <header className="cart-game-head">
                    <GameBadge game={game} />
                    <Link to="/game/$gameId" params={{ gameId: game.id }}>
                      <strong>{game.name}</strong>
                    </Link>
                  </header>
                  <ul className="cart-lines">
                    {list.map(({ pack, qty }) => (
                      <li key={pack.id}>
                        <span className="cart-pack">
                          {pack.label}
                          <small className="muted">
                            <Baht value={pack.price} /> / {tx("แพ็ก", "pack")}
                          </small>
                        </span>
                        <QtyStepper
                          qty={qty}
                          label={pack.label}
                          onChange={(d) => cart.add(game.id, pack.id, d)}
                        />
                        <b className="cart-sum">
                          <Baht value={pack.price * qty} />
                        </b>
                      </li>
                    ))}
                  </ul>
                  {game.topupUrl ? (
                    <p className="hint">
                      {tx(
                        "เกมนี้ใช้ลิงค์ Razer Gold: จ่ายเงินแล้วค่อยวางลิงค์ทีละแพ็กในหน้าออเดอร์",
                        "This game uses Razer Gold links: after paying, paste one link per pack on the order page.",
                      )}
                    </p>
                  ) : (
                    <div className="cart-fields">
                      {hasSecretField(gameFields(game)) ? (
                        <p className="hint">
                          🔒{" "}
                          {tx(
                            "รหัสผ่านถูกเข้ารหัส แอดมินเท่านั้นที่ดูได้ และลบทิ้งเมื่อเติมเสร็จ แนะนำเปลี่ยนรหัสหลังเติม",
                            "Your password is encrypted, only an admin can open it, and it is deleted after the top-up. We suggest changing it afterwards.",
                          )}
                        </p>
                      ) : null}
                      {gameFields(game).map((field, i) => {
                        const set = (v: string) =>
                          setValues((all) => {
                            const next = [...valuesOf(game)];
                            next[i] = v;
                            return { ...all, [game.id]: next };
                          });
                        return (
                          <label key={`${field.label}-${i}`} className="field">
                            {field.label}
                            {field.options.length ? (
                              <select
                                value={valuesOf(game)[i]}
                                onChange={(e) => set(e.target.value)}
                              >
                                <option value="">{tx("เลือก", "Choose")}…</option>
                                {field.options.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={valuesOf(game)[i]}
                                onChange={(e) => set(e.target.value)}
                                placeholder={field.placeholder}
                                type={field.secret ? "password" : "text"}
                                autoComplete={field.secret ? "new-password" : "off"}
                                spellCheck={false}
                                maxLength={field.secret ? 128 : 64}
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <aside className="card cart-total">
            <h2>{tx("สรุปยอด", "Summary")}</h2>
            <dl>
              <dt>{tx("จำนวน", "Items")}</dt>
              <dd>
                {cartCount(items)} {tx("แพ็ก", "packs")}
              </dd>
              <dt>{tx("ยอดรวม", "Total")}</dt>
              <dd className="total">
                <Baht value={total} />
              </dd>
            </dl>
            {linkCount ? (
              <p className="hint">
                {tx(
                  `หลังจ่ายเงิน ต้องวางลิงค์ Razer Gold ${linkCount} ลิงค์`,
                  `After paying, paste ${linkCount} Razer Gold link(s).`,
                )}
              </p>
            ) : null}
            <label className="confirm-check">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={!filled}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                {tx(
                  "ฉันยืนยันว่าข้อมูลถูกต้อง ร้านจะเติมตามที่กรอก เติมผิดไอดีแล้วเรียกคืนไม่ได้",
                  "I confirm the details are correct. We top up exactly what you enter and a wrong ID can't be refunded.",
                )}
              </span>
            </label>
            {!hours.open ? <ShopClosedNotice {...hours} /> : null}
            <SignInGate
              fallback={
                <LoginLink className="btn btn-primary btn-lg">
                  {tx("เข้าสู่ระบบเพื่อจ่ายเงิน", "Sign in to pay")}
                </LoginLink>
              }
            >
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={!ready || busy}
                onClick={() => void pay()}
              >
                {busy
                  ? tx("กำลังสร้าง QR…", "Making the QR…")
                  : !hours.open
                    ? tx("ร้านปิด ชำระได้เมื่อร้านเปิด", "Closed: pay when we open")
                    : tx("จ่ายรวม QR เดียว", "Pay all with one QR")}{" "}
                · <Baht value={total} />
              </button>
            </SignInGate>
            {!filled ? (
              <p className="hint">
                {tx("กรอกไอดีของทุกเกมให้ครบก่อน", "Fill in the account for every game first")}
              </p>
            ) : null}
            {error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="button" className="link-btn" onClick={() => cart.clear()}>
              {tx("ล้างตะกร้า", "Empty the cart")}
            </button>
          </aside>
        </div>
      )}
    </ShopShell>
  );
}
