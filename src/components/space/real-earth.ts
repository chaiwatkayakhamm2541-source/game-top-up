import {
  AdditiveBlending,
  BackSide,
  Group,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";

/**
 * Photo-real Earth for the home page (owner 2026-12-10: "เจนลูกโลก ให้เหมือนโลกมากที่สุด").
 * Pictures: NASA Blue Marble (day) and Black Marble (city lights at night), public domain,
 * taken from the three-globe example set; ocean mask for the sun glint. Drawn with three.js:
 * one sphere with a day/night shader (fixed sun, so the night side shows the city lights)
 * plus a thin blue atmosphere. Renders only when `update` is called (the caller caps it at
 * 30 fps and pauses it), so it costs nothing while still.
 */

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D waterMap;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float d = dot(n, sunDir);
    float dayMix = smoothstep(-0.18, 0.28, d);
    vec3 day = texture2D(dayMap, vUv).rgb;
    vec3 night = texture2D(nightMap, vUv).rgb;
    float water = texture2D(waterMap, vUv).r;
    vec3 col = day * (0.03 + 0.95 * max(d, 0.0));
    float glint = pow(max(dot(reflect(-sunDir, n), v), 0.0), 28.0) * water * max(d, 0.0);
    col += vec3(1.0, 0.92, 0.78) * glint * 0.55;
    vec3 lights = pow(night, vec3(1.15)) * vec3(1.0, 0.8, 0.5) * 3.6;
    col = mix(lights + day * 0.015, col, dayMix);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    col += vec3(0.32, 0.6, 1.0) * fres * (0.05 + 0.95 * dayMix);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const AIR_FRAG = /* glsl */ `
  uniform vec3 sunDir;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vNormal);
    float rim = pow(clamp(0.72 + dot(n, normalize(vView)), 0.0, 1.0), 5.0);
    float lit = 0.35 + 0.65 * smoothstep(-0.4, 0.6, dot(n, sunDir));
    vec3 c = vec3(0.35, 0.62, 1.0) * rim * lit * 1.6;
    gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
  }
`;

/** Same shape as the cobe globe the caller used before: update phi / size, destroy. */
export type EarthHandle = {
  update(o: { phi?: number; width?: number; height?: number }): void;
  ready: Promise<void>;
  destroy(): void;
};

/** phi = cobe's angle (2.96 = Thailand in front); kept so the scroll/turn code stays the same. */
const PHI0 = 2.96;
const LON_FRONT = 100; // Thailand
const TILT = -0.62; // north pole leans away, so Thailand sits on the visible cap

export function createRealEarth(canvas: HTMLCanvasElement, opts: { dpr: number; small: boolean; phi: number; size: number }): EarthHandle {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(opts.dpr);
  renderer.setSize(opts.size, opts.size, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  // Sphere radius 1 fills 0.9 of the canvas; the air ring sits just outside.
  const r = 1.11;
  const camera = new OrthographicCamera(-r, r, r, -r, 0.1, 10);
  camera.position.set(0, 0, 4);

  const sunDir = new Vector3(-0.92, 0.2, -0.3).normalize(); // day on the left, city lights on the right
  const seg = opts.small ? 96 : 160;
  const res = opts.small ? "2k" : "4k";
  const loader = new TextureLoader();
  const load = (url: string, color: boolean) =>
    new Promise<Texture>((resolve, reject) =>
      loader.load(
        url,
        (t) => {
          if (color) t.colorSpace = SRGBColorSpace;
          t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          resolve(t);
        },
        undefined,
        reject,
      ),
    );

  const earthMat = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: EARTH_FRAG,
    uniforms: { dayMap: { value: null }, nightMap: { value: null }, waterMap: { value: null }, sunDir: { value: sunDir } },
  });
  const airMat = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: AIR_FRAG,
    uniforms: { sunDir: { value: sunDir } },
    side: BackSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const earthGeo = new SphereGeometry(1, seg, seg / 2);
  const airGeo = new SphereGeometry(1.06, 64, 32);
  const tilt = new Group();
  tilt.rotation.x = TILT;
  const spin = new Group();
  spin.add(new Mesh(earthGeo, earthMat));
  tilt.add(spin);
  scene.add(new Mesh(airGeo, airMat), tilt);

  const base = (-(LON_FRONT + 90) * Math.PI) / 180;
  let phi = opts.phi;
  let loaded = false;
  const draw = () => {
    if (!loaded) return;
    spin.rotation.y = base + (phi - PHI0);
    renderer.render(scene, camera);
  };

  const textures: Texture[] = [];
  const ready = Promise.all([
    load(`/earth/day-${res}-v1.webp`, true),
    load(`/earth/night-${res}-v1.webp`, true),
    load("/earth/water-1k-v1.webp", false),
  ]).then(([day, night, water]) => {
    textures.push(day, night, water);
    earthMat.uniforms.dayMap.value = day;
    earthMat.uniforms.nightMap.value = night;
    earthMat.uniforms.waterMap.value = water;
    loaded = true;
    draw();
  });

  return {
    ready,
    update(o) {
      if (o.phi !== undefined) phi = o.phi;
      if (o.width !== undefined) renderer.setSize(o.width / opts.dpr, (o.height ?? o.width) / opts.dpr, false);
      draw();
    },
    destroy() {
      textures.forEach((t) => t.dispose());
      earthGeo.dispose();
      airGeo.dispose();
      earthMat.dispose();
      airMat.dispose();
      renderer.dispose();
    },
  };
}
