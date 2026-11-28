import * as THREE from 'three';
import { sharedUniforms } from './stage.js';

export const ET = { ASTEROID: 0, SPEEDER: 1, TANK: 2, SHOOTER: 3 };
export const PICKUP_TYPES = ['hp', 'blast', 'rapid', 'spread', 'shield'];

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lump(x, y, z, s) {
  return Math.sin(x * 1.9 + s) * Math.cos(y * 2.3 + s * 1.7) * 0.5 +
    Math.sin(y * 3.7 - s * 0.6) * Math.cos(z * 3.1 + s) * 0.3 +
    Math.sin(z * 5.3 + x * 2.1 + s * 2.3) * 0.2;
}

function rockGeometry(seed, base, detail, rough) {
  const rnd = mulberry(seed * 9973 + 17);
  const g = base(detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const sx = 0.82 + rnd() * 0.36;
  const sy = 0.78 + rnd() * 0.3;
  const sz = 0.82 + rnd() * 0.36;
  const s = rnd() * 100;
  const craters = [];
  for (let i = 0; i < 3; i++) {
    craters.push(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize());
  }
  let total = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1 + lump(v.x, v.y, v.z, s) * rough;
    for (const c of craters) {
      const d = v.dot(c);
      if (d > 0.86) r -= (d - 0.86) * 1.4 * rough;
    }
    v.set(v.x * r * sx, v.y * r * sy, v.z * r * sz);
    p.setXYZ(i, v.x, v.y, v.z);
    total += v.length();
  }
  const mean = total / p.count;
  g.scale(1 / mean, 1 / mean, 1 / mean);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function starPrism() {
  const shape = new THREE.Shape();
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 1 : 0.42;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
    steps: 1
  });
  g.translate(0, 0, -0.17);
  g.computeVertexNormals();
  return g;
}

function hotColor(v) {
  return new THREE.Color().setScalar(v);
}

function edgeMaterial(opacity) {
  return new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity,
    depthWrite: false
  });
}

