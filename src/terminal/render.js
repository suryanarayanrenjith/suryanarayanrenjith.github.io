const U = (...cp) => String.fromCodePoint(...cp);
const span = (a, b) => U(a) + '-' + U(b);
const CONTROL = new RegExp('[' + span(0, 31) + span(127, 159) + span(0x200b, 0x200f) + span(0x2028, 0x202e) + span(0x2066, 0x2069) + U(0xfeff) + ']', 'g');

export const G = {
  h: U(0x2500), v: U(0x2502),
  tl: U(0x256d), tr: U(0x256e), bl: U(0x2570), br: U(0x256f),
  bar: U(0x258d), dia: U(0x25c6), dia2: U(0x25c8), tri: U(0x25b8), dot: U(0x00b7),
  arrow: U(0x2192), ell: U(0x2026), bullet: U(0x2022), dash: U(0x2504),
  full: U(0x2588), light: U(0x2591), lcap: U(0x2595), rcap: U(0x258f)
};
const SUP = [0x2070, 0xb9, 0xb2, 0xb3, 0x2074, 0x2075, 0x2076, 0x2077, 0x2078, 0x2079].map((c) => U(c));
const sup = (n) => String(n).split('').map((d) => SUP[+d]).join('');

const SKIP = new Set(['script', 'style', 'svg', 'img', 'noscript', 'template', 'iframe', 'canvas', 'video', 'audio', 'picture', 'source', 'input', 'select', 'textarea', 'form', 'object', 'embed', 'link', 'meta', 'dialog', 'head']);

export const clean = (s) => String(s == null ? '' : s).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();

function hidden(el) {
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true' || el.getAttribute('aria-modal') === 'true') return true;
  return /^(dialog|alertdialog)$/.test(el.getAttribute('role') || '');
}

function skip(el) {
  if (SKIP.has(el.localName) || hidden(el)) return true;
  return el.localName === 'i' && !clean(el.textContent);
}

const hrefOf = (a) => {
  const h = a && a.getAttribute('href');
  return h && h.length < 400 ? h.trim() : '';
};

const labelOf = (el) => clean(el.getAttribute('data-label') || el.getAttribute('aria-label') || el.getAttribute('title') || '');

function textOf(node) {
  let s = '';
  const visit = (n) => {
    if (n.nodeType === 3) { s += n.nodeValue; return; }
    if (n.nodeType !== 1 || skip(n)) return;
    if (n.localName === 'br') { s += ' '; return; }
    n.childNodes.forEach(visit);
  };
  visit(node);
  return clean(s);
}

function runsOf(node) {
  const raw = [];
  const push = (text, href, style) => {
    const t = String(text).replace(CONTROL, ' ');
    if (!t) return;
    const last = raw[raw.length - 1];
    if (last && last.href === href && last.style === style) last.text += t;
    else raw.push({ text: t, href, style });
  };
  const visit = (n, href, style) => {
    if (n.nodeType === 3) { push(n.nodeValue, href, style); return; }
    if (n.nodeType !== 1 || skip(n)) return;
    const t = n.localName;
    if (t === 'br') { push(' ', href, style); return; }
    if (t === 'a') {
      const h = hrefOf(n);
      n.childNodes.forEach((c) => visit(c, h || href, style));
      return;
    }
    const st = t === 'strong' || t === 'b' ? 'b' : t === 'em' || t === 'i' ? 'i' : t === 'code' ? 'c' : style;
    n.childNodes.forEach((c) => visit(c, href, st));
  };
  node.childNodes.forEach((c) => visit(c, '', ''));
  const runs = [];
  let space = true;
  for (const r of raw) {
    let t = r.text.replace(/\s+/g, ' ');
    if (space) t = t.replace(/^ /, '');
    if (!t) continue;
    space = t.endsWith(' ');
    runs.push({ text: t, href: r.href, style: r.style });
  }
  while (runs.length) {
    const last = runs[runs.length - 1];
    last.text = last.text.replace(/ $/, '');
    if (last.text) break;
    runs.pop();
  }
  return runs;
}

