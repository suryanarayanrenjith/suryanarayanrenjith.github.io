import * as THREE from 'three';
import { createRig, CAMERA_Z } from './rig.js';
import { ET } from './models.js';

export const ZENITH_POS = { x: 0, y: 2, z: -1400 };
const STAR_COUNT = 420;
const STAR_DEPTH = 640;
const GATE_COUNT = 6;
const GATE_SPACING = 52;
const GATE_NEAR = 16;
const SHIP_PTS = [[0, -22], [-18, 16], [-6, 8], [0, 12], [6, 8], [18, 16]];

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function easeOutCubic(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

export function createStage2D(canvas, { reducedMotion, light }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const scene = new THREE.Scene();
  const rig = createRig({ reducedMotion });
  const camera = rig.camera;
  const size = rig.size;
  const field = rig.field;
  scene.add(camera);

  let dpr = 1;
  let world = null;
  let effects = null;
  let intro = 0;
  let lightOn = !!light;
  let paletteMix = lightOn ? 1 : 0;
  const post = { focus: 0, flash: 0, glitch: 0, damage: 0, vignette: 0.5 };
  const env = { speed: 0, warp: 0, surge: false, gateBoost: 0, zenithScale: 1, zenithFlash: 0, time: 0 };
  const pt = { x: 0, y: 0, visible: true, depth: 0 };
  const pt2 = { x: 0, y: 0, visible: true, depth: 0 };
  const shapes = new WeakMap();

  const stars = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    let x;
    let y;
    do {
      x = rand(-150, 150);
      y = rand(-95, 95);
    } while (x * x * 0.6 + y * y < 18 * 18);
    stars.push({ x, y, z: -Math.random() * STAR_DEPTH, s: 0.25 + Math.pow(Math.random(), 3) * 0.9, a: 0.45 + Math.random() * 0.55, p: Math.random() * 6.28, h: Math.random() });
  }
  const gates = [];
  for (let i = 0; i < GATE_COUNT; i++) gates.push({ z: GATE_NEAR - (i + 1) * GATE_SPACING, o: 0.2 });

  function colors() {
    const t = paletteMix;
    const mixc = (a, b) => Math.round(a + (b - a) * t);
    const bg = mixc(0, 246);
    const fg = mixc(255, 16);
    return { bg: `rgb(${bg},${bg},${bg})`, ink: `rgb(${fg},${fg},${fg})`, inkRgb: `${fg},${fg},${fg}` };
  }

  function scaleAt(z) {
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    return size.h / (2 * Math.tan(fovRad / 2) * Math.max(0.6, CAMERA_Z - z));
  }

  function resize() {
    rig.resize(window.innerWidth, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    return field;
  }

  function updateWorld(dt, e) {
    Object.assign(env, e);
    for (const s of stars) {
      s.z += e.speed * dt * 0.9;
      if (s.z > CAMERA_Z - 1) {
        s.z -= STAR_DEPTH;
        s.x = rand(-150, 150);
        s.y = rand(-95, 95);
      }
    }
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      g.z += e.speed * dt;
      if (g.z > GATE_NEAR) g.z -= GATE_COUNT * GATE_SPACING;
      const near = THREE.MathUtils.smoothstep(g.z, -2, GATE_NEAR - 1);
      const pulse = e.surge ? 0.18 + 0.08 * Math.sin(e.time * 7 + i) : 0;
      g.o = (0.16 + pulse + e.gateBoost * 0.35) * (1 - near) * intro;
    }
  }

  function setPost(values, dt) {
    const ease = 1 - Math.pow(0.001, dt);
    post.focus += (values.focus - post.focus) * ease;
    post.flash = values.flash;
    post.glitch = values.glitch;
    post.damage = values.damage;
    post.vignette = values.vignette;
    paletteMix += ((lightOn ? 1 : 0) - paletteMix) * Math.min(1, dt * 5);
  }

  function asteroidShape(e) {
    let s = shapes.get(e);
    if (s) return s;
    const n = e.type === ET.TANK ? 8 : e.type === ET.SHOOTER ? 6 : e.type === ET.SPEEDER ? 4 : 9;
    s = [];
    let seed = (e.sz * 1000) | 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let r = 1;
      if (e.type === ET.ASTEROID) r = 0.72 + rnd() * 0.42;
      if (e.type === ET.SPEEDER) r = i % 2 ? 0.55 : 1.25;
      s.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    shapes.set(e, s);
    return s;
  }

  function drawPoly(points, cx, cy, scale, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const [px, py] = points[i];
      const x = cx + (px * c - py * s) * scale;
      const y = cy + (px * s + py * c) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawBackdrop(pal) {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, size.w, size.h);
    rig.project(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z, pt);
    const grow = easeOutCubic(intro);
    const birth = intro < 1 ? Math.sin(Math.min(1, intro) * Math.PI) : 0;
    const flash = env.zenithFlash + birth * 1.4 + (env.surge ? 0.3 : 0);
    const glowR = Math.max(size.w, size.h) * (0.32 + flash * 0.2) * Math.max(0.05, grow);
    const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, glowR);
    grad.addColorStop(0, `rgba(${pal.inkRgb},${0.18 + flash * 0.25})`);
    grad.addColorStop(0.18, `rgba(${pal.inkRgb},${0.05 + flash * 0.06})`);
    grad.addColorStop(1, `rgba(${pal.inkRgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size.w, size.h);

    ctx.fillStyle = pal.ink;
    for (const s of stars) {
      rig.project(s.x, s.y, s.z, pt2);
      if (!pt2.visible) continue;
      const d = CAMERA_Z - s.z;
      const px = Math.min(5, Math.max(1, s.s * 120 / d));
      const tw = 0.75 + 0.25 * Math.sin(env.time * 1.3 + s.p);
      const far = 1 - THREE.MathUtils.smoothstep(d, STAR_DEPTH - 200, STAR_DEPTH);
      const bt = Math.min(1, Math.max(0, intro * 1.6 - s.h * 0.6));
      const be = 1 - (1 - bt) * (1 - bt) * (1 - bt);
      const sx = pt.x + (pt2.x - pt.x) * be;
      const sy = pt.y + (pt2.y - pt.y) * be;
      ctx.globalAlpha = s.a * tw * far * Math.min(1, d / 8) * THREE.MathUtils.smoothstep(bt, 0, 0.3);
      ctx.fillRect(sx - px / 2, sy - px / 2, px, px);
    }

    const core = (6 + flash * 6) * Math.max(0.15, grow);
    ctx.globalAlpha = Math.min(1, 0.85 + flash * 0.2);
    ctx.fillRect(pt.x - core / 2, pt.y - core / 2, core, core);
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1;
    ctx.globalAlpha = (0.28 + flash * 0.3) * grow;
    const ringR = 26 * env.zenithScale * grow;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, ringR * 1.5, env.time * 0.2, env.time * 0.2 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const b = ringR * 2.05;
    const arm = ringR * 0.42;
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.moveTo(pt.x + sx * b, pt.y + sy * b);
        ctx.lineTo(pt.x + sx * (b - arm), pt.y + sy * b);
        ctx.moveTo(pt.x + sx * b, pt.y + sy * b);
        ctx.lineTo(pt.x + sx * b, pt.y + sy * (b - arm));
      }
    }
    ctx.stroke();

    const hx = field.x + 1.1;
    const hy = field.y + 1.1;
    for (const g of gates) {
      if (g.o <= 0.004) continue;
      ctx.globalAlpha = Math.min(1, g.o);
      const a = Math.min(hx, hy) * 0.18;
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          rig.project(sx * hx, sy * hy, g.z, pt);
          rig.project(sx * (hx - a), sy * hy, g.z, pt2);
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt2.x, pt2.y);
          rig.project(sx * hx, sy * (hy - a), g.z, pt2);
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt2.x, pt2.y);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawWorld(pal) {
    if (!world) return;
    const { ship, enemies, bullets, enemyBullets, pickups, reticle } = world;
    const list = [];
    for (const e of enemies) if (e.alive) list.push(e);
    list.sort((a, b) => a.z - b.z);
    ctx.lineJoin = 'round';
    for (const e of list) {
      rig.project(e.x, e.y, e.z, pt);
      if (!pt.visible) continue;
      const sc = e.r * scaleAt(e.z) * (e.view.root.scale.x || 1);
      if (sc < 0.4) continue;
      const fog = Math.min(1, Math.exp(-Math.pow((CAMERA_Z - e.z) * 0.0072, 2)) * 1.15);
      const ang = e.view.spin.rotation.z;
      drawPoly(asteroidShape(e), pt.x, pt.y, sc, ang);
      ctx.globalAlpha = (0.16 + e.flash * 0.6) * fog;
      ctx.fillStyle = pal.ink;
      ctx.fill();
      ctx.globalAlpha = (0.55 + (e.elite ? 0.3 : 0)) * fog;
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = Math.max(1, sc * 0.06);
      ctx.stroke();
      if (e.type === ET.SHOOTER) {
        const t = e.telegraph || 0;
        ctx.globalAlpha = (0.5 + t * 0.5) * fog;
        const c = sc * (0.28 + t * 0.2);
        ctx.fillRect(pt.x - c / 2, pt.y - c / 2, c, c);
      }
      if (e.type === ET.TANK) {
        ctx.globalAlpha = 0.35 * fog;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sc * 1.25, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.elite) {
        ctx.globalAlpha = 0.5 * fog;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sc * 1.55, env.time, env.time + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (e.maxHp > 1 && !e.doomed) {
        const w = sc * 1.5;
        ctx.globalAlpha = 0.25 * fog;
        ctx.fillRect(pt.x - w / 2, pt.y - sc * 1.35 - 4, w, 2);
        ctx.globalAlpha = 0.9 * fog;
        ctx.fillRect(pt.x - w / 2, pt.y - sc * 1.35 - 4, w * (e.hp / e.maxHp), 2);
      }
    }

    ctx.globalAlpha = 1;
    for (const p of pickups) {
      rig.project(p.x, p.y, p.z, pt);
      if (!pt.visible) continue;
      const sc = 0.55 * scaleAt(p.z) * (p.view.root.scale.x || 1);
      drawPoly([[0, -1], [1, 0], [0, 1], [-1, 0]], pt.x, pt.y, sc, p.age * 2);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = `700 ${Math.max(8, sc * 0.9) | 0}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.ink;
      ctx.fillText(p.type === 'hp' ? '+' : p.type[0].toUpperCase(), pt.x, pt.y + 0.5);
    }

    ctx.strokeStyle = pal.ink;
    ctx.lineCap = 'round';
    for (let i = 0; i < bullets.count; i++) {
      const b = bullets.items[i];
      rig.project(b.x, b.y, b.z, pt);
      rig.project(b.x - b.vx * 0.02, b.y - b.vy * 0.02, b.z - b.vz * 0.02, pt2);
      if (!pt.visible || !pt2.visible) continue;
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = Math.max(1.2, 0.09 * scaleAt(b.z));
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt2.x, pt2.y);
      ctx.stroke();
    }
    ctx.fillStyle = pal.ink;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      rig.project(b.x, b.y, b.z, pt);
      if (!pt.visible) continue;
      const s = Math.max(2, 0.32 * scaleAt(b.z));
      ctx.globalAlpha = 0.9;
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
      ctx.globalAlpha = 0.35;
      ctx.strokeRect(pt.x - s, pt.y - s, s * 2, s * 2);
    }

    if (effects) effects.draw(ctx, { project: rig.project, scaleAt, ink: pal.ink, pt });

    if (reticle && reticle.obj.visible) {
      rig.project(reticle.obj.position.x, reticle.obj.position.y, reticle.obj.position.z, pt);
      const r = 9;
      ctx.globalAlpha = reticle.mat.opacity;
      ctx.lineWidth = 1;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(reticle.obj.rotation.z);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }

    if (ship.root.visible && ship.tilt.visible) {
      rig.project(ship.root.position.x, ship.root.position.y, 0, pt);
      const sc = 0.034 * scaleAt(0);
      const roll = ship.tilt.rotation.z;
      ctx.globalAlpha = 1;
      drawPoly(SHIP_PTS, pt.x, pt.y, sc, roll);
      ctx.fillStyle = pal.ink;
      ctx.fill();
      const flame = 6 + ship.thrust * 14;
      ctx.globalAlpha = 0.45 + ship.thrust * 0.4;
      ctx.beginPath();
      ctx.moveTo(pt.x - 4 * sc * 1.0, pt.y + 12 * sc);
      ctx.lineTo(pt.x, pt.y + (12 + flame) * sc);
      ctx.lineTo(pt.x + 4 * sc * 1.0, pt.y + 12 * sc);
      ctx.closePath();
      ctx.fill();
      if (ship.shield.visible) {
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.15 * scaleAt(0), 0, Math.PI * 2);
        ctx.stroke();
      }
      if (ship.focusRing.visible) {
        ctx.globalAlpha = ship.focusMat.opacity * 0.8;
        ctx.setLineDash([2, 6]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 0.75 * scaleAt(0), env.time, env.time + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPost(pal) {
    const w = size.w;
    const h = size.h;
    if (post.glitch > 0.02) {
      const bands = 6;
      for (let i = 0; i < bands; i++) {
        if (Math.random() > 0.5) continue;
        const y = Math.random() * h;
        const bh = 4 + Math.random() * 18;
        const off = (Math.random() - 0.5) * 40 * post.glitch;
        ctx.drawImage(canvas, 0, y * dpr, canvas.width, bh * dpr, off, y, w, bh);
      }
    }
    const vig = Math.min(0.95, post.vignette * intro + post.focus * 0.5);
    const vigRgb = paletteMix > 0.5 ? '246,246,246' : '0,0,0';
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, `rgba(${vigRgb},0)`);
    g.addColorStop(1, `rgba(${vigRgb},${vig})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const edge = post.damage;
    if (edge > 0.01) {
      const d = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.7);
      d.addColorStop(0, `rgba(${pal.inkRgb},0)`);
      d.addColorStop(1, `rgba(${pal.inkRgb},${Math.min(0.6, edge * 0.55)})`);
      ctx.fillStyle = d;
      ctx.fillRect(0, 0, w, h);
    }
    const flash = Math.min(0.9, post.flash + (effects ? effects.flashLevel() : 0));
    if (flash > 0.005) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = pal.ink;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = colors();
    drawBackdrop(pal);
    drawWorld(pal);
    drawPost(pal);
  }

  resize();

  return {
    THREE,
    hosted: false,
    kind: '2d',
    renderer: null,
    scene,
    camera,
    field,
    size,
    resize,
    updateCamera: rig.updateCamera,
    updateWorld,
    setPost,
    setIntro(v) { intro = Math.max(0, Math.min(1, v)); },
    setLight(on) { lightOn = !!on; },
    render,
    shake: rig.shake,
    kickFov: rig.kickFov,
    rayToPlaneZ: rig.rayToPlaneZ,
    project: rig.project,
    worldPerPixel: rig.worldPerPixel,
    zenithScreen: (out) => rig.project(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z, out),
    sampleFrame() { return null; },
    resetGovernorWindow() {},
    describe() { return 'Canvas 2D · WebGL unavailable'; },
    compileAll() {},
    bindWorld(w) { world = w; },
    bindEffects(fx) { effects = fx; },
    dispose() {
      world = null;
      effects = null;
    },
    isContextLost: () => false
  };
}
