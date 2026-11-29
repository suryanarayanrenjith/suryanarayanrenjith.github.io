const GLYPHS = [];
for (let i = 0; i < 96; i++) GLYPHS.push(String.fromCharCode(0x30a0 + i));
for (let i = 48; i <= 57; i++) GLYPHS.push(String.fromCharCode(i));
for (let i = 65; i <= 90; i++) GLYPHS.push(String.fromCharCode(i));
'=+-*/<>[]:.'.split('').forEach((c) => GLYPHS.push(c));
const GL = GLYPHS.length;
const SIGNATURE = 'SURYANARAYAN RENJITH';
const SIGNATURE_IDX = SIGNATURE.split('').map((ch) => Math.max(0, GLYPHS.indexOf(ch === ' ' ? ':' : ch)));
const BRIGHT_STEPS = 16;
const MAX_LEN = 34;
const FS = 15;

export const MATRIX_PANEL = `
<div class="mx-panel" id="mx-panel" role="dialog" aria-label="Matrix controls" hidden>
  <span class="mx-corner tl"></span><span class="mx-corner tr"></span><span class="mx-corner bl"></span><span class="mx-corner br"></span>
  <p class="mx-eyebrow">Signal &middot; digital rain</p>
  <h2 class="mx-title">Controls</h2>
  <div class="mx-fields">
    <label class="mx-field"><span>Speed</span>
      <select id="mx-speed"><option value="0.35">Slow</option><option value="1" selected>Normal</option><option value="2.2">Fast</option><option value="4">Hyper</option></select>
    </label>
    <label class="mx-field"><span>Density</span>
      <select id="mx-density"><option value="0.55">Sparse</option><option value="1" selected>Normal</option><option value="1.7">Dense</option></select>
    </label>
    <label class="mx-field"><span>Trail</span>
      <select id="mx-trail"><option value="0.06">Long</option><option value="0.1" selected>Normal</option><option value="0.22">Short</option></select>
    </label>
  </div>
  <div class="mx-toggles">
    <button type="button" class="mx-toggle" data-mx="pause" aria-pressed="false"><span class="mx-toggle-label">Rain</span><span class="mx-state">Flowing</span><kbd>Space</kbd></button>
    <button type="button" class="mx-toggle" data-mx="glitch" aria-pressed="false"><span class="mx-toggle-label">Glitch</span><span class="mx-state">Off</span><kbd>G</kbd></button>
    <button type="button" class="mx-toggle is-on" data-mx="depth" aria-pressed="true"><span class="mx-toggle-label">Depth</span><span class="mx-state">On</span><kbd>D</kbd></button>
    <button type="button" class="mx-toggle is-on" data-mx="mouse" aria-pressed="true"><span class="mx-toggle-label">Cursor glow</span><span class="mx-state">On</span><kbd>M</kbd></button>
    <button type="button" class="mx-toggle" data-mx="sound" aria-pressed="false"><span class="mx-toggle-label">Soundtrack</span><span class="mx-state">Off</span><kbd>S</kbd></button>
    <button type="button" class="mx-toggle" data-mx="reset"><span class="mx-toggle-label">Reseed rain</span><span class="mx-state"></span><kbd>R</kbd></button>
  </div>
  <div class="mx-actions">
    <button type="button" class="mx-btn ghost" data-mx="exit"><span class="mx-btn-glyph" aria-hidden="true">&#8617;</span> Exit<kbd>Esc</kbd></button>
  </div>
</div>
<div class="mx-hints" id="mx-hints">Space pause &middot; H menu &middot; S sound &middot; G glitch &middot; D depth &middot; M cursor &middot; R reseed &middot; Click &amp; drag bends the music &middot; Esc exit</div>
`;