export function createShip() {
  const k = 0.034;
  const pts = [[0, -22], [-18, 16], [-6, 8], [0, 12], [6, 8], [18, 16]];
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x * k, y * k);
    else shape.lineTo(x * k, y * k);
  });
  shape.closePath();
  const depth = 0.1;
  const hullGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 1,
    steps: 1
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, depth / 2, 0);
  hullGeo.computeVertexNormals();

  const root = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.scale.setScalar(1.18);
  root.add(tilt);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xd9dde4,
    roughness: 0.4,
    metalness: 0.32,
    flatShading: true,
    emissive: 0x000000
  });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  tilt.add(hull);

  const edgeMat = edgeMaterial(0.6);
  tilt.add(new THREE.LineSegments(new THREE.EdgesGeometry(hullGeo, 20), edgeMat));

  const finShape = new THREE.Shape();
  finShape.moveTo(-0.04, 0.03);
  finShape.lineTo(-0.47, 0.03);
  finShape.lineTo(-0.54, 0.36);
  finShape.lineTo(-0.4, 0.36);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
    steps: 1
  });
  finGeo.rotateY(Math.PI / 2);
  finGeo.translate(-0.0125, 0, 0);
  finGeo.computeVertexNormals();
  const finEdges = new THREE.EdgesGeometry(finGeo, 20);
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    fin.add(new THREE.Mesh(finGeo, hullMat));
    fin.add(new THREE.LineSegments(finEdges, edgeMat));
    fin.position.set(side * 0.23, 0, 0);
    fin.rotation.z = -side * 0.32;
    tilt.add(fin);
  }

  const spineGeo = new THREE.OctahedronGeometry(1, 0);
  spineGeo.scale(0.12, 0.1, 0.5);
  spineGeo.computeVertexNormals();
  const spine = new THREE.Mesh(spineGeo, hullMat);
  spine.position.set(0, 0.06, -0.06);
  tilt.add(spine);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    roughness: 0.12,
    metalness: 0.75,
    flatShading: true
  });
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  canopyGeo.scale(0.075, 0.055, 0.19);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.1, -0.2);
  tilt.add(canopy);

  const gunMats = [];
  const gunGeo = new THREE.BoxGeometry(0.035, 0.035, 0.3);
  for (const side of [-1, 1]) {
    const m = new THREE.MeshBasicMaterial({ color: hotColor(0.25) });
    gunMats.push(m);
    const gun = new THREE.Mesh(gunGeo, m);
    gun.position.set(side * 0.17, -0.005, -0.32);
    tilt.add(gun);
  }

  const engineMat = new THREE.MeshBasicMaterial({ color: hotColor(1.6) });
  const engineGeo = new THREE.CylinderGeometry(0.06, 0.085, 0.12, 8, 1, true);
  engineGeo.rotateX(Math.PI / 2);
  const engine = new THREE.Mesh(engineGeo, engineMat);
  engine.position.set(0, 0, 0.4);
  tilt.add(engine);

  const flameGeo = new THREE.ConeGeometry(0.075, 1, 10, 1, true);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.5);
  const flameMat = new THREE.MeshBasicMaterial({
    color: hotColor(1.6),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.set(0, 0, 0.44);
  tilt.add(flame);
  const flameCoreMat = flameMat.clone();
  flameCoreMat.color = hotColor(2.2);
  flameCoreMat.opacity = 0.9;
  const flameCore = new THREE.Mesh(flameGeo, flameCoreMat);
  flameCore.position.copy(flame.position);
  flameCore.scale.set(0.45, 0.45, 0.6);
  tilt.add(flameCore);

  const tipMat = new THREE.MeshBasicMaterial({ color: hotColor(1.6) });
  const tipGeo = new THREE.BoxGeometry(0.05, 0.03, 0.05);
  const tips = [];
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(side * 0.6, 0.01, 0.52);
    tilt.add(tip);
    tips.push(tip);
  }

  const shieldMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  gl_FragColor = vec4(vec3(1.4), (f * 0.9 + 0.04) * uOpacity);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const shieldGeo = new THREE.IcosahedronGeometry(1.05, 2);
  const shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.visible = false;
  root.add(shield);
  const shieldEdgeMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const shieldEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.08, 1)), shieldEdgeMat);
  shield.add(shieldEdges);

  const focusMat = new THREE.MeshBasicMaterial({
    color: hotColor(1.5),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const focusRing = new THREE.Group();
  const ringGeo = new THREE.TorusGeometry(1.3, 0.01, 4, 96);
  focusRing.add(new THREE.Mesh(ringGeo, focusMat));
  const tickGeo = new THREE.BoxGeometry(0.02, 0.18, 0.02);
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(tickGeo, focusMat);
    const a = (i / 4) * Math.PI * 2;
    t.position.set(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0);
    t.rotation.z = a + Math.PI / 2;
    focusRing.add(t);
  }
  focusRing.visible = false;
  root.add(focusRing);

  return {
    root,
    tilt,
    hullMat,
    edgeMat,
    gunMats,
    engineMat,
    flame,
    flameCore,
    flameMat,
    flameCoreMat,
    tipMat,
    shield,
    shieldMat,
    shieldEdgeMat,
    focusRing,
    focusMat,
    muzzleOffsets: [new THREE.Vector3(-0.17, 0, -0.48), new THREE.Vector3(0.17, 0, -0.48)],
    engineOffset: new THREE.Vector3(0, 0, 0.5)
  };
}

