import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const CAMERA_Z = 19;
const FOLLOW_X = 0.3;
const FOLLOW_Y = 0.3;
const CAMERA_LIFT = 3.3;
const STAR_MAX = 1800;
const STAR_DEPTH = 680;
const STAR_NEAR = 24;
const STREAK_COUNT = 160;
const GATE_COUNT = 6;
const GATE_SPACING = 52;
const GATE_NEAR = 16;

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
    uScan: { value: 0.035 }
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
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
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

export function createStage(canvas, { isTouch, reducedMotion }) {
  let renderer;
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
  if (!renderer || !renderer.getContext()) return null;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0.0072);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 2600);
  camera.position.set(0, CAMERA_LIFT, CAMERA_Z);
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
  const size = { w: 1, h: 1, aspect: 1 };
  const field = { x: 10, y: 6 };
  let baseFov = 46;

  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: TIERS[tierIndex].msaa
  });
  const composer = new EffectComposer(renderer, renderTarget);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.45, 1.0);
  const fxPass = new ShaderPass(FX_SHADER);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(fxPass);
  const fx = fxPass.uniforms;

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
      uOpacity: { value: 0.95 }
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
  zenith.position.set(0, 2, -1400);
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
    const arm = Math.min(hx, hy) * 0.18;
    const tick = arm * 0.4;
    const v = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = sx * hx;
        const y = sy * hy;
        v.push(x, y, 0, x - sx * arm, y, 0);
        v.push(x, y, 0, x, y - sy * arm, 0);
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

  const camState = {
    x: 0,
    y: CAMERA_LIFT,
    roll: 0,
    shakeT: 0,
    shakeAmp: 0,
    shakeDur: 0.0001,
    fovKick: 0,
    fovOffset: 0
  };
  const lookTarget = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tmpV = new THREE.Vector3();

  let travel = 0;
  let streakTravel = 0;
  let lastFov = -1;

  function computeField() {
    const aspect = size.aspect;
    baseFov = aspect < 0.85 ? 56 : 46;
    const halfH = CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    field.y = THREE.MathUtils.clamp(halfH * 0.8, 4.5, 8.4);
    field.x = THREE.MathUtils.clamp(halfH * aspect * 1.06, 3.9, 15);
  }

  function applySize() {
    const t = TIERS[tierIndex];
    const dpr = Math.min(window.devicePixelRatio || 1, t.dpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size.w, size.h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(size.w, size.h);
    fx.uRes.value.set(size.w * dpr, size.h * dpr);
    updatePointScale();
  }

  function updatePointScale() {
    const dpr = renderer.getPixelRatio();
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    sharedUniforms.uScale.value = (size.h * dpr) / (2 * Math.tan(fovRad / 2));
  }

  function resize() {
    size.w = Math.max(1, window.innerWidth);
    size.h = Math.max(1, window.innerHeight);
    size.aspect = size.w / size.h;
    camera.aspect = size.aspect;
    computeField();
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    lastFov = camera.fov;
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

  function shake(amount, duration) {
    const amp = reducedMotion ? amount * 0.25 : amount;
    if (amp >= camState.shakeAmp * (camState.shakeT / camState.shakeDur)) {
      camState.shakeAmp = amp;
      camState.shakeDur = Math.max(0.0001, duration);
      camState.shakeT = duration;
    }
  }

  function kickFov(deg) {
    if (reducedMotion) return;
    camState.fovKick = Math.min(18, camState.fovKick + deg);
  }

  function updateCamera(dt, target) {
    const k = 1 - Math.pow(0.0009, dt);
    camState.x += (target.x * FOLLOW_X - camState.x) * k;
    camState.y += (target.y * FOLLOW_Y + CAMERA_LIFT - camState.y) * k;
    const rollTarget = reducedMotion ? 0 : -target.bank * 0.22;
    camState.roll += (rollTarget - camState.roll) * k;
    let sx = 0;
    let sy = 0;
    if (camState.shakeT > 0) {
      camState.shakeT = Math.max(0, camState.shakeT - dt);
      const f = camState.shakeT / camState.shakeDur;
      const a = camState.shakeAmp * f * f;
      sx = (Math.random() - 0.5) * 2 * a;
      sy = (Math.random() - 0.5) * 2 * a;
    }
    camera.position.set(camState.x + sx, camState.y + sy, CAMERA_Z);
    lookTarget.set(target.x * 0.4 + sx * 0.5, target.y * 0.36 - 1.9 + sy * 0.5, -60);
    camera.up.set(Math.sin(camState.roll), Math.cos(camState.roll), 0);
    camera.lookAt(lookTarget);

    camState.fovKick *= Math.pow(0.02, dt);
    if (camState.fovKick < 0.01) camState.fovKick = 0;
    camState.fovOffset += (target.fovOffset - camState.fovOffset) * (1 - Math.pow(0.02, dt));
    const fov = baseFov + camState.fovOffset + camState.fovKick;
    if (Math.abs(fov - lastFov) > 0.005) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      lastFov = fov;
      updatePointScale();
    }
  }

  function updateWorld(dt, env) {
    const speed = env.speed;
    travel = (travel + speed * dt) % STAR_DEPTH;
    starMat.uniforms.uTravel.value = travel;
    streakTravel = (streakTravel + speed * 1.6 * dt) % 360;
    streakMat.uniforms.uTravel.value = streakTravel;
    streakMat.uniforms.uLen.value = Math.min(60, speed * 0.16 + env.warp * 26);
    const streakGoal = Math.min(0.9, env.warp * 0.85 + (env.surge ? 0.22 : 0));
    const so = streakMat.uniforms.uOpacity;
    so.value += (streakGoal - so.value) * Math.min(1, dt * 6);

    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      gate.position.z += speed * dt;
      if (gate.position.z > GATE_NEAR) gate.position.z -= GATE_COUNT * GATE_SPACING;
      const z = gate.position.z;
      const near = THREE.MathUtils.smoothstep(z, -2, GATE_NEAR - 1);
      const pulse = env.surge ? 0.18 + 0.08 * Math.sin(env.time * 7 + i) : 0;
      gateMats[i].opacity = (0.16 + pulse + env.gateBoost * 0.35) * (1 - near);
    }

    const scale = env.zenithScale;
    zenith.scale.setScalar(scale);
    const pulse = env.surge ? 0.5 + 0.5 * Math.sin(env.time * 5.5) : 0;
    coreMat.uniforms.uIntensity.value = 1.3 + pulse * 0.6 + env.zenithFlash * 1.2;
    glowMat.uniforms.uIntensity.value = 1 + pulse * 0.5 + env.zenithFlash * 0.8;
    glowMat.uniforms.uWash.value = 0.5 + (env.surge ? 0.35 : 0) + env.zenithFlash * 0.5;
    ringMat.opacity = 0.22 + pulse * 0.25 + env.zenithFlash * 0.4;
    ringGroup.rotation.z += dt * 0.05;
    for (const child of ringGroup.children) {
      if (child.userData.spin) child.rotation.z += dt * 0.12 * child.userData.spin;
    }
  }

  function setPost(values, dt) {
    const ease = 1 - Math.pow(0.001, dt);
    fx.uFocus.value += (values.focus - fx.uFocus.value) * ease;
    fx.uFlash.value = values.flash;
    fx.uGlitch.value = values.glitch;
    fx.uDamage.value = values.damage;
    fx.uVignette.value = values.vignette;
    bloomPass.strength = values.bloom;
  }

  function render(dt, time) {
    sharedUniforms.uTime.value = time;
    fx.uTime.value = time;
    composer.render(dt);
  }

  function rayToPlaneZ(nx, ny, z, out) {
    ndc.set(nx, ny);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    if (Math.abs(d.z) < 1e-5) return false;
    const t = (z - o.z) / d.z;
    if (t <= 0) return false;
    out.set(o.x + d.x * t, o.y + d.y * t, z);
    return true;
  }

  function project(x, y, z, out) {
    tmpV.set(x, y, z).project(camera);
    out.x = (tmpV.x * 0.5 + 0.5) * size.w;
    out.y = (-tmpV.y * 0.5 + 0.5) * size.h;
    out.visible = tmpV.z < 1;
    return out;
  }

  function worldPerPixel() {
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    return (2 * CAMERA_Z * Math.tan(fovRad / 2)) / size.h;
  }

  function describe() {
    const t = TIERS[tierIndex];
    return 'WebGL2 · ' + t.name + (t.bloom ? ' · Bloom' : '');
  }

  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    applySize();
  });

  setTier(tierIndex);
  resize();

  function compileAll() {
    try { renderer.compile(scene, camera); } catch (_) {}
  }

  return {
    THREE,
    renderer,
    scene,
    camera,
    field,
    size,
    resize,
    updateCamera,
    updateWorld,
    setPost,
    render,
    shake,
    kickFov,
    rayToPlaneZ,
    project,
    worldPerPixel,
    sampleFrame,
    resetGovernorWindow,
    describe,
    compileAll,
    isContextLost: () => contextLost
  };
}