function soleLink(el) {
  const anchors = el.querySelectorAll('a[href]');
  if (anchors.length !== 1) return null;
  const text = textOf(el);
  const a = anchors[0];
  const label = textOf(a) || labelOf(a);
  if (!label || (text && text !== textOf(a))) return null;
  return { t: 'cta', label, href: hrefOf(a) };
}

function isLinkGrid(el) {
  const kids = [...el.children].filter((c) => !skip(c));
  return kids.length > 1 && kids.every((c) => c.localName === 'a' && hrefOf(c));
}

function collection(el, model) {
  const cards = [];
  const chips = [];
  const ctas = [];
  const list = [];
  for (const it of el.children) {
    if (skip(it)) continue;
    if (it.localName === 'a') {
      const label = textOf(it) || labelOf(it);
      if (label) chips.push({ label, href: hrefOf(it) });
      continue;
    }
    const heading = it.querySelector('h1,h2,h3,h4,h5,h6');
    if (heading || /\bcard\b/.test(it.className || '')) {
      const anchor = (heading && heading.querySelector('a[href]')) || it.querySelector('a[href]');
      const title = heading ? textOf(heading) : anchor ? textOf(anchor) : textOf(it);
      if (!title) continue;
      const desc = [...it.querySelectorAll('p')].map(textOf).filter(Boolean).join(' ');
      const preview = !!it.querySelector('[data-p4-preview]') || /previewable/.test(it.className || '');
      cards.push({ title, href: anchor ? hrefOf(anchor) : '', desc, preview });
      continue;
    }
    const sole = soleLink(it);
    if (sole) {
      if (cards.length) ctas.push(sole);
      else chips.push({ label: sole.label, href: sole.href });
      continue;
    }
    const runs = runsOf(it);
    if (runs.length) list.push(runs);
  }
  if (cards.length) model.blocks.push({ t: 'cards', items: cards });
  if (chips.length) model.blocks.push({ t: 'links', items: chips });
  ctas.forEach((c) => model.blocks.push(c));
  if (list.length) model.blocks.push({ t: 'list', items: list });
}

function walk(node, model) {
  for (const el of node.children) {
    if (skip(el)) continue;
    const t = el.localName;
    if (/^h[1-6]$/.test(t)) {
      const text = textOf(el);
      if (!text) continue;
      if (!model.title && (t === 'h1' || t === 'h2')) model.title = text;
      else model.blocks.push({ t: 'h', text });
      continue;
    }
    if (t === 'p') {
      if (/\b(tagline|subtitle|lede)\b/.test(el.className || '') && !model.tagline) {
        model.tagline = textOf(el);
        continue;
      }
      const cta = soleLink(el);
      if (cta) { model.blocks.push(cta); continue; }
      const runs = runsOf(el);
      if (runs.length) model.blocks.push({ t: 'p', runs });
      continue;
    }
    if (t === 'button') {
      const a = el.querySelector('a[href]');
      const label = a ? textOf(a) : '';
      if (label) model.blocks.push({ t: 'cta', label, href: hrefOf(a) });
      continue;
    }
    if (t === 'hr' || /\bdivider\b/.test(el.className || '')) {
      if (model.blocks.length) model.blocks.push({ t: 'rule' });
      continue;
    }
    if (t === 'ul' || t === 'ol' || isLinkGrid(el)) { collection(el, model); continue; }
    if (t === 'a') {
      const label = textOf(el) || labelOf(el);
      if (label) model.blocks.push({ t: 'cta', label, href: hrefOf(el) });
      continue;
    }
    walk(el, model);
  }
}

export function parseSection(html) {
  const doc = new DOMParser().parseFromString('<!doctype html><html><body>' + String(html || '') + '</body></html>', 'text/html');
  const model = { title: '', tagline: '', blocks: [] };
  walk(doc.body, model);
  while (model.blocks.length && model.blocks[model.blocks.length - 1].t === 'rule') model.blocks.pop();
  return model;
}

