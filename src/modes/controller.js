import './modes.css';

const body = document.body;
const DECODE = '01@#$%&*!?<>{}[]=/\\|~^_:;ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const KANA = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789';
const MAX_DECODE_CHARS = 900;
const MAX_FALLING = 420;
const ZENITH_TRACK = '/assets/Zenith_Approach.mp3';

let active = null;
let busy = false;
let game = null;
let rain = null;
let rainRoot = null;
let dock = null;
let removeGuard = null;
let wrapped = [];
let told2d = false;
let returnTo = null;
let hudShown = false;
let savedItemStyles = null;
let pendingRestore = null;
let primedTrack = null;
let score = null;
let primedAudio = null;
const birthState = { v: 1 };
const siteMusic = { wasPlaying: false, volume: 1, raf: 0, fading: false };

const reduced = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
})();
const gsapLib = () => (window.gsap && typeof window.gsap.to === 'function' ? window.gsap : null);
const animeLib = () => (typeof window.anime === 'function' ? window.anime : null);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isLight = () => body.classList.contains('light-theme');
const pick = (s) => s[(Math.random() * s.length) | 0];
const center = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2, visible: true });
const fmt = (n) => {
  try { return Number(n || 0).toLocaleString('en-US'); } catch (_) { return String(n || 0); }
};

function notify(payload) {
  try { if (window.SuryaNotify) window.SuryaNotify.push(payload); } catch (_) {}
}

function emit(mode, on) {
  try { window.dispatchEvent(new CustomEvent('surya:mode', { detail: { mode, active: on } })); } catch (_) {}
}

function setTitle(mode) {
  try { if (typeof window.setPageTitleMode === 'function') window.setPageTitleMode(mode); } catch (_) {}
}

function starHost() {
  const h = window.__suryaStarfield;
  if (!h || !window.__webglStarfieldActive || window.__canvasFallbackActive) return null;
  return h;
}

function birthTo(target, seconds, ease) {
  const host = starHost();
  if (!host || typeof host.setBirth !== 'function') return Promise.resolve();
  const g = gsapLib();
  if (g) g.killTweensOf(birthState);
  if (!g || reduced || seconds <= 0) {
    birthState.v = target;
    host.setBirth(target);
    return Promise.resolve();
  }
  birthState.v = host.getBirth();
  return new Promise((resolve) => {
    g.to(birthState, {
      v: target,
      duration: seconds,
      ease,
      onUpdate() { host.setBirth(birthState.v); },
      onComplete: resolve,
      onInterrupt: resolve
    });
  });
}

function setBirthOrigin(x, y) {
  const host = starHost();
  if (!host || typeof host.setBirthOrigin !== 'function') return;
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  host.setBirthOrigin((x / w) * 2 - 1, 1 - (y / h) * 2);
}

function settleBirth() {
  const host = starHost();
  if (!host || typeof host.setBirth !== 'function') return;
  const g = gsapLib();
  if (g && g.isTweening(birthState)) return;
  if (host.getBirth() < 1) birthTo(1, 0.9, 'expo.out');
}

function tweenVolume(a, to, ms, done) {
  cancelAnimationFrame(siteMusic.raf);
  siteMusic.fading = true;
  let from = 1;
  try { from = a.volume; } catch (_) {}
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / Math.max(1, ms));
    try { a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (_) {}
    if (k < 1) {
      siteMusic.raf = requestAnimationFrame(step);
      return;
    }
    siteMusic.fading = false;
    if (done) done();
  };
  siteMusic.raf = requestAnimationFrame(step);
}

function siteMusicOut(ms) {
  const a = window.__bgAudio;
  if (!a || a.paused) return;
  if (!siteMusic.wasPlaying && !siteMusic.fading) {
    try { siteMusic.volume = a.volume > 0.05 ? a.volume : 1; } catch (_) { siteMusic.volume = 1; }
  }
  siteMusic.wasPlaying = true;
  window.__bgmModeHandoff = true;
  tweenVolume(a, 0, reduced ? 120 : ms, () => {
    try { a.pause(); } catch (_) {}
    try { a.volume = siteMusic.volume; } catch (_) {}
  });
}

function siteMusicIn(ms) {
  const a = window.__bgAudio;
  if (!a || !siteMusic.wasPlaying) {
    window.__bgmModeHandoff = false;
    return;
  }
  siteMusic.wasPlaying = false;
  let wanted = true;
  try { wanted = sessionStorage.getItem('musicPlaying') === 'true'; } catch (_) {}
  cancelAnimationFrame(siteMusic.raf);
  if (!wanted) {
    try { a.volume = siteMusic.volume; } catch (_) {}
    window.__bgmModeHandoff = false;
    return;
  }
  try { a.volume = 0; } catch (_) {}
  try { a.muted = false; } catch (_) {}
  let p = null;
  try { p = a.play(); } catch (_) {}
  const go = () => {
    window.__bgmModeHandoff = false;
    tweenVolume(a, siteMusic.volume, reduced ? 200 : ms);
  };
  if (p && typeof p.then === 'function') {
    p.then(go, () => {
      window.__bgmModeHandoff = false;
      try { a.volume = siteMusic.volume; } catch (_) {}
      try { if (window.SuryaMusic) window.SuryaMusic.arm(); } catch (_) {}
    });
  } else go();
}

function primeMatrixAudio() {
  if (primedAudio) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    primedAudio = new Ctx();
    const r = primedAudio.resume();
    if (r && typeof r.catch === 'function') r.catch(() => {});
  } catch (_) {
    primedAudio = null;
  }
}

function takeMatrixAudio() {
  const c = primedAudio;
  primedAudio = null;
  return c;
}

