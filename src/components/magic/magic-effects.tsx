import { useEffect } from "react";

/** Things that get the Magic UI "Ripple" on tap / click. The home game picker is left alone (owner). */
const RIPPLE = ".btn, .tabbar-item, .wallet-preset, .package, .qty-add, .auth-tabs button, .topnav a, .profile-link, .lang-btn, .wallet, .chat-send, .chat-starters button, .inbox-item, .contact-btn, .quick-item";
/** Things that get the Magic UI "Magic Card" spotlight that follows the pointer (mouse only). */
const SPOT = ".how-panel, .package, .wallet-preset, .profile-card, .profile-link, .chatapp-card";

/**
 * Page-wide Magic UI touches (MIT, see LICENSE.md), ported to a few DOM
 * listeners + CSS (`.mu-ripple*`, `--mx/--my` in src/styles.css):
 * - Ripple: a soft light ring spreads from the point you pressed.
 * - Magic Card: a faint ice-blue spotlight follows the mouse over cards.
 * Both are off for prefers-reduced-motion. Mounted once in __root.
 */
export function MagicEffects() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onDown = (e: PointerEvent) => {
      if (still.matches || e.button > 0) return;
      const host = (e.target as Element | null)?.closest<HTMLElement>(RIPPLE);
      if (!host || host.matches(":disabled, [aria-disabled='true']")) return;
      const r = host.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.2;
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      const box = document.createElement("span");
      box.className = "mu-ripple-box";
      const dot = document.createElement("span");
      dot.className = "mu-ripple";
      dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
      box.appendChild(dot);
      host.appendChild(box);
      const done = () => box.remove();
      dot.addEventListener("animationend", done, { once: true });
      window.setTimeout(done, 1200);
    };
    const hover = window.matchMedia("(hover: hover)");
    const onMove = (e: PointerEvent) => {
      if (!hover.matches || still.matches) return;
      const card = (e.target as Element | null)?.closest<HTMLElement>(SPOT);
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onMove);
    };
  }, []);
  return null;
}
