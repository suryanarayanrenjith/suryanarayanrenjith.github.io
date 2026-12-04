import { parseSection, renderAnsi, sectionLinks, clean } from './render.js';
import { SECTIONS, liveHtml } from './image.js';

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
const SECTION_ALIAS = { project: 'projects', link: 'links', connections: 'links', cv: 'resume', me: 'about', index: 'home' };
const NOTIFY_WINDOW_MS = 10000;
const NOTIFY_MAX = 4;
const MAX_ARGS = 48;
const MAX_ARG = 280;

export const printable = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, ' ');
const lower = (s) => String(s || '').toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => lower(clean(s)).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

async function writeTo(stream, text) {
  const w = stream.getWriter();
  try { await w.write(text); } catch (_) {} finally { w.releaseLock(); }
}

function sameOrigin(value) {
  if (typeof value !== 'string' || !value || value.length > 2048) return null;
  try {
    const u = new URL(value, window.location.origin + '/');
    if (u.origin !== window.location.origin || u.username || u.password) return null;
    return u;
  } catch (_) {
    return null;
  }
}

function sectionOf(u) {
  if (u.pathname !== '/' && u.pathname !== '/index.html') return null;
  const keys = [...u.searchParams.keys()];
  if (!keys.length && u.hash) {
    const h = u.hash.slice(1);
    return SECTIONS.includes(h) ? h : null;
  }
  if (u.hash || keys.length !== 1) return null;
  const s = u.searchParams.get('section');
  return SECTIONS.includes(s) ? s : null;
}

function keyOf(u) {
  const section = sectionOf(u);
  if (section) return '/?section=' + section;
  let path = u.pathname.replace(/\/index\.html$/i, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return lower(path + u.search);
}

const shown = (u) => u.pathname + u.search + u.hash;

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

function nearest(word, names) {
  let best = '';
  let score = word.length > 4 ? 3 : 2;
  for (const n of names) {
    const d = n.startsWith(word) && word.length >= 3 ? 1 : distance(word, n);
    if (d < score) { score = d; best = n; }
  }
  return best;
}

function newTab(target) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) return 'blocked';
  try { tab.opener = null; } catch (_) {}
  try {
    tab.location.replace(target.href);
  } catch (_) {
    try { tab.close(); } catch (__) {}
    return 'failed';
  }
  return 'ok';
}

