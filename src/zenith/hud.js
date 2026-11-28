function textSlot(el) {
  let node = el.firstChild;
  if (!node || node.nodeType !== 3 || node.nextSibling) {
    el.textContent = '';
    node = document.createTextNode('');
    el.appendChild(node);
  }
  let last = null;
  return (value) => {
    const s = String(value);
    if (s === last) return false;
    last = s;
    node.nodeValue = s;
    return true;
  };
}

function classSlot(el) {
  let current = '';
  return (name) => {
    const next = name || '';
    if (next === current) return;
    if (current) el.classList.remove(current);
    if (next) el.classList.add(next);
    current = next;
  };
}

function meterSlot(el) {
  let last = -1;
  const setClass = classSlot(el);
  return (fraction, state) => {
    const q = Math.round(Math.max(0, Math.min(1, fraction)) * 300) / 300;
    if (q !== last) {
      last = q;
      el.style.transform = 'scaleX(' + q + ')';
    }
    setClass(state);
  };
}

function restartAnimation(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}

function createFloats(layer, count) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'float';
    const text = document.createTextNode('');
    el.appendChild(text);
    layer.appendChild(el);
    items.push({ el, text, setClass: classSlot(el), life: 0, max: 1, x: 0, y: 0, rise: 0, visible: false });
  }
  let cursor = 0;

  function spawn(x, y, label, opts) {
    const o = opts || {};
    let item = null;
    for (let i = 0; i < count; i++) {
      const candidate = items[(cursor + i) % count];
      if (candidate.life <= 0) { item = candidate; cursor = (cursor + i + 1) % count; break; }
    }
    if (!item) {
      item = items[cursor];
      cursor = (cursor + 1) % count;
    }
    item.text.nodeValue = label;
    item.setClass(o.style || '');
    item.x = x;
    item.y = y;
    item.max = item.life = o.duration || 0.8;
    item.rise = o.rise != null ? o.rise : 34;
    item.visible = true;
  }

  function update(dt) {
    for (let i = 0; i < count; i++) {
      const it = items[i];
      if (it.life <= 0) {
        if (it.visible) {
          it.visible = false;
          it.el.style.opacity = '0';
        }
        continue;
      }
      it.life -= dt;
      it.y -= it.rise * dt;
      const alpha = Math.max(0, Math.min(1, it.life / (it.max * 0.3)));
      const grow = 1 + Math.max(0, (it.life - it.max * 0.85) / (it.max * 0.15)) * 0.35;
      it.el.style.opacity = alpha.toFixed(3);
      it.el.style.transform =
        'translate3d(' + it.x.toFixed(1) + 'px,' + it.y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + grow.toFixed(3) + ')';
    }
  }

  function clear() {
    for (const it of items) it.life = 0;
    update(0);
  }

  return { spawn, update, clear };
}

