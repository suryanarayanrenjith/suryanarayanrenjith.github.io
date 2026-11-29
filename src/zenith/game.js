import * as THREE from 'three';
import { createStage, CAMERA_Z } from './stage.js';
import { createStage2D } from './stage2d.js';
import { createEffects2D } from './effects2d.js';
import {
  ET,
  createShip,
  createEnemyKit,
  createPickupKit,
  createPlayerBullets,
  createEnemyBullets,
  createMarkers,
  createReticle
} from './models.js';
import { createEffects } from './effects.js';
import { createAudio, BGM_VOLUME, MENU_VOLUME, DUCK_VOLUME } from './audio.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';

const SZ = 0.036;
const SPAWN_Z = -118;
const ESCAPE_Z = 2.2;
const DESPAWN_Z = CAMERA_Z + 4;
const APPROACH_SCALE = 16;
const MAX_SPEED = 22;
const ARRIVAL = 1.8;
const TOUCH_GAIN = 1.5;
const BULLET_SPEED = 150;
const BULLET_FAR = -240;
const BULLET_R = 0.09;
const SHIP_HIT = 9 * SZ;
const SHIP_BULLET_HIT = 0.36;
const PICKUP_GRAB = 1.15;
const PICKUP_SPEED = 16;
const MAX_BULLETS = 120;
const MAX_ENEMY_BULLETS = 160;
const MAX_ENEMIES = 30;
const MAX_PICKUPS = 6;
const MAX_HP = 3;
const FIRE_COOLDOWN = 0.12;
const HOLD_FIRE_RATE = 0.3;
const MAX_HEAT = 100;
const HEAT_PER_SHOT = 10;
const HEAT_COOL_RATE = 25;
const OVERHEAT_DURATION = 1.5;
const MAX_FOCUS = 100;
const FOCUS_DRAIN = 30;
const FOCUS_RECOVER = 20;
const TOUCH_FOCUS = 1.5;
const STORM_ACTIVE = 8;
const STORM_CALM = 14;
const BLAST_WAVE_SPEED = 170;
const WORLD_SPEED = 46;
const DEATH_SEQUENCE = 1.8;
const LEVEL_SCORES = [0, 200, 500, 1000, 1800, 3000, 4500, 6500, 9000, 12000, Infinity];
const BEST_KEY = 'zenithApproachBest';
const LEGACY_BEST_KEY = 'voidRunnerBest';
const TOUCH_UA_RE = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Silk/i;

