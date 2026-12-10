import { useEffect, useRef } from "react";

/**
 * Background samples (owner 2026-12-09, "ทำตัวอย่างมาให้ดูหน่อยทั้ง 3 แบบ"), shown only on /preview/space
 * until the owner picks one. Our own drawings in the shop's colours (ice blue, red, gold on black),
 * inspired by the moods on getlayers.ai but no file, prompt or code taken from there.
 *
 * Light on phones: plain canvas 2D, pixel ratio <= 1.5, 30 fps cap, paused off screen or in a
 * hidden tab, one still frame for visitors who turn motion off.
 */

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

function useScene(make: (w: number, h: number) => Draw) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let draw: Draw = () => {};
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw = make(w, h);
    };
    size();
    let visible = true;
    let last = -1e9;
    let frame = 0;
    const start = performance.now();
    const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    seen.observe(canvas);
    const paint = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h, (now - start) / 1000);
    };
    const tick = (now: number) => {
      if (visible && !document.hidden && now - last > 33) {
        paint(now);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    // one still frame; again a moment later so late pictures (the R coin) are in it
    const late = still ? window.setTimeout(() => paint(start + 4000), 900) : 0;
    if (still) paint(start + 4000);
    else frame = requestAnimationFrame(tick);
    canvas.classList.add("is-ready");
    const onResize = () => {
      size();
      if (still) paint(start + 4000);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      seen.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [make]);
  return ref;
}

/** Seeded random so every load looks the same. */
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

type Star = { x: number; y: number; r: number; p: number };
function makeStars(n: number, seed: number): Star[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), r: r() * 1.2 + 0.3, p: r() * Math.PI * 2 }));
}
function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], w: number, h: number, t: number) {
  for (const s of stars) {
    ctx.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 1.3 + s.p));
    ctx.fillStyle = "#e8f4ff";
    ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
  }
  ctx.globalAlpha = 1;
}

/* ───────────── 1. Crystal Moon (home hero) ───────────── */

type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Faceted sphere: an icosahedron split once (80 faces), pushed out a little unevenly like cut crystal. */
function crystalMesh() {
  const p = (1 + Math.sqrt(5)) / 2;
  let verts: V3[] = [
    [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p],
    [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
  ].map((v) => norm(v as V3));
  let faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const cache = new Map<string, number>();
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const m = norm([(verts[a][0] + verts[b][0]) / 2, (verts[a][1] + verts[b][1]) / 2, (verts[a][2] + verts[b][2]) / 2]);
    verts.push(m);
    cache.set(key, verts.length - 1);
    return verts.length - 1;
  };
  faces = faces.flatMap(([a, b, c]) => {
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [number, number, number][];
  });
  const r = rng(7);
  verts = verts.map((v) => {
    const k = 0.94 + r() * 0.1;
    return [v[0] * k, v[1] * k, v[2] * k];
  });
  return { verts, faces };
}

const ICE: V3 = [159, 216, 255];
const RED: V3 = [220, 38, 56];
const NAVY: V3 = [10, 18, 40];

