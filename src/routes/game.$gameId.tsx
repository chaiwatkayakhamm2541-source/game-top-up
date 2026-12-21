import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { blurFade } from "@/components/magic/blur-fade";
import { ShineBorder } from "@/components/magic/shine-border";
import { RazerLinkOrder } from "@/components/razer-link-order";
import { UidOrder } from "@/components/uid-order";
import { NotFoundPage } from "@/components/not-found";
import { Baht, GameBadge, ShopShell } from "@/components/shop-shell";
import { QtyStepper } from "@/components/cart-button";
import { ContactAdmin } from "@/components/contact-admin";
import { PAUSED_TEXT } from "@/lib/shop/game-status";
import { cart, useCart } from "@/lib/shop/cart";
import { useLang, usePageTitle } from "@/lib/i18n";
import { groupPacks } from "@/lib/shop/pack-display";
import { AUTO_BADGE_TEXT, soldText } from "@/lib/shop/pack-sales";
import { useShop } from "@/lib/shop/use-shop";
import { shareMeta } from "@/lib/share-meta";
import { DEFAULT_SETTINGS } from "@/lib/shop/types";
import type { getShopData } from "@/lib/shop/store";

type RootData = Awaited<ReturnType<typeof getShopData>>;

export const Route = createFileRoute("/game/$gameId")({
  // pack = chosen pack; step = wizard step to reopen (set when coming back from /login).
  validateSearch: (search: Record<string, unknown>): { pack?: string; step?: number } => {
    const out: { pack?: string; step?: number } = {};
    if (typeof search.pack === "string" && search.pack) out.pack = search.pack.slice(0, 40);
    const step = Number(search.step);
    if (Number.isInteger(step) && step >= 2 && step <= 4) out.step = step;
    return out;
  },
  // Link-share card for this game (Discord, Facebook, LINE): its own 1200x630 picture
  // (games.share_image, /admin → เกมและราคา), else the shop's card. Overrides the root's tags.
  head: ({ matches, params }) => {
    const shop = matches[0]?.loaderData as RootData | undefined;
    const game = shop?.games.find((g) => g.id === params.gameId && g.active);
    if (!shop || !game) return {};
    const siteName = shop.settings.nameTh || DEFAULT_SETTINGS.nameTh;
    const title = `เติม ${game.name} - ${siteName}`;
    return {
      meta: [
        { title },
        { name: "description", content: `เติม ${game.name} ราคาถูก จ่าย QR พร้อมเพย์ ไม่ต้องสมัครสมาชิก ได้ของไว ที่ ${siteName}` },
        ...shareMeta({
          origin: shop.siteOrigin ?? "",
          siteName,
          title,
          description: `เติม ${game.name} ราคาถูก ได้ของไว ที่ ${siteName}`,
          image: game.shareImage,
          path: `/game/${game.id}`,
        }),
      ],
    };
  },
  component: GamePage,
});

