const SCALE = [0, 1, 3, 5, 7, 8, 10];
const NAME = 'SURYANARAYANRENJITH';
const SIGIL = ['S', 'R'].map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('').split('').map(Number);
const PROGRESSION = [0, 1, 0, -1];
const KICKS = [
  [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1]
];
const BASSLINE = [0, -1, 12, 0, -1, 12, 0, -1, 0, -1, 12, 0, -1, 12, 7, -1];
const DROPS = [76, 79, 81, 83, 86, 88, 91, 93];
const BLIPS = [880, 1320, 1760, 2637, 3520];
const TEMPOS = [[0.35, 84], [1, 96], [2.2, 108], [4, 122]];
const LEVEL = 0.68;
const LOOKAHEAD = 0.3;
const TICK_MS = 30;
const UNLOCK_EVENTS = ['pointerdown', 'mousedown', 'touchend', 'keydown'];

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const degree = (d, base) => base + 12 * Math.floor(d / 7) + SCALE[((d % 7) + 7) % 7];

function section(bar) {
  if (bar < 4) return 'boot';
  const c = (bar - 4) % 24;
  if (c < 4) return 'rise';
  if (c < 16) return 'run';
  if (c < 20) return 'drop';
  return 'surge';
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function curve(fn) {
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1);
  return c;
}

function inert() {
  return {
    context: null,
    start() {},
    stop() { return Promise.resolve(); },
    setMuted() {},
    isOn: () => false,
    ping() {},
    setGlitch() {},
    setSpeed() {},
    setDensity() {},
    setPaused() {}
  };
}

