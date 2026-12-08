import { useRef, type CSSProperties } from "react";
import { ROCKET_PATH } from "@/components/space/icons";

/**
 * "Orbit launch" countdown (owner 2026-12-08): the phase-4 rocket from the home
 * "วิธีเติม" route flies one lap round a planet while the time runs out, with a
 * glowing trail behind it, a radar sweep and drifting stars. Built for smooth
 * frames (Magic UI style, CSS only):
 *  - every moving part animates `transform` / `opacity` only, so the browser
 *    runs it on the GPU compositor at the screen's own rate (60, 90, 120 Hz);
 *  - the lap is ONE CSS animation started at the right point (negative delay),
 *    not a JavaScript tick: React only changes the digits once a second;
 *  - no filter / blur / box-shadow animation; everything stops for reduced motion.
 * Styles: `.rk-*` in src/styles.css.
 */
export function RocketCountdown({
  left,
  total,
  label,
  tone = "ice",
}: {
  /** Seconds left. */
  left: number;
  /** Seconds the whole wait takes (one lap). */
  total: number;
  label: string;
  tone?: "ice" | "gold" | "red";
}) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(safeTotal, Math.max(0, left));
  // Where the lap started, fixed once so re-renders never restart the animation.
  // Re-synced only if the clock drifts more than 2 seconds (e.g. a new QR).
  const start = useRef<{ at: number; total: number } | null>(null);
  const now = Date.now();
  const expectedStart = now - (safeTotal - clamped) * 1000;
  if (!start.current || start.current.total !== safeTotal || Math.abs(start.current.at - expectedStart) > 2000) {
    start.current = { at: expectedStart, total: safeTotal };
  }
  const elapsed = (now - start.current.at) / 1000;
  const mm = String(Math.floor(clamped / 60)).padStart(2, "0");
  const ss = String(Math.floor(clamped % 60)).padStart(2, "0");
  const urgent = clamped > 0 && clamped <= 60;
  const done = clamped === 0;
  const style = {
    "--rk-total": `${safeTotal}s`,
    "--rk-delay": `${-Math.min(elapsed, safeTotal)}s`,
    // Reduced motion: the rocket jumps to its place once a second instead.
    "--rk-turn": `${((safeTotal - clamped) / safeTotal) * 360}deg`,
  } as CSSProperties;

  return (
    <div
      className={`rk rk-${tone}${urgent ? " is-urgent" : ""}${done ? " is-done" : ""}`}
      style={style}
      role="timer"
      aria-label={`${label} ${mm}:${ss}`}
    >
      <span className="rk-stars" aria-hidden="true" />
      <span className="rk-orbit" aria-hidden="true" />
      <span className="rk-radar" aria-hidden="true" />
      <span className="rk-planet" aria-hidden="true" />
      {/* Key = the lap start: a new lap (new QR) restarts the animation cleanly. */}
      <span key={Math.round(start.current.at / 1000)} className="rk-lap" aria-hidden="true">
        <span className="rk-trail" />
        <span className="rk-ship">
          <span className="rk-flame" />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d={ROCKET_PATH} />
          </svg>
        </span>
      </span>
      <span className="rk-face">
        <span className="rk-digits" aria-hidden="true">
          <span key={`m${mm}`} className="rk-num">
            {mm}
          </span>
          <span className="rk-colon">:</span>
          <span key={`s${ss}`} className="rk-num">
            {ss}
          </span>
        </span>
        <span className="rk-label">{label}</span>
      </span>
    </div>
  );
}