export function createHud({ maxHp, root }) {
  const byId = (id) => root.querySelector('#zn-' + id);
  const body = root;
  const overlays = {
    start: byId('startScreen'),
    over: byId('overScreen'),
    pause: byId('pauseScreen')
  };

  const score = textSlot(byId('hScore'));
  const best = textSlot(byId('hBest'));
  const comboText = textSlot(byId('hCombo'));
  const rank = textSlot(byId('hRank'));
  const level = textSlot(byId('hLevel'));
  const storm = textSlot(byId('hStorm'));
  const scoreEl = byId('hScore');
  const stormEl = byId('hStorm');
  const heat = meterSlot(byId('heatFill'));
  const blast = meterSlot(byId('blastFill'));
  const focus = meterSlot(byId('focusFill'));
  const approach = meterSlot(byId('approachFill'));

  const livesEl = byId('hLives');
  const pips = [];
  for (let i = 0; i < maxHp; i++) {
    const pip = document.createElement('span');
    pip.className = 'life-pip';
    livesEl.appendChild(pip);
    pips.push(pip);
  }
  let livesShown = -1;

  const bannerEl = byId('banner');
  const bannerTitle = textSlot(byId('bannerTitle'));
  const bannerSub = textSlot(byId('bannerSub'));

  const comboEl = byId('combo');
  const comboValueEl = byId('comboValue');
  const comboValue = textSlot(comboValueEl);
  const comboBar = byId('comboBar');
  let comboShown = 0;
  let comboBarLast = -1;

  const powerups = {};
  for (const el of root.querySelectorAll('#zn-powerups .pu')) {
    powerups[el.dataset.pu] = {
      el,
      time: textSlot(el.querySelector('.pu-time')),
      on: false,
      low: false
    };
  }

  const btnBlast = byId('btnBlast');
  const btnFocus = byId('btnFocus');
  const touchControls = byId('touch-controls');
  const hint = byId('mobile-hint');
  const hintText = textSlot(hint);
  const bootEl = byId('bootStatus');
  const startBtn = byId('startBtn');
  const cheatSheet = byId('controlsCheatSheet');
  const floats = createFloats(byId('fxLayer'), 32);

  let lastScore = 0;
  let hintTimer = 0;
  let touchState = '';

  function setMode(mode) {
    body.classList.toggle('is-playing', mode === 'playing');
    body.classList.toggle('is-paused', mode === 'paused');
    body.classList.toggle('is-menu', mode === 'menu');
    body.classList.toggle('is-over', mode === 'over');
    body.classList.toggle('is-dying', mode === 'dying');
    if (mode === 'playing') restartAnimation(touchControls, 'visible');
  }

  function showOverlay(name) {
    for (const key in overlays) {
      const el = overlays[key];
      const on = key === name;
      el.classList.toggle('hidden', !on);
      el.inert = !on;
      el.setAttribute('aria-hidden', on ? 'false' : 'true');
    }
    const active = document.activeElement;
    if (active && root.contains(active) && typeof active.blur === 'function') {
      const host = name ? overlays[name] : null;
      if (!host || !host.contains(active)) active.blur();
    }
  }

  function focusPrimary(name) {
    const el = overlays[name];
    if (!el) return;
    const btn = el.querySelector('.btn:not(:disabled)');
    if (btn) {
      try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); }
    }
  }

  function setBoot(text, state) {
    if (!bootEl) return;
    bootEl.textContent = text;
    bootEl.className = 'boot-status' + (state ? ' ' + state : '');
    if (state === 'ready' && startBtn) startBtn.disabled = false;
  }

  function setTouchUI(isTouch) {
    body.classList.toggle('touch', isTouch);
    body.classList.toggle('no-touch', !isTouch);
  }

  function renderControls(kind) {
    if (!cheatSheet) return;
    const rows = kind === 'touch' ? [
      ['Drag', 'Steer &middot; relative'],
      ['Hold', 'Fire'],
      ['Two fingers', 'Focus'],
      ['Blast button', 'Clear field'],
      ['Focus button', 'Slow time'],
      ['Pause icon', 'Pause']
    ] : kind === 'pad' ? [
      ['Left stick', 'Steer'],
      ['A &middot; RT', 'Fire'],
      ['B &middot; X', 'Blast'],
      ['LT &middot; LB', 'Focus'],
      ['Start', 'Pause']
    ] : [
      ['Mouse / WASD', 'Steer'],
      ['Click / J', 'Fire &middot; hold'],
      ['Space', 'Blast'],
      ['Shift / R-mouse', 'Focus'],
      ['Esc / P', 'Pause'],
      ['M', 'Sound']
    ];
    const touchClass = kind === 'touch' ? ' touch' : '';
    cheatSheet.innerHTML = rows.map(([k, l]) =>
      '<span class="controls-key' + touchClass + '">' + k + '</span><span class="controls-label">' + l + '</span>'
    ).join('');
  }

  function setHint(text) {
    hintText(text);
  }

  function flashHint(seconds) {
    hint.classList.add('show');
    hintTimer = seconds;
  }

  function setMuted(muted) {
    for (const chip of root.querySelectorAll('[data-action="mute"] .chip-state')) {
      chip.textContent = muted ? 'Off' : 'On';
    }
  }

  function announce(title, sub) {
    bannerTitle(title);
    bannerSub(sub || '');
    restartAnimation(bannerEl, 'show');
  }

  function update(s, dt) {
    if (score(s.score)) {
      if (s.score < lastScore) restartAnimation(scoreEl, 'score-loss');
      else if (s.score - lastScore >= 100) restartAnimation(scoreEl, 'bump');
      lastScore = s.score;
    }
    best(s.best);
    comboText(s.combo);
    rank(s.rank);
    level(s.level);
    if (livesShown !== s.hp) {
      livesShown = s.hp;
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < s.hp);
    }
    heat(s.heat / 100,s.overheated ? 'overheat' : s.heat > 70 ? 'hot' : '');
    blast(s.blast / 100, s.blast >= 100 ? 'full' : '');
    focus(s.focus / 100, s.focusActive ? 'engaged' : '');
    approach(s.approach, s.approach >= 0.999 ? 'full' : '');
    storm(s.storm ? 'Zenith Surge · ×1.5' : 'Calm');
    stormEl.classList.toggle('is-storm', s.storm);

    if (s.combo >= 2) {
      if (comboValue(s.combo + '')) {
        if (s.combo > comboShown) restartAnimation(comboValueEl, 'pop');
      }
      comboEl.classList.add('on');
      const frac = Math.round(Math.max(0, Math.min(1, s.comboFrac)) * 100) / 100;
      if (frac !== comboBarLast) {
        comboBarLast = frac;
        comboBar.style.transform = 'scaleX(' + frac + ')';
      }
    } else if (comboShown >= 2) {
      comboEl.classList.remove('on');
      comboBar.style.transform = 'scaleX(0)';
      comboBarLast = 0;
    }
    comboShown = s.combo;

    setPowerup('focus', s.focusActive ? s.focus / 30 : 0, false);
    setPowerup('rapid', s.rapid, true);
    setPowerup('spread', s.spread, true);
    setPowerup('shield', s.shield, true);

    if (s.touch) {
      const blastPct = Math.round(s.blast);
      const focusPct = Math.round(s.focus);
      const key = blastPct + '|' + focusPct + '|' + (s.focusActive ? 1 : 0);
      if (key !== touchState) {
        touchState = key;
        btnBlast.style.setProperty('--charge', blastPct);
        btnBlast.classList.toggle('ready', s.blast >= 100);
        btnBlast.classList.toggle('cooling', s.blast < 100);
        btnFocus.style.setProperty('--charge', focusPct);
        btnFocus.classList.toggle('ready', s.focus > 40);
        btnFocus.classList.toggle('engaged', s.focusActive);
        btnFocus.classList.toggle('disabled', s.focus < 5 && !s.focusActive);
      }
    }

    if (hintTimer > 0) {
      hintTimer -= dt;
      if (hintTimer <= 0) hint.classList.remove('show');
    }
  }

  function setPowerup(name, seconds, showTime) {
    const p = powerups[name];
    if (!p) return;
    const on = seconds > 0;
    if (on !== p.on) {
      p.on = on;
      p.el.classList.toggle('on', on);
    }
    if (!on) return;
    p.time(showTime ? seconds.toFixed(1) + 's' : Math.round(seconds * 30) + '%');
    const low = showTime && seconds < 1.2;
    if (low !== p.low) {
      p.low = low;
      p.el.classList.toggle('low', low);
    }
  }

  function resetRun() {
    lastScore = 0;
    livesShown = -1;
    comboShown = 0;
    touchState = '';
    comboEl.classList.remove('on');
    comboBar.style.transform = 'scaleX(0)';
    for (const key in powerups) setPowerup(key, 0, false);
    floats.clear();
  }

  function fillPause(s) {
    byId('pScore').textContent = s.score;
    byId('pLevel').textContent = s.level;
    byId('pTime').textContent = formatClock(s.timeMs);
    byId('pReason').textContent = s.reason || 'Awaiting your signal';
  }

  function fillOver(s) {
    byId('oScore').textContent = s.score;
    byId('oBest').textContent = s.best;
    byId('oLevel').textContent = s.level;
    byId('oGraze').textContent = s.grazes;
    byId('oEscapes').textContent = s.escapes;
    byId('oTime').textContent = formatClock(s.timeMs);
    byId('oMaxCombo').textContent = s.maxCombo;
    byId('oRank').textContent = s.rank;
    byId('oReason').textContent = s.reason;
    byId('oNewBest').hidden = !s.isNew;
  }

  function setActive(el, on) {
    el.classList.toggle('active', on);
  }

  return {
    setMode,
    showOverlay,
    focusPrimary,
    setBoot,
    setTouchUI,
    renderControls,
    setHint,
    flashHint,
    setMuted,
    announce,
    update,
    resetRun,
    fillPause,
    fillOver,
    floats,
    setActive,
    elements: { btnBlast, btnFocus, startBtn }
  };
}
