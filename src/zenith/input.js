const MOVE_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, 1], KeyW: [0, 1],
  ArrowDown: [0, -1], KeyS: [0, -1]
};
const FIRE_KEYS = new Set(['KeyJ', 'KeyZ']);
const BLAST_KEYS = new Set(['Space', 'KeyX']);
const FOCUS_KEYS = new Set(['ShiftLeft', 'ShiftRight']);
const PAUSE_KEYS = new Set(['Escape', 'KeyP']);

const PAD_A = 1 << 0;
const PAD_B = 1 << 1;
const PAD_X = 1 << 2;
const PAD_LB = 1 << 4;
const PAD_RB = 1 << 5;
const PAD_LT = 1 << 6;
const PAD_RT = 1 << 7;
const PAD_START = 1 << 9;
const PAD_UP = 1 << 12;
const PAD_DOWN = 1 << 13;
const PAD_LEFT = 1 << 14;
const PAD_RIGHT = 1 << 15;

function clampUnit(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

export function createInput({ canvas, blastButton, focusButton, onGesture, onDevice, signal }) {
  const opt = (o) => Object.assign({ signal }, o || {});
  const keys = new Set();
  const snap = {
    mode: 'none',
    aimX: 0,
    aimY: 0,
    moveX: 0,
    moveY: 0,
    fire: false,
    focus: false,
    dragging: false,
    dragX: 0,
    dragY: 0,
    dragBegan: false,
    fireTap: false,
    blast: false,
    pause: false,
    mute: false,
    confirm: false,
    focusTap: false,
    focusButton: false
  };

  let enabled = false;
  let mouseFire = false;
  let mouseFocus = false;
  let mouseAnchorX = -1;
  let mouseAnchorY = -1;
  let steerId = null;
  let steerStartX = 0;
  let steerStartY = 0;
  let steerX = 0;
  let steerY = 0;
  const extraTouches = new Set();
  let focusButtonHeld = false;
  let padPrev = 0;

  let edgeFire = false;
  let edgeBlast = false;
  let edgePause = false;
  let edgeMute = false;
  let edgeConfirm = false;
  let edgeFocusTap = false;
  let edgeDrag = false;

  const gesture = () => { try { onGesture(); } catch (_) {} };
  const device = (kind) => { try { onDevice(kind); } catch (_) {} };

  function setAim(clientX, clientY) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    snap.aimX = (clientX / w) * 2 - 1;
    snap.aimY = -((clientY / h) * 2 - 1);
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    const isMove = Object.prototype.hasOwnProperty.call(MOVE_KEYS, code);
    const isGameKey = isMove || FIRE_KEYS.has(code) || BLAST_KEYS.has(code) || FOCUS_KEYS.has(code);
    if (enabled && isGameKey) e.preventDefault();
    gesture();
    keys.add(code);
    if (e.repeat) return;
    if (isMove || FIRE_KEYS.has(code)) {
      if (isMove) {
        snap.mode = 'keys';
        mouseAnchorX = -1;
      }
      device('keys');
    }
    if (FIRE_KEYS.has(code)) edgeFire = true;
    if (BLAST_KEYS.has(code)) edgeBlast = true;
    if (PAUSE_KEYS.has(code)) {
      edgePause = true;
      if (code === 'Escape') e.preventDefault();
    }
    if (code === 'KeyM') edgeMute = true;
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onPointerMove(e) {
    if (e.pointerType === 'mouse') {
      if (!(e.buttons & 1)) mouseFire = false;
      if (!(e.buttons & 2)) mouseFocus = false;
      if (enabled && e.target === canvas) {
        if ((e.buttons & 2) && !mouseFocus) mouseFocus = true;
        if ((e.buttons & 1) && !mouseFire) {
          mouseFire = true;
          edgeFire = true;
        }
      }
      setAim(e.clientX, e.clientY);
      if (mouseAnchorX < 0) {
        mouseAnchorX = e.clientX;
        mouseAnchorY = e.clientY;
      }
      const travel = Math.abs(e.clientX - mouseAnchorX) + Math.abs(e.clientY - mouseAnchorY);
      const threshold = snap.mode === 'keys' || snap.mode === 'pad' ? 8 : 1;
      if (travel >= threshold && snap.mode !== 'mouse') {
        snap.mode = 'mouse';
        device('mouse');
      }
      if (snap.mode === 'mouse') {
        mouseAnchorX = e.clientX;
        mouseAnchorY = e.clientY;
      }
      return;
    }
    if (e.pointerId === steerId) {
      steerX = e.clientX;
      steerY = e.clientY;
    }
  }

  function onCanvasPointerDown(e) {
    gesture();
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      setAim(e.clientX, e.clientY);
      if (snap.mode === 'none' || snap.mode === 'touch') snap.mode = 'mouse';
      device('mouse');
      if (e.button === 0) {
        mouseFire = true;
        edgeFire = true;
      } else if (e.button === 2) {
        mouseFocus = true;
      }
      return;
    }
    e.preventDefault();
    device('touch');
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (steerId === null) {
      steerId = e.pointerId;
      steerStartX = steerX = e.clientX;
      steerStartY = steerY = e.clientY;
      edgeDrag = true;
      edgeFire = true;
      snap.mode = 'touch';
    } else if (e.pointerId !== steerId) {
      extraTouches.add(e.pointerId);
    }
  }

  function onPointerEnd(e) {
    if (e.pointerType === 'mouse') {
      if (!(e.buttons & 1)) mouseFire = false;
      if (!(e.buttons & 2)) mouseFocus = false;
      return;
    }
    if (e.pointerId === steerId) {
      steerId = null;
      const next = extraTouches.values().next();
      if (!next.done) {
        extraTouches.delete(next.value);
        steerId = next.value;
        edgeDrag = true;
        steerStartX = steerX;
        steerStartY = steerY;
      }
    } else {
      extraTouches.delete(e.pointerId);
    }
  }

  function bindButton(el, down, up) {
    if (!el) return;
    let held = false;
    el.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      gesture();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      held = true;
      el.classList.add('active');
      down();
    }, opt());
    const release = () => {
      if (!held) return;
      held = false;
      el.classList.remove('active');
      if (up) up();
    };
    el.addEventListener('pointerup', release, opt());
    el.addEventListener('pointercancel', release, opt());
    el.addEventListener('lostpointercapture', release, opt());
    el.addEventListener('click', (e) => e.preventDefault(), opt());
    el.addEventListener('contextmenu', (e) => e.preventDefault(), opt());
  }

  bindButton(blastButton, () => { edgeBlast = true; }, null);
  bindButton(focusButton, () => { focusButtonHeld = true; edgeFocusTap = true; }, () => { focusButtonHeld = false; });

  window.addEventListener('keydown', onKeyDown, opt({ capture: true }));
  window.addEventListener('keyup', onKeyUp, opt({ capture: true }));
  window.addEventListener('pointermove', onPointerMove, opt({ passive: true }));
  window.addEventListener('pointerup', onPointerEnd, opt());
  window.addEventListener('pointercancel', onPointerEnd, opt());
  canvas.addEventListener('pointerdown', onCanvasPointerDown, opt());
  canvas.addEventListener('lostpointercapture', onPointerEnd, opt());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opt());
  window.addEventListener('blur', () => reset(), opt());
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); }, opt());

  function readPad() {
    if (!navigator.getGamepads) return null;
    let pads;
    try { pads = navigator.getGamepads(); } catch (_) { return null; }
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) return p;
    }
    return null;
  }

  function frame() {
    let padX = 0;
    let padY = 0;
    let mask = 0;
    const pad = readPad();
    if (pad) {
      const ax = pad.axes[0] || 0;
      const ay = pad.axes[1] || 0;
      const mag = Math.hypot(ax, ay);
      if (mag > 0.2) {
        const k = Math.min(1, (mag - 0.2) / 0.75) / mag;
        padX = ax * k;
        padY = -ay * k;
      }
      for (let i = 0; i < pad.buttons.length && i < 16; i++) {
        const b = pad.buttons[i];
        if (b && (b.pressed || b.value > 0.5)) mask |= 1 << i;
      }
      if (mask & PAD_LEFT) padX -= 1;
      if (mask & PAD_RIGHT) padX += 1;
      if (mask & PAD_UP) padY += 1;
      if (mask & PAD_DOWN) padY -= 1;
      padX = clampUnit(padX);
      padY = clampUnit(padY);
      const pressed = mask & ~padPrev;
      if (pressed || padX !== 0 || padY !== 0) {
        if (snap.mode !== 'pad') {
          snap.mode = 'pad';
          mouseAnchorX = -1;
        }
        device('pad');
      }
      if (pressed & (PAD_A | PAD_RT)) edgeFire = true;
      if (pressed & (PAD_B | PAD_X)) edgeBlast = true;
      if (pressed & PAD_START) edgePause = true;
      if (pressed & PAD_A) edgeConfirm = true;
    }
    padPrev = mask;

    let kx = 0;
    let ky = 0;
    let keyFire = false;
    let keyFocus = false;
    for (const code of keys) {
      const v = MOVE_KEYS[code];
      if (v) { kx += v[0]; ky += v[1]; }
      if (FIRE_KEYS.has(code)) keyFire = true;
      if (FOCUS_KEYS.has(code)) keyFocus = true;
    }

    snap.moveX = clampUnit(kx + padX);
    snap.moveY = clampUnit(ky + padY);
    snap.fire = mouseFire || keyFire || steerId !== null || !!(mask & (PAD_A | PAD_RT));
    snap.focus = mouseFocus || keyFocus || extraTouches.size > 0 || !!(mask & (PAD_LT | PAD_LB | PAD_RB));
    snap.focusButton = focusButtonHeld;
    snap.dragging = steerId !== null;
    snap.dragX = steerX - steerStartX;
    snap.dragY = steerY - steerStartY;

    snap.fireTap = edgeFire;
    snap.blast = edgeBlast;
    snap.pause = edgePause;
    snap.mute = edgeMute;
    snap.confirm = edgeConfirm;
    snap.focusTap = edgeFocusTap;
    snap.dragBegan = edgeDrag;
    edgeFire = edgeBlast = edgePause = edgeMute = edgeConfirm = edgeFocusTap = edgeDrag = false;
    return snap;
  }

  function reset() {
    keys.clear();
    mouseFire = false;
    mouseFocus = false;
    steerId = null;
    extraTouches.clear();
    focusButtonHeld = false;
    edgeFire = edgeBlast = edgeConfirm = edgeFocusTap = edgeDrag = false;
    if (blastButton) blastButton.classList.remove('active');
    if (focusButton) focusButton.classList.remove('active');
  }

  function setEnabled(value) {
    if (enabled && !value) reset();
    enabled = !!value;
  }

  return { frame, reset, setEnabled, snap };
}
