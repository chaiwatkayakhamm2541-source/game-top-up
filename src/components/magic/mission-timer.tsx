import type { CSSProperties } from "react";

/**
 * Countdown for every waiting screen (owner 2026-12-07: "หน้าที่รอเวลาทุกหน้า …
 * ให้ดูล้ำๆ"). A space "mission timer": radar sweep, a gradient ring that
 * empties with a comet riding its tip, 60 second ticks that light up, digits
 * that drop in when they change, and a red pulse in the last minute.
 * CSS only (Magic UI style, no `motion`); everything stops under reduced motion.
 * Styles: `.mt-*` in src/styles.css.
 */
export function MissionTimer({
  left,
  total,
  label,
  tone = "red",
}: {
  /** Seconds left. */
  left: number;
  /** Seconds the whole wait takes (ring = left / total). */
  total: number;
  label: string;
  tone?: "red" | "gold";
}) {
  const frac = total > 0 ? Math.min(1, Math.max(0, left / total)) : 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const sec = left % 60;
  const urgent = left > 0 && left <= 60;
  const R = 54;
  const C = 2 * Math.PI * R;
  return (
    <div
      className={`mt mt-${tone} ${urgent ? "is-urgent" : ""} ${left === 0 ? "is-zero" : ""}`}
      style={{ "--frac": frac, "--angle": `${frac * 360}deg` } as CSSProperties}
      role="timer"
      aria-label={`${label} ${mm}:${ss}`}
    >
      <span className="mt-glow" aria-hidden="true" />
      <span className="mt-sweep" aria-hidden="true" />
      <svg className="mt-ring" viewBox="0 0 140 140" aria-hidden="true">
        <defs>
          <linearGradient id={`mt-grad-${tone}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={tone === "gold" ? "#fff4c7" : "#ff8a96"} />
            <stop offset=".5" stopColor={tone === "gold" ? "#f5b82e" : "#ef3347"} />
            <stop offset="1" stopColor={tone === "gold" ? "#c98a22" : "#9e1526"} />
          </linearGradient>
        </defs>
        {/* 60 ticks: the ones still ahead in this minute glow */}
        {Array.from({ length: 60 }, (_, i) => (
          <line
            key={i}
            className={i < sec ? "mt-tick is-on" : "mt-tick"}
            x1="70"
            y1="4"
            x2="70"
            y2={i % 5 === 0 ? 11 : 8}
            transform={`rotate(${i * 6} 70 70)`}
          />
        ))}
        <circle className="mt-track" cx="70" cy="70" r={R} />
        <circle
          className="mt-arc"
          cx="70"
          cy="70"
          r={R}
          stroke={`url(#mt-grad-${tone})`}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
        />
      </svg>
      <span className="mt-comet" aria-hidden="true" />
      <span className="mt-face" aria-hidden="true">
        <span className="mt-digits">
          {[...mm].map((d, i) => (
            <span key={`m${i}-${d}`} className="mt-digit">
              {d}
            </span>
          ))}
          <span className="mt-colon">:</span>
          {[...ss].map((d, i) => (
            <span key={`s${i}-${d}`} className="mt-digit">
              {d}
            </span>
          ))}
        </span>
        <span className="mt-label">{label}</span>
      </span>
    </div>
  );
}

/** Small radar for "loading / making the QR" moments. */
export function RadarLoader({ label }: { label: string }) {
  return (
    <span className="mt-radar" role="status" aria-label={label}>
      <span className="mt-radar-sweep" aria-hidden="true" />
      <span className="mt-radar-blip" aria-hidden="true" />
    </span>
  );
}
