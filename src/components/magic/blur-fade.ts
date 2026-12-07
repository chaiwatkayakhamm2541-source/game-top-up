import type { CSSProperties } from "react";

/**
 * Blur Fade, adapted from Magic UI (MIT, see ./LICENSE.md) as CSS only:
 * add `className="mu-blur-fade"` and `style={blurFade(i)}` to stagger items.
 * Runs once on load; skipped under prefers-reduced-motion.
 */
export function blurFade(index = 0, step = 0.06, start = 0): CSSProperties {
  return { "--mu-delay": `${start + index * step}s` } as CSSProperties;
}
