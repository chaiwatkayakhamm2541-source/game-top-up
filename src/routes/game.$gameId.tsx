import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { blurFade } from "@/components/magic/blur-fade";
import { ShineBorder } from "@/components/magic/shine-border";
import { RazerLinkOrder } from "@/components/razer-link-order";
import { UidOrder } from "@/components/uid-order";
import { Baht, GameBadge, ShopShell } from "@/components/shop-shell";
import { useLang, usePageTitle } from "@/lib/i18n";
import { groupPacks } from "@/lib/shop/pack-display";
import { useShop } from "@/lib/shop/use-shop";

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
  const [packageId, setPackageId] = useState(initialPack ?? "");
  usePageTitle(game?.name ?? "ไม่พบเกม", game?.name ?? "Game not found");

  if (!game) {
    return (
      <ShopShell>
        <p className="card">{tx("ไม่พบเกมนี้", "This game was not found.")}</p>
        <Link to="/">{tx("กลับหน้าแรก", "Back to home")}</Link>
      </ShopShell>
    );
  }

  const groups = groupPacks(game.packages);
  const packageGrid = (
    <div className="pack-groups">
      {groups.map(({ category, packs }) => (
        <section key={category || "-"}>
          {category ? <h3 className="pack-cat">{category}</h3> : null}
          <div className="package-grid">
            {packs.map((pack, i) => (
              <label
                key={pack.id}
                className={`package mu-blur-fade ${pack.id === packageId ? "is-selected" : ""}`}
                style={blurFade(i, 0.03)}
              >
                <input
                  type="radio"
                  name="package"
                  value={pack.id}
                  checked={pack.id === packageId}
                  onChange={() => setPackageId(pack.id)}
                />
                {pack.id === packageId ? <ShineBorder width={2} duration={8} /> : null}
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
                "โอนเงิน → ส่งลิงค์ Razer Gold → แอดมินเติมให้ภายใน 15 นาที",
                "Pay → send a Razer Gold link → topped up within 15 minutes",
              )
            : tx(
                "เลือกแพ็ก → กรอก UID → โอนเงิน → แอดมินเติมเข้าไอดีให้",
                "Pick a pack → enter your UID → pay → we top up your account",
              )}
        </p>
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

  return (
    <ShopShell>
      {head}
      <UidOrder game={game} packageId={packageId} packageGrid={packageGrid} />
    </ShopShell>
  );
}
