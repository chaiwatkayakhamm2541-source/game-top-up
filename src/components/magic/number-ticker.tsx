import { useEffect, useRef, useState } from "react";

/**
 * Magic UI "Number Ticker" (MIT, see LICENSE.md), without the `motion` package:
 * the number counts from its last value to the new one (ease-out, ~0.9 s).
 * Shows the final value at once for prefers-reduced-motion.
 */
export function NumberTicker({ value, decimals = 2, className }: { value: number; decimals?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value) return setShown(value);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const eased = 1 - Math.pow(2, -10 * k);
      setShown(k >= 1 ? value : start + (value - start) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className={className}>
      {shown.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </span>
  );
}
