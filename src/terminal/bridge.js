const FX = { motion: 'motionFx', vortex: 'vortexCursor', freeze: 'motionFreeze', audio: 'audioViz', zen: 'zenMode' };
const NOTIFY_FLAGS = {
  '-i': 'info', '--info': 'info',
  '-s': 'success', '--success': 'success',
  '-w': 'warn', '--warn': 'warn', '--warning': 'warn',
  '-e': 'error', '--error': 'error'
};
const LINKS_URL = 'https://surya-api.vercel.app/api/fileLinks.js';
const LINKS_TTL_MS = 300000;
const LINKS_TIMEOUT_MS = 9000;
const LINKS_MAX_BYTES = 65536;
const LINKS_MAX = 64;
const LINK_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PAGE_SECTIONS = ['home', 'about', 'projects', 'resume', 'links'];
const NOTIFY_WINDOW_MS = 10000;
const NOTIFY_MAX = 4;
const MAX_ARGS = 48;
const MAX_ARG = 280;

const printable = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ');
const lower = (s) => String(s || '').toLowerCase();

async function writeTo(stream, text) {
  const w = stream.getWriter();
  try { await w.write(text); } catch (_) {} finally { w.releaseLock(); }
}

function sameOrigin(value) {
  if (typeof value !== 'string' || !value || value.length > 2048) return null;
  try {
    const u = new URL(value, window.location.origin);
    if (u.origin !== window.location.origin || u.username || u.password) return null;
    return u;
  } catch (_) {
    return null;
  }
}

function sectionOf(u) {
  if (u.pathname !== '/' && u.pathname !== '/index.html') return null;
  if (u.hash || [...u.searchParams.keys()].length !== 1) return null;
  const s = u.searchParams.get('section');
  return PAGE_SECTIONS.includes(s) ? s : null;
}

const shown = (u) => u.pathname + u.search + u.hash;

