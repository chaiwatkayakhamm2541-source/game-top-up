import { PAUSED_BADGE, PAUSED_TEXT } from "@/lib/shop/game-status";
import { BUSY_TEXT } from "@/lib/rate-limit";
import { LoginLink } from "@/components/login-link";
import { readDraft, writeDraft } from "@/lib/form-draft";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { QtyStepper } from "@/components/cart-button";
import { Baht, GameBadge, ShopShell } from "@/components/shop-shell";
import { SignInGate } from "@/lib/auth/gates";
import { ensureGuestSession } from "@/lib/auth/client";
import { useLang, usePageTitle } from "@/lib/i18n";
import { cart, cartCount, useCart } from "@/lib/shop/cart";
import { checkFieldValues, gameFields, hasSecretField } from "@/lib/shop/game-fields";
import { GameFieldInput } from "@/components/game-field-input";
import { checkoutCart } from "@/lib/shop/orders";
import { PayMethodPicker, type PayMethod } from "@/components/coin-pay";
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
  // Pay with one QR (default) or R coin (owner 2026-12-11).
  const [method, setMethod] = useState<PayMethod>("qr");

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
  const filled = uidGames.every(
    (game) => checkFieldValues(gameFields(game), valuesOf(game)) !== null,
  );
  // Outside open hours the cart fills up but cannot be paid (owner 2026-12-08).
  const hours = useShopHours();
  // A game switched to "ปิดปรับปรุง" stays in the cart but blocks paying (owner 2026-12-13).
  const pausedGames = [...byGame.values()].map((list) => list[0].game).filter((g) => g.paused);
  const ready = lines.length > 0 && filled && confirmed && hours.open && !pausedGames.length;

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
            : result.error === "paused"
              ? tx(PAUSED_TEXT.th, PAUSED_TEXT.en)
              : result.error === "secret"
                ? tx(
                    "ตอนนี้รับรหัสผ่านเกมไม่ได้ ทักแชทแอดมินก่อนนะครับ",
                    "We can't take game passwords right now. Please chat with us.",
                  )
                : result.error === "player"
                  ? tx("กรอกข้อมูลไอดีให้ครบทุกเกม", "Fill in the account details for every game")
                  : result.error === "package"
                    ? tx(
                        "มีแพ็กที่ปิดขายไปแล้ว ลองโหลดหน้าใหม่",
                        "A pack is no longer on sale. Reload the page.",
                      )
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
                    {game.paused ? (
                      <span className="paused-chip">🔧 {tx(PAUSED_BADGE.th, PAUSED_BADGE.en)}</span>
                    ) : null}
                  </header>
                  {game.paused ? (
                    <p className="paused-note" role="alert">
                      {tx(
                        "เกมนี้ปิดปรับปรุงชั่วคราว ลบแพ็กของเกมนี้ออกก่อน (กด −) แล้วจ่ายเกมอื่นได้ตามปกติ",
                        "This game is closed for maintenance. Remove its packs (press −) to pay for the rest.",
                      )}
                    </p>
                  ) : null}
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
                          <GameFieldInput
                            key={`${field.label}-${i}`}
                            field={field}
                            value={valuesOf(game)[i]}
                            onChange={set}
                          />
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
            {pausedGames.length ? (
              <p className="paused-note" role="alert">
                {tx(
                  `${pausedGames.map((g) => g.name).join(", ")} ปิดปรับปรุงชั่วคราว ลบออกจากตะกร้าก่อนจ่าย`,
                  `${pausedGames.map((g) => g.name).join(", ")} is closed for maintenance. Remove it to pay.`,
                )}
              </p>
            ) : null}
            <SignInGate allowGuest fallback={<GuestCheckoutStart />}>
              <PayMethodPicker
                price={total}
                method={method}
                onMethod={setMethod}
                disabled={!ready}
                onPay={async () => {
                  const r = await checkoutCart({
                    data: {
                      lines: lines.map((l) => ({
                        gameId: l.game.id,
                        packageId: l.pack.id,
                        qty: l.qty,
                      })),
                      fields: Object.fromEntries(uidGames.map((g) => [g.id, valuesOf(g)])),
                      payWith: "rcoin",
                    },
                  });
                  if (r.ok) {
                    cart.clear();
                    void navigate({ to: "/order/$orderId", params: { orderId: r.id } });
                    return { ok: true, id: r.id };
                  }
                  return { ok: false, error: r.error, balance: "balance" in r ? r.balance : null };
                }}
              />
              {method === "rcoin" ? null : (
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
                      : pausedGames.length
                        ? tx("มีเกมปิดปรับปรุงในตะกร้า", "A game in your cart is closed")
                        : tx("จ่ายรวม QR เดียว", "Pay all with one QR")}{" "}
                  · <Baht value={total} />
                </button>
              )}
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

/** Guest checkout (plan item 3, 2026-12-21): pay the cart without signing up. */
function GuestCheckoutStart() {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="guest-start">
      <button
        type="button"
        className="btn btn-primary btn-lg"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await ensureGuestSession();
          setBusy(false);
          setFailed(!ok);
        }}
      >
        {busy
          ? tx("กำลังเตรียม…", "Getting ready…")
          : tx("สั่งซื้อเลย (ไม่ต้องสมัคร)", "Check out (no sign-up)")}
      </button>
      {failed ? (
        <p className="hint">
          {tx(
            "ตอนนี้สั่งแบบไม่สมัครไม่ได้ เข้าสู่ระบบเพื่อจ่ายต่อ",
            "Guest checkout is busy right now. Sign in to pay.",
          )}
        </p>
      ) : null}
      <LoginLink className="guest-note-link">{tx("หรือเข้าสู่ระบบ", "or sign in")}</LoginLink>
    </div>
  );
}
