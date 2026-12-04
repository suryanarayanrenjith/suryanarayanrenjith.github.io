import './terminal.css';

const body = document.body;
const $ = (id) => document.getElementById(id);
const reducedMotion = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
})();

let overlayEl = null;
let windowEl = null;
let xtermEl = null;
let session = null;
let sessionLoad = null;
let generation = 0;
let suspendState = null;
let musicSnapshot = null;
let timers = [];
let clockTimer = 0;

function bind() {
  overlayEl = $('cli-terminal-overlay');
  windowEl = $('cliTerminalWindow');
  xtermEl = $('cliXterm');
  return !!(overlayEl && windowEl && xtermEl);
}

function later(fn, ms) {
  const id = setTimeout(fn, ms);
  timers.push(id);
  return id;
}
function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

function loadSession() {
  if (!sessionLoad) sessionLoad = import('./session.js').catch((err) => { sessionLoad = null; throw err; });
  return sessionLoad;
}

const STATE_LABEL = { idle: 'offline', booting: 'booting', online: 'online', halted: 'halted', unsupported: 'unsupported' };

function setState(state) {
  const label = $('cliStatusState');
  if (label) label.textContent = STATE_LABEL[state] || state;
  if (overlayEl) overlayEl.dataset.vm = state;
}

function setTitle(title) {
  const t = title || 'surya@portfolio: ~';
  const tab = $('cliHeaderTabTitle');
  if (tab) tab.textContent = t;
  const path = $('cliStatusPath');
  if (path) {
    const m = /:\s*(.+)$/.exec(t);
    path.textContent = m ? m[1] : t;
  }
}

function startClock() {
  const el = $('cliStatusClock');
  if (!el || clockTimer) return;
  const tick = () => {
    const d = new Date();
    el.textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  };
  tick();
  clockTimer = setInterval(tick, 1000);
}
function stopClock() {
  clearInterval(clockTimer);
  clockTimer = 0;
}

function focusTerminal() {
  if (session && !suspendState && overlayEl.classList.contains('is-active') && !isMinimized()) session.focus();
}

async function powerOn() {
  const token = ++generation;
  setTitle('');
  setState('booting');
  let mod;
  try {
    mod = await loadSession();
  } catch (_) {
    if (token !== generation) return;
    setState('halted');
    xtermEl.textContent = '';
    const msg = document.createElement('p');
    msg.className = 'cli-xterm-error';
    msg.textContent = 'The terminal module could not be loaded. Check the connection and open the terminal again.';
    xtermEl.appendChild(msg);
    return;
  }
  if (token !== generation || !overlayEl.classList.contains('is-active')) return;
  session = mod.createSession({
    host: xtermEl,
    onState: setState,
    onTitle: setTitle,
    onExit: () => closeTerminalOverlay(),
    onBell: ringBell,
    minimize: () => minimizeTerminal()
  });
  session.start();
}

let bellTimer = 0;
const bells = [];
function ringBell() {
  const box = overlayEl && overlayEl.querySelector('.terminal');
  if (!box || document.hidden) return;
  const now = performance.now();
  while (bells.length && now - bells[0] > 10000) bells.shift();
  if (bells.length >= 3 || (bells.length && now - bells[bells.length - 1] < 1000)) return;
  bells.push(now);
  box.classList.remove('cli-bell');
  void box.offsetWidth;
  box.classList.add('cli-bell');
  clearTimeout(bellTimer);
  bellTimer = setTimeout(() => box.classList.remove('cli-bell'), 240);
}

function powerOff() {
  generation++;
  if (session) {
    session.dispose();
    session = null;
  }
  setState('idle');
  setTitle('');
}

