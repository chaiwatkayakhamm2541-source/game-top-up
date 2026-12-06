import { useShop } from "@/lib/shop/use-shop";

/**
 * Fixed page background: one slanted band per game, each filled with that
 * game's cover (`games.image`), tilted along the slant, with a light black
 * fade at the top and bottom. Covers come from /admin → เกมและราคา, so a new
 * game shows up here on its own. Styles: `.backdrop*` in src/styles.css.
 */
export function PageBackdrop() {
  const { games } = useShop();
  const covers = games.map((game) => game.image).filter(Boolean);
  if (covers.length === 0) return null;
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="backdrop-bands">
        {covers.map((src, i) => (
          <div key={`${src}-${i}`} className="backdrop-band" style={{ backgroundImage: `url("${src}")` }} />
        ))}
      </div>
    </div>
  );
}
