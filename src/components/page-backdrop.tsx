import { useShop } from "@/lib/shop/use-shop";

/**
 * Login page background (owner 2026-12-06): four slanted bands, one game
 * cover each, tilted with the slant, light black fade top and bottom.
 * Uses the games with the sharpest (tallest) covers first; covers come from
 * `games.image`. Upload a bigger cover (1000px+ tall) in /admin to make a band
 * sharper. Styles: `.backdrop*` in src/styles.css.
 */
const PREFERRED = ["sword-of-justice", "animo", "free-fire", "blood-strike"];
const BANDS = 4;

export function PageBackdrop() {
  const { games } = useShop();
  const withCover = games.filter((game) => game.image);
  const ranked = [
    ...PREFERRED.map((id) => withCover.find((game) => game.id === id)).filter((game) => game !== undefined),
    ...withCover.filter((game) => !PREFERRED.includes(game.id)),
  ].slice(0, BANDS);
  if (ranked.length === 0) return null;
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="backdrop-bands">
        {ranked.map((game) => (
          <div key={game.id} className="backdrop-band" style={{ backgroundImage: `url("${game.image}")` }} />
        ))}
      </div>
    </div>
  );
}
