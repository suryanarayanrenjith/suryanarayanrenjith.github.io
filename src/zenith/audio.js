const MUTE_KEY = 'zenithApproachMuted';
export const BGM_VOLUME = 0.5;
export const MENU_VOLUME = 0.34;
export const DUCK_VOLUME = 0.12;

function readMuted() {
  try { return window.localStorage.getItem(MUTE_KEY) === '1'; } catch (_) { return false; }
}

function writeMuted(value) {
  try { window.localStorage.setItem(MUTE_KEY, value ? '1' : '0'); } catch (_) {}
}

function swallow(promise) {
  if (promise && typeof promise.catch === 'function') promise.catch(() => {});
}

export function createAudio(bgm, bgmSource) {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = readMuted();
  let bgmUsable = !!bgm;
  let bgmWanted = false;
  let bgmTarget = BGM_VOLUME;
  let bgmBlocked = false;
  let bgmHeld = false;
  let fadeRaf = 0;
  let rate = 1;
  const lastPlayed = Object.create(null);

  if (bgm) {
    bgm.volume = 0;
    bgm.muted = muted;
    const dead = () => { bgmUsable = false; };
    bgm.addEventListener('error', dead);
    if (bgmSource) bgmSource.addEventListener('error', dead);
  }

  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 16;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.9;
        master.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 2);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') swallow(ctx.resume());
    } catch (_) {
      ctx = null;
    }
    if (bgmBlocked && bgmWanted && !bgmHeld && bgmUsable && bgm.paused) {
      bgmBlocked = false;
      startBgm(900);
    }
  }

  function ready() {
    return !!ctx && !muted && ctx.state === 'running';
  }

  function throttle(name, ms) {
    const now = performance.now();
    if (lastPlayed[name] && now - lastPlayed[name] < ms) return false;
    lastPlayed[name] = now;
    return true;
  }

  function output(pan) {
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(master);
      return p;
    }
    return master;
  }

  function tone(freq, dur, type, vol, opts) {
    if (!ready()) return;
    const o = opts || {};
    const t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    const end = o.to != null ? o.to : freq * 0.25;
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.008, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(output(o.pan));
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function noise(dur, vol, opts) {
    if (!ready() || !noiseBuffer) return;
    const o = opts || {};
    const t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type || 'lowpass';
    filter.frequency.setValueAtTime(o.from || 800, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.to || 20), t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(output(o.pan));
    const offset = Math.random() * Math.max(0, noiseBuffer.duration - dur - 0.05);
    src.start(t, offset, dur + 0.03);
  }

  const sfx = {
    fire(pan) { if (throttle('fire', 40)) tone(1200, 0.05, 'square', 0.035, { pan }); },
    spread(pan) { if (throttle('fire', 40)) tone(1400, 0.05, 'square', 0.045, { pan }); },
    hit(pan) { if (throttle('hit', 30)) tone(600, 0.05, 'square', 0.05, { pan }); },
    explode(pan, big) {
      if (!throttle('explode', 35)) return;
      noise(big ? 0.38 : 0.22, big ? 0.17 : 0.12, { pan, from: big ? 1100 : 800 });
      tone(big ? 95 : 140, big ? 0.34 : 0.18, 'triangle', big ? 0.1 : 0.06, { pan, to: 38 });
    },
    elite(pan) { tone(310, 0.12, 'triangle', 0.08, { pan }); },
    graze(pan) {
      if (!throttle('graze', 50)) return;
      tone(1600, 0.05, 'sine', 0.035, { pan });
      noise(0.16, 0.05, { pan, type: 'bandpass', from: 2400, to: 600 });
    },
    pickup(pan) {
      tone(880, 0.1, 'sine', 0.09, { pan, to: 1320 });
      tone(1320, 0.12, 'sine', 0.05, { pan, delay: 0.06, to: 1760 });
    },
    levelUp() {
      tone(440, 0.15, 'sine', 0.11, { to: 440 });
      tone(660, 0.15, 'sine', 0.11, { delay: 0.15, to: 660 });
      tone(880, 0.22, 'sine', 0.11, { delay: 0.3, to: 880 });
    },
    blast() {
      tone(220, 0.36, 'sine', 0.2, { to: 40 });
      noise(0.55, 0.17, { from: 2200, to: 30 });
      tone(55, 0.6, 'triangle', 0.12, { to: 30 });
    },
    damage(pan) {
      noise(0.3, 0.2, { pan, from: 1600 });
      tone(180, 0.25, 'sawtooth', 0.07, { pan, to: 60 });
    },
    overheat() { tone(200, 0.3, 'sawtooth', 0.08); },
    vent() { noise(0.25, 0.05, { type: 'highpass', from: 4000, to: 1200 }); },
    surgeOn() { tone(190, 0.22, 'sawtooth', 0.08); noise(0.22, 0.08); },
    surgeOff() { tone(980, 0.15, 'sine', 0.06); },
    escape(pan) { if (throttle('escape', 60)) tone(160, 0.18, 'sawtooth', 0.06, { pan }); },
    shooter(pan) { if (throttle('shooter', 45)) tone(400, 0.08, 'sawtooth', 0.04, { pan }); },
    focusOn() { tone(720, 0.12, 'sine', 0.04, { to: 360 }); },
    focusOff() { tone(360, 0.1, 'sine', 0.03, { to: 720 }); },
    pause() { tone(520, 0.06, 'sine', 0.05); },
    resume() { tone(880, 0.06, 'sine', 0.05); },
    start() {
      tone(330, 0.5, 'triangle', 0.08, { to: 990 });
      noise(0.6, 0.06, { type: 'bandpass', from: 300, to: 3200 });
    },
    death() {
      noise(1.2, 0.24, { from: 2000, to: 25 });
      tone(880, 1.5, 'sine', 0.15);
      tone(110, 1.2, 'triangle', 0.14, { to: 28 });
    },
    ui() { tone(1040, 0.04, 'sine', 0.03); },
    birth() {
      tone(52, 1.8, 'sine', 0.24, { to: 30 });
      tone(196, 1.3, 'triangle', 0.05, { to: 784 });
      noise(1.5, 0.11, { type: 'bandpass', from: 160, to: 4200 });
    },
    collapse() {
      noise(1, 0.09, { type: 'bandpass', from: 3600, to: 140 });
      tone(660, 1, 'sine', 0.05, { to: 70 });
    }
  };

  function setBgmVolume(v) {
    try { bgm.volume = Math.max(0, Math.min(1, v)); } catch (_) { bgmUsable = false; }
  }

  function fadeBgm(target, ms, after) {
    cancelAnimationFrame(fadeRaf);
    if (!bgmUsable) return;
    const from = bgm.volume;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / Math.max(1, ms));
      setBgmVolume(from + (target - from) * k);
      if (k < 1) fadeRaf = requestAnimationFrame(step);
      else if (after) after();
    };
    fadeRaf = requestAnimationFrame(step);
  }

  function startBgm(ms) {
    if (bgmHeld) return;
    let p;
    try { p = bgm.play(); } catch (_) { bgmBlocked = true; return; }
    const go = () => { if (bgmWanted && !bgmHeld) fadeBgm(bgmTarget, ms); };
    if (p && typeof p.then === 'function') p.then(go, () => { bgmBlocked = true; });
    else go();
  }

  function playBgm(restart, volume, ms) {
    if (!bgmUsable) return;
    bgmWanted = true;
    bgmTarget = volume == null ? BGM_VOLUME : volume;
    cancelAnimationFrame(fadeRaf);
    if (restart) {
      try { bgm.currentTime = 0; } catch (_) {}
      setBgmVolume(0);
    }
    setRate(1);
    startBgm(ms == null ? (restart ? 700 : 400) : ms);
  }

  function setBgmLevel(volume, ms) {
    bgmTarget = volume;
    if (!bgmUsable || !bgmWanted) return;
    if (bgm.paused) startBgm(ms == null ? 500 : ms);
    else fadeBgm(volume, ms == null ? 500 : ms);
  }

  function holdBgm(on) {
    if (!bgmUsable) return;
    if (on) {
      if (bgmHeld) return;
      bgmHeld = true;
      cancelAnimationFrame(fadeRaf);
      try { bgm.pause(); } catch (_) {}
      return;
    }
    if (!bgmHeld) return;
    bgmHeld = false;
    if (bgmWanted) {
      setBgmVolume(0);
      startBgm(600);
    }
  }

  function bgmPlaying() {
    return bgmUsable && bgmWanted && !bgm.paused;
  }

  function stopBgm(ms) {
    bgmWanted = false;
    if (!bgmUsable) return;
    fadeBgm(0, ms == null ? 800 : ms, () => {
      if (!bgmWanted) {
        try { bgm.pause(); } catch (_) {}
      }
    });
  }

  function setRate(r) {
    if (!bgmUsable || r === rate) return;
    rate = r;
    try {
      bgm.preservesPitch = false;
      bgm.mozPreservesPitch = false;
      bgm.webkitPreservesPitch = false;
    } catch (_) {}
    try { bgm.playbackRate = r; } catch (_) {}
  }

  function setMuted(value) {
    muted = !!value;
    writeMuted(muted);
    if (master && ctx) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
      } catch (_) {
        master.gain.value = muted ? 0 : 0.9;
      }
    }
    if (bgm) bgm.muted = muted;
    return muted;
  }

  function toggleMuted() {
    return setMuted(!muted);
  }

  function dispose() {
    bgmWanted = false;
    cancelAnimationFrame(fadeRaf);
    if (bgm) {
      try { bgm.pause(); } catch (_) {}
      try { bgm.currentTime = 0; } catch (_) {}
    }
    if (ctx) {
      try { swallow(ctx.close()); } catch (_) {}
      ctx = null;
      master = null;
    }
  }

  return {
    unlock,
    sfx,
    playBgm,
    stopBgm,
    setBgmLevel,
    holdBgm,
    bgmPlaying,
    setRate,
    setMuted,
    toggleMuted,
    dispose,
    isMuted: () => muted
  };
}