function crystalMoon(w: number, h: number): Draw {
  const small = w < 760;
  const mesh = crystalMesh();
  const stars = makeStars(small ? 70 : 160, 3);
  const r = rng(11);
  const shards = Array.from({ length: small ? 9 : 16 }, () => ({
    a: r() * Math.PI * 2, d: 1.35 + r() * 0.9, y: (r() - 0.5) * 0.5, s: 5 + r() * 12, spin: r() * 6, sp: 0.15 + r() * 0.25,
  }));
  const R = small ? Math.min(w * 0.36, 170) : Math.min(h * 0.34, w * 0.2, 260);
  const cx = small ? w * 0.5 : w * 0.72;
  const cy = small ? h - R * 1.05 : h * 0.5;
  const L1 = norm([-0.6, -0.55, 0.6]); // ice key light, top left
  const L2 = norm([0.85, 0.45, 0.2]); // red rim light, lower right

  return (ctx, _w, _h, t) => {
    drawStars(ctx, stars, w, h, t);
    // halo
    const halo = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.4);
    halo.addColorStop(0, "rgba(159,216,255,0.22)");
    halo.addColorStop(0.45, "rgba(60,90,200,0.10)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    const rim = ctx.createRadialGradient(cx + R * 0.7, cy + R * 0.5, 0, cx + R * 0.7, cy + R * 0.5, R * 1.4);
    rim.addColorStop(0, "rgba(220,38,56,0.20)");
    rim.addColorStop(1, "rgba(220,38,56,0)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);

    const tilt = 0.42;
    const ring = (front: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.32);
      ctx.strokeStyle = "rgba(159,216,255,0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 7]);
      ctx.lineDashOffset = -t * 12;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.75, R * 1.75 * tilt * 0.5, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // a small gold beacon riding the ring
      const a = t * 0.35;
      if (Math.sin(a) > 0 === front) {
        const bx = Math.cos(a) * R * 1.75;
        const by = Math.sin(a) * R * 1.75 * tilt * 0.5;
        ctx.fillStyle = "#f5b82e";
        ctx.shadowColor = "#f5b82e";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    };
    const shard = (front: boolean) => {
      for (const s of shards) {
        const a = s.a + t * s.sp * 0.3;
        const z = Math.sin(a);
        if (z > 0 !== front) continue;
        const x = cx + Math.cos(a) * R * s.d;
        const y = cy + s.y * R * 2 + Math.sin(t * 0.6 + s.spin) * 6 + z * R * 0.18;
        const k = 0.7 + z * 0.3;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(s.spin + t * 0.4);
        ctx.globalAlpha = 0.55 + 0.35 * k;
        const g = ctx.createLinearGradient(-s.s, -s.s, s.s, s.s);
        g.addColorStop(0, "#e8f6ff");
        g.addColorStop(0.5, "#6fa8e8");
        g.addColorStop(1, "#1a2a5a");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -s.s * k);
        ctx.lineTo(s.s * 0.38 * k, 0);
        ctx.lineTo(0, s.s * 1.3 * k);
        ctx.lineTo(-s.s * 0.38 * k, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };

    ring(false);
    shard(false);

    // the crystal moon
    const ay = t * 0.12;
    const ax = 0.35;
    const cY = Math.cos(ay), sY = Math.sin(ay), cX = Math.cos(ax), sX = Math.sin(ax);
    const pts = mesh.verts.map(([x, y, z]) => {
      const x1 = x * cY + z * sY;
      const z1 = -x * sY + z * cY;
      const y2 = y * cX - z1 * sX;
      const z2 = y * sX + z1 * cX;
      return [x1, y2, z2] as V3;
    });
    const list = mesh.faces
      .map((f) => {
        const [a, b, c] = f.map((i) => pts[i]);
        const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
        return { a, b, c, n, z: a[2] + b[2] + c[2] };
      })
      .filter((f) => f.n[2] > 0)
      .sort((p, q) => p.z - q.z);
    ctx.lineJoin = "round";
    for (const f of list) {
      const d1 = Math.max(0, f.n[0] * L1[0] + f.n[1] * L1[1] + f.n[2] * L1[2]);
      const d2 = Math.max(0, f.n[0] * L2[0] + f.n[1] * L2[1] + f.n[2] * L2[2]);
      const edge = Math.pow(1 - f.n[2], 2.2);
      const k1 = Math.pow(d1, 1.6) * 0.9 + edge * 0.35;
      const k2 = Math.pow(d2, 2.2) * 0.75;
      const col = [0, 1, 2].map((i) => Math.min(255, Math.round(NAVY[i] + ICE[i] * k1 + RED[i] * k2)));
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.strokeStyle = `rgba(200,235,255,${0.12 + d1 * 0.35})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + f.a[0] * R, cy + f.a[1] * R);
      ctx.lineTo(cx + f.b[0] * R, cy + f.b[1] * R);
      ctx.lineTo(cx + f.c[0] * R, cy + f.c[1] * R);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // glint that sweeps across
    const gx = cx - R * 0.35 + Math.sin(t * 0.5) * R * 0.15;
    const gl = ctx.createRadialGradient(gx, cy - R * 0.4, 0, gx, cy - R * 0.4, R * 0.5);
    gl.addColorStop(0, "rgba(255,255,255,0.28)");
    gl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.98, 0, Math.PI * 2);
    ctx.fill();

    ring(true);
    shard(true);
  };
}

export function CrystalMoonScene() {
  const ref = useScene(crystalMoon);
  return <canvas ref={ref} className="lab-canvas" aria-hidden="true" />;
}

/* ───────────── 2. Obsidian Rift + R coin token ring (login / R coin) ───────────── */

let coinImg: HTMLImageElement | null = null;
function getCoin() {
  if (!coinImg && typeof Image !== "undefined") {
    coinImg = new Image();
    coinImg.src = "/brand/rcoin-v1-128.webp";
  }
  return coinImg;
}

function tokenRift(w: number, h: number): Draw {
  const small = w < 760;
  const stars = makeStars(small ? 50 : 110, 21);
  const coin = getCoin();
  const cx = small ? w * 0.5 : w * 0.68;
  const cy = small ? 145 : h * 0.5;
  const H = small ? 240 : h * 0.78;
  const r = rng(5);
  // rift: a jagged vertical crack
  const crack: [number, number][] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const wob = (r() - 0.5) * (small ? 22 : 34) * Math.sin(Math.PI * f);
    crack.push([cx + wob, cy - H / 2 + f * H]);
  }
  const N = small ? 10 : 14;
  const RX = small ? w * 0.42 : Math.min(w * 0.26, 380);
  const RY = RX * 0.26;
  const coinSize = small ? 38 : 56;
  const rocks = Array.from({ length: small ? 6 : 10 }, () => ({
    x: r(), y: r(), s: 18 + r() * 46, rot: r() * 6, sp: (r() - 0.5) * 0.2,
    pts: Array.from({ length: 5 }, (_, i) => [Math.cos((i / 5) * Math.PI * 2) * (0.6 + r() * 0.5), Math.sin((i / 5) * Math.PI * 2) * (0.6 + r() * 0.5)]),
  }));

  const crackPath = (ctx: CanvasRenderingContext2D, pulse: number) => {
    ctx.beginPath();
    crack.forEach(([x, y], i) => {
      const jx = x + Math.sin(i * 1.7 + pulse * 3) * 1.5;
      if (i === 0) ctx.moveTo(jx, y);
      else ctx.lineTo(jx, y);
    });
  };

  return (ctx, _w, _h, t) => {
    drawStars(ctx, stars, w, h, t);
    // light spilling out of the rift
    const spill = ctx.createRadialGradient(cx, cy, 0, cx, cy, H * 0.75);
    spill.addColorStop(0, "rgba(220,38,56,0.30)");
    spill.addColorStop(0.35, "rgba(120,30,60,0.14)");
    spill.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, w, h);

    // obsidian rocks drifting
    for (const k of rocks) {
      const x = k.x * w + Math.sin(t * 0.2 + k.rot) * 10;
      const y = k.y * h + Math.cos(t * 0.17 + k.rot) * 8;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(k.rot + t * k.sp);
      ctx.beginPath();
      k.pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * k.s, py * k.s) : ctx.moveTo(px * k.s, py * k.s)));
      ctx.closePath();
      const g = ctx.createLinearGradient(-k.s, -k.s, k.s, k.s);
      g.addColorStop(0, "#1c2233");
      g.addColorStop(1, "#05060b");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = x < cx ? "rgba(255,90,107,0.35)" : "rgba(159,216,255,0.3)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    const coins = Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2 + t * 0.25;
      return { x: cx + Math.cos(a) * RX, y: cy + Math.sin(a) * RY - 0.12 * Math.cos(a) * RX * 0.3, z: Math.sin(a), spin: Math.cos(t * 1.4 + i) };
    }).sort((p, q) => p.z - q.z);

    const drawCoin = (c: (typeof coins)[number]) => {
      const s = coinSize * (0.65 + 0.35 * (c.z + 1) / 2);
      ctx.globalAlpha = 0.45 + 0.55 * (c.z + 1) / 2;
      const sx = Math.max(0.18, Math.abs(c.spin));
      if (coin?.complete && coin.naturalWidth) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(sx, 1);
        ctx.shadowColor = "rgba(245,184,46,0.6)";
        ctx.shadowBlur = 12;
        ctx.drawImage(coin, -s / 2, -s / 2, s, s);
        ctx.restore();
      } else {
        ctx.fillStyle = "#f5b82e";
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, (s / 2) * sx, s / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    // ring track, back half
    ctx.strokeStyle = "rgba(245,184,46,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, RX, RY, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    coins.filter((c) => c.z <= 0).forEach(drawCoin);

    // the rift: red glow, ice core
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.save();
    ctx.shadowColor = "#dc2638";
    ctx.shadowBlur = 40 + pulse * 20;
    ctx.strokeStyle = "rgba(220,38,56,0.85)";
    ctx.lineWidth = 9 + pulse * 3;
    crackPath(ctx, t);
    ctx.stroke();
    ctx.shadowColor = "#9fd8ff";
    ctx.shadowBlur = 18;
    ctx.strokeStyle = "rgba(225,244,255,0.95)";
    ctx.lineWidth = 2.2;
    crackPath(ctx, t);
    ctx.stroke();
    ctx.restore();
    // sparks rising from the rift
    for (let i = 0; i < 14; i++) {
      const f = (t * 0.25 + i / 14) % 1;
      const x = cx + Math.sin(i * 3.1 + t) * 26 * f;
      const y = cy + H / 2 - f * H;
      ctx.globalAlpha = (1 - f) * 0.8;
      ctx.fillStyle = i % 3 ? "#ffb3bb" : "#d8f0ff";
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = "rgba(245,184,46,0.4)";
    ctx.beginPath();
    ctx.ellipse(cx, cy, RX, RY, 0, 0, Math.PI);
    ctx.stroke();
    coins.filter((c) => c.z > 0).forEach(drawCoin);
  };
}

export function TokenRiftScene() {
  const ref = useScene(tokenRift);
  return <canvas ref={ref} className="lab-canvas" aria-hidden="true" />;
}
