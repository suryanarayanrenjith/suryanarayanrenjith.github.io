import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRig, CAMERA_Z } from './rig.js';

export { CAMERA_Z };

const STAR_MAX = 1800;
const STAR_DEPTH = 680;
const STAR_NEAR = 24;
const STREAK_COUNT = 160;
const GATE_COUNT = 6;
const GATE_SPACING = 52;
const GATE_NEAR = 16;
export const ZENITH_POS = { x: 0, y: 2, z: -1400 };

const TIERS = [
  { name: 'Ultra', dpr: 2, msaa: 4, bloom: true, stars: 1 },
  { name: 'High', dpr: 1.5, msaa: 4, bloom: true, stars: 1 },
  { name: 'Balanced', dpr: 1.25, msaa: 0, bloom: true, stars: 0.8 },
  { name: 'Lite', dpr: 1, msaa: 0, bloom: false, stars: 0.65 },
  { name: 'Minimal', dpr: 0.8, msaa: 0, bloom: false, stars: 0.5 }
];

export const sharedUniforms = {
  uScale: { value: 600 },
  uTime: { value: 0 }
};

export const SQUARE_VERT = `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
uniform float uMinSize;
uniform float uFog;
varying float vAlpha;
varying float vSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.05);
  float size = aSize * uScale / depth;
  gl_PointSize = clamp(size, uMinSize, 180.0);
  vSize = gl_PointSize;
  float fog = exp(-depth * depth * uFog * uFog);
  vAlpha = aAlpha * clamp(size / uMinSize, 0.0, 1.0) * fog;
  gl_Position = projectionMatrix * mv;
}`;

export const SQUARE_FRAG = `
uniform vec3 uColor;
varying float vAlpha;
varying float vSize;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float d = max(abs(pc.x), abs(pc.y));
  float aa = clamp(1.0 / max(vSize, 1.0), 0.02, 0.42);
  float core = 1.0 - smoothstep(0.42 - aa, 0.42 + aa, d);
  float halo = (1.0 - smoothstep(0.42, 1.0, d)) * 0.2;
  float a = clamp(core + halo, 0.0, 1.0) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

const STAR_VERT = `
attribute float aSize;
attribute float aPhase;
attribute float aAlpha;
uniform float uScale;
uniform float uTime;
uniform float uTravel;
uniform float uTwinkle;
uniform float uOpacity;
uniform float uBirth;
uniform vec2 uBirthOrigin;
varying float vAlpha;
varying float vSize;
void main() {
  vec3 p = position;
  p.z = mod(p.z + uTravel, ${STAR_DEPTH.toFixed(1)}) - ${STAR_DEPTH.toFixed(1)} + ${STAR_NEAR.toFixed(1)};
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.5);
  float size = aSize * uScale / depth;
  gl_PointSize = clamp(size, 1.6, 26.0);
  vSize = gl_PointSize;
  float wave = sin(uTime * (0.7 + aPhase * 1.3) + aPhase * 6.2831);
  float shimmer = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * wave);
  float far = 1.0 - smoothstep(${(STAR_DEPTH - 220).toFixed(1)}, ${(STAR_DEPTH - 10).toFixed(1)}, depth);
  float near = smoothstep(1.0, 9.0, depth);
  vAlpha = uOpacity * aAlpha * shimmer * far * near * clamp(size / 1.6, 0.35, 1.0);
  gl_Position = projectionMatrix * mv;
  if (uBirth < 0.999) {
    float seed = fract(aPhase * 7.31 + aSize * 3.17);
    float t = clamp(uBirth * 1.6 - seed * 0.6, 0.0, 1.0);
    float e = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
    gl_Position.xy = mix(uBirthOrigin * gl_Position.w, gl_Position.xy, e);
    vAlpha *= smoothstep(0.0, 0.3, t);
  }
}`;

const STREAK_VERT = `
attribute float aEnd;
uniform float uTravel;
uniform float uLen;
uniform float uOpacity;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.z = mod(p.z + uTravel, 360.0) - 360.0 + 20.0;
  p.z -= aEnd * uLen;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;
  float near = smoothstep(0.5, 12.0, depth);
  float far = 1.0 - smoothstep(180.0, 320.0, depth);
  vAlpha = uOpacity * near * far * (1.0 - aEnd * 0.9);
  gl_Position = projectionMatrix * mv;
}`;

const STREAK_FRAG = `
varying float vAlpha;
void main() {
  if (vAlpha < 0.004) discard;
  gl_FragColor = vec4(vec3(1.6), vAlpha);
}`;

const QUAD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GLOW_FRAG = `
uniform float uIntensity;
uniform float uWash;
uniform vec3 uTint;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float core = exp(-r * 110.0) * 0.9;
  float mid = exp(-r * 20.0) * 0.07;
  float wash = pow(max(0.0, 1.0 - r), 2.6);
  vec3 col = vec3(core + mid) * uIntensity + uTint * wash * uWash;
  gl_FragColor = vec4(col, 1.0);
}`;

const CORE_FRAG = `
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 pc = vUv * 2.0 - 1.0;
  float d = max(abs(pc.x), abs(pc.y));
  float core = 1.0 - smoothstep(0.36, 0.42, d);
  float halo = (1.0 - smoothstep(0.42, 1.0, d)) * 0.25;
  float ring = (1.0 - smoothstep(0.0, 0.035, abs(d - 0.84))) * 0.5;
  float a = clamp(core + halo + ring, 0.0, 1.0);
  gl_FragColor = vec4(vec3(a * uIntensity), 1.0);
}`;

const FX_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uVignette: { value: 0.55 },
    uFocus: { value: 0 },
    uFlash: { value: 0 },
    uGlitch: { value: 0 },
    uDamage: { value: 0 },
    uGrain: { value: 0.024 },
    uScan: { value: 0.035 },
    uInvert: { value: 0 },
    uPaper: { value: new THREE.Vector3(0.965, 0.965, 0.965) },
    uInk: { value: new THREE.Vector3(0.06, 0.06, 0.07) }
  },
  vertexShader: QUAD_VERT,
  fragmentShader: `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec2 uRes;