export function createEnemyKit(scene) {
  const rockVariants = [];
  for (let i = 0; i < 9; i++) {
    const g = rockGeometry(i + 1, (d) => new THREE.IcosahedronGeometry(1, d), 1, 0.3);
    rockVariants.push({ geo: g, edges: new THREE.EdgesGeometry(g, 22) });
  }
  const tankVariants = [];
  for (let i = 0; i < 3; i++) {
    const g = rockGeometry(40 + i, (d) => new THREE.DodecahedronGeometry(1, d), 0, 0.12);
    tankVariants.push({ geo: g, edges: new THREE.EdgesGeometry(g, 10) });
  }
  const speederGeo = new THREE.OctahedronGeometry(1, 0);
  speederGeo.scale(0.62, 0.5, 2.0);
  speederGeo.computeVertexNormals();
  const speederEdges = new THREE.EdgesGeometry(speederGeo, 1);
  const shooterGeo = starPrism();
  const shooterEdges = new THREE.EdgesGeometry(shooterGeo, 25);
  const coreGeo = new THREE.IcosahedronGeometry(0.26, 1);
  const haloGeo = new THREE.TorusGeometry(1.42, 0.022, 5, 80);
  const armorGeo = new THREE.TorusGeometry(1.3, 0.08, 4, 28);
  const armorEdges = new THREE.EdgesGeometry(armorGeo, 30);

  const baseMats = {
    [ET.ASTEROID]: new THREE.MeshStandardMaterial({ color: 0x80858e, roughness: 0.86, metalness: 0.06, flatShading: true, emissive: 0x0d0d0f }),
    [ET.SPEEDER]: new THREE.MeshStandardMaterial({ color: 0xa3a9b3, roughness: 0.42, metalness: 0.4, flatShading: true }),
    [ET.TANK]: new THREE.MeshStandardMaterial({ color: 0x4a4f58, roughness: 0.66, metalness: 0.45, flatShading: true, emissive: 0x0b0b0d }),
    [ET.SHOOTER]: new THREE.MeshStandardMaterial({ color: 0x777c85, roughness: 0.4, metalness: 0.55, flatShading: true })
  };
  const edgeOpacity = {
    [ET.ASTEROID]: 0.34,
    [ET.SPEEDER]: 0.55,
    [ET.TANK]: 0.42,
    [ET.SHOOTER]: 0.6
  };
  const hpBgMat = new THREE.SpriteMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.85, depthWrite: false });

  const pools = { 0: [], 1: [], 2: [], 3: [] };

  function build(type) {
    const root = new THREE.Group();
    const spin = new THREE.Group();
    root.add(spin);
    const mat = baseMats[type].clone();
    const edgeMat = edgeMaterial(edgeOpacity[type]);
    let geo;
    let edges;
    if (type === ET.ASTEROID) { geo = rockVariants[0].geo; edges = rockVariants[0].edges; }
    else if (type === ET.TANK) { geo = tankVariants[0].geo; edges = tankVariants[0].edges; }
    else if (type === ET.SPEEDER) { geo = speederGeo; edges = speederEdges; }
    else { geo = shooterGeo; edges = shooterEdges; }
    const body = new THREE.Mesh(geo, mat);
    const lines = new THREE.LineSegments(edges, edgeMat);
    spin.add(body);
    spin.add(lines);

    let core = null;
    let coreMat = null;
    if (type === ET.SHOOTER) {
      coreMat = new THREE.MeshBasicMaterial({ color: hotColor(1) });
      core = new THREE.Mesh(coreGeo, coreMat);
      root.add(core);
    }
    let armor = null;
    if (type === ET.TANK) {
      armor = new THREE.Group();
      armor.add(new THREE.Mesh(armorGeo, mat));
      armor.add(new THREE.LineSegments(armorEdges, edgeMat));
      armor.rotation.x = Math.PI / 2 - 0.35;
      root.add(armor);
    }
    const haloMat = new THREE.MeshBasicMaterial({
      color: hotColor(2.2),
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.visible = false;
    root.add(halo);

    const hpBg = new THREE.Sprite(hpBgMat);
    hpBg.center.set(0, 0.5);
    hpBg.visible = false;
    hpBg.renderOrder = 6;
    root.add(hpBg);
    const hpFillMat = new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    hpFillMat.color.setScalar(1.6);
    const hpFill = new THREE.Sprite(hpFillMat);
    hpFill.center.set(0, 0.5);
    hpFill.visible = false;
    hpFill.renderOrder = 7;
    root.add(hpFill);

    root.visible = false;
    scene.add(root);
    const view = { type, root, spin, body, lines, mat, edgeMat, baseEdge: edgeOpacity[type], core, coreMat, armor, halo, haloMat, hpBg, hpFill, inUse: false };
    return view;
  }

  function acquire(type, elite, radius, variant, hpBar) {
    const pool = pools[type];
    const view = pool.length ? pool.pop() : build(type);
    view.inUse = true;
    if (type === ET.ASTEROID) {
      const v = rockVariants[variant % rockVariants.length];
      view.body.geometry = v.geo;
      view.lines.geometry = v.edges;
    } else if (type === ET.TANK) {
      const v = tankVariants[variant % tankVariants.length];
      view.body.geometry = v.geo;
      view.lines.geometry = v.edges;
    }
    view.spin.scale.setScalar(radius);
    if (view.core) view.core.scale.setScalar(radius);
    if (view.armor) view.armor.scale.setScalar(radius);
    view.halo.visible = !!elite;
    view.halo.scale.setScalar(radius);
    view.halo.rotation.set(Math.random() * 0.8 - 0.4, Math.random() * 0.8 - 0.4, 0);
    view.mat.emissive.setScalar(0);
    view.edgeMat.opacity = elite ? Math.min(1, view.baseEdge + 0.35) : view.baseEdge;
    view.spin.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    const barW = Math.max(0.8, radius * 1.5);
    view.hpBg.visible = view.hpFill.visible = !!hpBar;
    view.hpBg.scale.set(barW, 0.075, 1);
    view.hpBg.position.set(-barW / 2, radius * 1.25 + 0.3, 0);
    view.hpFill.position.copy(view.hpBg.position);
    view.hpFill.scale.set(barW, 0.075, 1);
    view.barW = barW;
    view.root.visible = true;
    return view;
  }

  function release(view) {
    if (!view || !view.inUse) return;
    view.inUse = false;
    view.root.visible = false;
    pools[view.type].push(view);
  }

  function prewarm(counts) {
    for (const type of [ET.ASTEROID, ET.SPEEDER, ET.TANK, ET.SHOOTER]) {
      const n = counts[type] || 0;
      for (let i = pools[type].length; i < n; i++) pools[type].push(build(type));
    }
  }

  return { acquire, release, prewarm };
}

function glyphTexture(type) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  g.lineWidth = 4;
  const arm = 16;
  const s = 50;
  g.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      g.moveTo(sx * s, sy * (s - arm));
      g.lineTo(sx * s, sy * s);
      g.lineTo(sx * (s - arm), sy * s);
    }
  }
  g.stroke();
  g.scale(4.4, 4.4);
  g.lineWidth = 1.6;
  g.beginPath();
  if (type === 'hp') {
    g.moveTo(-5, 0); g.lineTo(5, 0);
    g.moveTo(0, -5); g.lineTo(0, 5);
  } else if (type === 'blast') {
    g.moveTo(-3, -6); g.lineTo(1, -1); g.lineTo(-2, -1);
    g.lineTo(3, 6); g.lineTo(-1, 1); g.lineTo(2, 1);
    g.closePath();
  } else if (type === 'rapid') {
    g.moveTo(-4, -4); g.lineTo(0, 0); g.lineTo(-4, 4);
    g.moveTo(0, -4); g.lineTo(4, 0); g.lineTo(0, 4);
  } else if (type === 'spread') {
    g.moveTo(-4, -5); g.lineTo(-4, 5);
    g.moveTo(0, -5); g.lineTo(0, 5);
    g.moveTo(4, -5); g.lineTo(4, 5);
  } else {
    g.arc(0, 0, 5, 0, Math.PI * 2);
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

export function createPickupKit(scene) {
  const frameGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.62, 0));
  const iconMats = {};
  for (const t of PICKUP_TYPES) {
    const m = new THREE.SpriteMaterial({
      map: glyphTexture(t),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    m.color.setScalar(1.15);
    m.opacity = 0.9;
    iconMats[t] = m;
  }
  const pool = [];

  function build() {
    const root = new THREE.Group();
    const frameMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    frameMat.color.setScalar(1.05);
    const frame = new THREE.LineSegments(frameGeo, frameMat);
    root.add(frame);
    const icon = new THREE.Sprite(iconMats.hp);
    icon.scale.setScalar(0.8);
    root.add(icon);
    root.visible = false;
    scene.add(root);
    return { root, frame, frameMat, icon, inUse: false };
  }

  function acquire(type) {
    const view = pool.length ? pool.pop() : build();
    view.inUse = true;
    view.icon.material = iconMats[type];
    view.root.visible = true;
    view.root.scale.setScalar(1);
    return view;
  }

  function release(view) {
    if (!view || !view.inUse) return;
    view.inUse = false;
    view.root.visible = false;
    pool.push(view);
  }

  return { acquire, release };
}

export function createPlayerBullets(scene, max) {
  const geo = new THREE.BoxGeometry(0.07, 0.07, 1.3);
  const mat = new THREE.MeshBasicMaterial({ color: hotColor(2.8), fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);
  const dir = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1);

  function write(i, x, y, z, vx, vy, vz, stretch) {
    p.set(x, y, z);
    dir.set(vx, vy, vz).normalize();
    q.setFromUnitVectors(fwd, dir);
    s.set(1, 1, stretch);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }

  function commit(n) {
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  return { write, commit };
}

function pointsLayer(scene, max, attrs, material) {
  const geo = new THREE.BufferGeometry();
  const buffers = {};
  const position = new Float32Array(max * 3);
  const pa = new THREE.BufferAttribute(position, 3);
  pa.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  buffers.position = position;
  for (const name of attrs) {
    const arr = new Float32Array(max);
    const a = new THREE.BufferAttribute(arr, 1);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    buffers[name] = arr;
  }
  geo.setDrawRange(0, 0);
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  scene.add(points);

  function commit(n) {
    geo.setDrawRange(0, n);
    if (n <= 0) return;
    geo.attributes.position.needsUpdate = true;
    for (const name of attrs) geo.attributes[name].needsUpdate = true;
  }

  return { buffers, commit, points, geo };
}

export function createEnemyBullets(scene, max) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uScale: sharedUniforms.uScale,
      uTime: sharedUniforms.uTime
    },
    vertexShader: `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vAlpha;
varying float vSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.05);
  float size = aSize * uScale / depth;
  gl_PointSize = clamp(size, 4.0, 90.0);
  vSize = gl_PointSize;
  float fog = exp(-depth * depth * 0.00007);
  vAlpha = aAlpha * fog;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform float uTime;
varying float vAlpha;
varying float vSize;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float d = length(pc);
  float aa = clamp(2.0 / max(vSize, 1.0), 0.03, 0.3);
  float ring = 1.0 - smoothstep(0.07, 0.07 + aa, abs(d - 0.72));
  float core = 1.0 - smoothstep(0.24, 0.24 + aa, d);
  float pulse = 0.8 + 0.2 * sin(uTime * 18.0);
  float a = clamp(ring * pulse + core, 0.0, 1.0) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.9), a);
}`,
    transparent: true,
    depthWrite: false
  });
  const layer = pointsLayer(scene, max, ['aSize', 'aAlpha'], material);
  const { position, aSize, aAlpha } = layer.buffers;
  function write(i, x, y, z, size, alpha) {
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    aSize[i] = size;
    aAlpha[i] = alpha;
  }
  return { write, commit: layer.commit };
}

