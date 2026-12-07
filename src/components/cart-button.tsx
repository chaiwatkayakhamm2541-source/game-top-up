import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { cartCount, useCart } from "@/lib/shop/cart";

/** Shopping-trolley icon next to the R coin, with the item count; pops "+1" on every add. */
export function CartButton() {
  const { tx } = useLang();
  const { items, bumps } = useCart();
  const count = cartCount(items);
  return (
    <Link
      to="/cart"
      className="cart-btn"
      aria-label={tx(`ตะกร้า ${count} ชิ้น`, `Cart, ${count} items`)}
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path
          d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2l1.6-6.8H6.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="9.6" cy="19.6" r="1.6" fill="currentColor" />
        <circle cx="17.2" cy="19.6" r="1.6" fill="currentColor" />
      </svg>
      {count ? <span className="cart-count">{count > 99 ? "99+" : count}</span> : null}
      {bumps ? (
        <span key={bumps} className="cart-plus" aria-hidden="true">
          +1
        </span>
      ) : null}
    </Link>
  );
}

/** − n + stepper for one pack. At 0 it shows a single "ใส่ตะกร้า" button. */
export function QtyStepper({
  qty,
  onChange,
  label,
}: {
  qty: number;
  onChange: (delta: number) => void;
  label: string;
}) {
  const { tx } = useLang();
  if (!qty) {
    return (
      <button
        type="button"
        className="qty-add"
        onClick={() => onChange(1)}
        aria-label={tx(`ใส่ ${label} ลงตะกร้า`, `Add ${label} to cart`)}
      >
        + {tx("ใส่ตะกร้า", "Add to cart")}
      </button>
    );
  }
  return (
    <span className="qty" role="group" aria-label={tx(`จำนวน ${label}`, `Quantity of ${label}`)}>
      <button type="button" onClick={() => onChange(-1)} aria-label={tx("ลด 1", "One less")}>
        −
      </button>
      <output aria-live="polite">{qty}</output>
      <button
        type="button"
        onClick={() => onChange(1)}
        disabled={qty >= 99}
        aria-label={tx("เพิ่ม 1", "One more")}
      >
        +
      </button>
    </span>
  );
}
