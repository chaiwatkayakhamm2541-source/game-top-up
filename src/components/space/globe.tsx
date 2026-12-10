import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Night Earth behind the home hero (owner 2026-12-07): city lights, slow spin,
 * no arcs, no sun. Built on `cobe` (MIT, the library behind Magic UI's Globe).
 *
 * Kept light so the page never stutters: cobe loads only in the browser after
 * the page is up, 30 fps cap, pixel ratio <= 1.5, it pauses when the hero is
 * off screen or the tab is hidden, and shows one still frame when the visitor
 * turns motion off. It runs on the visitor's device, never on the server.
 */

// [lat, lng, size] — Thailand and big cities around it, plus a few far ones.
const CITIES: [number, number, number][] = [
  [13.75, 100.5, 0.07], [18.79, 98.98, 0.03], [7.88, 98.39, 0.025], [16.43, 102.83, 0.025], [12.93, 100.88, 0.03],
  [14.97, 102.1, 0.02], [7.0, 100.47, 0.02], [1.35, 103.82, 0.05], [3.14, 101.69, 0.045], [-6.2, 106.85, 0.06],
  [-7.25, 112.75, 0.04], [14.6, 120.98, 0.05], [10.31, 123.89, 0.025], [10.82, 106.63, 0.05], [21.03, 105.85, 0.045],
  [16.05, 108.2, 0.025], [11.56, 104.92, 0.03], [16.87, 96.2, 0.035], [17.97, 102.63, 0.02], [22.32, 114.17, 0.055],
  [23.13, 113.26, 0.06], [31.23, 121.47, 0.07], [39.9, 116.4, 0.07], [30.57, 104.07, 0.05], [29.56, 106.55, 0.05],
  [34.34, 108.94, 0.04], [30.59, 114.3, 0.05], [25.03, 121.56, 0.05], [37.57, 126.98, 0.06], [35.1, 129.04, 0.03],
  [35.68, 139.69, 0.08], [34.69, 135.5, 0.05], [43.06, 141.35, 0.03], [28.61, 77.21, 0.07], [19.08, 72.88, 0.07],
  [12.97, 77.59, 0.05], [13.08, 80.27, 0.05], [22.57, 88.36, 0.06], [23.81, 90.41, 0.06], [24.86, 67.0, 0.05],
  [31.55, 74.34, 0.05], [6.93, 79.86, 0.03], [27.7, 85.32, 0.03], [25.2, 55.27, 0.05], [24.71, 46.68, 0.04],
  [35.69, 51.39, 0.05], [-33.87, 151.21, 0.05], [-37.81, 144.96, 0.04], [-31.95, 115.86, 0.03], [30.04, 31.24, 0.05],
  [41.01, 28.98, 0.05], [55.75, 37.62, 0.05], [51.51, -0.13, 0.05], [48.86, 2.35, 0.05],
];

/** Scroll follow: the globe moves down this share of the scroll, and turns this many radians per px. */
const FOLLOW = 0.4;
const SPIN_PER_PX = 0.0012;
/** Page globe: rises this share of the scroll, at most this share of the screen height. */
const PAGE_LIFT = 0.12;
const PAGE_LIFT_MAX = 0.16;

/** placement "bottom" = Earth rises from the bottom centre (studio layout sample, owner 2026-12-10). */
export function SpaceGlobe({ placement = "right" }: { placement?: "right" | "bottom" | "page" } = {}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let cancelled = false;
    let destroy = () => {};

    // The home page uses the photo-real Earth (three.js + NASA pictures,
    // owner 2026-12-10); the preview samples keep the dotted cobe globe.
    const realEarth = placement === "page";
    void Promise.all([realEarth ? null : import("cobe"), realEarth ? import("./real-earth") : null]).then(([cobe, real]) => {
      if (cancelled) return;
      const small = window.innerWidth < 760;
      const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
      // Big globe; only its top cap shows, like Earth seen from orbit.
      const layout = () => {
        const bw = box.clientWidth;
        const bh = box.clientHeight;
        const bottom = placement !== "right";
        const size = bottom ? Math.min(bw * (small ? 2.2 : 1.15), 1800) : Math.min(bw * (small ? 2.1 : 1.3), 2100);
        Object.assign(canvas.style, {
          width: `${size}px`,
          height: `${size}px`,
          left: `${bottom ? bw * 0.5 : bw * (small ? 0.36 : 0.62)}px`,
          top: `${placement === "page" ? bh - size * (small ? 0.33 : 0.26) : bottom ? bh - size * (small ? 0.42 : 0.3) : bh * (small ? 0.62 : 0.4)}px`,
        });
        return size;
      };
      let size = layout();
      let phi = 2.96; // Thailand on the visible cap
      let gdpr = dpr;
      let globe: { update(o: { phi?: number; width?: number; height?: number }): void; destroy(): void };
      try {
        if (real) {
          // Keep the drawing buffer under ~2400 px a side on big screens.
          gdpr = Math.min(dpr, 2400 / size);
          const earth = real.createRealEarth(canvas, { dpr: gdpr, small, phi, size });
          globe = earth;
          void earth.ready.then(
            () => !cancelled && canvas.classList.add("is-ready"),
            () => undefined, // pictures failed to load: stay hidden, stars only
          );
        } else if (cobe) globe = cobe.default(canvas, {
          devicePixelRatio: dpr,
          width: size * dpr,
          height: size * dpr,
          phi,
          theta: -0.6,
          dark: 1,
          diffuse: 1.1,
          mapSamples: small ? 12000 : 20000,
          mapBrightness: 2.4,
          mapBaseBrightness: 0.02,
          baseColor: [0.09, 0.11, 0.2],
          markerColor: [1, 0.72, 0.32],
          glowColor: [0.35, 0.55, 1],
          markers: CITIES.map(([lat, lng, s]) => ({ location: [lat, lng], size: s * (small ? 0.16 : 0.1) })),
        });
      } catch {
        return; // no WebGL: the hero keeps its stars only
      }
      if (!real) canvas.classList.add("is-ready");

      let visible = true;
      let last = 0;
      let frame = 0;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const seen = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
      });
      seen.observe(box);
      // Scroll follow (owner 2026-12-10, "bottom" only): as the page scrolls
      // down the Earth slides down with it (slower than the page, so it stays
      // in view longer) and turns with the scroll. Transform only, set once per
      // frame from a passive listener; off for reduced motion.
      // "page" (owner 2026-12-10, "เลื่อนลงแล้วลูกโลกไม่ลงมาตาม"): the globe is
      // fixed behind the whole home page, so it stays on screen all the way
      // down; it rises a little and keeps turning with the scroll.
      const page = placement === "page";
      const follow = placement !== "right" && !still;
      let scrolled = 0; // px the hero has moved up past the top of the screen
      let shownPhi = phi;
      let moveFrame = 0;
      const place = () => {
        moveFrame = 0;
        if (page) {
          scrolled = Math.max(0, window.scrollY);
          const lift = Math.min(scrolled * PAGE_LIFT, box.clientHeight * PAGE_LIFT_MAX);
          canvas.style.transform = `translate3d(-50%, ${(-lift).toFixed(1)}px, 0)`;
          return;
        }
        const top = box.getBoundingClientRect().top;
        scrolled = Math.max(0, Math.min(-top, box.clientHeight));
        canvas.style.transform = `translate3d(-50%, ${(scrolled * FOLLOW).toFixed(1)}px, 0)`;
      };
      const onScroll = () => {
        if (!moveFrame) moveFrame = requestAnimationFrame(place);
      };
      if (follow) {
        place();
        window.addEventListener("scroll", onScroll, { passive: true });
      }
      const tick = (t: number) => {
        if (visible && !document.hidden && t - last > 33) {
          phi += 0.0009;
          // Ease towards the scroll-driven angle so a fast flick still turns smoothly.
          const target = phi + scrolled * SPIN_PER_PX;
          shownPhi += (target - shownPhi) * 0.25;
          globe.update({ phi: shownPhi });
          last = t;
        }
        frame = requestAnimationFrame(tick);
      };
      if (!still) frame = requestAnimationFrame(tick);
      let lastWidth = window.innerWidth;
      const onResize = () => {
        // Phones resize on every scroll as the address bar hides: only a new
        // width needs a new globe size (the page box uses 100lvh, so it stays).
        if (page && window.innerWidth === lastWidth) return;
        lastWidth = window.innerWidth;
        size = layout();
        globe.update({ width: size * gdpr, height: size * gdpr });
      };
      window.addEventListener("resize", onResize);
      destroy = () => {
        cancelAnimationFrame(frame);
        cancelAnimationFrame(moveFrame);
        window.removeEventListener("scroll", onScroll);
        seen.disconnect();
        window.removeEventListener("resize", onResize);
        globe.destroy();
      };
    });

    return () => {
      cancelled = true;
      destroy();
    };
  }, [placement]);

  return (
    <div ref={boxRef} className={placement === "page" ? "space-globe is-page" : "space-globe"} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}