export function createBridge(env) {
  let alive = true;
  let waiting = null;
  const sent = [];
  const stamps = new Map();
  let links = null;
  let linksAt = 0;
  let linksBusy = null;
  let linksError = '';
  const models = new Map();
  const retried = new Set();
  let lastExtra = null;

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
        if (!next.size) throw new Error(Object.keys(data).length ? 'surya-api sent no links on this site' : 'surya-api sent an empty link list');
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

  const linksWithin = (ms) => Promise.race([loadLinks(), sleep(ms).then(() => links)]);

  const sectionModel = async (name) => {
    const have = models.get(name);
    if (have && (have.from === 'live' || retried.has(name))) return have;
    let html = '';
    let from = 'bundled';
    if (!have) {
      const boot = env.sections ? await env.sections() : null;
      if (boot && boot.html && typeof boot.html[name] === 'string') {
        html = boot.html[name];
        from = boot.sources && boot.sources[name] === 'live' ? 'live' : 'bundled';
      }
    }
    if ((!have && from !== 'live') || (have && have.from !== 'live')) {
      retried.add(name);
      const fresh = await liveHtml(name, 2500);
      if (fresh) { html = fresh; from = 'live'; }
    }
    if (!html && have) return have;
    if (!html) return null;
    const entry = { model: parseSection(html), from };
    models.set(name, entry);
    return entry;
  };

  const extraLinks = async () => {
    const out = new Map();
    for (const name of SECTIONS) {
      let entry = models.get(name);
      if (!entry) {
        try { entry = await sectionModel(name); } catch (_) { entry = null; }
      }
      if (!entry) continue;
      for (const l of sectionLinks(entry.model)) {
        const id = slug(l.label);
        const u = sameOrigin(l.href);
        if (!u || !LINK_NAME.test(id) || out.has(id) || (links && links.has(id))) continue;
        out.set(id, u);
      }
    }
    lastExtra = out;
    return out;
  };

  const known = (value) => {
    const u = sameOrigin(String(value || ''));
    if (!u) return null;
    const key = keyOf(u);
    for (const map of [links, lastExtra]) {
      if (!map) continue;
      for (const [name, target] of map) if (keyOf(target) === key) return { name, target };
    }
    return null;
  };

  const linkFor = (href) => {
    const hit = known(href);
    return hit && !/[\u0000-\u001f\u007f-\u009f]/.test(hit.target.href) ? hit.target.href : '';
  };

  const namer = (extra) => {
    const byKey = new Map();
    const add = (map) => map && map.forEach((u, n) => { const k = keyOf(u); if (!byKey.has(k)) byKey.set(k, n); });
    add(links);
    add(extra);
    return (href) => {
      const u = sameOrigin(href);
      return u ? byKey.get(keyOf(u)) || '' : '';
    };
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

  const permit = async (ctx, key, gap, max, windowMs, why) => {
    const now = Date.now();
    const recent = (stamps.get(key) || []).filter((t) => now - t < windowMs);
    const last = recent[recent.length - 1] || 0;
    let wait = now - last < gap ? gap - (now - last) : 0;
    if (recent.length >= max) wait = Math.max(wait, windowMs - (now - recent[0]));
    stamps.set(key, recent);
    if (wait) return fail(ctx, ctx.name + ': slow down, ' + why + ' (try again in ' + (Math.ceil(wait / 100) / 10) + 's)');
    if (typeof env.activate === 'function' && !env.activate()) {
      return fail(ctx, ctx.name + ': refused: page actions need a keypress in this terminal in the last few seconds, so scripts and loops cannot drive the page');
    }
    recent.push(now);
    return null;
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
    const no = await permit(ctx, 'experience', 1500, 4, 60000, 'experiences need a breather between launches');
    if (no) return no;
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
    if (want === isLight) return 'theme: ' + (want ? 'light' : 'dark') + ' (already active)\n';
    if (typeof window.toggleLightTheme !== 'function') return fail(ctx, 'theme: the page theme switch is unavailable');
    const no = await permit(ctx, 'theme', 1000, 4, 15000, 'the page is not allowed to flash');
    if (no) return no;
    window.toggleLightTheme();
    return 'theme: ' + (want ? 'light' : 'dark') + '\n';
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
    const no = await permit(ctx, 'music', 700, 6, 10000, 'the track cannot be toggled that fast');
    if (no) return no;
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
      const no = await permit(ctx, 'fx', 400, 8, 10000, 'effects cannot be switched that fast');
      if (no) return no;
      const n = ctl.reset({ silent: true });
      return 'fx: all modes off' + (n ? ' (' + n + ' were on)' : '') + '\n';
    }
    if (!Object.prototype.hasOwnProperty.call(FX, key) || ctx.args.length > 2) {
      return fail(ctx, 'fx: unknown mode, available: ' + keys.join(', '), 2);
    }
    const op = lower(ctx.args[1] || 'toggle');
    if (!/^(on|off|toggle)$/.test(op)) return fail(ctx, 'usage: fx ' + key + ' [on|off|toggle]', 2);
    const no = await permit(ctx, 'fx', 400, 8, 10000, 'effects cannot be switched that fast');
    if (no) return no;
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
    const no = await permit(ctx, 'notify', 0, 99, 1000, 'notifications are rate limited');
    if (no) return no;
    sent.push(now);
    window.SuryaNotify.push({ type, title: 'From the terminal', message });
    return 'notify: sent (' + type + ')\n';
  });

  const open = guard(async (ctx) => {
    if (ctx.args.length > 1) return fail(ctx, 'usage: open <name> | open --list', 2);
    const raw = String(ctx.args[0] || '').replace(/^\.\//, '');
    if (raw === '-h' || raw === '--help') {
      return 'usage: open <name>\n       open --list\n'
        + '  Opens one of the site\'s own links, or a project or profile named in its\n'
        + '  sections. Section links move the page behind the terminal; other pages\n'
        + '  open in a new tab. URLs and other hosts are refused.\n';
    }
    if (/[:/\\@]/.test(raw)) {
      return fail(ctx, 'open: ' + printable(raw).slice(0, 80) + ': outbound links are blocked; open takes a link name (open --list)');
    }
    const list = await loadLinks();
    if (!alive) return { exitCode: 1 };
    const extra = await extraLinks();
    if (!alive) return { exitCode: 1 };
    const color = ctx.isTTY && !(ctx.env && ctx.env.NO_COLOR);
    const paint = (code, s) => (color ? '\x1b[' + code + 'm' + s + '\x1b[0m' : s);
    if (!raw || raw === '-l' || raw === '--list') {
      const groups = [];
      if (list) groups.push(['site links', [...list.entries()]]);
      if (extra.size) groups.push(['projects and profiles, from the sections', [...extra.entries()].sort((a, b) => a[0].localeCompare(b[0]))]);
      if (!groups.length) return fail(ctx, 'open: the link list is unavailable right now (' + linksError + '); try again in a moment');
      const width = Math.min(26, Math.max(...groups.flatMap(([, rows]) => rows.map(([n]) => n.length)))) + 2;
      const out = [];
      groups.forEach(([title, rows]) => {
        out.push('', '  ' + paint('1', title));
        rows.forEach(([n, u]) => out.push('    ' + paint('36', n.padEnd(width)) + paint('2', shown(u))));
      });
      if (!list) out.push('', '  ' + paint('2', 'site links unavailable: ' + linksError));
      out.push('', '  ' + paint('2', 'usage: open <name>'), '');
      return out.join('\n') + '\n';
    }
    const name = lower(raw);
    const target = (list && list.get(name)) || extra.get(name);
    if (!target) {
      if (name === 'zenith' || name === 'matrix') return fail(ctx, 'open: ' + name + ' is built into this machine; run: ' + name);
      if (!list) return fail(ctx, 'open: ' + printable(raw).slice(0, 40) + ': not found, and the site link list is unavailable (' + linksError + ')');
      const guess = nearest(name, [...list.keys(), ...extra.keys()]);
      return fail(ctx, 'open: ' + printable(raw).slice(0, 40) + ': no such link' + (guess ? '; did you mean ' + guess + '?' : ' (open --list shows them)'));
    }
    const section = sectionOf(target);
    if (section) {
      if (typeof window.navigateToSection !== 'function') return fail(ctx, 'open: the page navigation is unavailable');
      const no = await permit(ctx, 'open', 1200, 3, 15000, 'links open one at a time');
      if (no) return no;
      env.minimize();
      setTimeout(() => { try { window.navigateToSection(section, 'none'); } catch (_) {} }, 420);
      return 'open: ' + name + ' ' + paint('2', '->') + ' ' + shown(target) + ' ' + paint('2', '(on the page; the terminal is in the dock)') + '\n';
    }
    const no = await permit(ctx, 'open', 1200, 3, 15000, 'links open one at a time');
    if (no) return no;
    const opened = newTab(target);
    if (opened === 'blocked') return fail(ctx, 'open: the browser blocked the new tab; allow pop-ups for this site and run it again');
    if (opened !== 'ok') return fail(ctx, 'open: the new tab could not be opened');
    return 'open: ' + name + ' ' + paint('2', '->') + ' ' + shown(target) + ' ' + paint('2', '(new tab)') + '\n';
  });

  const section = guard(async (ctx) => {
    let plain = false;
    const names = [];
    for (const a of ctx.args) {
      if (a === '--plain' || a === '-p') plain = true;
      else if (a === '-h' || a === '--help') return 'usage: section [--plain] <' + SECTIONS.join('|') + '>\n';
      else if (a === '-l' || a === '--list') return SECTIONS.join('\n') + '\n';
      else names.push(a);
    }
    if (names.length !== 1) return fail(ctx, 'usage: section [--plain] <' + SECTIONS.join('|') + '>', 2);
    let name = lower(names[0]).replace(/^\.\//, '');
    name = SECTION_ALIAS[name] || name;
    if (!SECTIONS.includes(name)) {
      const guess = nearest(name, SECTIONS);
      return fail(ctx, 'section: ' + printable(names[0]).slice(0, 40) + ': unknown section' + (guess ? '; did you mean ' + guess + '?' : ' (' + SECTIONS.join(', ') + ')'));
    }
    const entry = await sectionModel(name);
    if (!alive) return { exitCode: 1 };
    if (!entry) return fail(ctx, 'section: ' + name + ': no content in this build');
    await linksWithin(1500);
    const extra = await extraLinks();
    const color = !plain && ctx.isTTY && !(ctx.env && ctx.env.NO_COLOR);
    const cols = ctx.isTTY && ctx.cols > 0 ? ctx.cols : 80;
    const width = Math.min(cols, 104);
    const lines = renderAnsi(entry.model, { width, color, hint: namer(extra), link: linkFor });
    if (entry.from !== 'live') {
      const note = [''];
      for (const word of 'from the copy bundled with the page (the live site did not answer)'.split(' ')) {
        const last = note[note.length - 1];
        if (last && last.length + 1 + word.length > Math.max(20, width - 4)) note.push(word);
        else note[note.length - 1] = last ? last + ' ' + word : word;
      }
      lines.splice(lines.length - 1, 0, '', ...note.map((t) => '  ' + (color ? '\x1b[2m' : '') + t + (color ? '\x1b[0m' : '')));
    }
    let still = false;
    try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
    const w = ctx.stdout.getWriter();
    try {
      if (!color || still) {
        await w.write(lines.join('\n') + '\n');
      } else {
        const pause = Math.max(2, Math.min(14, Math.floor(280 / Math.max(1, lines.length))));
        for (const line of lines) {
          if (!alive || (ctx.signal && ctx.signal.aborted)) break;
          await w.write(line + '\n');
          await sleep(pause);
        }
      }
    } catch (_) {
    } finally {
      try { w.releaseLock(); } catch (_) {}
    }
    return 0;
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
      open,
      section
    },
    deliver: release,
    describe(uri) {
      const hit = alive ? known(uri) : null;
      return hit ? hit.name + ' (' + shown(hit.target) + ')' : '';
    },
    follow(uri) {
      if (!alive) return false;
      const hit = known(uri);
      if (!hit) return false;
      const now = Date.now();
      const recent = (stamps.get('click') || []).filter((t) => now - t < 15000);
      if (recent.length >= 4 || (recent.length && now - recent[recent.length - 1] < 800)) return false;
      recent.push(now);
      stamps.set('click', recent);
      const section = sectionOf(hit.target);
      if (section) {
        if (typeof window.navigateToSection !== 'function') return false;
        env.minimize();
        setTimeout(() => { try { window.navigateToSection(section, 'none'); } catch (_) {} }, 420);
        return true;
      }
      return newTab(hit.target) === 'ok';
    },
    close() {
      alive = false;
      release(null);
    }
  };
}
