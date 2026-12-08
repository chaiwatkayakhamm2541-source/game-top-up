/**
 * Login page background (owner 2026-12-08: "พื้นหลังเปลี่ยนเป็นธีมเว็บแทน
 * มีเคลื่อนไหวเล็กน้อย"). Replaces the old game-cover bands: the site's own
 * drifting starfield (rendered in `__root.tsx`) shows through, with two soft
 * nebula glows that breathe slowly, a few twinkling stars and an occasional
 * meteor. Transform/opacity only, nothing blurred per frame; all motion stops
 * for prefers-reduced-motion. Styles: `.login-space*` at the end of
 * src/styles.css.
 */
const TWINKLES: ReadonlyArray<readonly [number, number, number]> = [
  // [left %, top %, delay s]
  [8, 18, 0],
  [22, 72, 1.6],
  [37, 12, 3.1],
  [63, 82, 0.8],
  [78, 24, 2.4],
  [91, 58, 4],
  [52, 40, 5.2],
  [14, 46, 3.7],
];
const METEORS: ReadonlyArray<readonly [number, number, number]> = [
  // [left %, delay s, duration s]
  [72, 1, 7],
  [38, 6, 8],
  [92, 11, 9],
];

export function PageBackdrop() {
  return (
    <div className="login-space" aria-hidden="true">
      <i className="ls-nebula ls-nebula-a" />
      <i className="ls-nebula ls-nebula-b" />
      {TWINKLES.map(([left, top, delay], i) => (
        <i key={`t${i}`} className="ls-twinkle" style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${delay}s` }} />
      ))}
      {METEORS.map(([left, delay, duration], i) => (
        <i key={`m${i}`} className="ls-meteor" style={{ left: `${left}%`, animationDelay: `${delay}s`, animationDuration: `${duration}s` }} />
      ))}
    </div>
  );
}