export function createMatrixScore(opts) {
  const o = opts || {};
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let ctx = o.context || null;
  if (!ctx && Ctx) {
    try { ctx = new Ctx(); } catch (_) { ctx = null; }
  }
  if (!ctx) return inert();

  const rnd = mulberry((Date.now() ^ (performance.now() * 1000)) >>> 0);
  let graph = null;
  let timer = 0;
  let on = false;
  let stopped = false;
  let unlockArmed = false;
  let bar = 0;
  let step = 0;
  let nextTime = 0;
  let bpm = 96;
  let density = 1;
  let glitch = false;
  let paused = false;

  function gain(value) {
    const g = ctx.createGain();
    g.gain.value = value === undefined ? 1 : value;
    return g;
  }

  function biquad(type, freq, q) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    if (q !== undefined) f.Q.value = q;
    return f;
  }

  function impulse(seconds, decay) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function buildGraph() {
    const master = gain(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.006;
    comp.release.value = 0.22;
    const tone = biquad('lowpass', 18000, 0.4);
    tone.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    const reverbIn = gain(1);
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(2.6, 3.2);
    const reverbOut = gain(0.34);
    reverbIn.connect(reverb);
    reverb.connect(reverbOut);
    reverbOut.connect(tone);

    const delayIn = gain(1);
    const left = ctx.createDelay(2);
    const right = ctx.createDelay(2);
    const feedback = gain(0.36);
    const damp = biquad('lowpass', 2800);
    const merge = ctx.createChannelMerger(2);
    const delayOut = gain(0.3);
    const beat = 60 / bpm;
    left.delayTime.value = beat * 0.75;
    right.delayTime.value = beat * 0.75;
    delayIn.connect(left);
    left.connect(right);
    right.connect(damp);
    damp.connect(feedback);
    feedback.connect(left);
    left.connect(merge, 0, 0);
    right.connect(merge, 0, 1);
    merge.connect(delayOut);
    delayOut.connect(tone);

    const bus = (level, rev, del) => {
      const g = gain(level);
      g.connect(tone);
      if (rev) {
        const s = gain(rev);
        g.connect(s);
        s.connect(reverbIn);
      }
      if (del) {
        const s = gain(del);
        g.connect(s);
        s.connect(delayIn);
      }
      return g;
    };

    const bassBus = bus(0.42, 0, 0);
    const drive = ctx.createWaveShaper();
    drive.curve = curve((x) => Math.tanh(2.2 * x) / Math.tanh(2.2));
    drive.oversample = '2x';
    drive.connect(bassBus);

    const fx = bus(0.26, 0.45, 0.5);
    const crush = ctx.createWaveShaper();
    crush.curve = curve((x) => Math.round(x * 6) / 6);
    crush.connect(fx);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    return {
      master,
      tone,
      delays: [left, right],
      drums: bus(0.78, 0.08, 0),
      bass: drive,
      arp: bus(0.26, 0.22, 0.34),
      pad: bus(0.2, 0.55, 0),
      fx,
      crush,
      noise
    };
  }

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function osc(type, freq, t, end) {
    const n = ctx.createOscillator();
    n.type = type;
    n.frequency.setValueAtTime(freq, t);
    n.start(t);
    n.stop(end);
    return n;
  }

  function noiseSrc(t, end) {
    const s = ctx.createBufferSource();
    s.buffer = graph.noise;
    s.loop = true;
    s.start(t, rnd() * 1.5);
    s.stop(end);
    return s;
  }

  function pan(node, value) {
    if (typeof ctx.createStereoPanner !== 'function') return node;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, value));
    node.connect(p);
    return p;
  }

  function kick(t, v) {
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(150, t);
    o1.frequency.exponentialRampToValueAtTime(43, t + 0.13);
    const g = gain(0);
    env(g, t, 0.9 * v, 0.003, 0.4);
    o1.connect(g);
    g.connect(graph.drums);
    o1.start(t);
    o1.stop(t + 0.46);
    const click = noiseSrc(t, t + 0.03);
    const hp = biquad('highpass', 2500);
    const cg = gain(0);
    env(cg, t, 0.22 * v, 0.001, 0.012);
    click.connect(hp);
    hp.connect(cg);
    cg.connect(graph.drums);
  }

  function snare(t, v) {
    const n = noiseSrc(t, t + 0.26);
    const bp = biquad('bandpass', 1900, 0.9);
    const g = gain(0);
    env(g, t, 0.55 * v, 0.002, 0.2);
    n.connect(bp);
    bp.connect(g);
    g.connect(graph.drums);
    const body = osc('triangle', 190, t, t + 0.18);
    body.frequency.exponentialRampToValueAtTime(140, t + 0.12);
    const bg = gain(0);
    env(bg, t, 0.3 * v, 0.002, 0.12);
    body.connect(bg);
    bg.connect(graph.drums);
  }

  function hat(t, v, open) {
    const n = noiseSrc(t, t + (open ? 0.26 : 0.07));
    const hp = biquad('highpass', 7600, 0.7);
    const g = gain(0);
    env(g, t, 0.26 * v, 0.001, open ? 0.2 : 0.04);
    n.connect(hp);
    hp.connect(g);
    pan(g, (rnd() - 0.5) * 0.3).connect(glitch ? graph.crush : graph.drums);
  }

  function bass(t, midi, len, bright) {
    const f0 = hz(midi);
    const saw = osc('sawtooth', f0, t, t + len + 0.05);
    const sub = osc('sine', f0, t, t + len + 0.05);
    const lp = biquad('lowpass', 120, 6);
    lp.frequency.setValueAtTime(120, t);
    lp.frequency.exponentialRampToValueAtTime(160 + 1100 * bright, t + 0.012);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.2);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.006);
    g.gain.setValueAtTime(0.55, t + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const sg = gain(0.55);
    saw.connect(lp);
    lp.connect(g);
    sub.connect(sg);
    sg.connect(g);
    g.connect(graph.bass);
  }

  function pluck(t, midi, v, cutoff, place) {
    const f0 = hz(midi);
    const a = osc('square', f0, t, t + 0.42);
    const b = osc('sawtooth', f0 * 1.0035, t, t + 0.42);
    const lp = biquad('lowpass', cutoff, 8);
    lp.frequency.setValueAtTime(cutoff * 2.4, t);
    lp.frequency.exponentialRampToValueAtTime(cutoff, t + 0.09);
    const g = gain(0);
    env(g, t, 0.36 * v, 0.003, 0.3);
    a.connect(lp);
    b.connect(lp);
    lp.connect(g);
    pan(g, place).connect(graph.arp);
  }

  function pad(t, midis, len) {
    const lp = biquad('lowpass', 600, 0.6);
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.linearRampToValueAtTime(1100, t + len * 0.6);
    lp.frequency.linearRampToValueAtTime(700, t + len);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 1.1);
    g.gain.setValueAtTime(0.16, t + len);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 1.4);
    for (const m of midis) {
      for (const det of [-8, 8]) {
        const v = osc('sawtooth', hz(m), t, t + len + 1.5);
        v.detune.setValueAtTime(det, t);
        v.connect(lp);
      }
    }
    lp.connect(g);
    g.connect(graph.pad);
  }

  function drop(t, v) {
    const m = DROPS[Math.floor(rnd() * DROPS.length)];
    const end = t + 1.5;
    const a = osc('triangle', hz(m), t, end);
    const b = osc('sine', hz(m) * 2, t, end);
    const g = gain(0);
    env(g, t, 0.22 * v, 0.002, 0.9 + rnd() * 0.5);
    const g2 = gain(0.25);
    a.connect(g);
    b.connect(g2);
    g2.connect(g);
    pan(g, (rnd() * 2 - 1) * 0.85).connect(graph.fx);
  }

  function burst(t, beat) {
    const count = 5 + Math.floor(rnd() * 6);
    const gap = beat / 8;
    for (let i = 0; i < count; i++) {
      const tt = t + i * gap;
      const o1 = osc('square', BLIPS[Math.floor(rnd() * BLIPS.length)], tt, tt + 0.06);
      const bp = biquad('bandpass', 1200 + rnd() * 4000, 2.5);
      const g = gain(0);
      env(g, tt, 0.14, 0.001, 0.035);
      o1.connect(bp);
      bp.connect(g);
      pan(g, (rnd() * 2 - 1) * 0.7).connect(graph.crush);
    }
  }

  function riser(t, len) {
    const n = noiseSrc(t, t + len);
    const bp = biquad('bandpass', 300, 3.5);
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(6500, t + len);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + len * 0.92);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(bp);
    bp.connect(g);
    g.connect(graph.fx);
  }

  function bell(t, x, y) {
    const idx = Math.max(0, Math.min(DROPS.length - 1, Math.round((1 - y) * (DROPS.length - 1))));
    const f = hz(DROPS[idx] - 12);
    const end = t + 2.2;
    const car = osc('sine', f, t, end);
    const mod = osc('sine', f * 3.5, t, end);
    const depth = gain(f * 2.2);
    depth.gain.setValueAtTime(f * 2.2, t);
    depth.gain.exponentialRampToValueAtTime(1, t + 1.4);
    mod.connect(depth);
    depth.connect(car.frequency);
    const g = gain(0);
    env(g, t, 0.3, 0.003, 1.9);
    car.connect(g);
    pan(g, x * 2 - 1).connect(graph.fx);
  }

  function scheduleStep(t) {
    const sec = section(bar);
    const beat = 60 / bpm;
    const s16 = beat / 4;
    const chord = PROGRESSION[bar % 4];
    const bright = sec === 'boot' ? 0.32 : sec === 'drop' ? 0.3 : sec === 'surge' ? 1 : 0.62;
    const drums = sec === 'rise' || sec === 'run' || sec === 'surge';
    if (step === 0) {
      pad(t, [chord, chord + 2, chord + 4].map((d) => degree(d, 52)), beat * 4);
      if (sec === 'drop' && section(bar + 1) !== 'drop') riser(t, beat * 4);
      if ((sec === 'surge' && rnd() < 0.6) || (glitch && rnd() < 0.75)) burst(t + beat * (1 + Math.floor(rnd() * 3)), beat);
    }
    if (drums) {
      if (KICKS[(bar >> 1) % 2][step]) kick(t, step === 0 ? 1 : 0.82);
      if ((sec === 'run' || sec === 'surge') && (step === 4 || step === 12)) snare(t, 1);
      if (SIGIL[step] || (sec !== 'rise' && step % 2 === 0)) hat(t, SIGIL[step] ? 0.9 : 0.4, sec === 'surge' && step === 14);
    }
    if (sec !== 'boot') {
      const b = BASSLINE[step];
      if (b >= 0 && (sec !== 'drop' || step % 8 === 0)) bass(t, degree(chord, 28) + b, s16 * (b === 12 ? 0.9 : 1.6), bright);
    }
    const letter = NAME.charCodeAt((step + bar * 5) % NAME.length) - 65;
    if (letter % 5 !== 1) {
      const d = chord + (letter % 7) + (letter % 3 === 0 ? 7 : 0);
      const sweep = 0.6 + 0.4 * Math.sin((bar * 16 + step) / 22);
      pluck(t, degree(d, 64), step % 4 === 0 ? 1 : 0.7, 380 + 2400 * bright * sweep, Math.sin(step * 0.9) * 0.35);
    }
    if (rnd() < 0.07 * density * (sec === 'boot' ? 1.6 : 1)) drop(t, 0.7 + rnd() * 0.3);
  }

  function tick() {
    if (!graph || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (nextTime < now) nextTime = now + 0.04;
    while (nextTime < now + LOOKAHEAD) {
      try { scheduleStep(nextTime); } catch (_) {}
      nextTime += 60 / bpm / 4;
      step += 1;
      if (step === 16) {
        step = 0;
        bar += 1;
      }
    }
  }

  function unlock() {
    disarmUnlock();
    if (stopped || !on) return;
    const r = ctx.resume();
    if (r && typeof r.catch === 'function') r.catch(() => {});
    nextTime = ctx.currentTime + 0.05;
  }

  function armUnlock() {
    if (unlockArmed || stopped) return;
    unlockArmed = true;
    UNLOCK_EVENTS.forEach((type) => window.addEventListener(type, unlock, true));
  }

  function disarmUnlock() {
    if (!unlockArmed) return;
    unlockArmed = false;
    UNLOCK_EVENTS.forEach((type) => window.removeEventListener(type, unlock, true));
  }

  function resumeContext() {
    if (ctx.state === 'running') return;
    try {
      const r = ctx.resume();
      if (r && typeof r.catch === 'function') r.catch(() => armUnlock());
    } catch (_) {
      armUnlock();
    }
    setTimeout(() => {
      if (on && !stopped && ctx.state !== 'running') armUnlock();
    }, 250);
  }

  function ramp(param, value, seconds) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(value, t + Math.max(0.02, seconds));
  }

  function onVisibility() {
    if (stopped || !graph) return;
    if (document.hidden) {
      const s = ctx.suspend();
      if (s && typeof s.catch === 'function') s.catch(() => {});
    } else if (on) {
      resumeContext();
      nextTime = ctx.currentTime + 0.05;
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  function start(fadeMs) {
    if (stopped) return;
    if (!graph) graph = buildGraph();
    on = true;
    resumeContext();
    if (!timer) {
      nextTime = ctx.currentTime + 0.08;
      timer = setInterval(tick, TICK_MS);
    }
    ramp(graph.master.gain, LEVEL, (fadeMs || 0) / 1000);
    ramp(graph.tone.frequency, paused ? 650 : 18000, 0.4);
  }

  function setMuted(muted) {
    if (stopped) return;
    if (!muted) {
      start(900);
      return;
    }
    on = false;
    disarmUnlock();
    if (!graph) return;
    ramp(graph.master.gain, 0, 0.45);
    setTimeout(() => {
      if (on || stopped) return;
      clearInterval(timer);
      timer = 0;
      const s = ctx.suspend();
      if (s && typeof s.catch === 'function') s.catch(() => {});
    }, 520);
  }

  function stop(fadeMs) {
    if (stopped) return Promise.resolve();
    stopped = true;
    on = false;
    disarmUnlock();
    document.removeEventListener('visibilitychange', onVisibility);
    const ms = Math.max(60, fadeMs || 0);
    if (graph && ctx.state === 'running') {
      ramp(graph.master.gain, 0, ms / 1000);
      const t = ctx.currentTime;
      graph.tone.frequency.cancelScheduledValues(t);
      graph.tone.frequency.setValueAtTime(Math.max(200, graph.tone.frequency.value), t);
      graph.tone.frequency.exponentialRampToValueAtTime(180, t + ms / 1000);
    }
    return new Promise((resolve) => {
      setTimeout(() => {
        clearInterval(timer);
        timer = 0;
        try {
          const c = ctx.close();
          if (c && typeof c.catch === 'function') c.catch(() => {});
        } catch (_) {}
        resolve();
      }, ms + 60);
    });
  }

  function setSpeed(value) {
    const v = Number(value) || 1;
    let best = TEMPOS[1];
    for (const pair of TEMPOS) if (Math.abs(pair[0] - v) < Math.abs(best[0] - v)) best = pair;
    bpm = best[1];
    if (graph) {
      const t = ctx.currentTime;
      for (const d of graph.delays) d.delayTime.setTargetAtTime((60 / bpm) * 0.75, t, 0.2);
    }
  }

  return {
    context: ctx,
    start,
    stop,
    setMuted,
    isOn: () => on && !stopped,
    ping(x, y) {
      if (!on || stopped || !graph || ctx.state !== 'running') return;
      bell(ctx.currentTime + 0.005, Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y)));
    },
    setGlitch(value) { glitch = !!value; },
    setSpeed,
    setDensity(value) { density = Math.max(0.2, Math.min(3, Number(value) || 1)); },
    setPaused(value) {
      paused = !!value;
      if (graph && on) ramp(graph.tone.frequency, paused ? 650 : 18000, 0.6);
    }
  };
}
