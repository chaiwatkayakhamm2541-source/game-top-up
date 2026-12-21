import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Photo-real Earth fixed behind the whole home page (owner 2026-12-10:
 * "เลื่อนลงแล้วลูกโลกไม่ลงมาตาม", "เหมือนโลกมากที่สุด", "กลางคืนกลางวันตามเวลาไทย",
 * "ห้ามทำให้ ... แลคหรือกระตุกเด็ดขาด").
 *
 * - Pictures: NASA Blue Marble (day) + Black Marble (city lights), public domain, via the
 *   three-globe example set; terrain height + ocean mask from the same set; clouds are our own
 *   (generated noise). `public/earth/*-v2.webp`, 2k on phones / weak devices, 4k on desktops.
 * - Day and night follow the real sun: the lit side is worked out from the current time and
 *   date (UTC, so Thai time is right too), refreshed every minute.
 * - Speed: three.js loads only after the page is idle; pictures are decoded off the main
 *   thread (ImageBitmap); the canvas covers only the screen area the Earth can reach, at most
 *   ~2.4 MP; no MSAA; 24 fps when nothing moves, adaptive 60-12 fps while scrolling (steps down when frames run late), paused when the tab is
 *   hidden; one still frame for reduced motion. Scroll lift = CSS transform (no redraw).
 */

/** Earth rises this share of the scroll, at most this share of the screen height. */
const PAGE_LIFT = 0.12;
const PAGE_LIFT_MAX = 0.16;
/** Radians the Earth turns per px scrolled. */
const SPIN_PER_PX = 0.0012;
/** Slow turn while idle (radians per second). */
const IDLE_SPIN = 0.012;
const LON_FRONT = 100; // Thailand faces the viewer at the top of the page
const TILT = -0.62; // north pole leans away, so Thailand sits on the visible cap

export function PageGlobe() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Wait until the page has settled so the first paint and taps never wait on the Earth.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 1500 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setReady(true), 600);
    return () => window.clearTimeout(t);
  }, []);
  return ready ? createPortal(<EarthLayer />, document.body) : null;
}

/** Sun direction in the globe's own frame (three.js sphere uv layout), from a date. */
function sunVector(date: Date): [number, number, number] {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = (date.getTime() - start) / 864e5;
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (doy + 10));
  const utcH = date.getUTCHours() + date.getUTCMinutes() / 60;
  const lon = (((12 - utcH) * 15 + 540) % 360) - 180;
  return latLonVector(decl, lon);
}