export function createMarkers(scene, max) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uScale: sharedUniforms.uScale, uTime: sharedUniforms.uTime },
    vertexShader: `
attribute float aSize;
attribute float aAlpha;
attribute float aStyle;
uniform float uScale;
varying float vAlpha;
varying float vSize;
varying float vStyle;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.05);
  gl_PointSize = clamp(aSize * uScale / depth, 8.0, 220.0);
  vSize = gl_PointSize;
  vAlpha = aAlpha;
  vStyle = aStyle;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform float uTime;
varying float vAlpha;
varying float vSize;
varying float vStyle;
void main() {
  vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
  float d = max(p.x, p.y);
  float t = max(1.6 / max(vSize, 1.0), 0.02);
  float outline = smoothstep(1.0 - t * 2.4, 1.0 - t * 1.4, d) * (1.0 - smoothstep(1.0 - t * 0.4, 1.0, d));
  float corner = smoothstep(0.42, 0.52, min(p.x, p.y));
  float a = outline * corner;
  if (vStyle > 1.5) {
    a = outline * (0.55 + 0.45 * step(0.5, fract(uTime * 6.0)));
  } else if (vStyle > 0.5) {
    float dotMark = 1.0 - smoothstep(0.07, 0.07 + t, d);
    a = max(a, dotMark);
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.5), a);
}`,
    transparent: true,
    depthWrite: false,
    depthTest: false
  });
  const layer = pointsLayer(scene, max, ['aSize', 'aAlpha', 'aStyle'], material);
  layer.points.renderOrder = 20;
  const { position, aSize, aAlpha, aStyle } = layer.buffers;
  function write(i, x, y, z, size, alpha, style) {
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    aSize[i] = size;
    aAlpha[i] = alpha;
    aStyle[i] = style;
  }
  return { write, commit: layer.commit };
}

export function createReticle(scene) {
  const v = [];
  const r = 0.55;
  const gap = 0.22;
  v.push(-r, 0, 0, -gap, 0, 0, gap, 0, 0, r, 0, 0);
  v.push(0, -r, 0, 0, -gap, 0, 0, gap, 0, 0, r, 0);
  const s = 0.32;
  const arm = 0.12;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      v.push(sx * s, sy * s, 0, sx * (s - arm), sy * s, 0);
      v.push(sx * s, sy * s, 0, sx * s, sy * (s - arm), 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    depthTest: false,
    fog: false
  });
  const obj = new THREE.LineSegments(g, mat);
  obj.renderOrder = 21;
  obj.frustumCulled = false;
  obj.visible = false;
  scene.add(obj);
  return { obj, mat };
}