const MODE = { MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', DYING: 'dying', OVER: 'over' };

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function smooth01(x, a, b) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function segDist2(ax, ay, az, bx, by, bz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = len2 > 1e-9 ? -(ax * dx + ay * dy + az * dz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const cz = az + dz * t;
  return cx * cx + cy * cy + cz * cz;
}

function detectTouchDevice() {
  const ua = navigator.userAgent || '';
  const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  const mq = (q) => { try { return window.matchMedia(q).matches; } catch (_) { return false; } };
  if (TOUCH_UA_RE.test(ua)) return true;
  return hasTouch && (mq('(pointer: coarse)') || !mq('(hover: hover) and (pointer: fine)'));
}

function loadBest() {
  try {
    const stored = window.localStorage.getItem(BEST_KEY);
    const legacy = window.localStorage.getItem(LEGACY_BEST_KEY);
    const value = parseInt(stored || legacy || '0', 10) || 0;
    if (!stored && legacy != null) {
      try { window.localStorage.setItem(BEST_KEY, legacy); } catch (_) {}
      try { window.localStorage.removeItem(LEGACY_BEST_KEY); } catch (_) {}
    }
    return value;
  } catch (_) {
    return 0;
  }
}

function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch (_) {}
}

function makeDensePool(size, factory) {
  const items = [];
  for (let i = 0; i < size; i++) items.push(factory());
  return {
    items,
    count: 0,
    take() {
      if (this.count >= size) return null;
      return this.items[this.count++];
    },
    removeAt(i) {
      const last = --this.count;
      const dead = this.items[i];
      this.items[i] = this.items[last];
      this.items[last] = dead;
    },
    clear() {
      this.count = 0;
    }
  };
}

function easeOut(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeOutBack(t) {
  const u = clamp(t, 0, 1) - 1;
  return 1 + 2.70158 * u * u * u + 1.70158 * u * u;
}

const SPAWN_IN = 0.6;

export function createZenith(opts) {
  const root = opts.root;
  const surface = opts.surface;
  const ac = new AbortController();
  const signal = ac.signal;
  const q = (id) => root.querySelector('#zn-' + id);
  const reducedMotion = (() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  })();
  const INTRO = reducedMotion ? 0.6 : 1.9;
  const OUTRO = reducedMotion ? 0.35 : 1.05;
  let introT = 0;
  let outroT = -1;
  let outroResolve = null;
  let entranceZ = 26;

  let touchUI = detectTouchDevice();
  let controlsKind = touchUI ? 'touch' : 'desktop';
  let lastDevice = touchUI ? 'touch' : 'mouse';
  const hud = createHud({ maxHp: MAX_HP, root });
  const applyDeviceUI = () => {
    hud.setTouchUI(touchUI);
    hud.renderControls(controlsKind);
    hud.setHint(touchUI
      ? 'Drag to steer · Hold to fire · Two fingers to focus'
      : controlsKind === 'pad'
        ? 'Stick steer · A fire · B blast · LT focus'
        : 'Mouse / WASD steer · Click / J fire · Space blast · Shift focus');
  };
  applyDeviceUI();
  hud.showOverlay(null);

  let stage = null;
  if (opts.webgl !== false) {
    stage = createStage(opts.host ? null : opts.canvas3d, { isTouch: touchUI, reducedMotion, host: opts.host || null, light: !!opts.light });
  }
  if (!stage) {
    stage = createStage2D(opts.canvas2d, { reducedMotion, light: !!opts.light });
  }
  if (!stage) throw new Error('No renderer available');
  const kind = stage.kind === '2d' ? '2d' : stage.hosted ? 'hosted' : 'webgl';
  root.dataset.renderer = kind;

  const { scene, field } = stage;
  const audio = createAudio(q('bgm'), q('bgmSource'));
  hud.setMuted(audio.isMuted());

  const ship = Object.assign(createShip(), {
    x: 0, y: -1.5, px: 0, py: -1.5, vx: 0, vy: 0, tx: 0, ty: -1.5,
    bank: 0, roll: 0, thrust: 0, hp: MAX_HP, invuln: 0,
    dragOX: 0, dragOY: 0
  });
  scene.add(ship.root);

  const enemyKit = createEnemyKit(scene);
  const pickupKit = createPickupKit(scene);
  const bulletView = createPlayerBullets(scene, MAX_BULLETS);
  const enemyBulletView = createEnemyBullets(scene, MAX_ENEMY_BULLETS);
  const markers = createMarkers(scene, 40);
  const reticle = createReticle(scene);
  const fx = kind === '2d' ? createEffects2D() : createEffects(scene);
  if (stage.bindEffects) stage.bindEffects(fx);

  const bullets = makeDensePool(MAX_BULLETS, () => ({
    x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, target: null, age: 0
  }));
  const enemyBullets = makeDensePool(MAX_ENEMY_BULLETS, () => ({
    x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, age: 0
  }));
  const enemies = [];
  const pickups = [];

  const g = {
    score: 0,
    level: 1,
    gameSpeed: 1,
    best: loadBest(),
    blastCharge: 100,
    blastCooldown: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    runMs: 0,
    focusCharge: MAX_FOCUS,
    focusActive: false,
    touchFocus: 0,
    heat: 0,
    overheated: false,
    overheatTimer: 0,
    fireCooldown: 0,
    holdFireTimer: 0,
    rapid: 0,
    spread: 0,
    shield: 0,
    grazes: 0,
    escapes: 0,
    storm: false,
    stormTimer: STORM_CALM,
    flash: 0,
    glitch: 0,
    damage: 0,
    warp: 0,
    gateBoost: 0,
    zenithFlash: 0,
    zenithScale: 1,
    gunGlow: 0,
    deathTimer: 0,
    reason: '',
    ambientTimer: 1
  };

  const director = {
    scoreAtLast: 0,
    intervalTimer: 0,
    damageTimer: 9999,
    performance: 0.4,
    spawnCooldown: 1.2,
    recentTypes: [],
    formationTimer: 22
  };

  let mode = MODE.MENU;
  let ready = false;
  let aimTarget = null;
  let modeSince = 0;
  let clock = 0;
  const tmpV = new THREE.Vector3();
  const screen = { x: 0, y: 0, visible: true };
  const camTarget = { x: 0, y: 0, bank: 0, fovOffset: 0 };
  const env = { speed: WORLD_SPEED, warp: 0, surge: false, gateBoost: 0, zenithScale: 1, zenithFlash: 0, time: 0 };
  const post = { focus: 0, flash: 0, glitch: 0, damage: 0, vignette: 0.5, bloom: 0.85 };
  const hudState = {
    score: 0, best: 0, combo: 0, rank: 'D', level: 1, hp: MAX_HP, heat: 0, overheated: false,
    blast: 100, focus: 100, focusActive: false, approach: 0, storm: false, comboFrac: 0,
    rapid: 0, spread: 0, shield: 0, touch: false
  };

  const input = createInput({
    canvas: surface,
    signal,
    blastButton: hud.elements.btnBlast,
    focusButton: hud.elements.btnFocus,
    onGesture: () => audio.unlock(),
    onDevice: (kind) => {
      if (kind === lastDevice) return;
      lastDevice = kind;
      const nextTouch = kind === 'touch' ? true : kind === 'mouse' ? false : touchUI;
      const nextKind = kind === 'touch' ? 'touch' : kind === 'pad' ? 'pad' : 'desktop';
      if (nextTouch !== touchUI || nextKind !== controlsKind) {
        touchUI = nextTouch;
        controlsKind = nextKind;
        applyDeviceUI();
      }
    }
  });

  window.addEventListener('pointerdown', () => audio.unlock(), { capture: true, passive: true, signal });

  const pan = (x) => clamp(x / Math.max(1, field.x), -1, 1) * 0.6;

  function addFloat(x, y, z, text, style, duration) {
    stage.project(x, y, z, screen);
    if (!screen.visible) return;
    hud.floats.spawn(screen.x, screen.y, text, { style, duration });
  }

  function phaseMult() {
    return g.storm ? 1.5 : 1;
  }

  function computeRank() {
    const rankScore = g.score + g.grazes * 30 + g.maxCombo * 60 + Math.floor(g.runMs / 1000) * 8;
    if (rankScore >= 18000) return 'S';
    if (rankScore >= 12000) return 'A';
    if (rankScore >= 8000) return 'B';
    if (rankScore >= 4500) return 'C';
    return 'D';
  }

  function aliveEnemyCount() {
    let n = 0;
    for (const e of enemies) if (e.alive && !e.ambient && !e.escaped) n++;
    return n;
  }

  function resetDirector() {
    director.scoreAtLast = 0;
    director.intervalTimer = 0;
    director.damageTimer = 9999;
    director.performance = 0.4;
    director.spawnCooldown = 1.6;
    director.recentTypes.length = 0;
    director.formationTimer = 20;
  }

  function updateDirector(dt) {
    director.damageTimer += dt;
    director.intervalTimer += dt;
    if (director.intervalTimer >= 2.5) {
      const gain = Math.max(0, g.score - director.scoreAtLast);
      const rate = gain / 2.5;
      const noDamage = Math.min(director.damageTimer / 14, 0.3);
      const comboBonus = Math.min(g.combo / 25, 0.25);
      const hpPenalty = (MAX_HP - ship.hp) * 0.12;
      const perf = clamp(rate / 280 + noDamage + comboBonus - hpPenalty, 0, 1);
      director.performance = director.performance * 0.6 + perf * 0.4;
      director.scoreAtLast = g.score;
      director.intervalTimer = 0;
    }
  }

  function rollSpawnInterval() {
    const levelFactor = Math.max(0.55, 1 - (g.level - 1) * 0.05);
    const perfFactor = 1.25 - director.performance * 0.6;
    const stormFactor = g.storm ? 0.8 : 1;
    const jitter = 0.85 + Math.random() * 0.3;
    return Math.max(0.8, 2.2 * levelFactor * perfFactor * stormFactor * jitter);
  }

  function pickEnemyType() {
    const perf = director.performance;
    const weights = [
      1,
      g.level >= 2 ? 0.3 + perf * 0.4 : 0,
      g.level >= 3 ? 0.2 + perf * 0.2 : 0,
      g.level >= 4 ? 0.15 + perf * 0.25 : 0
    ];
    const recent = director.recentTypes;
    if (recent.length >= 3) {
      const a = recent[recent.length - 1];
      if (recent[recent.length - 2] === a && recent[recent.length - 3] === a) weights[a] *= 0.18;
    }
    let total = 0;
    for (const w of weights) total += w;
    let r = Math.random() * total;
    let chosen = ET.ASTEROID;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) { chosen = i; break; }
    }
    recent.push(chosen);
    if (recent.length > 5) recent.shift();
    return chosen;
  }

  function pickSpawnPoint(r, out) {
    const lx = Math.max(0.5, field.x - r * 0.6);
    const ly = Math.max(0.5, field.y - r * 0.6);
    if (mode === MODE.PLAYING) {
      const roll = Math.random();
      const aimed = 0.12 + director.performance * 0.18;
      if (roll < aimed) {
        out.x = clamp(ship.x + rand(-1, 1), -lx, lx);
        out.y = clamp(ship.y + rand(-0.8, 0.8), -ly, ly);
        return out;
      }
      if (roll < aimed + 0.25) {
        out.x = clamp(ship.x + rand(-3.5, 3.5), -lx, lx);
        out.y = clamp(ship.y + rand(-2.5, 2.5), -ly, ly);
        return out;
      }
    }
    out.x = rand(-lx, lx);
    out.y = rand(-ly, ly);
    return out;
  }

  const spawnPoint = { x: 0, y: 0 };

  function crowded(x, y, r) {
    for (const o of enemies) {
      if (!o.alive || o.escaped || o.z > SPAWN_Z + 34) continue;
      const gap = (r + o.r) * 1.35 + 0.5;
      const dx = o.x - x;
      const dy = o.y - y;
      if (dx * dx + dy * dy < gap * gap) return true;
    }
    return false;
  }

  function createEnemy(forceType, fx0, fy0, fz0, ambient) {
    if (!ambient && aliveEnemyCount() >= MAX_ENEMIES) return null;
    if (enemies.length >= MAX_ENEMIES + 12) return null;
    const type = forceType !== undefined ? forceType : pickEnemyType();
    const elite = !ambient && Math.random() < Math.min(0.12 + g.level * 0.006, 0.28);
    let sz;
    let spd;
    let hp;
    let drift;
    let shootInterval = 0;
    let spin = rand(0.4, 1.6);
    const L = g.level;
    switch (type) {
      case ET.SPEEDER:
        sz = 10 + Math.random() * 8;
        spd = (1.4 + Math.random() * 0.8 + L * 0.1) * g.gameSpeed;
        hp = 1;
        drift = 2.4;
        spin = rand(1.5, 3.5);
        break;
      case ET.TANK:
        sz = 32 + Math.random() * 18;
        spd = (0.45 + Math.random() * 0.3 + L * 0.04) * g.gameSpeed;
        hp = 3 + Math.floor(L / 3);
        drift = 0.45;
        spin = rand(0.15, 0.5);
        break;
      case ET.SHOOTER:
        sz = 16 + Math.random() * 10;
        spd = (0.5 + Math.random() * 0.4 + L * 0.05) * g.gameSpeed;
        hp = 2;
        drift = 0.6;
        shootInterval = Math.max(1.2, 2.2 - L * 0.1);
        spin = rand(0.6, 1.2);
        break;
      default:
        sz = 18 + Math.random() * (20 + L * 3);
        spd = (0.6 + Math.random() * 0.8 + L * 0.08) * g.gameSpeed;
        hp = L >= 5 ? (Math.random() < 0.3 ? 2 : 1) : 1;
        drift = 0.9;
    }
    if (elite) {
      hp += type === ET.TANK ? 2 : 1;
      spd *= type === ET.TANK ? 1.05 : 1.12;
      sz *= 1.08;
      if (shootInterval > 0) shootInterval *= 0.82;
    }
    const r = sz * SZ;
    if (fx0 === undefined) {
      for (let tries = 0; tries < 6; tries++) {
        pickSpawnPoint(r, spawnPoint);
        if (!crowded(spawnPoint.x, spawnPoint.y, r)) break;
      }
    } else {
      spawnPoint.x = clamp(fx0, -field.x + r * 0.6, field.x - r * 0.6);
      spawnPoint.y = clamp(fy0, -field.y + r * 0.6, field.y - r * 0.6);
    }
    const z = fz0 !== undefined ? fz0 : SPAWN_Z - Math.random() * 20;
    const da = Math.random() * Math.PI * 2;
    const dm = drift * (0.3 + Math.random() * 0.7) * (fx0 === undefined && Math.hypot(spawnPoint.x - ship.x, spawnPoint.y - ship.y) < 1.5 ? 0.25 : 1);
    const view = enemyKit.acquire(type, elite, r, (Math.random() * 1000) | 0, hp > 1);
    const e = {
      type, elite, sz, r, hp, maxHp: hp,
      x: spawnPoint.x, y: spawnPoint.y, z,
      px: spawnPoint.x, py: spawnPoint.y, pz: z,
      vx: Math.cos(da) * dm, vy: Math.sin(da) * dm, vz: spd * APPROACH_SCALE,
      axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      spin, flash: 0, telegraph: 0,
      shootTimer: shootInterval, shootInterval,
      nearMissed: false, escaped: false, doomed: false, doomT: 0,
      born: reducedMotion ? 1 : 0,
      alive: true, ambient: !!ambient, view
    };
    view.root.position.set(e.x, e.y, e.z);
    view.root.scale.setScalar(reducedMotion ? 1 : 0.001);
    enemies.push(e);
    return e;
  }

  function telegraph(x, y, z, r) {
    if (reducedMotion) return;
    fx.rings.spawn(x, y, z, r * 0.2, r, 0.75, 0.55, 0);
  }

  function trySpawnFormation() {
    if (aliveEnemyCount() > 4) return false;
    if (ship.hp <= 1) return false;
    if (g.level >= 3 && Math.random() < 0.42) {
      if (Math.random() < 0.5) {
        const cx = clamp(ship.x, -field.x * 0.55, field.x * 0.55);
        const cy = clamp(ship.y, -field.y * 0.5, field.y * 0.5);
        const ringR = Math.min(field.x, field.y) * 0.62;
        const count = 6;
        const spin = Math.random() * Math.PI;
        for (let i = 0; i < count; i++) {
          const a = spin + (i / count) * Math.PI * 2;
          createEnemy(ET.ASTEROID, cx + Math.cos(a) * ringR, cy + Math.sin(a) * ringR, SPAWN_Z - 4);
        }
        telegraph(cx, cy, SPAWN_Z - 4, ringR * 1.15);
      } else {
        const cy = rand(-0.45, 0.45) * field.y;
        const slots = 6;
        const gap = Math.floor(Math.random() * slots);
        for (let i = 0; i < slots; i++) {
          if (i === gap) continue;
          const x = -field.x * 0.86 + (i / (slots - 1)) * field.x * 1.72;
          createEnemy(ET.ASTEROID, x, cy, SPAWN_Z - 2);
        }
        const gx = -field.x * 0.86 + (gap / (slots - 1)) * field.x * 1.72;
        telegraph(gx, cy, SPAWN_Z - 2, 2.2);
      }
      return true;
    }
    const choice = Math.random();
    if (choice < 0.34) {
      const cx = rand(-0.55, 0.55) * field.x;
      const cy = rand(-0.5, 0.5) * field.y;
      for (let i = 0; i < 3; i++) {
        createEnemy(ET.ASTEROID, cx + (i - 1) * 2.8, cy + Math.abs(i - 1) * 0.9, SPAWN_Z - Math.abs(i - 1) * 9);
      }
    } else if (choice < 0.68) {
      const cy = rand(-0.5, 0.5) * field.y;
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * field.x * 0.6;
        const type = i === 1 && g.level >= 2 ? ET.SPEEDER : ET.ASTEROID;
        createEnemy(type, x, cy, SPAWN_Z - Math.random() * 10);
      }
    } else {
      const cx = rand(-0.5, 0.5) * field.x;
      const cy = rand(-0.5, 0.5) * field.y;
      for (let i = 0; i < 3; i++) {
        createEnemy(ET.ASTEROID, cx + rand(-1.7, 1.7), cy + rand(-1.7, 1.7), SPAWN_Z - Math.random() * 14);
      }
    }
    return true;
  }

  function spawnEnemyBullet(x, y, z, vx, vy, vz) {
    const b = enemyBullets.take();
    if (!b) return;
    b.x = b.px = x;
    b.y = b.py = y;
    b.z = b.pz = z;
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.age = 0;
  }

  function fireAtShip(e) {
    const speed = 14 * (2.8 + g.level * 0.15) * (g.storm ? 1.15 : 1);
    const dx = ship.x - e.x;
    const dy = ship.y - e.y;
    const dz = -e.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    spawnEnemyBullet(e.x, e.y, e.z + e.r, (dx / len) * speed, (dy / len) * speed, (dz / len) * speed);
    fx.sparks.emit(e.x, e.y, e.z + e.r, 6, 5, 0.25, 0.12, { vz: 10 });
    audio.sfx.shooter(pan(e.x));
  }

  function radialBurst(e) {
    const n = 8 + Math.min(g.level, 6);
    const rs = 1.7 * (2.2 + g.level * 0.08);
    const off = Math.random() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      spawnEnemyBullet(e.x, e.y, e.z, Math.cos(a) * rs, Math.sin(a) * rs, 26);
    }
    fx.rings.spawn(e.x, e.y, e.z, 0.3, 4, 0.6, 1, 0);
  }

  function findTarget(x, y, vx) {
    let best = null;
    let bestScore = Infinity;
    for (const e of enemies) {
      if (!e.alive || e.doomed || e.escaped || e.ambient || e.z > -1.5) continue;
      const t = -e.z / BULLET_SPEED;
      const lx = x + vx * t;
      const d = Math.hypot(e.x - lx, e.y - y);
      const allowed = e.r + 0.55 + -e.z * 0.008;
      if (d > allowed) continue;
      const s = d / allowed + (-e.z) * 0.002;
      if (s < bestScore) { bestScore = s; best = e; }
    }
    return best;
  }

  function spawnBullet(x, y, vx) {
    const b = bullets.take();
    if (!b) return;
    b.x = b.px = x;
    b.y = b.py = y;
    b.z = b.pz = -0.5;
    b.vx = vx;
    b.vy = 0;
    b.vz = -BULLET_SPEED;
    b.age = 0;
    b.target = findTarget(x, y, vx);
  }

  function fireWeapon() {
    if (g.overheated || g.fireCooldown > 0 || mode !== MODE.PLAYING) return;
    g.fireCooldown = g.rapid > 0 ? FIRE_COOLDOWN * 0.5 : FIRE_COOLDOWN;
    g.heat += HEAT_PER_SHOT;
    const p = pan(ship.x);
    if (g.spread > 0) {
      spawnBullet(ship.x, ship.y, 0);
      spawnBullet(ship.x - 0.2, ship.y, -3.4);
      spawnBullet(ship.x + 0.2, ship.y, 3.4);
      audio.sfx.spread(p);
    } else {
      spawnBullet(ship.x - 0.17, ship.y, 0);
      spawnBullet(ship.x + 0.17, ship.y, 0);
      audio.sfx.fire(p);
    }
    g.gunGlow = 1;
    for (const m of ship.muzzleOffsets) {
      fx.sparks.emit(ship.x + m.x, ship.y + m.y, m.z, 2, 3, 0.09, 0.08, { vz: -26, drag: 6 });
    }
    if (g.heat >= MAX_HEAT) {
      g.overheated = true;
      g.overheatTimer = OVERHEAT_DURATION;
      g.heat = MAX_HEAT;
      audio.sfx.overheat();
      fx.sparks.emit(ship.x, ship.y + 0.1, 0.2, 18, 3, 0.6, 0.09, { vy: 2.5, vz: 6 });
      addFloat(ship.x, ship.y + 0.9, 0, 'OVERHEAT', 'soft', 0.9);
    }
  }

  function spawnPickup(x, y, z) {
    if (pickups.length >= MAX_PICKUPS) return;
    const r = Math.random();
    const type = r < 0.2 ? 'hp' : r < 0.5 ? 'blast' : r < 0.7 ? 'rapid' : r < 0.88 ? 'spread' : 'shield';
    const view = pickupKit.acquire(type);
    const p = { type, x, y, z, px: x, py: y, pz: z, view, age: 0 };
    view.root.position.set(x, y, z);
    pickups.push(p);
  }

  function killEnemy(e, cause) {
    if (!e.alive) return;
    e.alive = false;
    const big = e.type === ET.TANK || e.elite;
    fx.explode(e.x, e.y, e.z, e.r, e.vz, big);
    audio.sfx.explode(pan(e.x), big);
    stage.shake(0.1 + e.r * 0.07, 0.2);
    if (e.ambient || mode !== MODE.PLAYING) return;
    g.combo++;
    g.comboTimer = 1.5;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    const phase = phaseMult();
    let pts;
    let label;
    if (cause === 'blast') {
      pts = Math.round((30 + (e.sz | 0)) * (e.elite ? 1.7 : 1) * phase);
      label = '+' + pts + (g.storm ? ' SURGE' : '');
    } else {
      const mult = Math.min(g.combo, 5);
      let base = 20 + (e.sz | 0);
      if (e.type === ET.SPEEDER) base = Math.round(base * 1.5);
      if (e.type === ET.TANK) base = Math.round(base * 2);
      if (e.type === ET.SHOOTER) base = Math.round(base * 1.8);
      if (e.elite) base = Math.round(base * 1.8);
      pts = Math.round(base * mult * phase);
      label = '+' + pts + (mult > 1 ? ' x' + mult : '') + (g.storm ? ' SURGE' : '') + (e.elite ? ' ELITE' : '');
      if (e.elite) {
        radialBurst(e);
        audio.sfx.elite(pan(e.x));
      }
    }
    g.score += pts;
    addFloat(e.x, e.y + e.r, e.z, label, e.elite ? 'big' : '', 0.8);
    if (Math.random() < (e.elite ? (cause === 'blast' ? 0.22 : 0.24) : (cause === 'blast' ? 0.15 : 0.14))) {
      spawnPickup(e.x, e.y, e.z);
    }
  }

  function damageShip(sourceX, sourceY) {
    ship.hp--;
    director.damageTimer = 0;
    ship.invuln = 1.5;
    stage.shake(0.45, 0.35);
    stage.kickFov(4);
    g.glitch = 1;
    g.damage = 1;
    fx.sparks.emit(ship.x, ship.y, 0, 16, 7, 0.4, 0.12, { vz: 5 });
    fx.shards.spawn(ship.x, ship.y, 0, 4, 0.9, { speed: 6, life: 0.8 });
    audio.sfx.damage(pan(sourceX));
    if (ship.hp <= 0) beginDeath('Hull breached');
    else addFloat(ship.x, ship.y + 0.9, 0, 'HULL ' + ship.hp + '/' + MAX_HP, 'alert', 0.9);
  }

  function triggerBlast() {
    if (mode !== MODE.PLAYING || g.blastCharge < 100 || g.blastCooldown > 0) return;
    g.blastCharge = 0;
    g.blastCooldown = 5;
    audio.sfx.blast();
    stage.shake(0.55, 0.45);
    stage.kickFov(12);
    g.flash = 0.2;
    g.warp = Math.max(g.warp, 0.8);
    g.gateBoost = 1;
    fx.blast.fire(ship.x, ship.y, 0, BLAST_WAVE_SPEED, 220);
    fx.rings.spawn(ship.x, ship.y, 0, 0.5, 16, 0.7, 1, 0);
    fx.flash(ship.x, ship.y, 0, 300);
    for (const e of enemies) {
      if (!e.alive || e.doomed || e.escaped || e.ambient) continue;
      e.doomed = true;
      e.doomT = Math.hypot(e.x - ship.x, e.y - ship.y, e.z) / BLAST_WAVE_SPEED;
    }
    for (let i = enemyBullets.count - 1; i >= 0; i--) {
      const b = enemyBullets.items[i];
      fx.sparks.emit(b.x, b.y, b.z, 3, 3, 0.25, 0.1);
      enemyBullets.removeAt(i);
    }
  }

  function collectPickup(p) {
    if (p.type === 'hp') {
      ship.hp = Math.min(MAX_HP, ship.hp + 1);
      addFloat(p.x, p.y + 0.6, 0, '+HP', 'big', 0.9);
    } else if (p.type === 'blast') {
      g.blastCharge = Math.min(100, g.blastCharge + 40);
      addFloat(p.x, p.y + 0.6, 0, '+BLAST', 'big', 0.9);
    } else if (p.type === 'rapid') {
      g.rapid = 5;
      addFloat(p.x, p.y + 0.6, 0, 'RAPID FIRE', 'big', 0.9);
    } else if (p.type === 'spread') {
      g.spread = 5;
      addFloat(p.x, p.y + 0.6, 0, 'SPREAD SHOT', 'big', 0.9);
    } else {
      g.shield = 3;
      ship.invuln = 0;
      addFloat(p.x, p.y + 0.6, 0, 'SHIELD', 'big', 0.9);
    }
    g.focusCharge = Math.min(MAX_FOCUS, g.focusCharge + 10);
    audio.sfx.pickup(pan(p.x));
    fx.sparks.emit(p.x, p.y, p.z, 14, 4, 0.35, 0.1);
    fx.rings.spawn(ship.x, ship.y, 0, 0.6, 2.4, 0.35, 0.8, 0);
  }

  function steerShip(dt, inp) {
    let desiredVx = 0;
    let desiredVy = 0;
    let intentX = 0;
    if (inp.mode === 'keys' || inp.mode === 'pad') {
      const m = Math.hypot(inp.moveX, inp.moveY);
      if (m > 0.001) {
        const s = Math.min(1, m) * MAX_SPEED;
        desiredVx = (inp.moveX / m) * s;
        desiredVy = (inp.moveY / m) * s;
        intentX = inp.moveX;
      }
      ship.tx = ship.x;
      ship.ty = ship.y;
    } else {
      if (inp.mode === 'mouse') {
        if (stage.rayToPlaneZ(inp.aimX, inp.aimY, 0, tmpV)) {
          ship.tx = tmpV.x;
          ship.ty = tmpV.y;
        }
      } else if (inp.mode === 'touch') {
        if (inp.dragBegan) {
          ship.dragOX = ship.x;
          ship.dragOY = ship.y;
        }
        if (inp.dragging) {
          const k = stage.worldPerPixel() * TOUCH_GAIN;
          const rawX = ship.dragOX + inp.dragX * k;
          const rawY = ship.dragOY - inp.dragY * k;
          const cx = clamp(rawX, -field.x, field.x);
          const cy = clamp(rawY, -field.y, field.y);
          ship.dragOX += cx - rawX;
          ship.dragOY += cy - rawY;
          ship.tx = cx;
          ship.ty = cy;
        }
      }
      ship.tx = clamp(ship.tx, -field.x, field.x);
      ship.ty = clamp(ship.ty, -field.y, field.y);
      const dx = ship.tx - ship.x;
      const dy = ship.ty - ship.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.02) {
        const slow = Math.min(dist / ARRIVAL, 1);
        desiredVx = (dx / dist) * MAX_SPEED * slow;
        desiredVy = (dy / dist) * MAX_SPEED * slow;
        intentX = dist > 0.15 ? dx / dist : 0;
      }
    }
    const steer = 1 - Math.pow(0.32, dt * 62.5);
    ship.vx += (desiredVx - ship.vx) * steer;
    ship.vy += (desiredVy - ship.vy) * steer;
    const sp = Math.hypot(ship.vx, ship.vy);
    if (sp > MAX_SPEED) {
      ship.vx *= MAX_SPEED / sp;
      ship.vy *= MAX_SPEED / sp;
    }
    ship.px = ship.x;
    ship.py = ship.y;
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < -field.x) { ship.x = -field.x; if (ship.vx < 0) ship.vx = 0; }
    else if (ship.x > field.x) { ship.x = field.x; if (ship.vx > 0) ship.vx = 0; }
    if (ship.y < -field.y) { ship.y = -field.y; if (ship.vy < 0) ship.vy = 0; }
    else if (ship.y > field.y) { ship.y = field.y; if (ship.vy > 0) ship.vy = 0; }
    const bankTarget = clamp(intentX * 0.3 + (ship.vx / MAX_SPEED) * 0.1, -0.36, 0.36);
    ship.bank += (bankTarget - ship.bank) * (1 - Math.pow(0.22, dt * 62.5));
    const thrustTarget = Math.min(1, Math.hypot(ship.vx, ship.vy) / MAX_SPEED);
    ship.thrust += (thrustTarget - ship.thrust) * Math.min(1, dt * 20);
  }

  function idleShip(dt) {
    const t = clock;
    ship.px = ship.x;
    ship.py = ship.y;
    const tx = Math.sin(t * 0.45) * Math.min(3.5, field.x * 0.4);
    const ty = -1.2 + Math.sin(t * 0.31 + 1) * 0.9;
    const nx = ship.x + (tx - ship.x) * Math.min(1, dt * 1.6);
    const ny = ship.y + (ty - ship.y) * Math.min(1, dt * 1.6);
    ship.vx = dt > 0 ? (nx - ship.x) / dt : 0;
    ship.vy = dt > 0 ? (ny - ship.y) / dt : 0;
    ship.x = nx;
    ship.y = ny;
    const bankTarget = clamp((ship.vx / MAX_SPEED) * 2.2, -0.36, 0.36);
    ship.bank += (bankTarget - ship.bank) * Math.min(1, dt * 4);
    ship.thrust += (0.35 - ship.thrust) * Math.min(1, dt * 3);
  }

  function updateShipVisual(dt, simDt) {
    const root = ship.root;
    root.position.set(ship.x, ship.y, entranceZ);
    const roll = -ship.bank * 1.6;
    const pitch = clamp(ship.vy / MAX_SPEED, -1, 1) * 0.3 - 0.16;
    const yaw = -clamp(ship.vx / MAX_SPEED, -1, 1) * 0.12;
    ship.tilt.rotation.set(pitch, yaw, roll);
    const visibleBlink = !(ship.invuln > 0 && Math.floor(ship.invuln * 1000 / 80) % 2 === 0);
    ship.tilt.visible = visibleBlink;

    const flicker = 0.85 + Math.random() * 0.3;
    const len = (0.45 + ship.thrust * 1.05 + (g.storm ? 0.25 : 0)) * flicker;
    ship.flame.scale.set(1, 1, len);
    ship.flameCore.scale.set(0.45, 0.45, len * 0.62);
    ship.flameMat.opacity = 0.35 + ship.thrust * 0.35;

    g.gunGlow = Math.max(0, g.gunGlow - dt * 9);
    const heatGlow = g.heat / MAX_HEAT;
    for (const m of ship.gunMats) m.color.setScalar(0.25 + heatGlow * 1.6 + g.gunGlow * 2.2);
    if (g.overheated) {
      const f = 0.12 + 0.1 * Math.sin(clock * 30);
      ship.hullMat.emissive.setScalar(f);
      ship.edgeMat.opacity = 0.25;
      ship.hullMat.color.setScalar(0.55);
    } else {
      ship.hullMat.emissive.setScalar(0);
      ship.edgeMat.opacity = 0.6;
      ship.hullMat.color.setHex(0xd9dde4);
    }
    ship.tipMat.color.setScalar(Math.sin(clock * 6) > 0.6 ? 2 : 0.5);

    const shieldOn = g.shield > 0 && mode === MODE.PLAYING;
    ship.shield.visible = shieldOn;
    if (shieldOn) {
      const blink = g.shield < 1 ? 0.45 + 0.45 * Math.sin(g.shield * 30) : 1;
      ship.shieldMat.uniforms.uOpacity.value = 0.9 * blink;
      ship.shieldEdgeMat.opacity = 0.22 * blink;
      ship.shield.rotation.y += dt * 0.8;
      ship.shield.rotation.x += dt * 0.35;
    }
    const focusOn = g.focusActive && mode === MODE.PLAYING;
    const fm = ship.focusMat;
    fm.opacity += ((focusOn ? 0.7 : 0) - fm.opacity) * Math.min(1, dt * 10);
    ship.focusRing.visible = fm.opacity > 0.01;
    ship.focusRing.rotation.z -= dt * 1.2;

    if (ship.root.visible && simDt > 0) {
      const ex = ship.x + Math.sin(ship.bank) * 0.05;
      const n = Math.random() < 0.35 + ship.thrust * 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        fx.sparks.trail(
          ex + (Math.random() - 0.5) * 0.08,
          ship.y + (Math.random() - 0.5) * 0.06,
          0.75,
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.6,
          10 + ship.thrust * 14,
          0.16 + ship.thrust * 0.1,
          0.045 + ship.thrust * 0.03,
          0.32
        );
      }
    }
  }

  function updateBullets(dt) {
    for (let i = bullets.count - 1; i >= 0; i--) {
      const b = bullets.items[i];
      b.px = b.x;
      b.py = b.y;
      b.pz = b.z;
      b.age += dt;
      const t = b.target;
      if (t && t.alive && !t.doomed && t.z < b.z) {
        const tti = Math.max(0.04, (b.z - t.z) / (BULLET_SPEED + t.vz));
        let dvx = (t.x + t.vx * tti - b.x) / tti;
        let dvy = (t.y + t.vy * tti - b.y) / tti;
        const m = Math.hypot(dvx, dvy);
        if (m > 14) {
          dvx *= 14 / m;
          dvy *= 14 / m;
        }
        const k = Math.min(1, dt * 12);
        b.vx += (dvx - b.vx) * k;
        b.vy += (dvy - b.vy) * k;
      } else if (t) {
        b.target = null;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.z < BULLET_FAR || Math.abs(b.x) > field.x + 20 || Math.abs(b.y) > field.y + 20) {
        bullets.removeAt(i);
      }
    }
  }

  function updateEnemies(dt, playing) {
    for (const e of enemies) {
      if (!e.alive) continue;
      e.px = e.x;
      e.py = e.y;
      e.pz = e.z;
      if (e.escaped) {
        const sx = e.x - stage.camera.position.x;
        const sy = e.y - stage.camera.position.y;
        const sl = Math.hypot(sx, sy) || 1;
        e.vx += (sx / sl) * 60 * dt;
        e.vy += (sy / sl) * 60 * dt;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      if (!e.escaped) {
        const lx = Math.max(0.3, field.x - e.r * 0.5);
        const ly = Math.max(0.3, field.y - e.r * 0.5);
        if (e.x < -lx) { e.x = -lx; e.vx = Math.abs(e.vx); }
        else if (e.x > lx) { e.x = lx; e.vx = -Math.abs(e.vx); }
        if (e.y < -ly) { e.y = -ly; e.vy = Math.abs(e.vy); }
        else if (e.y > ly) { e.y = ly; e.vy = -Math.abs(e.vy); }
      }

      const v = e.view;
      if (e.born < 1) {
        e.born = Math.min(1, e.born + dt / SPAWN_IN);
        v.root.scale.setScalar(Math.max(0.001, easeOutBack(e.born)));
      }
      if (e.type === ET.SHOOTER) v.spin.rotation.z += e.spin * dt;
      else v.spin.rotateOnAxis(e.axis, e.spin * dt);
      if (e.elite) {
        v.halo.rotation.z += dt * 1.6;
        v.halo.rotation.x = Math.sin(clock * 0.8 + e.sz) * 0.5;
      }
      if (v.armor) v.armor.rotation.z += dt * 0.6;

      if (e.doomed) {
        e.doomT -= dt;
        if (e.doomT <= 0) {
          killEnemy(e, 'blast');
          continue;
        }
      }

      if (playing && !e.ambient && e.type === ET.SHOOTER && !e.doomed && !e.escaped && e.z > -110 && e.z < -16) {
        e.shootTimer -= dt;
        e.telegraph = clamp(1 - e.shootTimer / 0.45, 0, 1);
        if (e.shootTimer <= 0) {
          e.shootTimer = e.shootInterval;
          e.telegraph = 0;
          fireAtShip(e);
        }
      } else {
        e.telegraph = Math.max(0, e.telegraph - dt * 4);
      }
      if (v.coreMat) {
        const pulse = 0.6 + 0.3 * Math.sin(clock * 5 + e.sz);
        v.coreMat.color.setScalar(pulse + e.telegraph * e.telegraph * 4.5);
        v.core.scale.setScalar(e.r * (1 + e.telegraph * 0.5));
      }

      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * 5);
      const warpIn = e.born < 1 ? (1 - e.born) * (1 - e.born) * 2.2 : 0;
      v.mat.emissive.setScalar(e.flash * 1.4 + warpIn + (e.elite ? 0.04 + 0.03 * Math.sin(clock * 6) : 0));
      if (v.hpFill.visible) {
        v.hpFill.scale.x = Math.max(0.001, v.barW * (e.hp / e.maxHp));
      }
      v.root.position.set(e.x, e.y, e.z);
      if (e.escaped) {
        const shrink = 1 - smooth01(e.z, 5, DESPAWN_Z - 2);
        v.root.scale.setScalar(Math.max(0.001, shrink));
      }

      if (!e.escaped && e.z > ESCAPE_Z) {
        e.escaped = true;
        if (playing && !e.ambient && !e.doomed) {
          let penaltyBase = 12 + Math.floor(e.sz);
          if (e.type === ET.TANK) penaltyBase = Math.round(penaltyBase * 1.6);
          else if (e.type === ET.SHOOTER) penaltyBase = Math.round(penaltyBase * 1.4);
          else if (e.type === ET.SPEEDER) penaltyBase = Math.round(penaltyBase * 1.2);
          if (e.elite) penaltyBase = Math.round(penaltyBase * 1.5);
          const penalty = Math.min(g.score, penaltyBase);
          g.score = Math.max(0, g.score - penalty);
          g.escapes++;
          g.combo = 0;
          g.comboTimer = 0;
          g.damage = Math.max(g.damage, 0.35);
          addFloat(clamp(e.x, -field.x * 0.8, field.x * 0.8), -field.y * 0.85, 0, penalty > 0 ? '-' + penalty + ' BREACH' : 'BREACH', 'alert', 0.9);
          audio.sfx.escape(pan(e.x));
        }
      }
      if (e.z > DESPAWN_Z) e.alive = false;
    }
  }

  function updateEnemyBullets(dt, playing) {
    const vulnerable = playing && ship.invuln <= 0;
    for (let i = enemyBullets.count - 1; i >= 0; i--) {
      const b = enemyBullets.items[i];
      b.px = b.x;
      b.py = b.y;
      b.pz = b.z;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.age += dt;
      if (b.z > DESPAWN_Z || b.age > 8 || Math.abs(b.x) > field.x + 25 || Math.abs(b.y) > field.y + 25) {
        enemyBullets.removeAt(i);
        continue;
      }
      if (!playing) continue;
      if (Math.abs(b.z) > 8 && Math.abs(b.pz) > 8) continue;
      const ax = b.px - ship.px;
      const ay = b.py - ship.py;
      const bx = b.x - ship.x;
      const by = b.y - ship.y;
      if (g.shield > 0) {
        if (segDist2(ax, ay, b.pz, bx, by, b.z) < 1.1 * 1.1) {
          fx.sparks.emit(b.x, b.y, b.z, 6, 4, 0.25, 0.09);
          enemyBullets.removeAt(i);
        }
        continue;
      }
      if (vulnerable && segDist2(ax, ay, b.pz, bx, by, b.z) < SHIP_BULLET_HIT * SHIP_BULLET_HIT) {
        enemyBullets.removeAt(i);
        damageShip(b.x, b.y);
        if (mode !== MODE.PLAYING) return;
      }
    }
  }

  function collideBulletsEnemies() {
    for (let i = bullets.count - 1; i >= 0; i--) {
      const b = bullets.items[i];
      for (const e of enemies) {
        if (!e.alive || e.doomed || e.escaped || e.ambient) continue;
        if (Math.abs(b.z - e.z) > 16) continue;
        const rr = e.r + BULLET_R;
        const d2 = segDist2(b.px - e.px, b.py - e.py, b.pz - e.pz, b.x - e.x, b.y - e.y, b.z - e.z);
        if (d2 >= rr * rr) continue;
        bullets.removeAt(i);
        e.hp--;
        e.flash = 1;
        fx.impact(b.x, b.y, e.z + e.r * 0.6);
        if (e.hp <= 0) killEnemy(e, 'shot');
        else audio.sfx.hit(pan(e.x));
        break;
      }
    }
  }

  function collideEnemiesShip() {
    for (const e of enemies) {
      if (!e.alive || e.doomed || e.escaped || e.ambient) continue;
      if (e.z < -12 || e.pz > 4) continue;
      const hitDist = e.r * 0.7 + SHIP_HIT;
      const shielded = g.shield > 0;
      const radius = shielded ? Math.max(hitDist, 1.05 + e.r * 0.6) : hitDist;
      const d2 = segDist2(e.px - ship.px, e.py - ship.py, e.pz, e.x - ship.x, e.y - ship.y, e.z);
      if (d2 < radius * radius) {
        if (shielded) {
          killEnemy(e, 'shot');
          stage.shake(0.25, 0.2);
          continue;
        }
        if (ship.invuln <= 0) {
          e.alive = false;
          fx.explode(e.x, e.y, e.z, e.r * 0.8, 0, false);
          damageShip(e.x, e.y);
          if (mode !== MODE.PLAYING) return;
          continue;
        }
      }
      if (!e.nearMissed && e.pz < 0 && e.z >= 0 && ship.invuln <= 0 && !shielded) {
        const t = -e.pz / Math.max(1e-6, e.z - e.pz);
        const cx = e.px + (e.x - e.px) * t - (ship.px + (ship.x - ship.px) * t);
        const cy = e.py + (e.y - e.py) * t - (ship.py + (ship.y - ship.py) * t);
        const d = Math.hypot(cx, cy);
        if (d >= hitDist && d < hitDist * 1.8) {
          e.nearMissed = true;
          g.grazes++;
          const pts = Math.round(25 * phaseMult());
          g.score += pts;
          addFloat(ship.x, ship.y + 1, 0, 'GRAZE +' + pts + (g.storm ? ' SURGE' : ''), '', 0.8);
          audio.sfx.graze(pan(e.x));
          fx.rings.spawn(ship.x, ship.y, 0, 0.9, 1.9, 0.3, 0.6, 0);
          stage.shake(0.06, 0.12);
        }
      }
    }
  }

  function updatePickups(dt, playing) {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.age += dt;
      p.z += PICKUP_SPEED * dt;
      if (playing && p.z > -14) {
        const dx = ship.x - p.x;
        const dy = ship.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 3.4 && d > 0.001) {
          const pull = 22 * (1 - d / 3.4) + 4;
          p.x += (dx / d) * Math.min(d, pull * dt);
          p.y += (dy / d) * Math.min(d, pull * dt);
        }
      }
      const v = p.view;
      v.root.position.set(p.x, p.y, p.z);
      v.frame.rotation.x += dt * 1.4;
      v.frame.rotation.y += dt * 1.9;
      const fade = 1 - smooth01(p.z, 0.5, 3);
      const popIn = reducedMotion ? 1 : easeOutBack(p.age / 0.45);
      v.root.scale.setScalar(Math.max(0.001, (0.9 + 0.1 * Math.sin(p.age * 8)) * fade * popIn));
      if (playing) {
        const d2 = segDist2(p.px - ship.px, p.py - ship.py, p.pz, p.x - ship.x, p.y - ship.y, p.z);
        if (d2 < PICKUP_GRAB * PICKUP_GRAB) {
          collectPickup(p);
          pickupKit.release(v);
          pickups.splice(i, 1);
          continue;
        }
      }
      if (p.z > 3) {
        pickupKit.release(v);
        pickups.splice(i, 1);
      }
    }
  }

  function sweepEnemies() {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.alive) continue;
      e.view.root.scale.setScalar(1);
      enemyKit.release(e.view);
      enemies[i] = enemies[enemies.length - 1];
      enemies.pop();
    }
  }

  function clearWorld() {
    for (const e of enemies) {
      e.view.root.scale.setScalar(1);
      enemyKit.release(e.view);
    }
    enemies.length = 0;
    for (const p of pickups) pickupKit.release(p.view);
    pickups.length = 0;
    bullets.clear();
    enemyBullets.clear();
    fx.clear();
    aimTarget = null;
  }

  function renderProjectiles() {
    let n = 0;
    for (let i = 0; i < bullets.count; i++) {
      const b = bullets.items[i];
      bulletView.write(n++, b.x, b.y, b.z, b.vx, b.vy, b.vz, 1 + Math.min(1, b.age * 8) * 0.6);
    }
    bulletView.commit(n);
    let m = 0;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      enemyBulletView.write(m++, b.x, b.y, b.z, 0.55, 1);
    }
    enemyBulletView.commit(m);
  }

  function renderMarkers(playing) {
    let n = 0;
    if (playing) {
      for (const e of enemies) {
        if (n >= 34) break;
        if (!e.alive || e.doomed || e.escaped || e.ambient) continue;
        if (e.z < -64 || e.z > 0 || e.vz <= 0) continue;
        const t = -e.z / e.vz;
        const x = clamp(e.x + e.vx * t, -field.x, field.x);
        const y = clamp(e.y + e.vy * t, -field.y, field.y);
        const hitDist = e.r * 0.7 + SHIP_HIT;
        const near = smooth01(e.z, -64, -8);
        const threat = Math.hypot(x - ship.x, y - ship.y) < hitDist + 0.3;
        markers.write(n++, x, y, 0, hitDist * 2, (threat ? 0.9 : 0.3) * near, threat ? 2 : 0);
      }
      if (aimTarget && aimTarget.alive) {
        markers.write(n++, aimTarget.x, aimTarget.y, aimTarget.z, aimTarget.r * 2.7, 0.85, 1);
      }
    }
    markers.commit(n);
    reticle.obj.visible = playing;
    if (playing) {
      reticle.obj.position.set(ship.x, ship.y, -24);
      const locked = !!aimTarget;
      reticle.mat.opacity = locked ? 0.85 : 0.4;
      reticle.obj.rotation.z += ((locked ? Math.PI / 4 : 0) - reticle.obj.rotation.z) * 0.25;
      const s = locked ? 0.85 : 1;
      reticle.obj.scale.setScalar(s);
    }
  }

  function updateFocus(dt, inp) {
    if (g.touchFocus > 0) g.touchFocus = Math.max(0, g.touchFocus - dt);
    if (inp.focusTap && g.touchFocus <= 0 && g.focusCharge >= 8) g.touchFocus = TOUCH_FOCUS;
    const wants = inp.focus || inp.focusButton || g.touchFocus > 0;
    const was = g.focusActive;
    if (wants && g.focusCharge > 0) {
      g.focusActive = true;
      g.focusCharge = Math.max(0, g.focusCharge - FOCUS_DRAIN * dt);
      if (g.focusCharge === 0) g.touchFocus = 0;
    } else {
      g.focusActive = false;
      g.focusCharge = Math.min(MAX_FOCUS, g.focusCharge + FOCUS_RECOVER * dt);
    }
    if (g.focusActive !== was) {
      if (g.focusActive) audio.sfx.focusOn();
      else audio.sfx.focusOff();
      audio.setRate(g.focusActive ? 0.86 : 1);
    }
  }

  function updateStorm(simDt) {
    g.stormTimer -= simDt;
    if (g.stormTimer > 0) return;
    g.storm = !g.storm;
    g.stormTimer = g.storm ? STORM_ACTIVE : STORM_CALM;
    if (g.storm) {
      hud.announce('Zenith Surge', 'Score ×1.5 · heavier traffic');
      audio.sfx.surgeOn();
      g.zenithFlash = 1;
      g.warp = Math.max(g.warp, 0.6);
      stage.kickFov(6);
    } else {
      hud.announce('Calm Approach', '');
      audio.sfx.surgeOff();
    }
  }

  function updateTimers(simDt, inp) {
    if (ship.invuln > 0) ship.invuln -= simDt;
    if (g.overheated) {
      g.overheatTimer -= simDt;
      g.heat = MAX_HEAT * Math.max(0, g.overheatTimer / OVERHEAT_DURATION);
      if (g.overheatTimer <= 0) {
        g.overheated = false;
        g.heat = 0;
        audio.sfx.vent();
      }
    } else {
      g.heat = Math.max(0, g.heat - HEAT_COOL_RATE * simDt);
    }
    if (g.fireCooldown > 0) g.fireCooldown -= simDt;
    if (inp.fire) {
      g.holdFireTimer += simDt;
      const rate = g.rapid > 0 ? HOLD_FIRE_RATE * 0.5 : HOLD_FIRE_RATE;
      if (g.holdFireTimer >= rate) {
        g.holdFireTimer -= rate;
        fireWeapon();
      }
    } else {
      g.holdFireTimer = 0;
    }
    if (g.rapid > 0) g.rapid = Math.max(0, g.rapid - simDt);
    if (g.spread > 0) g.spread = Math.max(0, g.spread - simDt);
    if (g.shield > 0) g.shield = Math.max(0, g.shield - simDt);
    if (g.comboTimer > 0) {
      g.comboTimer -= simDt;
      if (g.comboTimer <= 0) g.combo = 0;
    }
    if (g.blastCooldown > 0) g.blastCooldown = Math.max(0, g.blastCooldown - simDt);
    if (g.blastCooldown <= 0 && g.blastCharge < 100) g.blastCharge = Math.min(100, g.blastCharge + simDt * 8);
  }

  function updateSpawns(dt, simDt) {
    updateDirector(dt);
    const warm = clamp(g.runMs / 9000, 0.45, 1);
    const maxAlive = Math.max(2, Math.floor((5 + g.level * 1.2 + (g.storm ? 2 : 0)) * warm));
    director.spawnCooldown -= simDt;
    if (director.spawnCooldown <= 0 && aliveEnemyCount() < maxAlive) {
      director.spawnCooldown = rollSpawnInterval();
      createEnemy();
    }
    director.formationTimer -= simDt;
    if (director.formationTimer <= 0) {
      if (g.level >= 2 && trySpawnFormation()) {
        director.formationTimer = 26 + Math.random() * 12;
        director.spawnCooldown = Math.max(director.spawnCooldown, 1.4);
      } else {
        director.formationTimer = 6;
      }
    }
  }

  function updateLevel() {
    if (g.level < LEVEL_SCORES.length - 1 && g.score >= LEVEL_SCORES[g.level]) {
      g.level++;
      g.gameSpeed = 1 + (g.level - 1) * 0.06;
      audio.sfx.levelUp();
      hud.announce('Level ' + g.level, g.level >= LEVEL_SCORES.length - 1 ? 'Final approach' : 'The zenith draws closer');
      g.warp = 1;
      g.zenithFlash = 1;
      g.gateBoost = 1;
      stage.kickFov(8);
    }
  }

  function approachFraction() {
    if (g.level >= LEVEL_SCORES.length - 1) return 1;
    const lo = LEVEL_SCORES[g.level - 1];
    const hi = LEVEL_SCORES[g.level];
    return clamp((g.score - lo) / (hi - lo), 0, 1);
  }

  function updateAmbient(dt) {
    g.ambientTimer -= dt;
    if (g.ambientTimer > 0) return;
    g.ambientTimer = rand(1.1, 2.4);
    let count = 0;
    for (const e of enemies) if (e.alive) count++;
    if (count > 9) return;
    const r = Math.random();
    const type = r < 0.7 ? ET.ASTEROID : r < 0.85 ? ET.SPEEDER : r < 0.95 ? ET.TANK : ET.SHOOTER;
    const e = createEnemy(type, rand(-field.x, field.x), rand(-field.y, field.y), SPAWN_Z - 30 - Math.random() * 30, true);
    if (e) e.vz *= 0.8;
  }

  function fillHud() {
    const s = hudState;
    s.score = g.score;
    s.best = Math.max(g.best, g.score);
    s.combo = g.combo;
    s.rank = computeRank();
    s.level = g.level;
    s.hp = ship.hp;
    s.heat = g.heat;
    s.overheated = g.overheated;
    s.blast = g.blastCharge;
    s.focus = g.focusCharge;
    s.focusActive = g.focusActive;
    s.approach = approachFraction();
    s.storm = g.storm;
    s.comboFrac = g.comboTimer / 1.5;
    s.rapid = g.rapid;
    s.spread = g.spread;
    s.shield = g.shield;
    s.touch = touchUI;
    return s;
  }

  function setMode(next) {
    mode = next;
    modeSince = clock;
    hud.setMode(next);
    if (opts.onState) { try { opts.onState(next); } catch (_) {} }
    input.setEnabled(next === MODE.PLAYING);
    stage.resetGovernorWindow(performance.now());
  }

  function startRun() {
    if (!ready || introT < INTRO || outroT >= 0) return;
    runs += 1;
    audio.unlock();
    clearWorld();
    hud.resetRun();
    Object.assign(g, {
      score: 0, level: 1, gameSpeed: 1, blastCharge: 100, blastCooldown: 0,
      combo: 0, comboTimer: 0, maxCombo: 0, runMs: 0,
      focusCharge: MAX_FOCUS, focusActive: false, touchFocus: 0,
      heat: 0, overheated: false, overheatTimer: 0, fireCooldown: 0, holdFireTimer: 0,
      rapid: 0, spread: 0, shield: 0, grazes: 0, escapes: 0,
      storm: false, stormTimer: STORM_CALM,
      flash: 0.14, glitch: 0, damage: 0, warp: 1, gateBoost: 1, zenithFlash: 0.6, gunGlow: 0,
      deathTimer: 0, reason: ''
    });
    ship.hp = MAX_HP;
    ship.invuln = 0;
    ship.x = ship.px = ship.tx = 0;
    ship.y = ship.py = ship.ty = -field.y * 0.35;
    ship.vx = ship.vy = 0;
    ship.bank = 0;
    ship.thrust = 0;
    ship.root.visible = true;
    resetDirector();
    audio.setRate(1);
    hud.showOverlay(null);
    setMode(MODE.PLAYING);
    input.reset();
    hud.announce('System Online', 'Survive the approach');
    hud.flashHint(4.5);
    clearTimeout(musicTimer);
    if (audio.bgmPlaying()) audio.setBgmLevel(BGM_VOLUME, 600);
    else audio.playBgm(true);
    audio.sfx.start();
    stage.kickFov(10);
  }

  function pauseGame(reason) {
    if (mode !== MODE.PLAYING) return;
    setMode(MODE.PAUSED);
    hud.fillPause({ score: g.score, level: g.level, timeMs: g.runMs, reason });
    hud.showOverlay('pause');
    audio.setBgmLevel(DUCK_VOLUME, 350);
    audio.sfx.pause();
    if (lastDevice === 'keys' || lastDevice === 'pad') setTimeout(() => { if (mode === MODE.PAUSED) hud.focusPrimary('pause'); }, 300);
  }

  function resumeGame() {
    if (mode !== MODE.PAUSED) return;
    hud.showOverlay(null);
    setMode(MODE.PLAYING);
    input.reset();
    audio.playBgm(false);
    audio.setRate(g.focusActive ? 0.86 : 1);
    audio.sfx.resume();
  }

  function beginDeath(reason) {
    if (mode !== MODE.PLAYING) return;
    g.reason = reason;
    g.focusActive = false;
    audio.setRate(1);
    setMode(MODE.DYING);
    g.deathTimer = DEATH_SEQUENCE;
    ship.root.visible = false;
    fx.explode(ship.x, ship.y, 0, 1.6, 0, true);
    fx.sparks.emit(ship.x, ship.y, 0, 90, 14, 1.2, 0.16, { drag: 1.4 });
    fx.shards.spawn(ship.x, ship.y, 0, 26, 1.4, { speed: 10, life: 2 });
    fx.rings.spawn(ship.x, ship.y, 0, 0.5, 9, 1, 1, 0.6);
    fx.rings.spawn(ship.x, ship.y, 0, 0.3, 5, 0.7, 0.8, 1.4);
    fx.flash(ship.x, ship.y, 0, 220);
    stage.shake(0.9, 1);
    stage.kickFov(14);
    g.flash = 0.28;
    g.glitch = 1;
    g.damage = 0.7;
    audio.sfx.death();
    audio.stopBgm(1400);
  }

  function finishRun(reason) {
    const rank = computeRank();
    const isNew = g.score > g.best;
    if (isNew) {
      g.best = g.score;
      saveBest(g.best);
    }
    setMode(MODE.OVER);
    ship.root.visible = false;
    hud.fillOver({
      score: g.score,
      best: g.best,
      level: g.level,
      grazes: g.grazes,
      escapes: g.escapes,
      timeMs: g.runMs,
      maxCombo: g.maxCombo,
      rank,
      reason,
      isNew
    });
    hud.showOverlay('over');
    if (lastDevice === 'keys' || lastDevice === 'pad') setTimeout(() => { if (mode === MODE.OVER) hud.focusPrimary('over'); }, 700);
    clearTimeout(musicTimer);
    musicTimer = setTimeout(() => {
      if (mode === MODE.OVER && outroT < 0 && !disposed) audio.playBgm(false, MENU_VOLUME, 1600);
    }, 900);
  }

  function abortRun() {
    if (mode !== MODE.PAUSED && mode !== MODE.PLAYING) return;
    audio.stopBgm(500);
    audio.setRate(1);
    finishRun('Run aborted');
  }

  function toggleMute() {
    const muted = audio.toggleMuted();
    hud.setMuted(muted);
    audio.unlock();
    if (!muted) audio.setBgmLevel(mode === MODE.PAUSED ? DUCK_VOLUME : mode === MODE.PLAYING ? BGM_VOLUME : MENU_VOLUME, 300);
    hud.floats.spawn(window.innerWidth / 2, Math.max(110, window.innerHeight * 0.18), muted ? 'SOUND OFF' : 'SOUND ON', { style: muted ? 'alert' : undefined, duration: 1.1 });
  }

  function handleSystemInput(inp) {
    if (inp.mute) toggleMute();
    if (inp.pause) {
      if (mode === MODE.PLAYING) pauseGame();
      else if (mode === MODE.PAUSED) resumeGame();
      else if ((mode === MODE.MENU || mode === MODE.OVER) && lastDevice === 'pad') startRun();
      else if ((mode === MODE.MENU || mode === MODE.OVER) && outroT < 0 && opts.onExit) opts.onExit();
    }
    if (inp.confirm) {
      if (mode === MODE.MENU || mode === MODE.OVER) startRun();
      else if (mode === MODE.PAUSED) resumeGame();
    }
    if (mode === MODE.PLAYING) {
      if (inp.blast) triggerBlast();
      if (inp.fireTap) fireWeapon();
    }
  }

  q('retryBtn').addEventListener('click', () => startRun(), { signal });
  q('resumeBtn').addEventListener('click', () => resumeGame(), { signal });
  q('quitBtn').addEventListener('click', () => abortRun(), { signal });
  for (const chip of root.querySelectorAll('[data-action="mute"]')) {
    chip.addEventListener('click', () => toggleMute(), { signal });
  }
  for (const btn of root.querySelectorAll('[data-action="exit"]')) {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (opts.onExit) opts.onExit();
    }, { signal });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === MODE.PLAYING) pauseGame('Signal lost · tab hidden');
    audio.holdBgm(document.hidden);
  }, { signal });
  window.addEventListener('blur', () => {
    if (mode === MODE.PLAYING) pauseGame('Signal lost · window unfocused');
  }, { signal });

  let resizeQueued = false;
  const onResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      stage.resize();
      ship.x = clamp(ship.x, -field.x, field.x);
      ship.y = clamp(ship.y, -field.y, field.y);
      if (mode === MODE.PAUSED) stage.render(0, clock);
    });
  };
  window.addEventListener('resize', onResize, { signal });
  window.addEventListener('orientationchange', onResize, { signal });

  enemyKit.prewarm({ [ET.ASTEROID]: 14, [ET.SPEEDER]: 5, [ET.TANK]: 3, [ET.SHOOTER]: 4 });
  pickupKit.release(pickupKit.acquire('hp'));
  {
    const hidden = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    stage.compileAll();
    for (const o of hidden) o.visible = false;
  }

  let last = performance.now();

  let rafId = 0;
  let runs = 0;
  let disposed = false;
  let musicTimer = 0;
  function frame(now) {
    if (disposed) return;
    if (!stage.hosted) rafId = requestAnimationFrame(frame);
    const rawMs = now - last;
    last = now;
    const dt = Math.min(Math.max(rawMs, 0), 50) / 1000;
    const inp = input.frame();
    handleSystemInput(inp);
    if (stage.isContextLost()) {
      if (mode === MODE.PLAYING) pauseGame('Renderer reset');
      return;
    }
    if (mode === MODE.PAUSED) return;
    clock += dt;

    if (outroT >= 0) {
      outroT += dt;
      const o = clamp(outroT / OUTRO, 0, 1);
      stage.setIntro(1 - o);
      entranceZ = -easeOut(o) * 60;
      if (o >= 1 && outroResolve) {
        const done = outroResolve;
        outroResolve = null;
        done();
      }
    } else if (introT < INTRO) {
      introT = Math.min(INTRO, introT + dt);
      const p = introT / INTRO;
      stage.setIntro(p);
      entranceZ = (1 - easeOut(clamp((p - 0.25) / 0.75, 0, 1))) * 26;
      if (introT >= INTRO) {
        entranceZ = 0;
        if (opts.onIntroDone) { try { opts.onIntroDone(); } catch (_) {} }
        startRun();
      }
    }

    const playing = mode === MODE.PLAYING;
    let simDt = dt;
    if (playing) {
      g.runMs += dt * 1000;
      updateFocus(dt, inp);
      simDt = dt * (g.focusActive ? 0.5 : 1);
      updateStorm(simDt);
      steerShip(simDt, inp);
      updateTimers(simDt, inp);
    } else if (mode === MODE.DYING) {
      simDt = dt * 0.3;
      g.deathTimer -= dt;
    } else {
      if (mode === MODE.MENU) idleShip(dt);
      if (introT > INTRO * 0.35 && outroT < 0) updateAmbient(dt);
    }

    updateEnemies(simDt, playing);
    updateBullets(simDt);
    if (playing) {
      collideBulletsEnemies();
      collideEnemiesShip();
    }
    updateEnemyBullets(simDt, mode === MODE.PLAYING);
    updatePickups(simDt, mode === MODE.PLAYING);
    sweepEnemies();

    if (mode === MODE.PLAYING) {
      updateSpawns(dt, simDt);
      updateLevel();
      aimTarget = findTarget(ship.x, ship.y, 0);
    } else {
      aimTarget = null;
    }

    if (mode === MODE.DYING && g.deathTimer <= 0) finishRun(g.reason || 'Hull breached');

    updateShipVisual(dt, simDt);
    renderProjectiles();
    renderMarkers(mode === MODE.PLAYING);
    fx.update(simDt);
    hud.floats.update(dt);

    g.flash = Math.max(0, g.flash - dt * 1.6);
    g.glitch = Math.max(0, g.glitch - dt * 2.4);
    g.damage = Math.max(0, g.damage - dt * 1.8);
    g.warp = Math.max(0, g.warp - dt * 0.9);
    g.gateBoost = Math.max(0, g.gateBoost - dt * 1.2);
    g.zenithFlash = Math.max(0, g.zenithFlash - dt * 1.1);
    const zenithGoal = 1 + (g.level - 1) * 0.16 + approachFraction() * 0.12;
    g.zenithScale += (zenithGoal - g.zenithScale) * Math.min(1, dt * 1.5);

    const inRun = mode === MODE.PLAYING || mode === MODE.DYING;
    env.speed = WORLD_SPEED * (inRun ? g.gameSpeed : 0.7) * (g.storm && inRun ? 1.6 : 1);
    env.warp = g.warp;
    env.surge = g.storm && inRun;
    env.gateBoost = g.gateBoost;
    env.zenithScale = inRun ? g.zenithScale : 1;
    env.zenithFlash = g.zenithFlash;
    env.time = clock;
    stage.updateWorld(simDt, env);
    if (stage.hosted && opts.host) {
      const surge = env.surge ? 1.8 : 1;
      const lead = outroT >= 0 ? 1 + clamp(outroT / OUTRO, 0, 1) * 5 : introT < INTRO ? 0.4 + (introT / INTRO) * 1.6 : 1;
      opts.host.setFlight({ speed: (0.6 + (env.speed / WORLD_SPEED) * 1.4 + g.warp * 2.5) * surge * lead });
    }

    camTarget.x = ship.x;
    camTarget.y = ship.y;
    camTarget.bank = ship.bank;
    camTarget.fovOffset = (env.surge ? 5 : 0) - (g.focusActive && playing ? 5 : 0) + (mode === MODE.DYING ? 6 : 0);
    stage.updateCamera(dt, camTarget);

    post.focus = g.focusActive && playing ? 1 : 0;
    post.flash = g.flash;
    post.glitch = g.glitch;
    post.damage = g.damage + (playing && ship.hp === 1 ? 0.12 + 0.08 * Math.sin(clock * 4) : 0);
    post.vignette = 0.5 + (env.surge ? 0.08 : 0);
    post.bloom = 0.85 + (env.surge ? 0.22 : 0) + g.flash * 0.8;
    stage.setPost(post, dt);

    if (mode === MODE.PLAYING) hud.update(fillHud(), dt);

    stage.render(dt, clock);

    if ((mode === MODE.PLAYING || mode === MODE.MENU) && clock - modeSince > 2) {
      const tier = stage.sampleFrame(rawMs, now);
      if (tier) {
        fx.sparks.setBudget(tier.bloom ? 1 : 0.7);
        if (mode === MODE.MENU) hud.setBoot('Renderer online · ' + stage.describe(), 'ready');
      }
    }
  }

  stage.bindWorld({ ship, enemies, bullets, enemyBullets, pickups, reticle });
  setMode(MODE.MENU);
  hud.update(fillHud(), 0);
  ready = true;
  hud.setBoot('Renderer online · ' + stage.describe(), 'ready');
  last = performance.now();
  audio.unlock();
  audio.playBgm(true, BGM_VOLUME, reducedMotion ? 600 : 2600);
  setTimeout(() => { if (!disposed) audio.sfx.birth(); }, 60);
  if (stage.hosted) {
    opts.host.setFlight({ speed: 0.4 });
    opts.host.warpBurst();
    opts.host.attach(frame);
  } else {
    rafId = requestAnimationFrame((t) => {
      last = t;
      frame(t);
    });
  }

  function togglePause() {
    if (mode === MODE.PLAYING) pauseGame('Holding position');
    else if (mode === MODE.PAUSED) resumeGame();
  }

  function outro() {
    if (mode === MODE.PLAYING || mode === MODE.PAUSED || mode === MODE.DYING) setMode(MODE.OVER);
    hud.showOverlay(null);
    input.setEnabled(false);
    clearTimeout(musicTimer);
    audio.stopBgm(Math.round(OUTRO * 900));
    audio.sfx.collapse();
    if (stage.hosted && opts.host) opts.host.warpBurst();
    if (outroT < 0) outroT = 0;
    return new Promise((resolve) => {
      outroResolve = resolve;
      setTimeout(() => {
        if (outroResolve) {
          outroResolve = null;
          resolve();
        }
      }, (OUTRO + 0.6) * 1000);
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(musicTimer);
    ac.abort();
    cancelAnimationFrame(rafId);
    if (stage.hosted && opts.host) {
      opts.host.detach();
      opts.host.setFlight(null);
    }
    try { audio.dispose(); } catch (_) {}
    try { clearWorld(); } catch (_) {}
    try { stage.dispose(); } catch (_) {}
  }

  return {
    kind,
    describe: () => stage.describe(),
    mode: () => mode,
    togglePause,
    pause: () => pauseGame('Paused'),
    resume: resumeGame,
    toggleMute,
    setLight(on) {
      stage.setLight(!!on);
    },
    zenithScreen: (out) => stage.zenithScreen(out),
    summary: () => ({ runs, score: g.score, best: g.best, level: g.level }),
    outro,
    dispose
  };
}