uniform float uVignette;
uniform float uFocus;
uniform float uFlash;
uniform float uGlitch;
uniform float uDamage;
uniform float uGrain;
uniform float uScan;
uniform float uInvert;
uniform vec3 uPaper;
uniform vec3 uInk;
varying vec2 vUv;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 uv = vUv;
  if (uGlitch > 0.002) {
    float band = floor(uv.y * 42.0);
    float n = hash(vec2(band, floor(uTime * 22.0)));
    float on = step(0.72, n);
    uv.x += (n - 0.5) * 0.06 * uGlitch * on;
  }
  vec3 col = texture2D(tDiffuse, uv).rgb;
  if (uGlitch > 0.002) {
    vec3 ghost = texture2D(tDiffuse, uv + vec2(0.004 * uGlitch, 0.0)).rgb;
    col = mix(col, max(col, ghost), 0.5);
  }
  vec2 c = vUv - 0.5;
  c.x *= uRes.x / max(uRes.y, 1.0);
  float r = length(c);
  float vig = smoothstep(0.32, 1.0, r);
  col *= 1.0 - vig * clamp(uVignette + uFocus * 0.5, 0.0, 0.95);
  float edge = smoothstep(0.42, 1.05, r);
  col += vec3(edge * uDamage * 0.55);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, vec3(lum), uFocus * 0.65);
  float scan = 0.5 + 0.5 * sin(vUv.y * uRes.y * 3.14159 * 0.5);
  col *= 1.0 - uScan * scan;
  float g = hash(vUv * uRes + fract(uTime * 13.7) * 91.0) - 0.5;
  col += g * uGrain;
  col += vec3(uFlash);
  col = max(col, vec3(0.0));
  vec3 inked = mix(uPaper, uInk, clamp(col, 0.0, 1.0));
  col = mix(col, inked, uInvert);
  gl_FragColor = vec4(col, 1.0);
}`
};

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function detectInitialTier(isTouch) {
  let tier = 0;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  if (isTouch) tier = 2;
  if (cores <= 4) tier = Math.max(tier, 1);
  if (mem <= 2) tier = Math.max(tier, 3);
  try {
    if (navigator.connection && navigator.connection.saveData) tier = Math.max(tier, 3);
  } catch (_) {}
  return tier;
}

function easeOutCubic(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

export function createStage(canvas, { isTouch, reducedMotion, host, light }) {
  const hosted = !!(host && host.renderer);
  let renderer;
  if (hosted) {
    renderer = host.renderer;
  } else {
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        stencil: false,
        depth: true,
        powerPreference: 'high-performance'
      });
    } catch (_) {
      return null;
    }
  }
  if (!renderer || !renderer.getContext() || !renderer.capabilities || !renderer.capabilities.isWebGL2) {
    if (!hosted && renderer) { try { renderer.dispose(); } catch (_) {} }
    return null;
  }

  const ac = new AbortController();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 1);
  if (hosted) host.setThemeOverride(false);

  const scene = new THREE.Scene();
  scene.background = hosted ? null : new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0.0072);

  let composer = null;
  let fx = null;
  const rig = createRig({ reducedMotion, onFovChange: () => { if (composer) updatePointScale(); } });
  const camera = rig.camera;
  const size = rig.size;
  const field = rig.field;
  scene.add(camera);

  const hemi = new THREE.HemisphereLight(0xd6dcea, 0x0a0a0c, 1.05);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.7);
  key.position.set(6, 9, 14);
  key.target.position.set(0, 0, -30);
  scene.add(key);
  scene.add(key.target);
  const rim = new THREE.DirectionalLight(0xe8eeff, 2.6);
  rim.position.set(-2, 4, -80);
  rim.target.position.set(0, 0, 0);
  scene.add(rim);
  scene.add(rim.target);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(-8, -6, 10);
  scene.add(fill);

  const tierFloor = detectInitialTier(isTouch);
  let tierIndex = tierFloor;

  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: TIERS[tierIndex].msaa
  });
  composer = new EffectComposer(renderer, renderTarget);
  let homePass = null;
  if (hosted) {
    homePass = new RenderPass(host.scene, host.camera);
    composer.addPass(homePass);
  }
  const renderPass = new RenderPass(scene, camera);
  if (hosted) {
    renderPass.clear = false;
    renderPass.clearDepth = true;
  }
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.45, 1.0);
  const fxPass = new ShaderPass(FX_SHADER);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(fxPass);
  fx = fxPass.uniforms;
  let invertTarget = light ? 1 : 0;
  fx.uInvert.value = invertTarget;

  const starGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(STAR_MAX * 3);
    const sizes = new Float32Array(STAR_MAX);
    const phases = new Float32Array(STAR_MAX);
    const alphas = new Float32Array(STAR_MAX);
    for (let i = 0; i < STAR_MAX; i++) {
      let x;
      let y;
      do {
        x = rand(-150, 150);
        y = rand(-95, 95);
      } while (x * x * 0.6 + y * y < 20 * 20);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.random() * STAR_DEPTH;
      const big = Math.pow(Math.random(), 3.2);
      sizes[i] = 0.22 + big * 0.85;
      phases[i] = Math.random();
      alphas[i] = 0.45 + Math.random() * 0.55;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    starGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  }
  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: sharedUniforms.uScale,
      uTime: sharedUniforms.uTime,
      uTravel: { value: 0 },
      uTwinkle: { value: reducedMotion ? 0.1 : 0.32 },
      uOpacity: { value: 0.95 },
      uBirth: { value: 0 },
      uBirthOrigin: { value: new THREE.Vector2(0, 0) }
    },
    vertexShader: STAR_VERT,
    fragmentShader: SQUARE_FRAG.replace('uniform vec3 uColor;', 'const vec3 uColor = vec3(1.25);'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -5;
  stars.visible = !hosted;
  scene.add(stars);

  const streakGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(STREAK_COUNT * 6);
    const ends = new Float32Array(STREAK_COUNT * 2);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(11, 70);
      const x = Math.cos(a) * r * 1.4;
      const y = Math.sin(a) * r;
      const z = Math.random() * 360;
      pos.set([x, y, z, x, y, z], i * 6);
      ends[i * 2] = 0;
      ends[i * 2 + 1] = 1;
    }
    streakGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    streakGeo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
  }
  const streakMat = new THREE.ShaderMaterial({
    uniforms: {
      uTravel: { value: 0 },
      uLen: { value: 2 },
      uOpacity: { value: 0 }
    },
    vertexShader: STREAK_VERT,
    fragmentShader: STREAK_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  streaks.renderOrder = -4;
  scene.add(streaks);

  const zenith = new THREE.Group();
  zenith.position.set(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z);
  scene.add(zenith);
  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 1 },
      uWash: { value: 0.5 },
      uTint: { value: new THREE.Color(0x0b0f1a).multiplyScalar(4.2) }
    },
    vertexShader: QUAD_VERT,
    fragmentShader: GLOW_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), glowMat);
  glow.renderOrder = -10;
  zenith.add(glow);
  const coreMat = new THREE.ShaderMaterial({
    uniforms: { uIntensity: { value: 1.3 } },
    vertexShader: QUAD_VERT,
    fragmentShader: CORE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const core = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), coreMat);
  core.renderOrder = -9;
  zenith.add(core);
  const ringMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const ringGroup = new THREE.Group();
  {
    const solid = [];
    const dashed = [];
    const n = 192;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      solid.push(Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0);
      if (i % 4 < 2) dashed.push(Math.cos(a0) * 1.5, Math.sin(a0) * 1.5, 0, Math.cos(a1) * 1.5, Math.sin(a1) * 1.5, 0);
    }
    const bracket = [];
    const s = 2.05;
    const arm = 0.42;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        bracket.push(sx * s, sy * s, 0, sx * (s - arm), sy * s, 0);
        bracket.push(sx * s, sy * s, 0, sx * s, sy * (s - arm), 0);
      }
    }
    const mk = (arr) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const l = new THREE.LineSegments(g, ringMat);
      l.renderOrder = -8;
      l.frustumCulled = false;
      return l;
    };
    ringGroup.add(mk(solid));
    const dashLine = mk(dashed);
    dashLine.userData.spin = -1;
    ringGroup.add(dashLine);
    const bracketLine = mk(bracket);
    bracketLine.userData.spin = 0.5;
    ringGroup.add(bracketLine);
  }
  ringGroup.scale.setScalar(60);
  zenith.add(ringGroup);

  const gateMats = [];
  const gates = [];
  let gateGeo = null;
  for (let i = 0; i < GATE_COUNT; i++) {
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      fog: true
    });
    gateMats.push(mat);
    const line = new THREE.LineSegments(new THREE.BufferGeometry(), mat);
    line.position.z = GATE_NEAR - (i + 1) * GATE_SPACING;
    line.frustumCulled = false;
    gates.push(line);
    scene.add(line);
  }

  function buildGateGeometry() {
    const hx = field.x + 1.1;
    const hy = field.y + 1.1;
    const armLen = Math.min(hx, hy) * 0.18;
    const tick = armLen * 0.4;
    const v = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = sx * hx;
        const y = sy * hy;
        v.push(x, y, 0, x - sx * armLen, y, 0);
        v.push(x, y, 0, x, y - sy * armLen, 0);
      }
    }
    v.push(-tick, hy, 0, tick, hy, 0);
    v.push(-tick, -hy, 0, tick, -hy, 0);
    v.push(hx, -tick, 0, hx, tick, 0);
    v.push(-hx, -tick, 0, -hx, tick, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    if (gateGeo) gateGeo.dispose();
    gateGeo = g;
    for (const gate of gates) gate.geometry = g;
  }

  let travel = 0;
  let streakTravel = 0;
  const birthPt = { x: 0, y: 0, visible: true, depth: 0 };
  let intro = 0;

  function applySize() {
    const t = TIERS[tierIndex];
    const dpr = Math.min(window.devicePixelRatio || 1, t.dpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size.w, size.h, !hosted ? false : true);
    composer.setPixelRatio(dpr);
    composer.setSize(size.w, size.h);
    fx.uRes.value.set(size.w * dpr, size.h * dpr);
    updatePointScale();
    if (hosted) {
      host.camera.aspect = size.aspect;
      host.camera.updateProjectionMatrix();
      host.refreshPointScale();
    }
  }

  function updatePointScale() {
    const dpr = renderer.getPixelRatio();
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    sharedUniforms.uScale.value = (size.h * dpr) / (2 * Math.tan(fovRad / 2));
  }

  function resize() {
    rig.resize(window.innerWidth, window.innerHeight);
    applySize();
    buildGateGeometry();
    return field;
  }

  function setTier(index) {
    const next = THREE.MathUtils.clamp(index, 0, TIERS.length - 1);
    const prev = TIERS[tierIndex];
    tierIndex = next;
    const t = TIERS[tierIndex];
    bloomPass.enabled = t.bloom;
    starGeo.setDrawRange(0, Math.floor(STAR_MAX * t.stars));
    if (prev.msaa !== t.msaa) {
      composer.renderTarget1.samples = t.msaa;
      composer.renderTarget2.samples = t.msaa;
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();
    }
    applySize();
    return t;
  }

  const governor = {
    samples: new Float32Array(150),
    n: 0,
    i: 0,
    lastChange: 0,
    sorted: new Float32Array(150)
  };

  function sampleFrame(ms, now) {
    const g = governor;
    if (ms <= 0 || ms > 250) return null;
    g.samples[g.i] = ms;
    g.i = (g.i + 1) % g.samples.length;
    g.n = Math.min(g.n + 1, g.samples.length);
    if (g.n < g.samples.length || now - g.lastChange < 4000) return null;
    g.sorted.set(g.samples);
    g.sorted.sort();
    const median = g.sorted[g.sorted.length >> 1];
    const limit = tierIndex >= 3 ? 30 : 21;
    if (median > limit && tierIndex < TIERS.length - 1) {
      g.n = 0;
      g.lastChange = now;
      return setTier(tierIndex + 1);
    }
    return null;
  }

  function resetGovernorWindow(now) {
    governor.n = 0;
    governor.lastChange = now;
  }

  function updateWorld(dt, env) {
    const speed = env.speed;
    travel = (travel + speed * dt) % STAR_DEPTH;
    starMat.uniforms.uTravel.value = travel;
    streakTravel = (streakTravel + speed * 1.6 * dt) % 360;
    streakMat.uniforms.uTravel.value = streakTravel;
    streakMat.uniforms.uLen.value = Math.min(60, speed * 0.16 + env.warp * 26);
    const streakGoal = Math.min(0.9, env.warp * 0.85 + (env.surge ? 0.22 : 0)) * intro;
    const so = streakMat.uniforms.uOpacity;
    so.value += (streakGoal - so.value) * Math.min(1, dt * 6);

    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      gate.position.z += speed * dt;
      if (gate.position.z > GATE_NEAR) gate.position.z -= GATE_COUNT * GATE_SPACING;
      const z = gate.position.z;
      const near = THREE.MathUtils.smoothstep(z, -2, GATE_NEAR - 1);
      const pulse = env.surge ? 0.18 + 0.08 * Math.sin(env.time * 7 + i) : 0;
      gateMats[i].opacity = (0.16 + pulse + env.gateBoost * 0.35) * (1 - near) * intro;
    }

    const grow = easeOutCubic(intro);
    zenith.scale.setScalar(env.zenithScale * (0.015 + 0.985 * grow));
    const birth = intro < 1 ? Math.sin(Math.min(1, intro) * Math.PI) * 3.2 : 0;
    const pulse = env.surge ? 0.5 + 0.5 * Math.sin(env.time * 5.5) : 0;
    coreMat.uniforms.uIntensity.value = 1.3 + pulse * 0.6 + env.zenithFlash * 1.2 + birth;
    glowMat.uniforms.uIntensity.value = (1 + pulse * 0.5 + env.zenithFlash * 0.8 + birth * 0.6) * Math.max(0.05, grow);
    glowMat.uniforms.uWash.value = (0.5 + (env.surge ? 0.35 : 0) + env.zenithFlash * 0.5) * grow;
    ringMat.opacity = (0.22 + pulse * 0.25 + env.zenithFlash * 0.4) * grow;
    ringGroup.rotation.z += dt * (0.05 + (1 - grow) * 1.6);
    for (const child of ringGroup.children) {
      if (child.userData.spin) child.rotation.z += dt * 0.12 * child.userData.spin;
    }
    starMat.uniforms.uBirth.value = intro;
    if (intro < 1) {
      rig.project(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z, birthPt);
      starMat.uniforms.uBirthOrigin.value.set((birthPt.x / rig.size.w) * 2 - 1, 1 - (birthPt.y / rig.size.h) * 2);
    }
  }

  function setPost(values, dt) {
    const ease = 1 - Math.pow(0.001, dt);
    fx.uFocus.value += (values.focus - fx.uFocus.value) * ease;
    fx.uFlash.value = values.flash;
    fx.uGlitch.value = values.glitch;
    fx.uDamage.value = values.damage;
    fx.uVignette.value = values.vignette * intro;
    fx.uGrain.value = 0.024 * intro;
    fx.uScan.value = 0.035 * intro;
    fx.uInvert.value += (invertTarget - fx.uInvert.value) * Math.min(1, dt * 5);
    bloomPass.strength = values.bloom;
  }

  function setIntro(v) {
    intro = Math.max(0, Math.min(1, v));
  }

  function setLight(on) {
    invertTarget = on ? 1 : 0;
  }

  function render(dt, time) {
    sharedUniforms.uTime.value = time;
    fx.uTime.value = time;
    composer.render(dt);
  }

  function describe() {
    const t = TIERS[tierIndex];
    return 'WebGL2 · ' + t.name + (t.bloom ? ' · Bloom' : '') + (hosted ? ' · Live starfield' : '');
  }

  let contextLost = false;
  const surfaceEl = renderer.domElement;
  surfaceEl.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  }, { signal: ac.signal });
  surfaceEl.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    applySize();
  }, { signal: ac.signal });

  setTier(tierIndex);
  resize();

  function compileAll() {
    try { renderer.compile(scene, camera); } catch (_) {}
  }

  function zenithScreen(out) {
    return rig.project(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z, out);
  }

  function disposeMaterial(m) {
    if (!m) return;
    for (const key of Object.keys(m)) {
      const v = m[key];
      if (v && v.isTexture) v.dispose();
    }
    if (m.uniforms) {
      for (const u of Object.values(m.uniforms)) {
        if (u && u.value && u.value.isTexture) u.value.dispose();
      }
    }
    m.dispose();
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    ac.abort();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
        else disposeMaterial(o.material);
      }
      if (o.isInstancedMesh && o.dispose) o.dispose();
    });
    if (gateGeo) gateGeo.dispose();
    try { bloomPass.dispose(); } catch (_) {}
    try { fxPass.dispose(); } catch (_) {}
    try { outputPass.dispose(); } catch (_) {}
    try { composer.dispose(); } catch (_) {}
    try { renderTarget.dispose(); } catch (_) {}
    if (hosted) {
      host.setThemeOverride(null);
      host.restoreRenderer();
    } else {
      try { renderer.dispose(); } catch (_) {}
      try { renderer.forceContextLoss(); } catch (_) {}
    }
  }

  return {
    THREE,
    hosted,
    renderer,
    scene,
    camera,
    field,
    size,
    resize,
    updateCamera: rig.updateCamera,
    updateWorld,
    setPost,
    setIntro,
    setLight,
    render,
    shake: rig.shake,
    kickFov: rig.kickFov,
    rayToPlaneZ: rig.rayToPlaneZ,
    project: rig.project,
    worldPerPixel: rig.worldPerPixel,
    zenithScreen,
    sampleFrame,
    resetGovernorWindow,
    describe,
    compileAll,
    bindWorld() {},
    dispose,
    isContextLost: () => contextLost
  };
}
