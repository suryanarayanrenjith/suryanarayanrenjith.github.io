import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { buildImage } from './image.js';
import { createBridge, printable } from './bridge.js';
import { G } from './render.js';
import PINS from '../vendor/unkernel/pins.json';

const BASE = '/vendor/unkernel/';
const SDK = BASE + 'web.mjs';
const KERNEL = 'unkernel-up.wasm.gz';
const DISTRO = 'alpine.erofs';
const ACTION_WINDOW_MS = 4000;
const ACTION_BUDGET = 3;
const FONT_CSS = '/vendor/fonts/jetbrains-mono.css';
const FONT = '"JetBrains Mono", "Cascadia Mono", Consolas, "Courier New", monospace';
const HIGH_WATER = 256 * 1024;

const DARK = {
  background: 'rgba(0, 0, 0, 0)',
  foreground: '#e9e9ec',
  cursor: '#f5f5f7',
  cursorAccent: '#0a0a0a',
  selectionBackground: 'rgba(255, 255, 255, 0.26)',
  selectionInactiveBackground: 'rgba(255, 255, 255, 0.14)',
  scrollbarSliderBackground: 'rgba(255, 255, 255, 0.14)',
  scrollbarSliderHoverBackground: 'rgba(255, 255, 255, 0.26)',
  scrollbarSliderActiveBackground: 'rgba(255, 255, 255, 0.34)',
  black: '#1c1c1f', red: '#ff6b6b', green: '#7ee2a8', yellow: '#f5d76e',
  blue: '#7aa8ff', magenta: '#d79bff', cyan: '#6fd6e8', white: '#d4d4d8',
  brightBlack: '#6e6e76', brightRed: '#ff8f8f', brightGreen: '#a2f0c2', brightYellow: '#ffe69a',
  brightBlue: '#a3c3ff', brightMagenta: '#e6bcff', brightCyan: '#9be7f2', brightWhite: '#ffffff'
};

const LIGHT = {
  background: 'rgba(255, 255, 255, 0)',
  foreground: '#1d1d1f',
  cursor: '#111113',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(0, 0, 0, 0.16)',
  selectionInactiveBackground: 'rgba(0, 0, 0, 0.08)',
  scrollbarSliderBackground: 'rgba(0, 0, 0, 0.14)',
  scrollbarSliderHoverBackground: 'rgba(0, 0, 0, 0.24)',
  scrollbarSliderActiveBackground: 'rgba(0, 0, 0, 0.32)',
  black: '#1d1d1f', red: '#c62828', green: '#1b7a3d', yellow: '#8a6100',
  blue: '#1f5fbf', magenta: '#8e3fb5', cyan: '#0e7490', white: '#55555c',
  brightBlack: '#77777f', brightRed: '#d84343', brightGreen: '#239152', brightYellow: '#a87700',
  brightBlue: '#2f6fd6', brightMagenta: '#a24fca', brightCyan: '#138aa8', brightWhite: '#000000'
};

let sdkLoad = null;
function loadSdk() {
  if (!sdkLoad) {
    const url = SDK;
    sdkLoad = import(url).catch((err) => { sdkLoad = null; throw err; });
  }
  return sdkLoad;
}

