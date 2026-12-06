import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { RazerLinkOrder } from "@/components/razer-link-order";
import { Baht, GameBadge, ShopShell } from "@/components/shop-shell";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLang, usePageTitle } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { createOrder } from "@/lib/shop/orders";

export const Route = createFileRoute("/game/$gameId")({
  validateSearch: (search: Record<string, unknown>): { pack?: string } =>
    typeof search.pack === "string" && search.pack ? { pack: search.pack.slice(0, 40) } : {},
  component: GamePage,
});

function GamePage() {
  const { gameId } = Route.useParams();
  const { pack: initialPack } = Route.useSearch();
  const { findGame } = useShop();
  const game = findGame(gameId);
  const { tx } = useLang();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const [packageId, setPackageId] = useState(initialPack ?? "");
  const [playerId, setPlayerId] = useState("");
  const [serverId, setServerId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  usePageTitle(game?.name ?? "ไม่พบเกม", game?.name ?? "Game not found");

  if (!game) {
    return (
      <ShopShell>
        <p className="card">{tx("ไม่พบเกมนี้", "This game was not found.")}</p>
        <Link to="/">{tx("กลับหน้าแรก", "Back to home")}</Link>
      </ShopShell>
    );
  }

  const selected = game.packages.find((p) => p.id === packageId) ?? null;
  const packageGrid = (
    <div className="package-grid">
      {game.packages.map((pack) => (
        <label key={pack.id} className={`package ${pack.id === packageId ? "is-selected" : ""}`}>
          <input
            type="radio"
            name="package"
            value={pack.id}
            checked={pack.id === packageId}
            onChange={() => setPackageId(pack.id)}
          />
          {pack.tag ? <span className="pack-tag">{pack.tag}</span> : null}
          <span className="package-label">{pack.label}</span>
          <span className="package-price">
            <Baht value={pack.price} />
            {pack.fullPrice ? (
              <s className="package-full">
                <Baht value={pack.fullPrice} />
              </s>
            ) : null}
          </span>
        </label>
      ))}
    </div>
  );
  const head = (
    <div className="game-head">
      <GameBadge game={game} className="game-badge-lg" />
      <div>
        <h1>{game.name}</h1>
        {game.topupUrl ? (
          <p className="muted">
            {tx(
              "โอนเงิน → ส่งลิงค์ Razer Gold → แอดมินเติมให้ภายใน 15 นาที",
              "Pay → send a Razer Gold link → topped up within 15 minutes",
            )}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (game.topupUrl) {
    return (
      <ShopShell>
        {head}
        <RazerLinkOrder game={game} packageId={packageId} packageGrid={packageGrid} />
      </ShopShell>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!game) return;
    setError("");
    if (!selected) return setError(tx("เลือกแพ็กเกจก่อน", "Pick a package first"));
    if (!playerId.trim()) return setError(tx("กรอกไอดีผู้เล่น", "Enter your player ID"));
    if (game.needsServer && !serverId.trim()) return setError(tx("กรอกเซิร์ฟเวอร์", "Enter your server"));
    setBusy(true);
    try {
      const result = await createOrder({
        data: { gameId: game.id, packageId: selected.id, playerId, serverId },
      });
      if (result.ok) await navigate({ to: "/order/$orderId", params: { orderId: result.id } });
      else setError(tx("สร้างออเดอร์ไม่สำเร็จ ลองอีกครั้ง", "Could not create the order. Try again."));
    } catch {
      setError(tx("สร้างออเดอร์ไม่สำเร็จ ลองอีกครั้ง", "Could not create the order. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ShopShell>
      {head}
      <form className="order-form" onSubmit={onSubmit}>
        <fieldset className="card">
          <legend>{tx("1. เลือกแพ็กเกจ", "1. Choose a package")}</legend>
          {packageGrid}
        </fieldset>
        <fieldset className="card">
          <legend>{tx("2. ข้อมูลผู้เล่น", "2. Player details")}</legend>
          <label className="field">
            {tx(game.playerIdLabelTh, game.playerIdLabelEn)}
            <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} inputMode="text" autoComplete="off" />
          </label>
          {game.needsServer ? (
            <label className="field">
              {tx("เซิร์ฟเวอร์ / โซน", "Server / zone")}
              <input value={serverId} onChange={(e) => setServerId(e.target.value)} autoComplete="off" />
            </label>
          ) : null}
          <p className="hint">
            {tx("ตรวจไอดีให้ถูกก่อนจ่าย ร้านเติมตามไอดีที่กรอก", "Double-check your ID. We top up exactly the ID you enter.")}
          </p>
        </fieldset>
        <div className="card order-summary">
          <div>
            <span className="muted">{tx("ยอดชำระ", "Total")}</span>
            <strong className="total">{selected ? <Baht value={selected.price} /> : "—"}</strong>
          </div>
          {user ? (
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? tx("กำลังสร้างออเดอร์…", "Creating order…") : tx("ไปหน้าชำระเงิน", "Go to payment")}
            </button>
          ) : isPending ? null : (
            <Link to="/login" className="btn btn-primary">
              {tx("เข้าสู่ระบบเพื่อสั่งซื้อ", "Sign in to order")}
            </Link>
          )}
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </ShopShell>
  );
}
