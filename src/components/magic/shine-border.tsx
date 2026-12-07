import type { CSSProperties } from "react";

/**
 * Shine Border, adapted from Magic UI (MIT, see ./LICENSE.md).
 * A light that slides around the parent's border. The parent needs
 * `position: relative` and a border-radius. CSS: `.mu-shine`.
 */
export function ShineBorder({
  width = 1,
  duration = 14,
  color = ["#ff5a6b", "#ffffff", "#dc2638"],
  className = "",
}: {
  width?: number;
  duration?: number;
  color?: string | string[];
  className?: string;
}) {
  const colors = Array.isArray(color) ? color.join(",") : color;
  const style = {
    "--mu-shine-width": `${width}px`,
    "--mu-shine-duration": `${duration}s`,
    backgroundImage: `radial-gradient(transparent,transparent,${colors},transparent,transparent)`,
  } as CSSProperties;
  return <span aria-hidden="true" className={`mu-shine ${className}`.trim()} style={style} />;
}