function runGlitchSpawn() {
  overlayEl.classList.remove('is-booted', 'is-spawning');
  void overlayEl.offsetWidth;
  overlayEl.classList.add('is-booted', 'is-spawning');
  const anime = window.anime;
  const content = $('cliTerminal');
  if (typeof anime === 'function' && content && !reducedMotion) {
    anime({
      targets: content,
      duration: 720,
      easing: 'easeOutExpo',
      keyframes: [
        { filter: 'contrast(1.8) brightness(1.4)', duration: 90 },
        { filter: 'contrast(2.2) brightness(1.6) saturate(0)', duration: 80 },
        { filter: 'contrast(1.4) brightness(1.15)', duration: 200 },
        { filter: 'none', duration: 350 }
      ],
      complete: () => { content.style.filter = ''; }
    });
    anime({
      targets: xtermEl,
      duration: 380,
      easing: 'steps(1)',
      keyframes: [
        { opacity: 1, duration: 40 },
        { opacity: 0.4, duration: 30 },
        { opacity: 1, duration: 35 },
        { opacity: 0.7, duration: 30 },
        { opacity: 1, duration: 245 }
      ],
      complete: () => { xtermEl.style.opacity = ''; }
    });
  }
  later(() => {
    overlayEl.classList.remove('is-spawning');
    if (session) session.fit();
    focusTerminal();
  }, 720);
}

function isMinimized() {
  return !!(windowEl && windowEl.classList.contains('is-minimized'));
}

function dockPill(show) {
  const pill = $('cliDockPill');
  if (!pill) return;
  pill.classList.toggle('is-visible', show);
  pill.setAttribute('aria-hidden', show ? 'false' : 'true');
}

function toggleMaximizeTerminal() {
  if (!windowEl || isMinimized()) return;
  if (windowEl.classList.contains('is-maximized')) {
    windowEl.classList.remove('is-maximized');
    windowEl.classList.add('is-restoring');
    later(() => windowEl.classList.remove('is-restoring'), 300);
  } else {
    windowEl.classList.add('is-maximized');
  }
  later(() => { if (session) session.fit(); }, 340);
  focusTerminal();
}

function minimizeTerminal() {
  if (!overlayEl || !windowEl || isMinimized() || !overlayEl.classList.contains('is-active')) return;
  clearTimers();
  if (windowEl.classList.contains('is-maximized')) {
    windowEl.classList.remove('is-maximized');
    windowEl.dataset.cliWasMaximized = '1';
  } else {
    delete windowEl.dataset.cliWasMaximized;
  }
  const active = document.activeElement;
  if (active && overlayEl.contains(active) && typeof active.blur === 'function') active.blur();
  windowEl.classList.remove('is-genie-in');
  windowEl.classList.add('is-genie-out');
  later(() => {
    windowEl.classList.remove('is-genie-out');
    windowEl.classList.add('is-minimized');
    overlayEl.classList.add('is-docked');
    body.classList.remove('cli-overlay-open');
    body.classList.add('cli-overlay-docked');
    restoreMusicButtonState();
    pageTitle('default');
    dockPill(true);
  }, 540);
}

function restoreTerminal() {
  if (!overlayEl || !windowEl || !isMinimized()) return;
  dockPill(false);
  const wasMax = windowEl.dataset.cliWasMaximized === '1';
  delete windowEl.dataset.cliWasMaximized;
  overlayEl.classList.remove('is-docked');
  body.classList.remove('cli-overlay-docked');
  body.classList.add('cli-overlay-open');
  ensureMusicButtonVisible();
  pageTitle('terminal');
  windowEl.classList.remove('is-minimized', 'is-genie-out');
  void windowEl.offsetWidth;
  windowEl.classList.add('is-genie-in');
  later(() => {
    windowEl.classList.remove('is-genie-in');
    if (wasMax) windowEl.classList.add('is-maximized');
    if (session) session.fit();
    focusTerminal();
  }, 520);
}