export function sectionLinks(model) {
  const out = [];
  for (const b of model.blocks) {
    if (b.t === 'cards') b.items.forEach((c) => c.href && out.push({ label: c.title, href: c.href }));
    else if (b.t === 'links') b.items.forEach((c) => c.href && out.push({ label: c.label, href: c.href }));
  }
  return out;
}

function cellWidth(cp) {
  if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if ((cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
  return 1;
}

export function vw(s) {
  let n = 0;
  for (const ch of String(s)) n += cellWidth(ch.codePointAt(0));
  return n;
}

function cut(s, max) {
  let out = '';
  let w = 0;
  for (const ch of String(s)) {
    const cw = cellWidth(ch.codePointAt(0));
    if (w + cw > max) break;
    out += ch;
    w += cw;
  }
  return out;
}

function fit(s, max) {
  if (vw(s) <= max) return s;
  return max <= 1 ? cut(s, max) : cut(s, max - 1) + G.ell;
}

function tokenize(runs) {
  const tokens = [];
  let cur = null;
  for (const r of runs) {
    for (const part of r.text.split(/( +)/)) {
      if (!part) continue;
      if (/^ +$/.test(part)) {
        if (cur) { tokens.push(cur); cur = null; }
        tokens.push({ space: true, segs: [{ text: part, r }], w: part.length });
        continue;
      }
      if (!cur) cur = { segs: [], w: 0 };
      cur.segs.push({ text: part, r });
      cur.w += vw(part);
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function wrap(runs, width) {
  const lines = [];
  let line = [];
  let w = 0;
  const flush = () => {
    while (line.length && /^ +$/.test(line[line.length - 1].text)) line.pop();
    lines.push(line);
    line = [];
    w = 0;
  };
  for (const tok of tokenize(runs)) {
    if (tok.space) {
      if (line.length) { line.push(tok.segs[0]); w += tok.w; }
      continue;
    }
    if (w + tok.w > width && line.length) flush();
    for (const seg of tok.segs) {
      let text = seg.text;
      while (vw(text) > width - w) {
        const head = cut(text, Math.max(1, width - w));
        if (!head) { flush(); continue; }
        line.push({ text: head, r: seg.r });
        flush();
        text = text.slice(head.length);
      }
      if (text) { line.push({ text, r: seg.r }); w += vw(text); }
    }
  }
  if (line.length) flush();
  return lines.length ? lines : [[]];
}

export function renderAnsi(model, opts = {}) {
  const color = !!opts.color;
  const width = Math.max(30, Math.min(112, opts.width || 80));
  const hint = typeof opts.hint === 'function' ? opts.hint : () => '';
  const resolve = typeof opts.link === 'function' ? opts.link : () => '';
  const W = width - 4;
  const P = '  ';
  const sgr = (code, s) => (color && code && s ? '\x1b[' + code + 'm' + s + '\x1b[0m' : s);
  const osc = (href, s) => {
    const url = color && href ? String(resolve(href) || '') : '';
    if (!url || url.length > 512 || /[\u0000-\u001f\u007f-\u009f;]/.test(url)) return s;
    return '\x1b]8;;' + url + '\x1b\\' + s + '\x1b]8;;\x1b\\';
  };
  const STYLE = { b: '1', i: '3', c: '36', link: '4;36', ref: '2;36', '': '' };
  const out = [];
  const refs = [];
  const blank = () => { if (out.length && out[out.length - 1] !== '') out.push(''); };

  const paint = (segs) => {
    let s = '';
    let i = 0;
    while (i < segs.length) {
      const r = segs[i].r;
      let text = '';
      while (i < segs.length && segs[i].r === r) text += segs[i++].text;
      const code = r.ref ? STYLE.ref : r.href ? STYLE.link : STYLE[r.style || ''];
      s += r.href && !r.ref ? osc(r.href, sgr(code, text)) : sgr(code, text);
    }
    return s;
  };

  const withRefs = (runs) => {
    const outRuns = [];
    for (const r of runs) {
      outRuns.push(r);
      if (r.href) {
        let n = refs.findIndex((x) => x.href === r.href && x.label === clean(r.text)) + 1;
        if (!n) { refs.push({ href: r.href, label: clean(r.text) }); n = refs.length; }
        outRuns.push({ text: sup(n), ref: true });
      }
    }
    return outRuns;
  };

  const title = clean(model.title);
  if (title) {
    const upper = title.toUpperCase();
    const spaced = upper.split('').join(' ').replace(/ {3}/g, '   ');
    const head = vw(spaced) <= W - 2 ? spaced : upper;
    out.push('');
    wrap([{ text: head }], W - 2).forEach((l) => out.push(P + sgr('36', G.bar) + ' ' + sgr('1', l.map((s) => s.text).join(''))));
    if (model.tagline) {
      wrap([{ text: clean(model.tagline) }], W - 2).forEach((l) => out.push(P + sgr('36', G.bar) + ' ' + sgr('2;3', l.map((s) => s.text).join(''))));
    }
    out.push(P + sgr('2', G.h.repeat(W)));
  }

  const cta = (label, href) => {
    const h = hint(href);
    const left = sgr('36', G.tri) + ' ' + sgr('1', fit(label, W - 4));
    const used = 2 + vw(fit(label, W - 4));
    const right = h ? osc(href, sgr('1;36', 'open ' + h)) : sgr('2', href);
    const rw = vw(h ? 'open ' + h : href);
    if (used + 5 + rw <= W) out.push(P + left + '   ' + sgr('2', G.arrow) + ' ' + right);
    else { out.push(P + left); out.push(P + '  ' + sgr('2', G.arrow) + ' ' + right); }
  };

  const cards = (items) => {
    const cols = W >= 66 ? 2 : 1;
    const gap = 2;
    const cw = cols === 2 ? Math.floor((W - gap) / 2) : W;
    const inner = cw - 4;
    const box = (c) => {
      const h = hint(c.href);
      const icon = sgr('36', c.preview ? G.dia2 : G.dia);
      const badge = c.preview ? 'preview' : '';
      const room = inner - 2 - (badge ? vw(badge) + 1 : 0);
      const name = fit(c.title, Math.max(4, room));
      const pad = Math.max(0, inner - 2 - vw(name) - (badge ? vw(badge) : 0));
      const lines = [icon + ' ' + sgr('1', name) + ' '.repeat(pad) + (badge ? sgr('2;3', badge) : '')];
      const plain = [2 + vw(name) + pad + vw(badge)];
      if (c.desc) {
        wrap([{ text: clean(c.desc) }], inner - 2).slice(0, 4).forEach((l) => {
          const t = l.map((s) => s.text).join('');
          lines.push('  ' + sgr('2', t));
          plain.push(2 + vw(t));
        });
      }
      const hl = h ? 'open ' + fit(h, inner - 7) : fit(c.href || '', inner - 2);
      if (hl) {
        lines.push('  ' + (h ? osc(c.href, sgr('36', hl)) : sgr('2', hl)));
        plain.push(2 + vw(hl));
      }
      return { lines, plain };
    };
    const edge = (l, m, r) => sgr('2', l + G.h.repeat(cw - 2) + r);
    for (let i = 0; i < items.length; i += cols) {
      const row = items.slice(i, i + cols).map(box);
      const height = Math.max(...row.map((b) => b.lines.length));
      out.push(P + row.map(() => edge(G.tl, G.h, G.tr)).join(' '.repeat(gap)));
      for (let k = 0; k < height; k++) {
        out.push(P + row.map((b) => {
          const text = b.lines[k] || '';
          const w = b.plain[k] || 0;
          return sgr('2', G.v) + ' ' + text + ' '.repeat(Math.max(0, inner - w)) + ' ' + sgr('2', G.v);
        }).join(' '.repeat(gap)));
      }
      out.push(P + row.map(() => edge(G.bl, G.h, G.br)).join(' '.repeat(gap)));
    }
  };

  const chips = (items) => {
    const labelW = Math.min(18, Math.max(...items.map((c) => vw(c.label)))) + 2;
    const cell = (c) => {
      const h = hint(c.href);
      const right = h ? 'open ' + h : c.href;
      return { text: sgr('36', G.dia) + ' ' + sgr('1', fit(c.label, labelW - 2)) + ' '.repeat(Math.max(1, labelW - vw(fit(c.label, labelW - 2)))) + (h ? osc(c.href, sgr('36', right)) : sgr('2', right)), w: 2 + labelW + vw(right) };
    };
    const cells = items.map(cell);
    const widest = Math.max(...cells.map((c) => c.w));
    const cols = W >= widest * 2 + 4 ? 2 : 1;
    for (let i = 0; i < cells.length; i += cols) {
      const row = cells.slice(i, i + cols);
      out.push(P + row.map((c, k) => c.text + (k < row.length - 1 ? ' '.repeat(Math.max(2, widest + 4 - c.w)) : '')).join(''));
    }
  };

  for (const b of model.blocks) {
    if (b.t === 'rule') { blank(); out.push(P + sgr('2', G.dash.repeat(Math.min(W, 24)))); continue; }
    blank();
    if (b.t === 'h') { out.push(P + sgr('1;36', fit(b.text, W))); continue; }
    if (b.t === 'p') { wrap(withRefs(b.runs), W).forEach((l) => out.push(P + paint(l))); continue; }
    if (b.t === 'list') {
      b.items.forEach((runs) => wrap(withRefs(runs), W - 2).forEach((l, k) => out.push(P + (k ? '  ' : sgr('36', G.bullet) + ' ') + paint(l))));
      continue;
    }
    if (b.t === 'cta') { cta(b.label, b.href); continue; }
    if (b.t === 'cards') { cards(b.items); continue; }
    if (b.t === 'links') { chips(b.items); continue; }
  }

  if (refs.length) {
    blank();
    const lw = Math.min(16, Math.max(...refs.map((r) => vw(r.label)))) + 1;
    refs.forEach((r, i) => {
      const h = hint(r.href);
      const n = sup(i + 1);
      const label = fit(r.label, lw);
      out.push(P + sgr('2;36', n) + ' '.repeat(Math.max(1, 3 - vw(n))) + label + ' '.repeat(Math.max(1, lw + 1 - vw(label))) + sgr('2', G.arrow) + ' ' + (h ? osc(r.href, sgr('36', 'open ' + h)) : sgr('2', r.href)));
    });
  }
  out.push('');
  return out;
}

export function renderMarkdown(model) {
  const out = [];
  const md = (runs) => runs.map((r) => (r.href ? '[' + r.text + '](' + r.href + ')' : r.style === 'b' ? '**' + r.text + '**' : r.style === 'i' ? '_' + r.text + '_' : r.text)).join('');
  if (model.title) out.push('# ' + clean(model.title), '');
  if (model.tagline) out.push('_' + clean(model.tagline) + '_', '');
  for (const b of model.blocks) {
    if (b.t === 'h') out.push('## ' + b.text, '');
    else if (b.t === 'p') out.push(md(b.runs), '');
    else if (b.t === 'list') { b.items.forEach((runs) => out.push('- ' + md(runs))); out.push(''); }
    else if (b.t === 'cta') out.push('> [' + b.label + '](' + b.href + ')', '');
    else if (b.t === 'rule') out.push('---', '');
    else if (b.t === 'cards') { b.items.forEach((c) => out.push('- **' + c.title + '**' + (c.desc ? ': ' + c.desc : '') + (c.href ? ' (' + c.href + ')' : ''))); out.push(''); }
    else if (b.t === 'links') { b.items.forEach((c) => out.push('- [' + c.label + '](' + c.href + ')')); out.push(''); }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