function latLonVector(lat: number, lon: number): [number, number, number] {
  const a = ((lon + 180) / 360) * 2 * Math.PI;
  const t = ((90 - lat) * Math.PI) / 180;
  return [-Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)];
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vEast;
  varying vec3 vNorth;
  varying vec3 vView;
  void main() {
    vUv = uv;
    mat3 m = mat3(modelMatrix);
    vec3 east = normalize(vec3(normal.z, 0.0, -normal.x) + 1e-5);
    vN = normalize(m * normal);
    vEast = normalize(m * east);
    vNorth = normalize(m * cross(normal, east));
    vec4 world = modelMatrix * vec4(position, 1.0);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D auxMap; // r clouds, g height, b ocean
  uniform vec3 sunW;
  uniform float cloudShift;
  uniform vec2 texel;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vEast;
  varying vec3 vNorth;
  varying vec3 vView;
  void main() {
    vec3 g = normalize(vN);
    vec3 v = normalize(vView);
    vec3 aux = texture2D(auxMap, vUv).rgb;
    float hx = texture2D(auxMap, vUv + vec2(texel.x * 2.0, 0.0)).g;
    float hy = texture2D(auxMap, vUv + vec2(0.0, texel.y * 2.0)).g;
    vec3 n = normalize(g - 2.2 * ((hx - aux.g) * vEast + (hy - aux.g) * vNorth));
    float dg = dot(g, sunW);
    float d = dot(n, sunW);
    float dayMix = smoothstep(-0.03, 0.09, dg);
    vec3 day = texture2D(dayMap, vUv).rgb;
    float lightsL = texture2D(nightMap, vUv).r;
    float cloud = smoothstep(0.18, 0.9, texture2D(auxMap, vUv + vec2(cloudShift, 0.0)).r);

    // Google Earth-style details (2026-12-21), all math, one extra texture read:
    // warm low sun near the day/night line, cloud shadows on the ground,
    // a broad + sharp sun glint on water, blue haze towards the rim, filmic tone curve.
    vec3 sunCol = mix(vec3(1.0, 0.8, 0.62), vec3(1.0, 0.98, 0.95), smoothstep(0.0, 0.22, dg));
    vec2 toSun = vec2(dot(sunW, vEast), dot(sunW, vNorth));
    float shade = smoothstep(0.18, 0.9, texture2D(auxMap, vUv + vec2(cloudShift, 0.0) - toSun * 0.0035).r);
    float ocean = aux.b;
    day = mix(day, day * vec3(0.78, 0.92, 1.12), ocean * 0.6);
    vec3 col = day * sunCol * (0.03 + 1.0 * max(d, 0.0)) * (1.0 - shade * 0.38 * (1.0 - cloud));
    vec3 h = normalize(sunW + v);
    float nh = max(dot(g, h), 0.0);
    float fr = 0.02 + 0.98 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
    float glint = (pow(nh, 60.0) * 0.55 + pow(nh, 300.0) * 1.6) * (0.25 + fr) * ocean * smoothstep(0.0, 0.15, dg);
    col += sunCol * vec3(1.0, 0.95, 0.85) * glint * (1.0 - cloud);
    vec3 cloudCol = sunCol * (0.05 + 1.05 * max(dg, 0.0));
    col = mix(col, cloudCol * 0.97, cloud * 0.7);

    vec3 lights = vec3(1.0, 0.74, 0.40) * max(lightsL - 0.029, 0.0) * 14.0 * (1.0 - cloud * 0.8);
    vec3 nightCol = lights + day * vec3(0.022, 0.028, 0.045) + vec3(0.5, 0.55, 0.7) * cloud * 0.008;
    col = mix(nightCol, col, dayMix);

    // thin warm line only: the sRGB output lifts small values a lot, so keep it faint
    float tw = (dg - 0.02) * 22.0;
    float twilight = exp(-tw * tw);
    col += vec3(1.0, 0.42, 0.15) * twilight * 0.012;
    float edge = 1.0 - max(dot(g, v), 0.0);
    float haze = pow(edge, 3.4) * 0.45;
    vec3 sky = vec3(0.30, 0.55, 1.0) * (0.04 + 0.9 * dayMix);
    col = mix(col, sky, haze * (0.15 + 0.85 * dayMix));
    col += vec3(0.32, 0.6, 1.0) * pow(edge, 6.0) * (0.05 + 0.6 * dayMix);
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14) * 1.04;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const AIR_FRAG = /* glsl */ `
  uniform vec3 sunW;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vN);
    float rim = pow(clamp(0.72 + dot(n, normalize(vView)), 0.0, 1.0), 5.0);
    float s = dot(n, sunW);
    float lit = 0.03 + 0.97 * smoothstep(-0.15, 0.4, s);
    vec3 tint = mix(vec3(1.0, 0.55, 0.3), vec3(0.35, 0.62, 1.0), smoothstep(-0.05, 0.15, s));
    vec3 c = tint * rim * lit * 1.6;
    gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
  }
`;

function EarthLayer() {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let cancelled = false;
    let destroy = () => {};

    void import("three").then((T) => {
      if (cancelled) return;
      const small = window.innerWidth < 760;
      const nav = navigator as Navigator & { deviceMemory?: number };
      const weak = small || (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let renderer: InstanceType<typeof T.WebGLRenderer>;
      try {
        renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "low-power" });
      } catch {
        return; // no WebGL: stars only
      }
      renderer.setClearColor(0x000000, 0);

      const scene = new T.Scene();
      const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      camera.position.set(0, 0, 4);
      const sunLocal = new T.Vector3();
      const sunW = new T.Vector3();
      // ?earth-at=2026-12-11T05:00:00Z shows the Earth at another time (for checking day/night).
      const at = Date.parse(new URLSearchParams(window.location.search).get("earth-at") ?? "");
      const setSun = () => sunLocal.set(...sunVector(Number.isFinite(at) ? new Date(at) : new Date()));
      setSun();

      const res = weak ? "2k" : "4k";
      const tex = (url: string, color: boolean) =>
        new Promise<InstanceType<typeof T.Texture>>((resolve, reject) => {
          const loader = new T.ImageBitmapLoader();
          loader.setOptions({ imageOrientation: "flipY" });
          loader.load(
            url,
            (bmp) => {
              const t = new T.Texture(bmp as ImageBitmap);
              t.flipY = false;
              if (color) t.colorSpace = T.SRGBColorSpace;
              t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
              t.needsUpdate = true;
              resolve(t);
            },
            undefined,
            reject,
          );
        });

      const earthMat = new T.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: EARTH_FRAG,
        uniforms: {
          dayMap: { value: null },
          nightMap: { value: null },
          auxMap: { value: null },
          sunW: { value: sunW },
          cloudShift: { value: 0 },
          texel: { value: new T.Vector2(1 / 2048, 1 / 1024) },
        },
      });
      const airMat = new T.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: AIR_FRAG,
        uniforms: { sunW: { value: sunW } },
        side: T.BackSide,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      });
      const earthGeo = new T.SphereGeometry(1, weak ? 96 : 128, weak ? 48 : 64);
      const airGeo = new T.SphereGeometry(1.06, 48, 24);
      const earth = new T.Mesh(earthGeo, earthMat);
      const tilt = new T.Group();
      tilt.rotation.x = TILT;
      tilt.add(earth);
      scene.add(new T.Mesh(airGeo, airMat), tilt);

      // Layout: the Earth's size and place match the old cobe globe; the canvas covers only
      // the screen rows the Earth (plus its air and the scroll lift) can reach.
      let liftMax = 0;
      const layout = () => {
        const w = box.clientWidth;
        const h = box.clientHeight;
        liftMax = still ? 0 : h * PAGE_LIFT_MAX;
        const size = Math.min(w * (small ? 2.2 : 1.15), 1800);
        const rpx = size * 0.45;
        const cx = w / 2;
        const cy = h - size * (small ? 0.33 : 0.26) + size / 2;
        const top = Math.max(0, Math.floor(cy - rpx * 1.08));
        const bottom = h + liftMax;
        const ch = Math.max(1, bottom - top);
        let dpr = Math.min(window.devicePixelRatio || 1, weak ? 1.25 : 1.5);
        const maxPx = weak ? 1.6e6 : 2.4e6;
        if (w * ch * dpr * dpr > maxPx) dpr = Math.sqrt(maxPx / (w * ch));
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, ch, false);
        Object.assign(canvas.style, { top: `${top}px`, width: `${w}px`, height: `${ch}px` });
        // Ortho camera in Earth radii; sphere centre at (cx, cy - top) inside the canvas.
        camera.left = -cx / rpx;
        camera.right = (w - cx) / rpx;
        camera.top = (cy - top) / rpx;
        camera.bottom = -(ch - (cy - top)) / rpx;
        camera.updateProjectionMatrix();
      };
      layout();

      const base = (-(LON_FRONT + 90) * Math.PI) / 180;
      let idleAngle = 0;
      let scrolled = Math.max(0, window.scrollY);
      let shown = scrolled * SPIN_PER_PX;
      let loaded = false;
      const draw = () => {
        if (!loaded) return;
        earth.rotation.y = base + idleAngle + shown;
        earth.updateMatrixWorld(true);
        sunW.copy(sunLocal).transformDirection(earth.matrixWorld);
        earthMat.uniforms.cloudShift.value = (idleAngle * 0.15) % 1;
        renderer.render(scene, camera);
      };

      const textures: InstanceType<typeof T.Texture>[] = [];
      void Promise.all([
        tex(`/earth/day-${res}-v2.webp`, true),
        tex(`/earth/night-${res}-v2.webp`, true),
        tex("/earth/aux-2k-v2.webp", false),
      ]).then(
        ([day, night, aux]) => {
          if (cancelled) return [day, night, aux].forEach((t) => t.dispose());
          aux.wrapS = T.RepeatWrapping;
          textures.push(day, night, aux);
          earthMat.uniforms.dayMap.value = day;
          earthMat.uniforms.nightMap.value = night;
          earthMat.uniforms.auxMap.value = aux;
          loaded = true;
          draw();
          canvas.classList.add("is-ready");
        },
        () => undefined, // pictures failed: stay hidden, stars only
      );

      // Scroll: lift by CSS transform every frame (cheap); the turn is redrawn by the ticker.
      let moveFrame = 0;
      let lastScroll = 0;
      const place = () => {
        moveFrame = 0;
        scrolled = Math.max(0, window.scrollY);
        const lift = Math.min(scrolled * PAGE_LIFT, liftMax);
        canvas.style.transform = `translate3d(0, ${(-lift).toFixed(1)}px, 0)`;
      };
      const onScroll = () => {
        lastScroll = performance.now();
        if (!moveFrame) moveFrame = requestAnimationFrame(place);
      };

      // Adaptive speed (owner 2026-12-13: "หมุนสมูทกว่านี้ ห้ามแลค"): while scrolling the Earth
      // aims at the screen's own rate (60), while idle at 24 (the turn is under 7 px/s, so steps
      // are sub-pixel). If frames start arriving late (slow phone / busy GPU) it steps down
      // 60 -> 40 -> 30 -> 20 -> 12 and creeps back up after a calm stretch. Weak devices start
      // at 30 and never go above 40.
      const TIERS = [60, 40, 30, 20, 12];
      let tier = weak ? 2 : 0;
      const topTier = weak ? 1 : 0;
      let slowRun = 0;
      let calmRun = 0;
      let frame = 0;
      let last = 0; // last time we drew
      let prevRaf = 0; // previous rAF timestamp (to see how late the browser is)
      let lastSun = Date.now();
      const tick = (t: number) => {
        frame = requestAnimationFrame(tick);
        const rafGap = prevRaf ? t - prevRaf : 0;
        prevRaf = t;
        if (document.hidden) {
          last = 0;
          prevRaf = 0;
          return;
        }
        const busy = t - lastScroll < 400;
        const fps = busy ? TIERS[tier] : Math.min(TIERS[tier], 24);
        const gap = 1000 / fps - 2; // -2 ms so a 60 Hz screen isn't skipped by jitter
        if (t - last < gap) return;
        const dt = last ? Math.min(t - last, 200) / 1000 : 0;
        last = t;
        // Judge the load only while it is working hard (scrolling): the browser is "late" when a
        // frame took clearly longer than the screen's own interval (~16.7 ms) at the top tier, or
        // longer than the chosen interval + 40% at lower ones.
        if (busy && rafGap > 0) {
          const want = 1000 / TIERS[tier];
          if (rafGap > Math.max(want * 1.4, 24)) {
            calmRun = 0;
            if (++slowRun >= 6 && tier < TIERS.length - 1) {
              tier++;
              slowRun = 0;
            }
          } else {
            slowRun = Math.max(0, slowRun - 1);
            if (++calmRun >= 240 && tier > topTier) {
              tier--;
              calmRun = 0;
            }
          }
        }
        idleAngle += IDLE_SPIN * dt;
        // Time-based easing, so the turn looks the same at any frame rate.
        const k = 1 - Math.exp(-dt * (busy ? 14 : 30));
        shown += (scrolled * SPIN_PER_PX - shown) * k;
        if (Date.now() - lastSun > 60_000) {
          lastSun = Date.now();
          setSun();
        }
        draw();
      };

      let lastWidth = window.innerWidth;
      const onResize = () => {
        // Phones resize on every scroll as the address bar hides; the box uses 100lvh, so only
        // a new width needs a new layout.
        if (window.innerWidth === lastWidth) return;
        lastWidth = window.innerWidth;
        layout();
        place();
        draw();
      };

      if (!still) {
        place();
        window.addEventListener("scroll", onScroll, { passive: true });
        frame = requestAnimationFrame(tick);
      }
      window.addEventListener("resize", onResize);

      destroy = () => {
        cancelAnimationFrame(frame);
        cancelAnimationFrame(moveFrame);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onResize);
        textures.forEach((t) => t.dispose());
        earthGeo.dispose();
        airGeo.dispose();
        earthMat.dispose();
        airMat.dispose();
        renderer.dispose();
      };
    });

    return () => {
      cancelled = true;
      destroy();
    };
  }, []);

  return (
    <div ref={boxRef} className="page-earth" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