function ensureMusicButtonVisible() {
  const u = $('unmuteButton');
  const m = $('muteButton');
  const box = $('buttonhide');
  if (!u || !m || !box) return;
  musicSnapshot = {
    uHidden: u.classList.contains('hidden'),
    mHidden: m.classList.contains('hidden'),
    maxWidth: box.style.maxWidth,
    opacity: box.style.opacity,
    pointerEvents: box.style.pointerEvents
  };
  if (window.__audioPlaybackAvailable === false) return;
  box.style.maxWidth = '60px';
  box.style.opacity = '1';
  box.style.pointerEvents = '';
  if (u.classList.contains('hidden') && m.classList.contains('hidden')) u.classList.remove('hidden');
}

function restoreMusicButtonState() {
  if (!musicSnapshot) return;
  const u = $('unmuteButton');
  const m = $('muteButton');
  const box = $('buttonhide');
  if (u) u.classList.toggle('hidden', musicSnapshot.uHidden);
  if (m) m.classList.toggle('hidden', musicSnapshot.mHidden);
  if (box) {
    box.style.maxWidth = musicSnapshot.maxWidth || '';
    box.style.opacity = musicSnapshot.opacity || '';
    box.style.pointerEvents = musicSnapshot.pointerEvents || '';
  }
  musicSnapshot = null;
}

function pageTitle(mode) {
  if (typeof window.setPageTitleMode === 'function') window.setPageTitleMode(mode);
}

function openTerminalOverlay() {
  if (!overlayEl && !bind()) return;
  if (suspendState) return;
  if (isMinimized()) { restoreTerminal(); return; }
  if (overlayEl.classList.contains('is-active')) { focusTerminal(); return; }
  clearTimers();
  body.classList.add('cli-overlay-open');
  overlayEl.classList.add('is-active');
  overlayEl.classList.remove('is-closing', 'is-docked');
  overlayEl.setAttribute('aria-hidden', 'false');
  ensureMusicButtonVisible();
  pageTitle('terminal');
  startClock();
  runGlitchSpawn();
  powerOn();
}

function closeTerminalOverlay() {
  if (!overlayEl || !overlayEl.classList.contains('is-active')) return;
  clearTimers();
  overlayEl.classList.add('is-closing');
  overlayEl.classList.remove('is-spawning');
  dockPill(false);
  body.classList.add('cli-overlay-closing');
  later(() => {
    overlayEl.classList.remove('is-active', 'is-closing', 'is-booted', 'is-docked');
    overlayEl.setAttribute('aria-hidden', 'true');
    body.classList.remove('cli-overlay-open', 'cli-overlay-closing', 'cli-overlay-docked');
    windowEl.classList.remove('is-maximized', 'is-minimized', 'is-genie-out', 'is-genie-in', 'is-restoring');
    delete windowEl.dataset.cliWasMaximized;
    restoreMusicButtonState();
    stopClock();
    powerOff();
    pageTitle('default');
  }, 320);
}

function suspendTerminal() {
  if (!overlayEl || !overlayEl.classList.contains('is-active')) return Promise.resolve(false);
  if (suspendState) return Promise.resolve(true);
  clearTimers();
  suspendState = { minimized: isMinimized() };
  const active = document.activeElement;
  if (active && overlayEl.contains(active) && typeof active.blur === 'function') active.blur();
  body.classList.remove('cli-overlay-open');
  restoreMusicButtonState();
  dockPill(false);
  const g = window.gsap;
  const finish = () => {
    overlayEl.classList.add('is-suspended');
    overlayEl.setAttribute('aria-hidden', 'true');
    overlayEl.inert = true;
    if (g) g.set(overlayEl, { clearProps: 'opacity,transform,filter,transformOrigin' });
  };
  if (suspendState.minimized || !g || reducedMotion) {
    finish();
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    g.to(overlayEl, {
      scale: 0.58,
      opacity: 0,
      filter: 'blur(14px)',
      transformOrigin: '50% 50%',
      duration: 0.5,
      ease: 'power3.in',
      onComplete: () => { finish(); resolve(true); }
    });
  });
}

