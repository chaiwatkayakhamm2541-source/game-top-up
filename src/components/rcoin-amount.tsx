import type { ReactNode } from "react";
import { RCoin } from "@/components/space/globe";

/**
 * An R coin amount: the coin is exactly as tall as the digits (`height: 1em`),
 * and a long amount ends in "…" instead of pushing the layout (owner 2026-12-09).
 * The size comes from the parent's font-size (see `.rcoin` in styles.css).
 */
export function RCoinAmount({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`rcoin ${className}`}>
      <RCoin size={16} />
      <span className="amount">{children}</span>
    </span>
  );
}