/**
 * The Earth fixed behind the whole home page (owner 2026-12-10). Mounted on
 * <body> after hydration, so no animated/transformed page wrapper can turn
 * `position: fixed` into "fixed to that wrapper".
 */
export function PageGlobe() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(<SpaceGlobe placement="page" />, document.body) : null;
}

/** Magic UI "Meteors": a few streaks fall across the hero (CSS only). */
const METEORS = [
  [40, 5.3, 4.5], [87, 4.3, 6.3], [87, 0.1, 7.3], [43, 5.0, 4.8], [70, 4.9, 6.2],
  [60, 5.8, 4.6], [91, 1.4, 7.7], [59, 6.7, 6.7], [18, 1.4, 7.8], [15, 2.7, 4.1],
];
export function Meteors() {
  return (
    <div className="space-meteors" aria-hidden="true">
      {METEORS.map(([left, delay, duration], i) => (
        <i key={i} style={{ left: `${left}%`, animationDelay: `${delay}s`, animationDuration: `${duration}s` }} />
      ))}
    </div>
  );
}

/** The shop's R coin (2.5D gold R with two bars). */
// Imported (not /public) so Vite inlines it as a data URL: the coin shows with
// the first HTML, with no extra request (owner: it did not show on a slow load).
/** R coin icon: the owner's own coin art (2026-12-09), background removed. Versioned file: add -v2, don't overwrite. */
const rCoinUrl = "/brand/rcoin-v1-128.webp";

export function RCoin({ size = 30, className = "" }: { size?: number; className?: string }) {
  return <img src={rCoinUrl} alt="R coin" width={size} height={size} className={`r-coin ${className}`} decoding="async" />;
}