function GamePage() {
  const { gameId } = Route.useParams();
  const { pack: initialPack, step: resumeStep } = Route.useSearch();
  const { findGame } = useShop();
  const game = findGame(gameId);
  const { tx } = useLang();
  const [packageId, setPackageId] = useState(initialPack ?? "");
  const { items: cartItems } = useCart();
  usePageTitle(game?.name ?? "ไม่พบเกม", game?.name ?? "Game not found");

  if (!game) return <NotFoundPage what="game" />;

  const groups = groupPacks(game.packages);
  const inCart = (packId: string) =>
    cartItems.find((item) => item.gameId === game.id && item.packageId === packId)?.qty ?? 0;
  const packageGrid = (
    <div className="pack-groups">
      {groups.map(({ category, packs }) => (
        <section key={category || "-"}>
          {category ? <h3 className="pack-cat">{category}</h3> : null}
          <div className="package-grid">
            {packs.map((pack, i) => (
              <div key={pack.id} className="package-item mu-blur-fade" style={blurFade(i, 0.03)}>
                <label className={`package ${pack.id === packageId ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="package"
                    value={pack.id}
                    checked={pack.id === packageId}
                    onChange={() => setPackageId(pack.id)}
                  />
                  {pack.id === packageId ? <ShineBorder width={2} duration={8} /> : null}
                  {pack.tag ? (
                    <span className={`pack-tag ${pack.tag === AUTO_BADGE_TEXT.pick.th ? "pack-tag-pick" : ""}`}>
                      {pack.tag === AUTO_BADGE_TEXT.best.th
                        ? tx(pack.tag, AUTO_BADGE_TEXT.best.en)
                        : pack.tag === AUTO_BADGE_TEXT.pick.th
                          ? tx(pack.tag, AUTO_BADGE_TEXT.pick.en)
                          : pack.tag}
                    </span>
                  ) : null}
                  {pack.image ? (
                    <img className="package-art" src={pack.image} alt="" loading="lazy" decoding="async" width={200} height={150} />
                  ) : null}
                  <span className="package-label">{pack.label}</span>
                  <span className="package-price">
                    <Baht value={pack.price} />
                    {pack.fullPrice ? (
                      <s className="package-full">
                        <Baht value={pack.fullPrice} />
                      </s>
                    ) : null}
                  </span>
                  {pack.sold ? (
                    <span className="package-sold">
                      {tx(`ขายแล้ว ${soldText(pack.sold)} แพ็ก`, `${soldText(pack.sold)} sold`)}
                    </span>
                  ) : null}
                </label>
                {game.paused ? null : (
                  <QtyStepper
                    qty={inCart(pack.id)}
                    label={pack.label}
                    onChange={(delta) => cart.add(game.id, pack.id, delta)}
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
  const head = (
    <div className="game-head">
      <GameBadge game={game} className="game-badge-lg" />
      <div>
        <h1>{game.name}</h1>
        <p className="muted">
          {game.topupUrl
            ? tx(
                "เลือกแพ็ก → วางลิงก์ Razer Gold → โอนเงิน → แอดมินเติมให้ภายใน 15 นาที",
                "Pick a pack → paste a Razer Gold link → pay → topped up within 15 minutes",
              )
            : game.topupType === "idpass"
              ? tx(
                  "เลือกแพ็ก → กรอกข้อมูลบัญชี → โอนเงิน → แอดมินล็อกอินเติมให้",
                  "Pick a pack → enter your account → pay → we sign in and top up",
                )
              : tx(
                "เลือกแพ็ก → กรอก UID → โอนเงิน → แอดมินเติมเข้าไอดีให้",
                "Pick a pack → enter your UID → pay → we top up your account",
              )}
        </p>
      </div>
    </div>
  );

  const cartPacks = cartItems.reduce((sum, item) => sum + item.qty, 0);
  const cartBar = cartPacks ? (
    <Link to="/cart" className="cart-bar">
      <span>
        {tx(`ในตะกร้า ${cartPacks} แพ็ก`, `${cartPacks} pack(s) in your cart`)}
      </span>
      <b>{tx("ไปจ่ายรวม QR เดียว", "Pay all with one QR")} →</b>
    </Link>
  ) : null;

  // "ปิดปรับปรุง" (owner 2026-12-13): the game and its packs stay on show, but nothing can be picked or bought.
  if (game.paused) {
    return (
      <ShopShell>
        {head}
        <div className="card paused-card" role="status">
          <span className="paused-icon" aria-hidden="true">🔧</span>
          <div>
            <strong>{tx("ปิดปรับปรุงชั่วคราว", "Closed for maintenance")}</strong>
            <p>{tx(PAUSED_TEXT.th, PAUSED_TEXT.en)}</p>
          </div>
          <ContactAdmin className="btn btn-sm">{tx("สอบถามแอดมิน", "Ask us")}</ContactAdmin>
        </div>
        <div className="card pack-paused" inert aria-hidden="true">
          {packageGrid}
        </div>
      </ShopShell>
    );
  }

  if (game.topupUrl) {
    return (
      <ShopShell>
        {head}
        {cartBar}
        <RazerLinkOrder game={game} packageId={packageId} packageGrid={packageGrid} resumeStep={resumeStep} />
      </ShopShell>
    );
  }

  return (
    <ShopShell>
      {head}
      {cartBar}
      <UidOrder game={game} packageId={packageId} packageGrid={packageGrid} resumeStep={resumeStep} />
    </ShopShell>
  );
}