export function createBridge(env) {
  let alive = true;
  let waiting = null;
  const sent = [];
  let links = null;
  let linksAt = 0;
  let linksBusy = null;
  let linksError = '';

  const loadLinks = () => {
    if (links && Date.now() - linksAt < LINKS_TTL_MS) return Promise.resolve(links);
    if (linksBusy) return linksBusy;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), LINKS_TIMEOUT_MS);
    const g = window.SuryaGuard;
    const request = g && typeof g.fetch === 'function'
      ? g.fetch(LINKS_URL, { method: 'GET', signal: ctrl.signal })
      : fetch(LINKS_URL, { method: 'GET', credentials: 'omit', signal: ctrl.signal });
    linksBusy = Promise.resolve(request)
      .then(async (res) => {
        if (!res || !res.ok) throw new Error('surya-api answered ' + (res ? res.status : 'nothing'));
        if (!/json/i.test(res.headers.get('content-type') || '')) throw new Error('surya-api sent something other than JSON');
        const text = await res.text();
        if (text.length > LINKS_MAX_BYTES) throw new Error('the link list is too large');
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('the link list is malformed');
        const next = new Map();
        for (const [key, value] of Object.entries(data)) {
          if (next.size >= LINKS_MAX) break;
          const name = lower(key);
          if (!LINK_NAME.test(name) || next.has(name)) continue;
          const u = sameOrigin(value);
          if (u) next.set(name, u);
        }
        if (!next.size) throw new Error('the link list has no links on this site');
        links = next;
        linksAt = Date.now();
        linksError = '';
        return links;
      })
      .catch((e) => {
        linksError = e && e.name === 'AbortError' ? 'surya-api timed out' : printable((e && e.message) || 'surya-api is unreachable').slice(0, 80);
        return links;
      })
      .finally(() => {
        clearTimeout(timer);
        linksBusy = null;
      });
    return linksBusy;
  };

  const fail = async (ctx, message, code = 1) => {
    await writeTo(ctx.stderr, message + '\n');
    return { exitCode: code };
  };

  const guard = (handler) => async (ctx) => {
    if (!alive) return { exitCode: 1 };
    if (ctx.args.length > MAX_ARGS || ctx.args.some((a) => a.length > MAX_ARG)) {
      return fail(ctx, ctx.name + ': argument list too long', 2);
    }
    try {
      return await handler(ctx);
    } catch (_) {
      return fail(ctx, ctx.name + ': the page could not complete this');
    }
  };

  const release = (lines) => {
    if (!waiting) return false;
    const w = waiting;
    waiting = null;
    w.resolve(lines);
    return true;
  };

  const experience = (name) => guard(async (ctx) => {
    const a = ctx.args[0];
    if (ctx.args.length > 1 || (a && a !== '-h' && a !== '--help')) return fail(ctx, 'usage: ' + name, 2);
    if (a) {
      return name === 'zenith'
        ? 'usage: zenith\n  Fold the terminal away and fly Zenith Approach. Prints the run summary when you land.\n'
        : 'usage: matrix\n  Dive into the Matrix rain. Esc in the rain brings you back here.\n';
    }
    const modes = window.SuryaModes;
    if (!modes || typeof modes.launch !== 'function') {
      return fail(ctx, name + ': the experience loader did not load on this visit (a reload usually fixes it)');
    }
    if (waiting || modes.busy() || modes.active()) return fail(ctx, name + ': another experience is already running');
    await writeTo(ctx.stdout, name === 'zenith'
      ? '[zenith] spinning up the live starfield; this shell waits until you land\n'
      : '[matrix] following the white rabbit; Esc in the rain brings you back\n');
    const done = new Promise((resolve) => { waiting = { resolve }; });
    let seen = false;
    let idle = 0;
    const watch = setInterval(() => {
      if (!waiting) return;
      if (modes.active() || modes.busy()) { seen = true; idle = 0; return; }
      if (seen && ++idle >= 3) release(['[' + name + '] session closed']);
    }, 700);
    const abort = () => release(null);
    ctx.signal.addEventListener('abort', abort, { once: true });
    setTimeout(() => {
      if (!waiting) return;
      Promise.resolve(modes.launch(name)).then((ok) => {
        if (!ok) release(['[' + name + '] could not start: the stage is busy, try again in a moment']);
      }, () => release(['[' + name + '] could not start']));
    }, 380);
    const lines = await done;
    clearInterval(watch);
    ctx.signal.removeEventListener('abort', abort);
    if (!lines) return { exitCode: 130 };
    return lines.map(printable).join('\n') + '\n';
  });

  const theme = guard(async (ctx) => {
    const a = lower(ctx.args[0] || 'toggle');
    if (ctx.args.length > 1 || !/^(light|dark|toggle|status)$/.test(a)) {
      return fail(ctx, 'usage: theme [light|dark|toggle|status]', 2);
    }
    const isLight = document.body.classList.contains('light-theme');
    if (a === 'status') return 'theme: ' + (isLight ? 'light' : 'dark') + '\n';
    const want = a === 'toggle' ? !isLight : a === 'light';
    if (want !== isLight) {
      if (typeof window.toggleLightTheme !== 'function') return fail(ctx, 'theme: the page theme switch is unavailable');
      window.toggleLightTheme();
    }
    return 'theme: ' + (want ? 'light' : 'dark') + (want === isLight ? ' (already active)' : '') + '\n';
  });

  const music = guard(async (ctx) => {
    const a = lower(ctx.args[0] || 'status');
    if (ctx.args.length > 1 || !/^(play|pause|toggle|status|mute|unmute)$/.test(a)) {
      return fail(ctx, 'usage: music [play|pause|toggle|status]', 2);
    }
    if (window.__audioPlaybackAvailable === false) {
      return fail(ctx, 'music: this browser refused audio playback for this visit');
    }
    const u = document.getElementById('unmuteButton');
    const m = document.getElementById('muteButton');
    if (!u || !m) return fail(ctx, 'music: the audio controls are not on this page');
    const playing = !m.classList.contains('hidden');
    if (a === 'status') return 'music: ' + (playing ? 'playing' : 'paused') + '\n';
    const want = a === 'toggle' ? !playing : (a === 'play' || a === 'unmute');
    if (want === playing) return 'music: already ' + (playing ? 'playing' : 'paused') + '\n';
    (want ? u : m).click();
    if (window.__audioPlaybackAvailable === false) return fail(ctx, 'music: the browser refused to start playback');
    return 'music: ' + (want ? 'playing' : 'paused') + '\n';
  });

  const fx = guard(async (ctx) => {
    const ctl = window.__experimentalFx;
    if (!ctl) return fail(ctx, 'fx: the experimental modes did not load on this visit');
    const keys = Object.keys(FX);
    if (!ctx.args.length) {
      const rows = keys.map((k) => {
        const id = FX[k];
        const state = !ctl.isAvailable(id) && !ctl.isEnabled(id) ? 'unavailable' : (ctl.isEnabled(id) ? 'on' : 'off');
        return '  ' + k.padEnd(9) + '[' + state + ']';
      });
      return ['fx modes:', ...rows, '', 'usage: fx <mode> [on|off|toggle] | fx reset'].join('\n') + '\n';
    }
    const key = lower(ctx.args[0]);
    if (key === 'reset' && ctx.args.length === 1) {
      const n = ctl.reset({ silent: true });
      return 'fx: all modes off' + (n ? ' (' + n + ' were on)' : '') + '\n';
    }
    if (!Object.prototype.hasOwnProperty.call(FX, key) || ctx.args.length > 2) {
      return fail(ctx, 'fx: unknown mode, available: ' + keys.join(', '), 2);
    }
    const op = lower(ctx.args[1] || 'toggle');
    if (!/^(on|off|toggle)$/.test(op)) return fail(ctx, 'usage: fx ' + key + ' [on|off|toggle]', 2);
    const r = ctl.set(FX[key], op === 'toggle' ? undefined : op === 'on');
    if (!r || !r.ok) {
      const why = (r && r.reason) || {};
      return fail(ctx, 'fx: ' + key + ': ' + printable(why.title || 'unavailable') + (why.message ? '\nfx: ' + printable(why.message) : ''));
    }
    return 'fx: ' + key + ' [' + (r.enabled ? 'on' : 'off') + ']\n';
  });

  const notify = guard(async (ctx) => {
    const rest = ctx.args.slice();
    let type = 'info';
    while (rest.length && Object.prototype.hasOwnProperty.call(NOTIFY_FLAGS, lower(rest[0]))) type = NOTIFY_FLAGS[lower(rest.shift())];
    const message = printable(rest.join(' ')).replace(/\s+/g, ' ').trim();
    if (!message) return fail(ctx, 'usage: notify [-i|-s|-w|-e] <message>', 2);
    if (message.length > 280) return fail(ctx, 'notify: message longer than 280 characters', 2);
    if (!window.SuryaNotify || typeof window.SuryaNotify.push !== 'function') {
      return fail(ctx, 'notify: the page notification layer is unavailable');
    }
    const now = Date.now();
    while (sent.length && now - sent[0] > NOTIFY_WINDOW_MS) sent.shift();
    if (sent.length >= NOTIFY_MAX) {
      return fail(ctx, 'notify: rate limited, try again in ' + Math.ceil((NOTIFY_WINDOW_MS - (now - sent[0])) / 1000) + 's');
    }
    sent.push(now);
    window.SuryaNotify.push({ type, title: 'From the terminal', message });
    return 'notify: sent (' + type + ')\n';
  });

  const open = guard(async (ctx) => {
    if (ctx.args.length > 1) return fail(ctx, 'usage: open <name> | open --list', 2);
    const raw = String(ctx.args[0] || '').replace(/^\.\//, '');
    if (raw === '-h' || raw === '--help') {
      return 'usage: open <name>\n       open --list\n'
        + '  Opens one of the site\'s own links. Section links move the page behind\n'
        + '  the terminal; other pages open in a new tab. URLs are refused.\n';
    }
    if (/[:/\\@]/.test(raw)) {
      return fail(ctx, 'open: ' + printable(raw).slice(0, 80) + ': outbound links are blocked; open takes a link name (open --list)');
    }
    const list = await loadLinks();
    if (!alive) return { exitCode: 1 };
    if (!list) return fail(ctx, 'open: the link list is unavailable right now (' + linksError + '); try again in a moment');
    if (!raw || raw === '-l' || raw === '--list') {
      const names = [...list.keys()].sort();
      const width = Math.min(24, names.reduce((m, n) => Math.max(m, n.length), 0)) + 2;
      return ['links on surya.is-a.dev:', ...names.map((n) => '  ' + n.padEnd(width) + shown(list.get(n))), '', 'usage: open <name>'].join('\n') + '\n';
    }
    const name = lower(raw);
    if (!list.has(name)) {
      if (name === 'zenith' || name === 'matrix') return fail(ctx, 'open: ' + name + ' is built into this machine; run: ' + name);
      return fail(ctx, 'open: ' + printable(raw).slice(0, 40) + ': no such link (open --list shows them)');
    }
    const target = list.get(name);
    const section = sectionOf(target);
    if (section) {
      if (typeof window.navigateToSection !== 'function') return fail(ctx, 'open: the page navigation is unavailable');
      env.minimize();
      setTimeout(() => { try { window.navigateToSection(section, 'none'); } catch (_) {} }, 420);
      return 'open: ' + name + ' -> ' + shown(target) + ' (on the page; the terminal is in the dock)\n';
    }
    const tab = window.open('about:blank', '_blank');
    if (!tab) return fail(ctx, 'open: the browser blocked the new tab; allow pop-ups for this site and run it again');
    try { tab.opener = null; } catch (_) {}
    try {
      tab.location.replace(target.href);
    } catch (_) {
      try { tab.close(); } catch (__) {}
      return fail(ctx, 'open: the new tab could not be opened');
    }
    return 'open: ' + name + ' -> ' + shown(target) + ' (new tab)\n';
  });

  loadLinks();

  return {
    commands: {
      zenith: experience('zenith'),
      matrix: experience('matrix'),
      theme,
      music,
      fx,
      notify,
      open
    },
    deliver: release,
    close() {
      alive = false;
      release(null);
    }
  };
}