export function createMatrixRain({ canvas, root, light, audio, onExit, onSwitch }) {
  const ac = new AbortController();
  const signal = ac.signal;
  const ctx = canvas.getContext('2d', { alpha: false });
  const C = { speed: 1, density: 1, trail: 0.1, paused: false, glitch: false, depth: true, mouse: true };
  const reduced = (() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  })();

  let isLight = !!light;
  let W = 1;
  let H = 1;
  let dpr = 1;
  let cell = FS + 2;
  let atlas = null;
  let numCols = 0;
  let colX = null;
  let colY = null;
  let colSpd = null;
  let colLen = null;
  let colDepth = null;
  let colOpa = null;
  let symIdx = null;
  let symTick = null;
  let symIntv = null;
  let mx = -9999;
  let my = -9999;
  let reveal = 0;
  let revealTarget = 1;
  let warp = 0;
  let raf = 0;
  let prev = 0;
  let signatureTimer = 4;
  let pendingSeeds = [];
  const ripples = [];

  const ri = () => (Math.random() * GL) | 0;
  const bg = () => (isLight ? '#f5f5f5' : '#000');

  function buildAtlas() {
    cell = FS + 2;
    const oc = document.createElement('canvas');
    oc.width = Math.ceil(GL * cell * dpr);
    oc.height = Math.ceil(BRIGHT_STEPS * cell * dpr);
    const ox = oc.getContext('2d', { alpha: true });
    ox.scale(dpr, dpr);
    ox.textBaseline = 'top';
    ox.font = `${FS}px 'Courier New', monospace`;
    for (let b = 0; b < BRIGHT_STEPS; b++) {
      const t = b / (BRIGHT_STEPS - 1);
      const v = isLight ? Math.round((1 - t) * 235) : Math.round(t * 255);
      ox.fillStyle = `rgb(${v},${v},${v})`;
      for (let g = 0; g < GL; g++) ox.fillText(GLYPHS[g], g * cell, b * cell);
    }
    atlas = oc;
  }

  function resetColumn(c, initial) {
    const len = (5 + Math.random() * 28) | 0;
    colLen[c] = len;
    colSpd[c] = 0.4 + Math.random() * 1.6;
    colDepth[c] = C.depth ? 0.5 + Math.random() : 1;
    colOpa[c] = 0.45 + Math.random() * 0.55;
    colY[c] = initial
      ? (Math.random() < 0.55 ? Math.random() * H * 0.65 : -Math.random() * H * 0.9)
      : -len * FS * 1.3;
    const base = c * MAX_LEN;
    for (let r = 0; r < len; r++) {
      symIdx[base + r] = ri();
      symTick[base + r] = (Math.random() * 40) | 0;
      symIntv[base + r] = (3 + Math.random() * 20) | 0;
    }
  }

  function initColumns() {
    const spacing = Math.max(8, Math.round(FS / C.density));
    numCols = Math.ceil(W / spacing) + 1;
    colX = new Float32Array(numCols);
    colY = new Float32Array(numCols);
    colSpd = new Float32Array(numCols);
    colLen = new Uint8Array(numCols);
    colDepth = new Float32Array(numCols);
    colOpa = new Float32Array(numCols);
    const total = numCols * MAX_LEN;
    symIdx = new Uint8Array(total);
    symTick = new Uint8Array(total);
    symIntv = new Uint8Array(total);
    for (let c = 0; c < numCols; c++) {
      colX[c] = c * spacing;
      resetColumn(c, true);
    }
    applySeeds();
  }

  function applySeeds() {
    if (!pendingSeeds.length || !numCols) return;
    const spacing = W / Math.max(1, numCols - 1);
    for (const s of pendingSeeds) {
      const c = Math.max(0, Math.min(numCols - 1, Math.round(s.x / spacing)));
      colY[c] = Math.max(colY[c], s.y);
      colOpa[c] = 1;
      colSpd[c] = Math.max(colSpd[c], 1.2);
    }
    pendingSeeds = [];
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bg();
    ctx.fillRect(0, 0, W, H);
    buildAtlas();
    initColumns();
  }

  function stampSignature() {
    if (!numCols) return;
    const c = (Math.random() * numCols) | 0;
    const len = Math.min(MAX_LEN, SIGNATURE_IDX.length);
    colLen[c] = len;
    colOpa[c] = 1;
    colSpd[c] = 0.9;
    colY[c] = -2 * FS;
    const base = c * MAX_LEN;
    for (let r = 0; r < len; r++) {
      symIdx[base + r] = SIGNATURE_IDX[len - 1 - r];
      symTick[base + r] = 0;
      symIntv[base + r] = 255;
    }
  }

  function drawFrame(dt) {
    reveal += (revealTarget - reveal) * Math.min(1, dt * 0.004);
    const trail = Math.min(1, C.trail + warp * 0.25);
    ctx.globalAlpha = trail;
    ctx.fillStyle = bg();
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    const spd = C.speed * (1 + warp * 5);
    const doMouse = C.mouse && mx > -999;
    const now = performance.now();
    for (let i = ripples.length - 1; i >= 0; i--) {
      if (now - ripples[i].t > 1600) ripples.splice(i, 1);
    }

    for (let c = 0; c < numCols; c++) {
      const len = colLen[c];
      const depth = colDepth[c];
      const opa = colOpa[c] * reveal;
      const x = colX[c];
      colY[c] += colSpd[c] * depth * spd * dt * 0.06;
      const headY = colY[c];
      if (headY - len * FS > H) {
        resetColumn(c, false);
        continue;
      }
      const base = c * MAX_LEN;
      for (let r = 0; r < len; r++) {
        const sy = headY - r * FS;
        if (sy < -FS || sy > H + FS) continue;
        symTick[base + r]++;
        if (symTick[base + r] >= symIntv[base + r]) {
          symIdx[base + r] = ri();
          symTick[base + r] = 0;
        }
        const t = r / len;
        let bright;
        let alpha;
        if (r === 0) {
          bright = BRIGHT_STEPS - 1;
          alpha = opa;
        } else {
          bright = Math.round((1 - t * 0.85) * (BRIGHT_STEPS - 1));
          alpha = opa * (1 - t * 0.9);
        }
        if (doMouse) {
          const dx = x - mx;
          const dy = sy - my;
          const d2 = dx * dx + dy * dy;
          if (d2 < 14400) {
            const boost = 1 - Math.sqrt(d2) / 120;
            bright = Math.min(BRIGHT_STEPS - 1, bright + Math.round(boost * 6));
            alpha = Math.min(1, alpha + boost * 0.4);
          }
        }
        for (const rp of ripples) {
          const radius = (now - rp.t) * 0.7;
          const d = Math.hypot(x - rp.x, sy - rp.y);
          const band = Math.abs(d - radius);
          if (band < 34) {
            const k = (1 - band / 34) * (1 - (now - rp.t) / 1600);
            bright = Math.min(BRIGHT_STEPS - 1, bright + Math.round(k * 10));
            alpha = Math.min(1, alpha + k * 0.6);
          }
        }
        let ox = 0;
        let oy = 0;
        if (C.glitch && Math.random() < 0.04) {
          ox = ((Math.random() - 0.5) * 8) | 0;
          oy = ((Math.random() - 0.5) * 4) | 0;
        }
        ctx.globalAlpha = alpha;
        const gi = symIdx[base + r];
        const sx = gi * cell * dpr;
        const syA = bright * cell * dpr;
        const sw = cell * dpr;
        if (C.depth && depth !== 1) {
          const sz = cell * depth;
          ctx.drawImage(atlas, sx, syA, sw, sw, x + ox, sy + oy, sz, sz);
        } else {
          ctx.drawImage(atlas, sx, syA, sw, sw, x + ox, sy + oy, cell, cell);
        }
        if (r === 0) {
          ctx.globalAlpha = opa * 0.25;
          ctx.drawImage(atlas, sx, syA, sw, sw, x - 2, sy - 2, cell + 4, cell + 4);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (document.hidden) {
      prev = ts;
      return;
    }
    const dt = Math.min(ts - prev, 50);
    prev = ts;
    if (C.paused && warp === 0) return;
    signatureTimer -= dt / 1000;
    if (signatureTimer <= 0) {
      signatureTimer = 7 + Math.random() * 6;
      stampSignature();
    }
    drawFrame(dt);
  }

  const panel = root.querySelector('#mx-panel');
  const hints = root.querySelector('#mx-hints');

  function sync() {
    const set = (k, text, on) => {
      const b = panel.querySelector('[data-mx="' + k + '"]');
      if (!b) return;
      const state = b.querySelector('.mx-state');
      if (state) state.textContent = text;
      b.classList.toggle('is-on', !!on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    set('pause', C.paused ? 'Paused' : 'Flowing', C.paused);
    set('glitch', C.glitch ? 'On' : 'Off', C.glitch);
    set('depth', C.depth ? 'On' : 'Off', C.depth);
    set('mouse', C.mouse ? 'On' : 'Off', C.mouse);
    const sound = !!(audio && audio.isOn());
    set('sound', sound ? 'On' : 'Off', sound);
  }

  let panelOpen = false;
  function togglePanel(force) {
    panelOpen = typeof force === 'boolean' ? force : !panelOpen;
    if (panelOpen) sync();
    panel.hidden = false;
    panel.classList.toggle('open', panelOpen);
    if (!panelOpen) {
      setTimeout(() => { if (!panelOpen) panel.hidden = true; }, 320);
    }
    return panelOpen;
  }

  const actions = {
    pause() { C.paused = !C.paused; if (audio) audio.pause(C.paused); sync(); },
    glitch() { C.glitch = !C.glitch; if (audio) audio.glitch(C.glitch); sync(); },
    depth() { C.depth = !C.depth; initColumns(); sync(); },
    mouse() { C.mouse = !C.mouse; sync(); },
    sound() { if (audio) audio.toggle(); sync(); },
    reset() { initColumns(); },
    exit() { if (onExit) onExit(); },
    zenith() { if (onSwitch) onSwitch('zenith'); }
  };

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mx]');
    if (!b) return;
    const fn = actions[b.getAttribute('data-mx')];
    if (fn) fn();
  }, { signal });
  panel.querySelector('#mx-speed').addEventListener('change', (e) => { C.speed = +e.target.value; if (audio) audio.speed(C.speed); }, { signal });
  panel.querySelector('#mx-density').addEventListener('change', (e) => { C.density = +e.target.value; if (audio) audio.density(C.density); initColumns(); }, { signal });
  panel.querySelector('#mx-trail').addEventListener('change', (e) => { C.trail = +e.target.value; }, { signal });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); actions.pause(); }
    else if (k === 'h') togglePanel();
    else if (k === 'g') actions.glitch();
    else if (k === 'd') actions.depth();
    else if (k === 'm') actions.mouse();
    else if (k === 's') actions.sound();
    else if (k === 'z') actions.zenith();
    else if (k === 'r') actions.reset();
    else if (k === 'escape') { e.preventDefault(); actions.exit(); }
  }, { capture: true, signal });
  let pressing = false;
  let lastTrail = 0;
  const unit = (e) => [e.clientX / Math.max(1, W), e.clientY / Math.max(1, H)];
  window.addEventListener('pointermove', (e) => {
    mx = e.clientX;
    my = e.clientY;
    if (!pressing) return;
    if (audio) audio.drag(...unit(e));
    const now = performance.now();
    if (now - lastTrail > 140) {
      lastTrail = now;
      ripples.push({ x: e.clientX, y: e.clientY, t: now });
      if (ripples.length > 6) ripples.shift();
    }
  }, { passive: true, signal });
  document.documentElement.addEventListener('mouseleave', () => { mx = my = -9999; }, { signal });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (ripples.length > 6) ripples.shift();
    pressing = true;
    lastTrail = performance.now();
    if (audio) audio.press(...unit(e));
  }, { signal });
  const letGo = () => {
    if (!pressing) return;
    pressing = false;
    if (audio) audio.release();
  };
  window.addEventListener('pointerup', letGo, { signal });
  window.addEventListener('pointercancel', letGo, { signal });
  window.addEventListener('blur', letGo, { signal });
  let resizeQueued = false;
  window.addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; resize(); });
  }, { signal });

  sync();
  resize();
  reveal = reduced ? 1 : 0;
  prev = performance.now();
  raf = requestAnimationFrame(loop);
  setTimeout(() => { if (hints) hints.classList.add('hide'); }, 6000);

  return {
    seed(points) {
      pendingSeeds = pendingSeeds.concat(points || []);
      applySeeds();
    },
    togglePanel,
    setLight(on) {
      isLight = !!on;
      buildAtlas();
      ctx.globalAlpha = 1;
      ctx.fillStyle = bg();
      ctx.fillRect(0, 0, W, H);
    },
    drain() {
      if (panelOpen) togglePanel(false);
      if (hints) hints.classList.add('hide');
      return new Promise((resolve) => {
        revealTarget = 0;
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / 900);
          warp = k;
          if (k < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
    },
    dispose() {
      cancelAnimationFrame(raf);
      ac.abort();
      atlas = null;
    }
  };
}