function resumeTerminal(opts) {
  if (!overlayEl || !suspendState) return false;
  const o = opts || {};
  const st = suspendState;
  suspendState = null;
  overlayEl.inert = false;
  overlayEl.classList.remove('is-suspended');
  overlayEl.setAttribute('aria-hidden', 'false');
  body.classList.add('cli-overlay-open');
  ensureMusicButtonVisible();
  pageTitle('terminal');
  if (session && Array.isArray(o.lines) && o.lines.length) session.deliver(o.lines);
  if (st.minimized) {
    dockPill(true);
    return true;
  }
  const g = window.gsap;
  if (g && !reducedMotion) {
    const origin = o.origin && isFinite(o.origin.x) && isFinite(o.origin.y) ? o.origin.x + 'px ' + o.origin.y + 'px' : '50% 50%';
    g.fromTo(overlayEl,
      { scale: 0.35, opacity: 0, filter: 'blur(16px)', transformOrigin: origin },
      {
        scale: 1,
        opacity: 1,
        filter: 'blur(0px)',
        duration: 0.8,
        ease: 'expo.out',
        onComplete: () => {
          g.set(overlayEl, { clearProps: 'opacity,transform,filter,transformOrigin' });
          requestAnimationFrame(focusTerminal);
        }
      });
  }
  runGlitchSpawn();
  return true;
}

function onKeyDown(e) {
  if (!overlayEl || !overlayEl.classList.contains('is-active') || suspendState) return;
  if (body.classList.contains('mode-active')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && e.code === 'KeyK') {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (isMinimized()) restoreTerminal();
    else minimizeTerminal();
    return;
  }
  if (e.key !== 'Escape' || isMinimized() || overlayEl.classList.contains('is-closing')) return;
  const vm = overlayEl.dataset.vm;
  const inside = xtermEl.contains(document.activeElement);
  if (vm === 'unsupported' || vm === 'halted' || !inside) {
    e.preventDefault();
    closeTerminalOverlay();
  }
}

function init() {
  if (!bind()) return;
  $('cliWinMin')?.addEventListener('click', minimizeTerminal);
  $('cliWinMax')?.addEventListener('click', toggleMaximizeTerminal);
  $('cliWinClose')?.addEventListener('click', closeTerminalOverlay);
  windowEl.querySelector('.header')?.addEventListener('dblclick', (e) => {
    if (!e.target.closest('.window-btn')) toggleMaximizeTerminal();
  });
  $('cliDockPill')?.addEventListener('click', restoreTerminal);
  xtermEl.addEventListener('pointerdown', () => later(focusTerminal, 0));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session) session.fit(); });
  window.addEventListener('audioPlaybackUnavailable', () => {
    const box = $('buttonhide');
    if (box && body.classList.contains('cli-overlay-open')) {
      box.style.maxWidth = '0';
      box.style.opacity = '0';
      box.style.pointerEvents = 'none';
    }
    if (musicSnapshot) {
      Object.assign(musicSnapshot, { maxWidth: '0', opacity: '0', pointerEvents: 'none', uHidden: true, mHidden: true });
    }
  });
  const warm = () => { loadSession().catch(() => {}); };
  ['openTerminal'].forEach((id) => {
    const el = $(id);
    if (el) {
      el.addEventListener('pointerenter', warm, { once: true });
      el.addEventListener('focus', warm, { once: true });
    }
  });
  setState('idle');
}

window.addEventListener('keydown', onKeyDown, true);

window.openTerminalOverlay = openTerminalOverlay;
window.closeTerminalOverlay = closeTerminalOverlay;
window.suspendTerminal = suspendTerminal;
window.resumeTerminal = resumeTerminal;
window.minimizeTerminal = minimizeTerminal;
window.restoreTerminal = restoreTerminal;
window.toggleMaximizeTerminal = toggleMaximizeTerminal;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
