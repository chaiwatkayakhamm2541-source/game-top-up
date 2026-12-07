import type { ComponentPropsWithoutRef, ReactNode } from "react";

/**
 * Marquee, adapted from Magic UI (MIT, see ./LICENSE.md).
 * Repeats its children in a row that scrolls forever. Copies after the first
 * are hidden from screen readers so the text is read once. CSS: `.mu-marquee*`.
 */
export function Marquee({
  children,
  repeat = 4,
  reverse = false,
  pauseOnHover = true,
  className = "",
  ...props
}: ComponentPropsWithoutRef<"div"> & { children: ReactNode; repeat?: number; reverse?: boolean; pauseOnHover?: boolean }) {
  const cls = ["mu-marquee", pauseOnHover ? "is-pausable" : "", reverse ? "is-reverse" : "", className].filter(Boolean).join(" ");
  return (
    <div {...props} className={cls}>
      {Array.from({ length: repeat }, (_, i) => (
        <div key={i} className="mu-marquee-track" aria-hidden={i > 0 ? true : undefined}>
          {children}
        </div>
      ))}
    </div>
  );
}