function releaseMatrixAudio() {
  const c = takeMatrixAudio();
  if (!c) return;
  try {
    const p = c.close();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (_) {}
}

function matrixSoundWanted() {
  try {
    const own = sessionStorage.getItem('matrixSoundtrack');
    if (own === 'on') return true;
    if (own === 'off') return false;
    return sessionStorage.getItem('musicPlaying') === 'true';
  } catch (_) {
    return false;
  }
}

function matrixAudioBridge() {
  return {
    isOn: () => !!(score && score.isOn()),
    toggle() {
      if (!score) return false;
      const turnOn = !score.isOn();
      if (turnOn) {
        siteMusicOut(700);
        score.start(1600);
      } else {
        score.setMuted(true);
      }
      try { sessionStorage.setItem('matrixSoundtrack', turnOn ? 'on' : 'off'); } catch (_) {}
      return turnOn;
    },
    ping(x, y) { if (score) score.ping(x, y); },
    press(x, y) { if (score) score.press(x, y); },
    drag(x, y) { if (score) score.drag(x, y); },
    release() { if (score) score.release(); },
    glitch(on) { if (score) score.setGlitch(on); },
    speed(v) { if (score) score.setSpeed(v); },
    density(v) { if (score) score.setDensity(v); },
    pause(on) { if (score) score.setPaused(on); }
  };
}

const MODE_FONTS = ['/vendor/fonts/orbitron.css', '/vendor/fonts/share-tech-mono.css'];

function ensureModeFonts() {
  for (const href of MODE_FONTS) {
    if (document.querySelector('link[data-zn-font="' + href + '"]')) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-zn-font', href);
    document.head.appendChild(link);
  }
}

function primeTrack() {
  if (primedTrack) return;
  try {
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    el.src = ZENITH_TRACK;
    el.volume = 0;
    const started = el.play();
    if (started && typeof started.catch === 'function') started.catch(() => {});
    primedTrack = el;
  } catch (_) {
    primedTrack = null;
  }
}

function releaseTrack() {
  if (!primedTrack) return;
  const el = primedTrack;
  primedTrack = null;
  try { el.pause(); } catch (_) {}
  try { el.removeAttribute('src'); el.load(); } catch (_) {}
}

function closeOverlays() {
  const palette = document.getElementById('commandPalette');
  if (palette && (palette.classList.contains('is-open') || palette.getAttribute('aria-hidden') === 'false')) {
    const close = document.getElementById('commandPaletteClose');
    if (close) close.click();
  }
  if (body.classList.contains('shortcuts-open')) {
    const close = document.getElementById('closeModal');
    if (close) close.click();
  }
  for (const preview of document.querySelectorAll('#p4-preview-overlay.is-open')) {
    const close = preview.querySelector('[data-p4-close]');
    if (close) close.click();
    else preview.classList.remove('is-open');
  }
}

function installGuard() {
  if (removeGuard) removeGuard();
  const stop = (e) => { e.stopImmediatePropagation(); };
  const opts = { capture: true };
  window.addEventListener('keydown', stop, opts);
  window.addEventListener('keyup', stop, opts);
  window.addEventListener('keypress', stop, opts);
  removeGuard = () => {
    window.removeEventListener('keydown', stop, opts);
    window.removeEventListener('keyup', stop, opts);
    window.removeEventListener('keypress', stop, opts);
    removeGuard = null;
  };
}

function ensureDock() {
  if (dock) return dock;
  const header = document.querySelector('header');
  if (!header) return null;
  dock = document.createElement('button');
  dock.type = 'button';
  dock.id = 'modeDock';
  dock.className = 'mode-dock';
  dock.hidden = true;
  const glyph = document.createElement('span');
  glyph.className = 'mode-dock-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.appendChild(document.createElement('i'));
  glyph.appendChild(document.createElement('i'));
  const label = document.createElement('span');
  label.className = 'mode-dock-label';
  dock.appendChild(glyph);
  dock.appendChild(label);
  header.appendChild(dock);
  dock.addEventListener('click', onDockClick);
  return dock;
}

function setDock(kind, text) {
  if (!dock) return;
  dock.dataset.kind = kind;
  const label = dock.querySelector('.mode-dock-label');
  if (label.textContent !== text) {
    label.textContent = text;
    const g = gsapLib();
    if (g && !reduced) g.fromTo(label, { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out', clearProps: 'all' });
  }
  dock.setAttribute('aria-label', text);
}

function onDockClick(e) {
  e.preventDefault();
  if (busy) return;
  if (active === 'zenith' && game) {
    const mode = game.mode();
    if (mode === 'playing' || mode === 'paused') game.togglePause();
    else exit();
  } else if (active === 'matrix' && rain) {
    const open = rain.togglePanel();
    dock.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}

function navItems(header) {
  return header ? header.querySelectorAll('.menu-bar > ul > li:not(#buttonhide)') : [];
}

function snapshotNav(trustComputed) {
  if (pendingRestore) pendingRestore();
  const header = document.querySelector('header');
  const items = navItems(header);
  const bar = header ? header.querySelector('.menu-bar') : null;
  savedItemStyles = Array.from(bar ? [bar, ...items] : items, (el) => [el, el.style.cssText, trustComputed ? getComputedStyle(el).opacity : null]);
}

function restoreNavStyle([el, css, opacity]) {
  el.style.cssText = css;
  if (opacity !== null && getComputedStyle(el).opacity !== opacity) el.style.opacity = opacity;
}

function flipHeader(apply, fromRect) {
  const header = document.querySelector('header');
  const g = gsapLib();
  if (!header || !g || reduced) {
    apply();
    return Promise.resolve();
  }
  const from = fromRect || header.getBoundingClientRect();
  apply();
  const to = header.getBoundingClientRect();
  g.killTweensOf(header);
  header.classList.add('mode-morphing');
  return new Promise((resolve) => {
    g.fromTo(header,
      { width: from.width, height: from.height, boxSizing: 'border-box' },
      {
        width: to.width,
        height: to.height,
        duration: 0.6,
        ease: 'expo.inOut',
        onComplete() {
          g.set(header, { clearProps: 'width,height,boxSizing' });
          header.classList.remove('mode-morphing');
          resolve();
        }
      });
  });
}

async function morphToDock(kind, text, opts) {
  const o = opts || {};
  const d = ensureDock();
  if (!d) return;
  const header = document.querySelector('header');
  const items = navItems(header);
  const g = gsapLib();
  if (!o.snapshotTaken) snapshotNav(true);
  setDock(kind, text);
  if (!o.fromRect && g && !reduced && items.length) {
    await new Promise((resolve) => {
      g.to(items, { opacity: 0, y: -10, filter: 'blur(6px)', duration: 0.26, stagger: 0.045, ease: 'power2.in', onComplete: resolve });
    });
  }
  await flipHeader(() => {
    body.classList.add('mode-docked');
    d.hidden = false;
  }, o.fromRect);
  if (g && !reduced) {
    g.fromTo(d.children, { opacity: 0, y: 8, filter: 'blur(4px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.42, stagger: 0.07, ease: 'power3.out', clearProps: 'all' });
  }
  if (header) {
    header.classList.remove('mode-scan');
    void header.offsetWidth;
    header.classList.add('mode-scan');
  }
}

async function morphFromDock(opts) {
  const o = opts || {};
  if (!dock) {
    if (o.onApply) o.onApply();
    return;
  }
  const header = document.querySelector('header');
  const items = navItems(header);
  const g = gsapLib();
  if (g && !reduced) {
    await new Promise((resolve) => {
      g.to(dock.children, { opacity: 0, y: -6, filter: 'blur(4px)', duration: 0.22, stagger: 0.05, ease: 'power2.in', onComplete: resolve });
    });
  }
  const saved = savedItemStyles || [];
  savedItemStyles = null;
  const bar = header ? header.querySelector('.menu-bar') : null;
  await flipHeader(() => {
    body.classList.remove('mode-docked');
    dock.hidden = true;
    dock.removeAttribute('aria-expanded');
    if (g) g.set(dock.children, { clearProps: 'all' });
    if (o.onApply) {
      if (g && items.length) {
        g.killTweensOf(items);
        g.set(items, { clearProps: 'opacity,transform,filter' });
      }
      saved.forEach(([el, css]) => { el.style.cssText = css; });
      o.onApply();
    }
  });
  if (o.onApply) {
    pendingRestore = null;
    if (header) {
      header.classList.remove('mode-scan');
      void header.offsetWidth;
      header.classList.add('mode-scan');
    }
    return;
  }
  const restoreOne = restoreNavStyle;
  saved.filter(([el]) => el === bar).forEach(restoreOne);
  const restore = () => {
    pendingRestore = null;
    if (g && items.length) {
      g.killTweensOf(items);
      g.set(items, { clearProps: 'opacity,transform,filter' });
    }
    saved.filter(([el]) => el !== bar).forEach(restoreOne);
  };
  pendingRestore = restore;
  if (header) {
    header.classList.remove('mode-scan');
    void header.offsetWidth;
    header.classList.add('mode-scan');
  }
  if (g && !reduced && items.length) {
    await new Promise((resolve) => {
      g.fromTo(items, { opacity: 0, y: -10, filter: 'blur(6px)' }, {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 0.42,
        stagger: 0.06,
        ease: 'power3.out',
        onComplete() {
          if (pendingRestore === restore) restore();
          resolve();
        },
        onInterrupt: resolve
      });
    });
  } else {
    restore();
  }
}

function splitLetters(el, text) {
  el.textContent = text;
  if (typeof window.Letterize === 'function') {
    try {
      const l = new window.Letterize({ targets: el });
      if (l && l.listAll && l.listAll.length) return Array.from(l.listAll);
    } catch (_) {}
  }
  el.textContent = '';
  return text.split('').map((ch) => {
    const s = document.createElement('span');
    s.textContent = ch;
    el.appendChild(s);
    return s;
  });
}

function decode(spans, staggerMs, resolveMs, alphabet) {
  const timers = [];
  spans.forEach((span, i) => {
    const original = span.dataset.ch !== undefined ? span.dataset.ch : span.textContent;
    span.dataset.ch = original;
    if (original === ' ') return;
    timers.push(setTimeout(() => {
      const iv = setInterval(() => { span.textContent = pick(alphabet); }, 45);
      timers.push(iv);
      timers.push(setTimeout(() => {
        clearInterval(iv);
        span.textContent = original;
      }, resolveMs));
    }, staggerMs * i));
  });
  return () => timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
}

const CORNER_EDGE_INSET = 26;
const CORNER_EDGE_SIZE = 64;
const CORNER_FRAME_SIZE = 22;
const CORNER_STAR_HALF = 20;
const CORNER_STAR_SIZE = 9;

function buildStage(initials, name, opts) {
  const o = opts || {};
  const stage = document.createElement('div');
  stage.className = 'launch-stage' + (o.cosmic ? ' is-cosmic' : '') + (o.bare ? ' is-bare' : '') + (o.intro ? ' is-intro' : '');
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML =
    '<div class="launch-veil"></div>' +
    '<div class="launch-rays"></div>' +
    '<div class="preloader-corner preloader-corner-tl"></div>' +
    '<div class="preloader-corner preloader-corner-tr"></div>' +
    '<div class="preloader-corner preloader-corner-bl"></div>' +
    '<div class="preloader-corner preloader-corner-br"></div>' +
    '<div class="launch-frame preloader-inner">' +
    '<div class="preloader-line preloader-line-top"></div>' +
    '<div class="preloader-initials"><span class="preloader-letter-s"></span><span class="preloader-divider-line"></span><span class="preloader-letter-r"></span></div>' +
    '<div class="preloader-fullname launch-name"></div>' +
    '<div class="preloader-rule"></div>' +
    '<div class="preloader-progress"><span class="preloader-progress-pct">[ 0% ]</span></div>' +
    '<div class="preloader-line preloader-line-bottom"></div>' +
    '<div class="preloader-particles"></div>' +
    '<div class="launch-scan"></div>' +
    '</div>' +
    '<div class="launch-core"><i class="core-glow"></i><i class="core-ring"></i><i class="core-ring r2"></i><i class="core-brackets"></i><i class="core-square"></i></div>' +
    '<div class="launch-shock"><i></i><i></i><i></i></div>' +
    '<div class="launch-flash"></div>';
  stage.querySelector('.preloader-letter-s').textContent = initials[0] || '';
  stage.querySelector('.preloader-letter-r').textContent = initials[1] || '';
  const particles = stage.querySelector('.preloader-particles');
  if (!o.bare) {
    for (let i = 0; i < 24; i++) {
      const dot = document.createElement('div');
      dot.className = 'preloader-particle';
      dot.style.left = Math.random() * 100 + '%';
      dot.style.top = Math.random() * 100 + '%';
      particles.appendChild(dot);
    }
  }
  document.body.appendChild(stage);
  const nameEl = stage.querySelector('.launch-name');
  const letters = o.bare ? [] : splitLetters(nameEl, name);
  const c = center();
  stage.style.setProperty('--fx', c.x + 'px');
  stage.style.setProperty('--fy', c.y + 'px');
  return { stage, letters, pct: stage.querySelector('.preloader-progress-pct') };
}

function cornerEls(st) {
  return ['tl', 'tr', 'bl', 'br'].map((k) => st.stage.querySelector('.preloader-corner-' + k)).filter(Boolean);
}

function cornerBoxes(rect, size) {
  const s = Math.max(0, size);
  return [
    { left: rect.x, top: rect.y, width: s, height: s },
    { left: rect.x + rect.w - s, top: rect.y, width: s, height: s },
    { left: rect.x, top: rect.y + rect.h - s, width: s, height: s },
    { left: rect.x + rect.w - s, top: rect.y + rect.h - s, width: s, height: s }
  ];
}

function edgeRect() {
  const inset = Math.min(CORNER_EDGE_INSET, Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.05));
  return { x: inset, y: inset, w: window.innerWidth - inset * 2, h: window.innerHeight - inset * 2 };
}

function frameRect(st) {
  const f = st.stage.querySelector('.launch-frame');
  const w = Math.max(f.offsetWidth, 180);
  const h = f.offsetHeight;
  const cx = f.offsetLeft + f.offsetWidth / 2;
  const cy = f.offsetTop + h / 2;
  const padX = Math.min(44, window.innerWidth * 0.07);
  const padY = Math.min(32, window.innerHeight * 0.05);
  return { x: cx - w / 2 - padX, y: cy - h / 2 - padY, w: w + padX * 2, h: h + padY * 2 };
}

function pointRect(p, half) {
  return { x: p.x - half, y: p.y - half, w: half * 2, h: half * 2 };
}

function setCorners(st, rect, size, opacity) {
  const boxes = cornerBoxes(rect, size);
  cornerEls(st).forEach((el, i) => {
    el.style.left = boxes[i].left + 'px';
    el.style.top = boxes[i].top + 'px';
    el.style.width = boxes[i].width + 'px';
    el.style.height = boxes[i].height + 'px';
    el.style.opacity = String(opacity);
  });
}

function tweenCorners(tl, st, rect, size, vars, at, stagger) {
  const boxes = cornerBoxes(rect, size);
  cornerEls(st).forEach((el, i) => {
    tl.to(el, Object.assign({}, boxes[i], vars), at + i * (stagger || 0));
  });
}

function glyphsOf(st) {
  const s = st.stage;
  return [s.querySelector('.preloader-letter-s'), s.querySelector('.preloader-letter-r')]
    .concat(st.letters)
    .filter((el) => el && (el.textContent || '').trim());
}

function centerOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function timelineDone(tl) {
  return new Promise((resolve) => tl.eventCallback('onComplete', resolve));
}

function popFrame(st) {
  const g = gsapLib();
  const { stage, letters } = st;
  stage.classList.add('is-on');
  if (!g || reduced) {
    stage.classList.add('is-static');
    setCorners(st, frameRect(st), CORNER_FRAME_SIZE, 1);
    return { finished: Promise.resolve(), stopDecode: () => {} };
  }
  const q = (s) => stage.querySelector(s);
  const qa = (s) => stage.querySelectorAll(s);
  let stopDecode = () => {};
  const edge = edgeRect();
  const frame = frameRect(st);
  setCorners(st, edge, 0, 0);
  const tl = g.timeline();
  tl.to(q('.launch-veil'), { opacity: 1, duration: 0.45, ease: 'power2.out' }, 0);
  tweenCorners(tl, st, edge, CORNER_EDGE_SIZE, { opacity: 1, duration: 0.5, ease: 'expo.out' }, 0.02, 0.05);
  tweenCorners(tl, st, frame, CORNER_FRAME_SIZE, { duration: 1, ease: 'expo.inOut' }, 0.72, 0.035);
  tl.fromTo(q('.launch-frame'), { opacity: 0, scale: 1.12, filter: 'blur(10px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 0.95, ease: 'expo.out' }, 0.78);
  tl.fromTo(qa('.preloader-particle'),
    { opacity: 0, scale: 0, x: 0, y: 0 },
    {
      opacity: () => 0.12 + Math.random() * 0.4,
      scale: () => 0.5 + Math.random() * 1.6,
      x: () => (Math.random() - 0.5) * 220,
      y: () => (Math.random() - 0.5) * 220,
      duration: 1.1,
      ease: 'expo.out',
      stagger: { each: 0.022, from: 'center' }
    }, 0.86);
  tl.fromTo(qa('.preloader-line-top, .preloader-line-bottom'), { width: 0, opacity: 0 }, { width: 180, opacity: 1, duration: 0.7, ease: 'power3.inOut' }, 0.92);
  tl.fromTo(q('.preloader-letter-s'), { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.8, ease: 'expo.out' }, 0.98);
  tl.fromTo(q('.preloader-divider-line'), { height: 0, opacity: 0 }, { height: 56, opacity: 0.3, duration: 0.6, ease: 'power3.inOut' }, 1.06);
  tl.fromTo(q('.preloader-letter-r'), { opacity: 0, y: -60 }, { opacity: 1, y: 0, duration: 0.8, ease: 'expo.out' }, 1.14);
  tl.set(q('.launch-name'), { opacity: 1 }, 1.22);
  if (letters.length) {
    tl.fromTo(letters, { opacity: 0 }, {
      opacity: 1,
      duration: 0.12,
      stagger: 0.016,
      onStart() { stopDecode = decode(letters, 24, 620, DECODE); }
    }, 1.24);
  }
  tl.fromTo(q('.preloader-progress'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.42, ease: 'expo.out' }, 1.3);
  tl.fromTo(q('.preloader-rule'), { width: 0, opacity: 0 }, { width: 96, opacity: 1, duration: 0.5, ease: 'power3.inOut' }, 1.36);
  tl.to(q('.preloader-initials'), {
    keyframes: [
      { x: -5, opacity: 0.3, duration: 0.05 },
      { x: 4, opacity: 1, duration: 0.05 },
      { x: -1, opacity: 0.6, duration: 0.05 },
      { x: 0, opacity: 1, duration: 0.08 }
    ]
  }, 1.78);
  const scan = q('.launch-scan');
  if (scan) {
    tl.fromTo(scan, { yPercent: -120, opacity: 0 }, {
      yPercent: 620,
      opacity: 1,
      duration: 1.1,
      ease: 'power2.inOut',
      onComplete() { g.set(scan, { opacity: 0 }); }
    }, 0.9);
  }
  return { finished: timelineDone(tl), stopDecode: () => stopDecode() };
}

function runProgress(el, getTarget) {
  let shown = 0;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const target = getTarget();
    shown += (target - shown) * 0.18 + 0.15;
    shown = Math.min(shown, target);
    const p = Math.round(shown);
    const pad = p < 10 ? '  ' : p < 100 ? ' ' : '';
    el.textContent = Math.random() < 0.18 && p < 96 ? '[ ' + pick('!@#$%&*01') + pick('01') + pick('01') + '% ]' : '[ ' + pad + p + '% ]';
    setTimeout(tick, 55);
  };
  tick();
  return () => {
    stopped = true;
    el.textContent = '[ 100% ]';
  };
}

function placeCore(st, x, y) {
  const core = st.stage.querySelector('.launch-core');
  core.style.left = x + 'px';
  core.style.top = y + 'px';
  st.stage.style.setProperty('--fx', x + 'px');
  st.stage.style.setProperty('--fy', y + 'px');
}

function shockwave(st) {
  const g = gsapLib();
  if (!g || reduced) return;
  const rings = st.stage.querySelectorAll('.launch-shock i');
  const rays = st.stage.querySelector('.launch-rays');
  const reach = Math.hypot(window.innerWidth, window.innerHeight) * 2.1;
  g.fromTo(rings,
    { width: 6, height: 6, opacity: 0.95 },
    { width: (i) => reach * (1 - i * 0.24), height: (i) => reach * (1 - i * 0.24), opacity: 0, duration: (i) => 1.1 + i * 0.3, ease: 'expo.out', stagger: 0.08 });
  if (rays) {
    const tl = g.timeline();
    tl.fromTo(rays, { scale: 0.12, opacity: 0, rotation: -10 }, { scale: 0.7, opacity: 0.9, rotation: -4, duration: 0.16, ease: 'power2.out' });
    tl.to(rays, { scale: 3.2, opacity: 0, rotation: 12, duration: 1.35, ease: 'power3.out' });
  }
}

async function collapseToCore(st, onPeak, target) {
  const g = gsapLib();
  const { stage } = st;
  const c = target && isFinite(target.x) && isFinite(target.y) ? { x: target.x, y: target.y } : center();
  placeCore(st, c.x, c.y);
  if (!g || reduced) {
    stage.classList.add('is-core');
    if (onPeak) await onPeak();
    return;
  }
  const q = (s) => stage.querySelector(s);
  const qa = (s) => stage.querySelectorAll(s);
  stage.classList.add('is-morphing', 'is-charging');
  const tl = g.timeline();
  tl.to(qa('.preloader-line, .preloader-rule'), { scaleX: 0, opacity: 0, duration: 0.42, ease: 'power3.in' }, 0);
  tl.to(q('.preloader-divider-line'), { scaleY: 0, opacity: 0, duration: 0.36, ease: 'power3.in' }, 0);
  tl.to(q('.preloader-progress'), { opacity: 0, y: -8, duration: 0.3, ease: 'power2.in' }, 0);

  const glyphs = glyphsOf(st);
  const names = glyphs.length - 2;
  const mid = (names - 1) / 2;
  glyphs.forEach((el, i) => {
    const p = centerOf(el);
    const initial = i < 2;
    const spread = names > 1 && !initial ? Math.abs(i - 2 - mid) / mid : 1;
    const at = initial ? 0.2 : 0.03 + (1 - spread) * 0.22;
    const travel = initial ? 0.66 : 0.6;
    tl.to(el, { x: '+=' + (c.x - p.x), y: '+=' + (c.y - p.y), scale: 0.06, duration: travel, ease: 'power3.in' }, at);
    tl.to(el, { opacity: 0, duration: 0.14, ease: 'power1.in' }, at + travel - 0.12);
  });

  qa('.preloader-particle').forEach((el) => {
    const p = centerOf(el);
    const at = Math.random() * 0.14;
    tl.to(el, { x: '+=' + (c.x - p.x), y: '+=' + (c.y - p.y), scale: 0.3, opacity: 0.95, duration: 0.56, ease: 'power3.in' }, at);
    tl.to(el, { opacity: 0, duration: 0.1 }, at + 0.5);
  });

  tweenCorners(tl, st, pointRect(c, CORNER_STAR_HALF), CORNER_STAR_SIZE, { duration: 0.7, ease: 'expo.inOut' }, 0.06, 0.02);
  tl.to(cornerEls(st), { opacity: 0, duration: 0.22, ease: 'power2.in' }, 0.8);

  tl.fromTo(q('.launch-core'), { opacity: 0, scale: 0.15 }, { opacity: 1, scale: 1, duration: 0.55, ease: 'back.out(2.4)' }, 0.5);
  tl.fromTo(q('.core-square'), { scale: 0.25 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' }, 0.56);
  tl.fromTo(qa('.core-ring'), { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 0.9, duration: 0.52, ease: 'expo.out', stagger: 0.09 }, 0.72);
  tl.to(q('.launch-flash'), { keyframes: [{ opacity: 0.92, duration: 0.14, ease: 'power2.out' }, { opacity: 0, duration: 0.6, ease: 'power2.out' }] }, 0.86);
  tl.to(q('.launch-frame'), { opacity: 0, duration: 0.25 }, 0.82);
  tl.to(q('.launch-veil'), { opacity: 0, duration: 0.9, ease: 'power2.inOut' }, 0.92);
  const finished = timelineDone(tl);
  await wait(900);
  if (onPeak) await onPeak();
  await finished;
}

async function fadeCoreTo(st, x, y) {
  const g = gsapLib();
  const core = st.stage.querySelector('.launch-core');
  if (!g || reduced) {
    core.style.opacity = '0';
    return;
  }
  const dx = (parseFloat(core.style.left) || 0) - x;
  const dy = (parseFloat(core.style.top) || 0) - y;
  const tl = g.timeline();
  if (Math.hypot(dx, dy) > 2) tl.to(core, { left: x, top: y, duration: 0.5, ease: 'power2.inOut' });
  tl.to(core, { opacity: 0, scale: 0.35, duration: 0.9, ease: 'power2.in' });
  await timelineDone(tl);
}

async function pulseAt(x, y) {
  const st = buildStage(['', ''], '', { cosmic: true, bare: true });
  placeCore(st, x, y);
  st.stage.classList.add('is-on');
  const g = gsapLib();
  if (!g || reduced) {
    await wait(120);
    st.stage.remove();
    return;
  }
  const tl = g.timeline();
  const core = st.stage.querySelector('.launch-core');
  tl.fromTo(core, { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1.3, duration: 0.3, ease: 'expo.out' }, 0);
  tl.to(core, { opacity: 0, scale: 2.2, duration: 0.46, ease: 'power2.in' }, 0.3);
  tl.to(st.stage.querySelector('.launch-flash'), { keyframes: [{ opacity: 0.7, duration: 0.12 }, { opacity: 0, duration: 0.5 }] }, 0);
  shockwave(st);
  await wait(1300);
  st.stage.remove();
}

async function expandFromCore(st, x, y, opts) {
  const o = opts || {};
  const g = gsapLib();
  const { stage } = st;
  placeCore(st, x, y);
  stage.classList.add('is-on', 'is-return');
  if (!g || reduced) {
    stage.classList.add('is-static');
    setCorners(st, frameRect(st), CORNER_FRAME_SIZE, 1);
    await wait(400);
    if (o.onReveal) o.onReveal();
    return;
  }
  const q = (s) => stage.querySelector(s);
  const qa = (s) => stage.querySelectorAll(s);
  const p = { x, y };
  const frame = q('.launch-frame');
  const frameBox = frameRect(st);
  stage.classList.add('is-morphing', 'is-charging');
  setCorners(st, pointRect(p, CORNER_STAR_HALF), CORNER_STAR_SIZE, 0);
  g.set(frame, { opacity: 1 });
  g.set(q('.launch-name'), { opacity: 1 });
  const glyphs = glyphsOf(st);
  glyphs.forEach((el) => {
    const c0 = centerOf(el);
    g.set(el, { x: p.x - c0.x, y: p.y - c0.y, scale: 0.06, opacity: 0 });
  });

  const tl = g.timeline();
  tl.fromTo(q('.launch-core'), { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1.25, duration: 0.42, ease: 'expo.out' }, 0);
  tl.to(q('.launch-flash'), { keyframes: [{ opacity: 0.85, duration: 0.16 }, { opacity: 0, duration: 0.6 }] }, 0.26);
  tl.add(() => shockwave(st), 0.28);
  tl.to(q('.launch-veil'), { opacity: 1, duration: 0.42, ease: 'power2.out' }, 0.38);
  tl.to(q('.launch-core'), { opacity: 0, scale: 0.4, duration: 0.5, ease: 'power3.in' }, 0.72);

  const names = glyphs.length - 2;
  const mid = (names - 1) / 2;
  glyphs.forEach((el, i) => {
    const initial = i < 2;
    const spread = names > 1 && !initial ? Math.abs(i - 2 - mid) / mid : 0;
    const at = initial ? 0.62 : 0.7 + spread * 0.22;
    tl.to(el, { x: 0, y: 0, scale: 1, opacity: 1, duration: initial ? 0.9 : 0.8, ease: 'expo.out' }, at);
  });
  tl.add(() => { decode(st.letters, 20, 520, DECODE); }, 0.72);
  tweenCorners(tl, st, frameBox, CORNER_FRAME_SIZE, { opacity: 1, duration: 0.95, ease: 'expo.out' }, 0.66, 0.03);
  tl.fromTo(qa('.preloader-line-top, .preloader-line-bottom'), { width: 0, opacity: 0 }, { width: 180, opacity: 1, duration: 0.62, ease: 'power3.inOut' }, 0.86);
  tl.fromTo(q('.preloader-divider-line'), { height: 0, opacity: 0 }, { height: 56, opacity: 0.3, duration: 0.5, ease: 'power3.inOut' }, 0.92);
  tl.add(() => stage.classList.remove('is-charging'), 1.25);
  await timelineDone(tl);
  await wait(380);
  stage.classList.remove('is-morphing');
  if (o.onReveal) o.onReveal();
  const out = g.timeline();
  tweenCorners(out, st, edgeRect(), CORNER_EDGE_SIZE, { duration: 0.7, ease: 'expo.inOut' }, 0, 0.03);
  out.to(cornerEls(st), { opacity: 0, duration: 0.3, ease: 'power2.in' }, 0.55);
  out.to(qa('.preloader-line, .preloader-rule'), { width: 0, opacity: 0, duration: 0.36, ease: 'power3.in' }, 0.06);
  out.to(frame, { opacity: 0, y: -30, scale: 0.97, duration: 0.5, ease: 'power3.in' }, 0.1);
  out.to(q('.launch-veil'), { opacity: 0, duration: 0.55, ease: 'power2.out' }, 0.26);
  await timelineDone(out);
}

let introRunning = null;

function whenStarHost(ms) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      const h = starHost();
      if (h || performance.now() - t0 > ms) {
        resolve(h);
        return;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}

async function foldIntro(st, reveal) {
  const g = gsapLib();
  const { stage } = st;
  const q = (s) => stage.querySelector(s);
  const qa = (s) => stage.querySelectorAll(s);
  const out = g.timeline();
  tweenCorners(out, st, edgeRect(), CORNER_EDGE_SIZE, { duration: 0.7, ease: 'expo.inOut' }, 0, 0.03);
  out.to(cornerEls(st), { opacity: 0, duration: 0.3, ease: 'power2.in' }, 0.55);
  out.to(qa('.preloader-line, .preloader-rule'), { width: 0, opacity: 0, duration: 0.36, ease: 'power3.in' }, 0.06);
  out.to(qa('.preloader-particle'), { opacity: 0, scale: 0, duration: 0.42, ease: 'power2.in', stagger: { each: 0.012, from: 'edges' } }, 0.04);
  out.to(q('.launch-frame'), { opacity: 0, y: -30, scale: 0.97, duration: 0.42, ease: 'power3.in' }, 0.06);
  out.add(reveal, 0.4);
  out.to(q('.launch-veil'), { opacity: 0, duration: 0.6, ease: 'power2.out' }, 0.4);
  await timelineDone(out);
}

function diveIntoStarfield(st, c, host) {
  const g = gsapLib();
  const { stage } = st;
  const q = (s) => stage.querySelector(s);
  const qa = (s) => stage.querySelectorAll(s);
  const core = q('.launch-core');
  const tl = g.timeline({ delay: 0.22 });
  tl.to(qa('.core-ring'), { opacity: 0, duration: 0.42, ease: 'power2.in', stagger: 0.05 }, 0);
  tl.fromTo(q('.launch-rays'), { scale: 3.4, opacity: 0, rotation: 16 }, { scale: 0.06, opacity: 0.85, rotation: -4, duration: 0.95, ease: 'power3.in' }, 0);
  tl.to(q('.launch-rays'), { opacity: 0, duration: 0.18 }, 0.9);
  tl.to(core, { scale: 0.035, duration: 1.05, ease: 'power4.in' }, 0.04);
  tl.add(() => stage.classList.add('is-behind'), 0.6);
  tl.to(core, { opacity: 0, duration: 0.22, ease: 'power1.in' }, 0.92);
  tl.add(() => {
    if (host) {
      setBirthOrigin(c.x, c.y);
      try { host.warpBurst(); } catch (_) {}
      birthTo(1, 2.6, 'power2.out');
    } else {
      shockwave(st);
    }
  }, 1.0);
  return timelineDone(tl);
}

async function runSiteIntro(st, o) {
  const c = center();
  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    st.stage.classList.add('is-revealed');
    if (typeof o.onDone === 'function') {
      try { o.onDone(); } catch (_) {}
    }
  };
  let host = null;
  try {
    const hostReady = o.popup ? Promise.resolve() : whenStarHost(1500).then((h) => {
      if (h && typeof h.setBirth === 'function' && !(typeof h.isFrozen === 'function' && h.isFrozen())) {
        host = h;
        setBirthOrigin(c.x, c.y);
        birthTo(0, 0);
      }
    });
    const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    await Promise.race([fonts, wait(350)]);
    const pop = popFrame(st);
    let progress = 8;
    const stopProgress = runProgress(st.pct, () => progress);
    const ramp = [setTimeout(() => { progress = 44; }, 500), setTimeout(() => { progress = 81; }, 1250)];
    await Promise.all([pop.finished, wait(2200), hostReady]);
    progress = 100;
    await wait(360);
    ramp.forEach(clearTimeout);
    stopProgress();
    pop.stopDecode();
    if (o.popup) {
      await foldIntro(st, reveal);
    } else {
      let diving = Promise.resolve();
      await collapseToCore(st, () => {
        reveal();
        diving = diveIntoStarfield(st, c, host);
      }, c);
      await diving;
      await wait(300);
    }
  } finally {
    reveal();
    st.stage.remove();
    if (host && host.getBirth() < 1) settleBirth();
  }
}

function playSiteIntro(opts) {
  const o = opts || {};
  if (introRunning || !gsapLib() || reduced) return false;
  let st;
  try {
    st = buildStage(['S', 'R'], 'SURYANARAYAN RENJITH', { intro: true });
  } catch (_) {
    return false;
  }
  if (o.preloader) o.preloader.style.display = 'none';
  introRunning = runSiteIntro(st, o).catch(() => {}).then(() => { introRunning = null; });
  return true;
}

function assembleHud() {
  const g = gsapLib();
  const hud = document.querySelector('#zenith #zn-hud');
  if (!g || reduced || !hud) return;
  const cols = hud.querySelectorAll('.col');
  cols.forEach((col, i) => {
    g.fromTo(col.children,
      { opacity: 0, x: i === 0 ? -18 : 18, filter: 'blur(6px)' },
      { opacity: 1, x: 0, filter: 'blur(0px)', duration: 0.55, ease: 'power3.out', stagger: 0.06, delay: 0.15, clearProps: 'opacity,transform,filter' });
  });
}

function zenithCallbacks() {
  return {
    onExit: () => exit(),
    onState: (mode) => {
      if (mode === 'playing') {
        setDock('pause', 'Pause');
        if (!hudShown) {
          hudShown = true;
          assembleHud();
        }
      } else if (mode === 'paused') setDock('play', 'Resume');
      else setDock('exit', 'Exit');
    },
    onIntroDone: () => {
      const root = document.getElementById('zenith');
      if (root) setTimeout(() => root.classList.remove('zn-fresh'), 1400);
    }
  };
}

async function launchZenith(opts) {
  const switching = !!(opts && opts.switching);
  const fold = (opts && opts.fold) || null;
  const dockOpts = fold ? { fromRect: fold.fromRect, snapshotTaken: true } : undefined;
  const light = isLight();
  const st = buildStage(['Z', 'A'], 'ZENITH APPROACH', { cosmic: true });
  body.classList.remove('mode-live');
  body.classList.add('mode-active', 'mode-zenith', 'mode-stage');
  emit('zenith', true);
  installGuard();
  setTitle('zenith');
  siteMusicOut(1500);
  primeTrack();
  hudShown = false;
  const host = starHost();
  if (host) {
    try { host.setFlight({ speed: 0.35 }); } catch (_) {}
  }
  setBirthOrigin(window.innerWidth / 2, window.innerHeight / 2);
  const implode = birthTo(0, 1.6, 'power3.in');
  const pop = popFrame(st);
  if (switching) {
    ensureDock();
    setDock('exit', 'Exit');
  } else {
    morphToDock('exit', 'Exit', dockOpts);
  }
  let progress = 6;
  const stopProgress = runProgress(st.pct, () => progress);
  const minTime = wait(reduced ? 200 : 1700);
  let mod;
  try {
    const loading = import('../zenith/index.js');
    progress = 38;
    mod = await loading;
    progress = 88;
    await Promise.all([minTime, pop.finished, implode]);
    progress = 100;
  } catch (err) {
    stopProgress();
    pop.stopDecode();
    st.stage.remove();
    if (host) {
      try { host.setFlight(null); } catch (_) {}
    }
    releaseTrack();
    await abortLaunch('Zenith Approach could not load', 'The game module failed to download. Check your connection and try again.');
    return;
  }
  stopProgress();
  pop.stopDecode();
  await wait(140);

  let peakCoords = center();
  if (typeof mod.predictZenith === 'function') {
    const p = mod.predictZenith(window.innerWidth, window.innerHeight);
    if (p && p.visible) peakCoords = { x: p.x, y: p.y };
  }
  const collapseTarget = { x: peakCoords.x, y: peakCoords.y };
  await collapseToCore(st, async () => {
    try {
      game = mod.mountZenith({ light, bgm: primedTrack, ...zenithCallbacks() });
      primedTrack = null;
      installGuard();
      if (typeof mod.predictZenith !== 'function') {
        const pt = { x: 0, y: 0, visible: true };
        game.zenithScreen(pt);
        if (pt.visible) peakCoords = { x: pt.x, y: pt.y };
      }
      if (game.kind === '2d' && !told2d) {
        told2d = true;
        notify({ type: 'info', key: 'zenith:renderer', title: 'Running in 2D mode', message: 'WebGL 2 is unavailable here, so Zenith Approach is drawing with the 2D canvas fallback.', duration: 6000 });
      }
    } catch (err) {
      game = null;
    }
    if (game) {
      setBirthOrigin(collapseTarget.x, collapseTarget.y);
      shockwave(st);
      birthTo(1, 2.6, 'expo.out');
    }
  }, collapseTarget);
  if (!game) {
    st.stage.remove();
    if (host) {
      try { host.setFlight(null); } catch (_) {}
    }
    releaseTrack();
    await abortLaunch('Zenith Approach failed to start', 'The renderer could not initialise on this device.');
    return;
  }
  body.classList.remove('mode-stage');
  body.classList.add('mode-live');
  await fadeCoreTo(st, peakCoords.x, peakCoords.y);
  st.stage.remove();
}

async function abortLaunch(title, message) {
  notify({ type: 'error', key: 'mode:failed', title, message });
  await morphFromDock();
  if (removeGuard) removeGuard();
  body.classList.remove('mode-active', 'mode-zenith', 'mode-matrix', 'mode-stage', 'mode-live');
  settleBirth();
  siteMusicIn(1200);
  emit(active, false);
  active = null;
  if (returnTo === 'terminal' && typeof window.resumeTerminal === 'function') {
    returnTo = null;
    window.resumeTerminal({ lines: ['[' + (title.indexOf('Matrix') === 0 ? 'matrix' : 'zenith') + '] ' + message] });
  } else {
    returnTo = null;
    setTitle('default');
  }
}

async function exitZenith(next, onResume) {
  const pt = center();
  let summary = null;
  if (game) {
    try { game.zenithScreen(pt); } catch (_) {}
    try { summary = game.summary ? game.summary() : null; } catch (_) {}
  }
  if (!pt.visible) Object.assign(pt, center());
  const leaving = game ? game.exit() : Promise.resolve();
  game = null;
  setBirthOrigin(pt.x, pt.y);
  const implode = birthTo(0, 1.0, 'power2.in');
  if (next === 'matrix') {
    await Promise.all([leaving, implode]);
    body.classList.remove('mode-zenith', 'mode-stage', 'mode-live');
    return { summary, pt };
  }
  if (next === 'terminal') {
    await leaving;
    siteMusicIn(1800);
    pulseAt(pt.x, pt.y);
    birthTo(1, 2.2, 'expo.out');
    body.classList.add('mode-stage');
    body.classList.remove('mode-live', 'mode-zenith');
    await morphFromDock({ onApply: () => { if (onResume) onResume(pt, summary); } });
    return { summary, pt, resumed: !!onResume };
  }
  await wait(reduced ? 0 : 650);
  body.classList.add('mode-stage');
  body.classList.remove('mode-live');
  const st = buildStage(['S', 'R'], 'SURYANARAYAN RENJITH', { cosmic: true });
  siteMusicIn(2400);
  let dockOut = Promise.resolve();
  await expandFromCore(st, pt.x, pt.y, {
    onReveal: () => {
      birthTo(1, 2.4, 'expo.out');
      dockOut = morphFromDock();
    }
  });
  await leaving;
  await dockOut;
  st.stage.remove();
  body.classList.remove('mode-zenith', 'mode-stage');
  return { summary, pt };
}

function collectText(root) {
  const out = [];
  if (!root) return out;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p || p.closest('script, style, noscript, svg, .static-mirror[hidden]')) return NodeFilter.FILTER_REJECT;
      const r = p.getBoundingClientRect();
      if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let total = 0;
  while (walker.nextNode() && total < MAX_DECODE_CHARS) {
    out.push(walker.currentNode);
    total += walker.currentNode.nodeValue.length;
  }
  return out;
}

function wrapText(nodes) {
  const spans = [];
  wrapped = [];
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    const holder = document.createElement('span');
    holder.className = 'mx-wrap';
    for (const ch of node.nodeValue) {
      if (/\s/.test(ch)) {
        holder.appendChild(document.createTextNode(ch));
      } else {
        const s = document.createElement('span');
        s.className = 'mx-ch';
        s.textContent = ch;
        s.dataset.ch = ch;
        holder.appendChild(s);
        spans.push(s);
      }
    }
    frag.appendChild(holder);
    wrapped.push({ holder, original: node });
    node.parentNode.replaceChild(frag, node);
  }
  return spans;
}

function unwrapText() {
  for (const { holder, original } of wrapped) {
    if (holder.isConnected) holder.parentNode.replaceChild(original, holder);
  }
  wrapped = [];
}

async function glitchBurst(ms) {
  const g = document.createElement('div');
  g.className = 'mx-glitch';
  for (let i = 0; i < 7; i++) {
    const band = document.createElement('i');
    band.style.top = Math.random() * 100 + '%';
    band.style.height = 2 + Math.random() * 9 + 'vh';
    band.style.animationDelay = Math.random() * 120 + 'ms';
    g.appendChild(band);
  }
  document.body.appendChild(g);
  body.classList.add('mx-shake');
  await wait(ms);
  body.classList.remove('mx-shake');
  g.remove();
}

async function launchMatrix(opts) {
  const switching = !!(opts && opts.switching);
  const fold = (opts && opts.fold) || null;
  const dockOpts = fold ? { fromRect: fold.fromRect, snapshotTaken: true } : undefined;
  const light = isLight();
  body.classList.remove('mode-live');
  body.classList.add('mode-active', 'mode-matrix');
  emit('matrix', true);
  installGuard();
  setTitle('matrix');
  const host = starHost();
  if (host) {
    try { host.warpBurst(); host.setFlight({ speed: 9 }); } catch (_) {}
  }
  ensureModeFonts();
  const modP = import('./matrix.js');
  const scoreP = import('./matrix-music.js').catch(() => null);
  let dockP;
  if (switching) {
    ensureDock();
    setDock('matrix', 'Matrix');
    dockP = Promise.resolve();
  } else {
    dockP = morphToDock('matrix', 'Matrix', dockOpts);
  }
  if (!reduced) await glitchBurst(switching ? 360 : 460);

  const content = document.getElementById('content');
  const textHidden = switching || body.classList.contains('experimental-zen-mode');
  const spans = reduced || textHidden ? [] : wrapText(collectText(content));
  const A = animeLib();
  if (spans.length && A) {
    spans.forEach((s) => s.classList.add('is-hot'));
    await A({
      targets: spans,
      opacity: [1, 1],
      duration: 40,
      delay: A.stagger(Math.max(1, Math.round(520 / spans.length)), { from: 'center' }),
      begin() { decode(spans, Math.max(1, 520 / spans.length), 380, KANA); }
    }).finished;
    await wait(260);
  }

  let mod;
  try {
    mod = await modP;
  } catch (err) {
    unwrapText();
    if (host) {
      try { host.setFlight(null); } catch (_) {}
    }
    await dockP;
    releaseMatrixAudio();
    await abortLaunch('Matrix could not load', 'The rain module failed to download. Check your connection and try again.');
    return;
  }

  const scoreMod = await scoreP;
  score = scoreMod ? scoreMod.createMatrixScore({ context: takeMatrixAudio() }) : null;
  if (!scoreMod) releaseMatrixAudio();
  if (score && matrixSoundWanted()) {
    siteMusicOut(900);
    score.start(2600);
  }

  rainRoot = document.createElement('div');
  rainRoot.className = 'mx-root' + (light ? ' mx-light' : '');
  rainRoot.innerHTML = '<canvas class="mx-canvas" aria-label="Digital rain"></canvas>' + mod.MATRIX_PANEL;
  document.body.appendChild(rainRoot);
  rain = mod.createMatrixRain({
    canvas: rainRoot.querySelector('.mx-canvas'),
    root: rainRoot,
    light,
    audio: matrixAudioBridge(),
    onExit: () => exit(),
    onSwitch: (to) => launch(to)
  });
  installGuard();

  const layer = document.createElement('div');
  layer.className = 'mx-fall';
  document.body.appendChild(layer);
  const seeds = [];
  const clones = [];
  spans.slice(0, MAX_FALLING).forEach((s) => {
    const r = s.getBoundingClientRect();
    if (r.width === 0) return;
    const c = document.createElement('span');
    c.className = 'mx-fall-ch';
    c.textContent = pick(KANA);
    c.style.left = r.left + 'px';
    c.style.top = r.top + 'px';
    c.style.fontSize = getComputedStyle(s).fontSize;
    layer.appendChild(c);
    clones.push(c);
    seeds.push({ x: r.left, y: r.top });
  });
  rain.seed(seeds);
  body.classList.add('mode-stage');
  requestAnimationFrame(() => rainRoot.classList.add('is-on'));
  const g = gsapLib();
  if (g && clones.length) {
    await new Promise((resolve) => {
      g.to(clones, {
        y: () => window.innerHeight * (0.6 + Math.random() * 0.6),
        rotation: () => (Math.random() - 0.5) * 70,
        opacity: 0,
        duration: () => 0.9 + Math.random() * 0.8,
        ease: 'power2.in',
        stagger: { each: 0.0025, from: 'random' },
        onComplete: resolve
      });
    });
  } else {
    await wait(600);
  }
  layer.remove();
  if (host) {
    try { host.setFlight(null); } catch (_) {}
  }
  settleBirth();
  await dockP;
  body.classList.add('mode-live');
}

async function exitMatrix(next, onResume) {
  const host = starHost();
  const draining = rain ? rain.drain() : Promise.resolve();
  const dockOut = next === 'site' ? morphFromDock() : Promise.resolve();
  if (score) {
    score.stop(next === 'zenith' ? 450 : 1100);
    score = null;
  }
  if (host && next !== 'zenith') {
    try { host.warpBurst(); } catch (_) {}
  }
  await draining;
  if (next !== 'zenith') siteMusicIn(1800);
  if (rain) rain.dispose();
  rain = null;
  if (rainRoot) {
    rainRoot.classList.remove('is-on');
    const r = rainRoot;
    rainRoot = null;
    setTimeout(() => r.remove(), next === 'zenith' ? 80 : 520);
  }
  if (next === 'zenith') {
    unwrapText();
    body.classList.remove('mode-matrix', 'mode-stage', 'mode-live');
    return { pt: center() };
  }
  if (next === 'terminal') {
    unwrapText();
    body.classList.add('mode-stage');
    body.classList.remove('mode-live');
    const pt = center();
    await morphFromDock({ onApply: () => { if (onResume) onResume(pt); } });
    body.classList.remove('mode-matrix');
    return { pt, resumed: !!onResume };
  }
  body.classList.remove('mode-stage', 'mode-live');
  const spans = Array.from(document.querySelectorAll('#content .mx-ch'));
  const A = animeLib();
  if (spans.length && A && !reduced) {
    spans.forEach((s) => { s.textContent = pick(KANA); });
    await wait(120);
    await A({
      targets: spans,
      opacity: [0.2, 1],
      duration: 260,
      easing: 'easeOutQuad',
      delay: A.stagger(Math.max(1, Math.round(700 / spans.length))),
      begin() { decode(spans, Math.max(1, 700 / spans.length), 320, KANA); }
    }).finished;
    await wait(420);
  }
  unwrapText();
  await dockOut;
  body.classList.remove('mode-matrix');
  return { pt: center() };
}

function summaryLines(was, result) {
  if (was === 'zenith') {
    const s = result && result.summary;
    if (!s || !s.runs) {
      return ['[zenith] session closed · no runs flown', 'type `zenith` to launch again, or `matrix` to dive into the rain'];
    }
    return [
      '[zenith] session closed · ' + s.runs + ' run' + (s.runs === 1 ? '' : 's') + ' · last score ' + fmt(s.score) + ' · best ' + fmt(s.best) + ' · level ' + s.level,
      'type `zenith` to fly again, or `matrix` to dive into the rain'
    ];
  }
  return ['[matrix] you unplugged · welcome back to the shell', 'type `matrix` to go back in, or `zenith` to fly'];
}

async function switchTo(name) {
  busy = true;
  if (name === 'zenith') primeTrack();
  const from = active;
  try {
    if (from === 'zenith' && name === 'matrix') {
      await exitZenith('matrix');
      emit('zenith', false);
      active = 'matrix';
      await launchMatrix({ switching: true });
    } else if (from === 'matrix' && name === 'zenith') {
      await exitMatrix('zenith');
      emit('matrix', false);
      active = 'zenith';
      await launchZenith({ switching: true });
    }
  } finally {
    busy = false;
  }
  return true;
}

function foldTerminal() {
  if (!body.classList.contains('cli-overlay-open')) return null;
  if (typeof window.suspendTerminal !== 'function') return null;
  const header = document.querySelector('header');
  snapshotNav(false);
  const fromRect = header ? header.getBoundingClientRect() : null;
  const items = navItems(header);
  const g = gsapLib();
  if (g && items.length) g.set(items, { opacity: 0 });
  else items.forEach((li) => { li.style.opacity = '0'; });
  try { window.suspendTerminal(); } catch (_) {}
  if (body.classList.contains('cli-overlay-open')) {
    savedItemStyles.forEach(restoreNavStyle);
    savedItemStyles = null;
    return null;
  }
  return { fromRect };
}

export async function launch(name) {
  if (name !== 'zenith' && name !== 'matrix') return false;
  if (busy) return false;
  if (name === 'zenith' && active !== 'zenith') primeTrack();
  if (name === 'matrix' && active !== 'matrix') primeMatrixAudio();
  if (introRunning) {
    await introRunning;
    if (busy) {
      if (name === 'matrix') releaseMatrixAudio();
      return false;
    }
  }
  if (active) {
    if (active === name) return false;
    return switchTo(name);
  }
  busy = true;
  active = name;
  returnTo = null;
  closeOverlays();
  try {
    const fold = foldTerminal();
    if (fold) returnTo = 'terminal';
    if (body.classList.contains('cli-overlay-open') && typeof window.closeTerminalOverlay === 'function') {
      window.closeTerminalOverlay();
      await wait(360);
    }
    if (name === 'zenith') await launchZenith({ fold });
    else await launchMatrix({ fold });
  } finally {
    busy = false;
  }
  return true;
}

function resumeTerminalWith(lines) {
  return (pt) => {
    if (typeof window.resumeTerminal === 'function') window.resumeTerminal({ origin: pt, lines });
  };
}

export async function exit() {
  if (busy || !active) return false;
  busy = true;
  const was = active;
  const back = returnTo;
  returnTo = null;
  let result = null;
  try {
    if (back === 'terminal') {
      result = was === 'zenith'
        ? await exitZenith('terminal', (pt, summary) => resumeTerminalWith(summaryLines('zenith', { summary }))(pt))
        : await exitMatrix('terminal', resumeTerminalWith(summaryLines('matrix')));
    } else {
      result = was === 'zenith' ? await exitZenith('site') : await exitMatrix('site');
    }
  } finally {
    if (removeGuard) removeGuard();
    body.classList.remove('mode-active', 'mode-docked', 'mode-live', 'mode-stage', 'mode-zenith', 'mode-matrix');
    active = null;
    busy = false;
    settleBirth();
    emit(was, false);
    if (back === 'terminal') {
      if (!(result && result.resumed) && typeof window.resumeTerminal === 'function') {
        window.resumeTerminal({ origin: result && result.pt, lines: summaryLines(was, result) });
      }
    } else {
      setTitle('default');
    }
  }
  return true;
}

document.addEventListener('click', (e) => {
  const trigger = e.target && e.target.closest ? e.target.closest('[data-launch]') : null;
  if (!trigger) return;
  e.preventDefault();
  const name = trigger.getAttribute('data-launch');
  if (name === 'zenith' && !active && !busy) primeTrack();
  if (name === 'matrix' && !active && !busy) primeMatrixAudio();
  setTimeout(() => {
    launch(name).then((ok) => {
      if (!ok && active !== 'zenith') releaseTrack();
      if (!ok && active !== 'matrix') releaseMatrixAudio();
    });
  }, 60);
});

const SECRETS = [
  { mode: 'matrix', codes: ['KeyM', 'KeyA', 'KeyT', 'KeyR', 'KeyI', 'KeyX'] },
  { mode: 'zenith', codes: ['KeyZ', 'KeyE', 'KeyN', 'KeyI', 'KeyT', 'KeyH'] }
];
const SECRET_MAX = Math.max(...SECRETS.map((s) => s.codes.length));
let secretBuffer = [];
window.addEventListener('keydown', (e) => {
  if (active || busy || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
    secretBuffer = [];
    return;
  }
  secretBuffer.push(e.code);
  if (secretBuffer.length > SECRET_MAX) secretBuffer.shift();
  for (const secret of SECRETS) {
    const tail = secretBuffer.slice(-secret.codes.length);
    if (tail.length === secret.codes.length && secret.codes.every((c, i) => tail[i] === c)) {
      secretBuffer = [];
      launch(secret.mode);
      return;
    }
  }
});

window.addEventListener('themeChanged', (e) => {
  const light = !!(e.detail && e.detail.light);
  if (game) game.setLight(light);
  if (rain) rain.setLight(light);
  if (rainRoot) rainRoot.classList.toggle('mx-light', light);
});

function readLaunchParam() {
  try {
    const url = new URL(window.location.href);
    const want = url.searchParams.get('launch');
    if (want !== 'zenith' && want !== 'matrix') return null;
    url.searchParams.delete('launch');
    window.history.replaceState(window.history.state, '', url.pathname + (url.search ? url.search : '') + url.hash);
    return want;
  } catch (_) {
    return null;
  }
}

const pending = readLaunchParam();
if (pending) {
  let queued = false;
  const go = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => launch(pending), 350);
  };
  if (body.classList.contains('loaded')) go();
  else {
    const mo = new MutationObserver(() => {
      if (body.classList.contains('loaded')) {
        mo.disconnect();
        go();
      }
    });
    mo.observe(body, { attributes: true, attributeFilter: ['class'] });
    setTimeout(() => { mo.disconnect(); go(); }, 9000);
  }
}

const intro = { play: playSiteIntro, running: () => !!introRunning };
try {
  Object.defineProperty(window, 'SuryaIntro', { value: Object.freeze(intro), configurable: false });
} catch (_) {
  window.SuryaIntro = intro;
}

const api = { launch, exit, active: () => active, busy: () => busy };
try {
  Object.defineProperty(window, 'SuryaModes', { value: Object.freeze(api), configurable: false });
} catch (_) {
  window.SuryaModes = api;
}