let fontLoad = null;
function loadFont() {
  if (fontLoad) return fontLoad;
  fontLoad = new Promise((resolve) => {
    let link = document.querySelector('link[data-terminal-font]');
    const settle = () => {
      if (!document.fonts || typeof document.fonts.load !== 'function') return resolve();
      Promise.all([
        document.fonts.load('14px "JetBrains Mono"'),
        document.fonts.load('700 14px "JetBrains Mono"')
      ]).then(() => resolve(), () => resolve());
    };
    if (link) return settle();
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    link.setAttribute('data-terminal-font', '');
    link.onload = settle;
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
  return Promise.race([fontLoad, new Promise((r) => setTimeout(r, 1800))]);
}

const mib = (n) => (n / 1048576).toFixed(1);
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const meter = (frac, width) => {
  const n = Math.max(0, Math.min(width, Math.round(frac * width)));
  return G.full.repeat(n) + G.light.repeat(width - n);
};

const SUBTLE = window.crypto && window.crypto.subtle ? window.crypto.subtle : null;
const DIGEST = SUBTLE ? SUBTLE.digest.bind(SUBTLE) : null;
const FETCH = window.fetch.bind(window);
const MAKE_URL = URL.createObjectURL.bind(URL);
const DROP_URL = URL.revokeObjectURL.bind(URL);

function pinOf(name) {
  const pin = PINS && PINS.assets && Object.prototype.hasOwnProperty.call(PINS.assets, name) ? PINS.assets[name] : null;
  if (!pin || !/^[0-9a-f]{64}$/.test(pin.sha256) || !(pin.size > 0)) throw new Error(name + ' has no integrity pin in this build');
  return pin;
}

async function fetchPinned(name, label, signal, onBytes) {
  const pin = pinOf(name);
  if (!DIGEST) throw new Error('this page is not a secure context, so the ' + label + ' cannot be verified');
  const res = await FETCH(BASE + name, { credentials: 'same-origin', redirect: 'error', signal });
  if (!res.ok || !res.body) throw new Error('the ' + label + ' download failed (HTTP ' + res.status + ')');
  const cap = Math.max(pin.size, pin.raw ? pin.raw.size : 0);
  const parts = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    got += value.length;
    if (got > cap) { reader.cancel().catch(() => {}); throw new Error('the ' + label + ' is larger than its pinned size'); }
    parts.push(value);
    onBytes(got);
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const want = gz || !pin.raw ? pin : pin.raw;
  if (got !== want.size) throw new Error('the ' + label + ' does not match its pinned size');
  const digest = hex(await DIGEST('SHA-256', bytes));
  if (digest !== want.sha256) throw new Error('the ' + label + ' failed its SHA-256 integrity check');
  return { bytes, digest, size: got };
}

function fontSize() {
  try {
    if (window.matchMedia('(max-width: 480px)').matches) return 12;
    if (window.matchMedia('(max-width: 768px)').matches) return 12.5;
  } catch (_) {}
  return 14;
}

export function createSession(opts) {
  const host = opts.host;
  const onState = opts.onState || (() => {});
  const onTitle = opts.onTitle || (() => {});
  const onExit = opts.onExit || (() => {});
  const onBell = opts.onBell || (() => {});
  const isLight = () => document.body.classList.contains('light-theme');

  let disposed = false;
  let term = null;
  let fit = null;
  let vm = null;
  let pty = null;
  let reader = null;
  let resizeObs = null;
  let themeObs = null;
  let detachBlocker = null;
  let fitFrame = 0;
  let inflight = 0;
  let state = 'idle';
  let image = null;
  let lastInput = 0;
  let actions = 0;
  let distroUrl = '';
  const downloads = new AbortController();

  const markInput = (e) => {
    if (!e.isTrusted) return;
    lastInput = performance.now();
    actions = ACTION_BUDGET;
  };
  const activate = () => {
    if (!lastInput || performance.now() - lastInput > ACTION_WINDOW_MS || actions <= 0) return false;
    actions--;
    return true;
  };

  const bridge = createBridge({
    minimize: () => opts.minimize && opts.minimize(),
    activate,
    sections: () => (image ? image.then((x) => ({ html: x.sections, sources: x.sources })) : null)
  });

  const setState = (s) => { state = s; onState(s); };
  const say = (s) => { if (term && !disposed) term.write(s); };
  const step = (label) => say('\r\x1b[2K  \x1b[2m[ .. ]\x1b[0m ' + label);
  const ok = (label) => say('\r\x1b[2K  \x1b[1m[ ok ]\x1b[0m ' + label + '\r\n');
  const bad = (label) => say('\r\x1b[2K  \x1b[1;31m[fail]\x1b[0m ' + label + '\r\n');
  const note = (label) => say('         \x1b[2m' + label + '\x1b[0m\r\n');

  function fitNow() {
    fitFrame = 0;
    if (!fit || disposed || !host.clientWidth || !host.clientHeight) return;
    try { fit.fit(); } catch (_) {}
  }
  function scheduleFit() {
    if (!fitFrame) fitFrame = requestAnimationFrame(fitNow);
  }

  function copySelection() {
    const text = term.getSelection();
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
    } catch (_) {}
    term.clearSelection();
    return true;
  }

  function keyFilter(e) {
    if (e.type !== 'keydown') return true;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && e.code === 'KeyC' && term.hasSelection()) {
      copySelection();
      e.preventDefault();
      return false;
    }
    if (mod && !e.altKey && e.code === 'KeyV') return false;
    if (mod && e.shiftKey && e.code === 'KeyK') return false;
    if (e.code === 'F2' || (e.ctrlKey && e.altKey && e.code === 'KeyP')) return false;
    return true;
  }

  const WORD = /[^\s()[\]{}<>'"`,;|&]/;
  function selectAt(x, y, clicks) {
    if (!term || disposed) return;
    const screen = host.querySelector('.xterm-screen');
    if (!screen) return;
    const r = screen.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const col = Math.floor((x - r.left) / (r.width / term.cols));
    const row = Math.floor((y - r.top) / (r.height / term.rows));
    if (col < 0 || row < 0 || col >= term.cols || row >= term.rows) return;
    const buf = term.buffer.active;
    const at = buf.viewportY + row;
    if (clicks >= 3) { term.selectLines(at, at); return; }
    const line = buf.getLine(at);
    if (!line) return;
    const text = line.translateToString(false);
    if (!WORD.test(text[col] || ' ')) return;
    let s = col;
    let e = col;
    while (s > 0 && WORD.test(text[s - 1])) s--;
    while (e < text.length - 1 && WORD.test(text[e + 1])) e++;
    term.select(s, at, e - s + 1);
  }

  function attachBlocker() {
    const tb = window.__srTerminalBlocker;
    if (!tb || typeof tb.attach !== 'function') return null;
    return tb.attach({
      host,
      send: (data) => { if (term && !disposed && pty) term.input(data, true); },
      select: selectAt,
      refused: () => {
        const n = window.SuryaNotify;
        if (n && typeof n.push === 'function') n.push({ type: 'warn', title: 'Paste refused', message: 'The terminal accepts pastes up to 64 KiB.' });
      }
    });
  }

  function mountTerminal() {
    term = new Terminal({
      fontFamily: FONT,
      fontSize: fontSize(),
      lineHeight: 1.18,
      cursorBlink: true,
      cursorStyle: 'block',
      cursorInactiveStyle: 'outline',
      allowTransparency: true,
      scrollback: 4000,
      theme: isLight() ? LIGHT : DARK,
      macOptionIsMeta: true,
      drawBoldTextInBrightColors: false,
      minimumContrastRatio: 1,
      fontWeight: '400',
      fontWeightBold: '700',
      linkHandler: {
        activate: (event, uri) => {
          if (!event || event.isTrusted !== true || event.button !== 0 || disposed) return;
          bridge.follow(uri);
        },
        hover: (event, uri) => {
          const path = bridge.describe(uri);
          if (path) host.title = 'Click to open ' + path;
        },
        leave: () => host.removeAttribute('title'),
        allowNonHttpProtocols: false
      },
      windowOptions: {}
    });
    fit = new FitAddon();
    term.loadAddon(fit);
    term.attachCustomKeyEventHandler(keyFilter);
    term.open(host);
    detachBlocker = attachBlocker();
    fitNow();
    term.onData((d) => { if (pty && !disposed) pty.write(d).catch(() => {}); });
    term.onBinary((d) => {
      if (!pty || disposed) return;
      const bytes = new Uint8Array(d.length);
      for (let i = 0; i < d.length; i++) bytes[i] = d.charCodeAt(i) & 255;
      pty.write(bytes).catch(() => {});
    });
    term.onResize(({ cols, rows }) => { if (pty && !disposed) { try { pty.resize(cols, rows); } catch (_) {} } });
    term.onTitleChange((t) => onTitle(printable(String(t || '').slice(0, 120)).trim()));
    term.onBell(() => onBell());
    host.addEventListener('keydown', markInput, true);
    host.addEventListener('paste', markInput, true);
    resizeObs = new ResizeObserver(scheduleFit);
    resizeObs.observe(host);
    themeObs = new MutationObserver(() => {
      if (term) term.options.theme = isLight() ? LIGHT : DARK;
    });
    themeObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  function progress(p) {
    if (disposed) return;
    switch (p.stage) {
      case 'compile': step('compiling the kernel for this CPU'); break;
      case 'compiled': ok('compiled to native code in ' + Math.max(1, Math.round(p.ms)) + ' ms'); break;
      case 'memory': step('reserving guest memory'); break;
      case 'instantiate':
      case 'start': step('booting Linux'); break;
      default: break;
    }
  }

  function sink(chunk) {
    inflight += chunk.length;
    const done = new Promise((resolve) => term.write(chunk, () => { inflight -= chunk.length; resolve(); }));
    return inflight > HIGH_WATER ? done : null;
  }

  async function pump() {
    reader = pty.output.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || disposed) break;
        const wait = sink(value);
        if (wait) await wait;
      }
    } catch (_) {}
  }

  function unsupported(report) {
    setState('unsupported');
    bad('this browser cannot run the kernel');
    note('It needs WebAssembly JSPI: Chrome or Edge 137+, Firefox 153+, Safari 27+.');
    if (report && report.problems && report.problems.length) note('missing: ' + report.problems.join('; ').slice(0, 160));
    say('\r\n  Everything else on the site works as usual. Esc or the close button dismisses this window.\r\n');
  }

  function failed(err) {
    if (disposed) return;
    setState('halted');
    const msg = String((err && (err.message || err)) || 'unknown error').replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
    bad('boot stopped: ' + msg);
    note(navigator.onLine === false
      ? 'This device reports it is offline and the kernel is not cached yet.'
      : 'Close the window and open it again to retry.');
    try { if (vm) vm.stop(); } catch (_) {}
  }

  async function boot() {
    setState('booting');
    say('\x1b[1mSuryaOS\x1b[0m \x1b[2m\u00b7 unkernel 0.3 \u00b7 Linux 7.3 on WebAssembly \u00b7 Alpine 3.24\x1b[0m\r\n\r\n');
    step('loading the kernel SDK');
    let sdk;
    try { sdk = await loadSdk(); } catch (err) { failed(err); return; }
    if (disposed) return;
    let report;
    try { report = await sdk.checkSupport(); } catch (_) { report = { ok: false, problems: ['support check failed'] }; }
    if (disposed) return;
    if (!report.ok) { unsupported(report); return; }
    ok('WebAssembly with JSPI');
    image = buildImage();
    image.catch(() => {});
    let kernel;
    let distro;
    try {
      const total = pinOf(KERNEL).size + pinOf(DISTRO).size;
      const got = { kernel: 0, distro: 0 };
      let shown = 0;
      const tick = (which) => (n) => {
        got[which] = n;
        const sum = got.kernel + got.distro;
        const now = performance.now();
        if (now - shown < 50 && sum < total) return;
        shown = now;
        const frac = Math.min(1, sum / total);
        step('downloading  ' + meter(frac, 22) + '  ' + String(Math.floor(frac * 100)).padStart(3) + '%  ' + mib(sum) + ' / ' + mib(total) + ' MiB');
      };
      [kernel, distro] = await Promise.all([
        fetchPinned(KERNEL, 'kernel', downloads.signal, tick('kernel')),
        fetchPinned(DISTRO, 'root image', downloads.signal, tick('distro'))
      ]);
    } catch (err) {
      downloads.abort();
      failed(err);
      return;
    }
    if (disposed) return;
    ok('kernel ' + mib(kernel.size) + ' MiB \x1b[2m(sha256 ' + kernel.digest.slice(0, 16) + '… verified)\x1b[0m');
    ok('Alpine root image ' + mib(distro.size) + ' MiB \x1b[2m(sha256 ' + distro.digest.slice(0, 16) + '… verified)\x1b[0m');
    distroUrl = MAKE_URL(new Blob([distro.bytes], { type: 'application/octet-stream' }));
    distro = null;
    try {
      vm = await sdk.createKernel({
        kernel: kernel.bytes,
        distro: { kind: 'http', url: distroUrl, readOnly: true },
        memoryMiB: 256,
        memoryFallbackMiB: [192, 160],
        worker: true,
        jit: true,
        vsock: true,
        display: false,
        sound: false,
        soundIn: false,
        camera: false,
        serial: false,
        bluetooth: false,
        usb: false,
        gpu: false,
        gl: false,
        vk: false,
        va: false,
        shm: false,
        commands: bridge.commands,
        onProgress: progress,
        log: () => {}
      });
    } catch (err) { failed(err); return; }
    if (disposed) { try { vm.stop(); } catch (_) {} return; }
    ok('Linux booted with ' + vm.memoryMiB + ' MiB of memory \x1b[2m(root image read-only, served from verified memory)\x1b[0m');
    vm.exited.then((r) => {
      if (disposed) return;
      setState('halted');
      say('\r\n\x1b[2m[kernel stopped: ' + String((r && (r.kind || r.reason)) || 'exit') + ']\x1b[0m\r\n');
    }, () => {});
    try {
      step('mounting the portfolio');
      const { tree, sources } = await image;
      kernel = null;
      if (disposed) return;
      await vm.mount('/opt/surya', tree, { readOnly: true });
      const live = Object.values(sources).filter((s) => s === 'live').length;
      ok('/opt/surya mounted read-only \x1b[2m(' + (live ? live + ' live section' + (live === 1 ? '' : 's') : 'bundled sections') + ')\x1b[0m');
      step('locking the machine down');
      const setup = await vm.exec('/bin/sh', ['/opt/surya/setup.sh'], { user: 'root', timeout: 45000 });
      if (disposed) return;
      if (!/SURYA_SETUP_OK/.test(setup.stdout)) throw new Error('setup did not finish');
      const hard = /SURYA_HARDEN sysctl=(\d+) suid=(\d+) caps=(\d+)/.exec(setup.stdout) || [];
      const suid = Number(hard[2] || 0);
      ok('root locked, ' + (suid ? suid + ' setuid programs left' : 'no setuid programs') + ', procfs hidden');
      note((hard[1] || '0') + ' kernel sysctls locked, ' + (hard[3] || '0') + ' size-capped tmpfs mounts (nosuid, nodev), no network device');
      step('logging in');
      pty = await vm.spawn('/bin/sh', ['-l'], {
        user: 'surya',
        cwd: '/home/surya',
        cols: term.cols,
        rows: term.rows,
        env: { LANG: 'C.UTF-8', COLORTERM: 'truecolor' }
      });
      if (disposed) { try { pty.close(); } catch (_) {} return; }
      ok('login surya on /dev/pts/' + pty.pts);
    } catch (err) { failed(err); return; }
    setState('online');
    pty.ended.then((end) => {
      if (disposed) return;
      if (end && end.type === 'exit') { setState('halted'); onExit(end); return; }
      setState('halted');
      say('\r\n\x1b[2m[session ended]\x1b[0m\r\n');
    }, (err) => failed(err));
    pump();
    focus();
  }

  async function start() {
    await loadFont();
    if (disposed) return;
    mountTerminal();
    boot();
  }

  function focus() {
    if (term && !disposed) term.focus();
  }

  function deliver(lines) {
    if (!Array.isArray(lines) || !lines.length) return;
    if (bridge.deliver(lines.map(String))) return;
    if (!term || disposed) return;
    const text = lines.map((l, i) => (i ? '\x1b[2m' : '\x1b[1m') + String(l).replace(/[\u0000-\u001f\u007f]/g, ' ') + '\x1b[0m').join('\r\n');
    say('\r\n' + text + '\r\n');
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    downloads.abort();
    bridge.close();
    if (detachBlocker) { try { detachBlocker(); } catch (_) {} detachBlocker = null; }
    if (fitFrame) cancelAnimationFrame(fitFrame);
    try { if (reader) reader.cancel().catch(() => {}); } catch (_) {}
    try { if (pty) pty.close().catch(() => {}); } catch (_) {}
    try { if (vm) vm.stop(); } catch (_) {}
    if (distroUrl) { setTimeout(DROP_URL, 1000, distroUrl); distroUrl = ''; }
    if (resizeObs) resizeObs.disconnect();
    if (themeObs) themeObs.disconnect();
    try { if (term) term.dispose(); } catch (_) {}
    term = null;
    vm = null;
    pty = null;
    host.textContent = '';
  }

  return {
    start,
    focus,
    deliver,
    dispose,
    fit: scheduleFit,
    get state() { return state; }
  };
}
