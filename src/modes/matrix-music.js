const MODES = [
  [0, 1, 3, 5, 7, 8, 10],
  [0, 2, 3, 5, 7, 8, 10],
  [0, 2, 3, 5, 7, 9, 10]
];
const PROGRESSIONS = [
  [0, 1, 0, -1],
  [0, -2, -1, 1],
  [0, 3, 1, -1]
];
const NAME = 'SURYANARAYANRENJITH';
const SIGIL = ['S', 'R'].map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('').split('').map(Number);
const KICKS = [
  [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1]
];
const BASSLINES = [
  [0, -1, 12, 0, -1, 12, 0, -1, 0, -1, 12, 0, -1, 12, 7, -1],
  [0, -1, 0, 12, -1, 0, 7, -1, 0, -1, 12, 0, -1, 7, 12, -1]
];
const HAT_PARTIALS = [526, 800, 842, 948, 1174, 1690];
const BELLS = [76, 79, 81, 83, 86, 88, 91, 93];
const BLIPS = [880, 1320, 1760, 2637, 3520];
const TEMPOS = [[0.35, 84], [1, 96], [2.2, 108], [4, 122]];
const LEVEL = 0.72;
const OPEN = 17000;
const WARP_BASE = 0.004;
const LOOKAHEAD = 0.3;
const TICK_MS = 30;
const UNLOCK_EVENTS = ['pointerdown', 'mousedown', 'touchend', 'keydown'];

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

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
  const noop = () => {};
  return {
    context: null,
    start: noop,
    stop: () => Promise.resolve(),
    setMuted: noop,
    isOn: () => false,
    press: noop,
    drag: noop,
    release: noop,
    ping: noop,
    setGlitch: noop,
    setSpeed: noop,
    setDensity: noop,
    setPaused: noop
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
  let held = false;
  let heldY = 0.5;
  let variation = 0;
  let mutationQueued = false;
  let stutterUntil = 0;
  let lastImpact = 0;

  const scale = () => MODES[variation % MODES.length];
  const progression = () => PROGRESSIONS[Math.floor(variation / MODES.length) % PROGRESSIONS.length];
  const degree = (d, base) => {
    const s = scale();
    return base + 12 * Math.floor(d / 7) + s[((d % 7) + 7) % 7];
  };
  const letterAt = (i) => NAME.charCodeAt(((i % NAME.length) + NAME.length) % NAME.length) - 65;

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

  function panner(value) {
    if (typeof ctx.createStereoPanner !== 'function') return gain(1);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, value));
    return p;
  }

  function lfo(freq, depth, type) {
    const l = ctx.createOscillator();
    l.type = type || 'sine';
    l.frequency.value = freq;
    const d = gain(depth);
    l.connect(d);
    l.start();
    return { osc: l, out: d };
  }

  function impulse(seconds, decay) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const pre = Math.floor(rate * 0.018);
    const buf = ctx.createBuffer(2, len, rate);
    const taps = [[0.007, 0.5], [0.013, 0.38], [0.019, 0.3], [0.029, 0.22], [0.041, 0.16]];
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = pre; i < len; i++) {
        const k = (i - pre) / (len - pre);
        const a = 0.12 + 0.8 * k;
        lp += ((Math.random() * 2 - 1) - lp) * (1 - a);
        d[i] = lp * Math.pow(1 - k, decay) * (1.4 + 2.2 * k);
      }
      for (const [at, amp] of taps) {
        const idx = Math.floor((at + ch * 0.0031) * rate);
        if (idx < len) d[idx] += (ch ? -amp : amp);
      }
    }
    return buf;
  }

  function buildGraph() {
    const master = gain(0);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.008;
    comp.release.value = 0.2;
    const air = biquad('highshelf', 9000);
    air.gain.value = 4;
    const gate = gain(1);
    const warp = ctx.createDelay(0.5);
    warp.delayTime.value = WARP_BASE;
    const tone = biquad('lowpass', OPEN, 0.5);
    tone.connect(warp);
    warp.connect(gate);
    gate.connect(air);
    air.connect(comp);
    comp.connect(limiter);
    limiter.connect(master);
    master.connect(ctx.destination);

    const reverbIn = gain(1);
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(3, 2.6);
    const reverbOut = gain(0.3);
    const reverbTone = biquad('highpass', 180);
    reverbIn.connect(reverbTone);
    reverbTone.connect(reverb);
    reverb.connect(reverbOut);
    reverbOut.connect(tone);

    const delayIn = gain(1);
    const left = ctx.createDelay(2);
    const right = ctx.createDelay(2);
    const feedback = gain(0.36);
    const damp = biquad('lowpass', 2800);
    const merge = ctx.createChannelMerger(2);
    const delayOut = gain(0.28);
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
    delayOut.connect(reverbIn);

    const bus = (level, rev, del, duckDepth) => {
      const g = gain(level);
      const duck = gain(1);
      g.connect(duck);
      duck.connect(tone);
      if (rev) {
        const s = gain(rev);
        duck.connect(s);
        s.connect(reverbIn);
      }
      if (del) {
        const s = gain(del);
        duck.connect(s);
        s.connect(delayIn);
      }
      return { input: g, duck, depth: duckDepth };
    };

    const drumBus = bus(0.8, 0.07, 0, 0);
    const drumDrive = ctx.createWaveShaper();
    drumDrive.curve = curve((x) => Math.tanh(1.6 * x) / Math.tanh(1.6));
    drumDrive.connect(drumBus.input);

    const bassBus = bus(0.25, 0, 0, 0.6);
    const bassDrive = ctx.createWaveShaper();
    bassDrive.curve = curve((x) => Math.tanh(2.2 * x) / Math.tanh(2.2));
    bassDrive.oversample = '2x';
    bassDrive.connect(bassBus.input);

    const padBus = bus(0.25, 0.6, 0, 0.42);
    const chorusL = ctx.createDelay(0.05);
    const chorusR = ctx.createDelay(0.05);
    chorusL.delayTime.value = 0.012;
    chorusR.delayTime.value = 0.017;
    const modL = lfo(0.31, 0.0028);
    const modR = lfo(0.37, 0.0032);
    modL.out.connect(chorusL.delayTime);
    modR.out.connect(chorusR.delayTime);
    const padIn = gain(1);
    const padMerge = ctx.createChannelMerger(2);
    const padDry = gain(0.7);
    padIn.connect(padDry);
    padDry.connect(padBus.input);
    padIn.connect(chorusL);
    padIn.connect(chorusR);
    chorusL.connect(padMerge, 0, 0);
    chorusR.connect(padMerge, 0, 1);
    const padWet = gain(0.55);
    padMerge.connect(padWet);
    padWet.connect(padBus.input);
    const padSweep = lfo(0.06, 520);

    const arpBus = bus(0.44, 0.22, 0.34, 0.68);
    const leadBus = bus(0.3, 0.34, 0.42, 0.75);
    const fxBus = bus(0.26, 0.45, 0.5, 0.72);
    const crush = ctx.createWaveShaper();
    crush.curve = curve((x) => Math.round(x * 6) / 6);
    crush.connect(fxBus.input);
    const impactBus = bus(0.32, 0.5, 0.25, 0);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const hatSum = gain(1 / HAT_PARTIALS.length);
    const hatOscs = HAT_PARTIALS.map((f) => {
      const h = ctx.createOscillator();
      h.type = 'square';
      h.frequency.value = f;
      h.connect(hatSum);
      h.start();
      return h;
    });
    const hatBand = biquad('bandpass', 10000, 0.9);
    const hatHigh = biquad('highpass', 7000, 0.7);
    hatSum.connect(hatBand);
    hatBand.connect(hatHigh);

    const leadA = ctx.createOscillator();
    const leadB = ctx.createOscillator();
    leadA.type = 'sawtooth';
    leadB.type = 'sawtooth';
    leadA.detune.value = -7;
    leadB.detune.value = 7;
    leadA.frequency.value = hz(64);
    leadB.frequency.value = hz(64);
    const vibrato = lfo(5.1, 5);
    vibrato.out.connect(leadA.detune);
    vibrato.out.connect(leadB.detune);
    const leadFilter = biquad('lowpass', 2300, 1.2);
    const leadAmp = gain(0);
    const leadLeft = panner(-0.42);
    const leadRight = panner(0.42);
    leadA.connect(leadLeft);
    leadB.connect(leadRight);
    leadLeft.connect(leadFilter);
    leadRight.connect(leadFilter);
    leadFilter.connect(leadAmp);
    leadAmp.connect(leadBus.input);
    leadA.start();
    leadB.start();

    return {
      master,
      tone,
      warp,
      gate,
      feedback,
      delays: [left, right],
      drums: drumDrive,
      bass: bassDrive,
      pad: padIn,
      padSweep,
      arp: arpBus.input,
      lead: { a: leadA, b: leadB, filter: leadFilter, amp: leadAmp },
      fx: fxBus.input,
      impact: impactBus.input,
      crush,
      ducks: [bassBus, padBus, arpBus, leadBus, fxBus],
      hat: hatHigh,
      persistent: [...hatOscs, leadA, leadB, modL.osc, modR.osc, padSweep.osc, vibrato.osc],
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

  function later(seconds, fn) {
    setTimeout(fn, Math.max(0, (seconds - ctx.currentTime) * 1000) + 120);
  }

  function pump(t) {
    for (const d of graph.ducks) {
      if (!d.depth) continue;
      const p = d.duck.gain;
      p.cancelScheduledValues(t);
      p.setValueAtTime(1, t);
      p.linearRampToValueAtTime(d.depth, t + 0.012);
      p.setTargetAtTime(1, t + 0.05, 0.085);
    }
  }

  function kick(t, v) {
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(158, t);
    body.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    body.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    const g = gain(0);
    env(g, t, 0.72 * v, 0.002, 0.42);
    body.connect(g);
    g.connect(graph.drums);
    body.start(t);
    body.stop(t + 0.48);
    const click = noiseSrc(t, t + 0.03);
    const hp = biquad('bandpass', 3200, 0.8);
    const cg = gain(0);
    env(cg, t, 0.26 * v, 0.001, 0.014);
    click.connect(hp);
    hp.connect(cg);
    cg.connect(graph.drums);
    pump(t);
  }

  function snare(t, v) {
    const n = noiseSrc(t, t + 0.3);
    const bp = biquad('bandpass', 1800, 0.8);
    const hp = biquad('highpass', 900);
    const g = gain(0);
    env(g, t, 0.5 * v, 0.002, 0.22);
    n.connect(bp);
    bp.connect(hp);
    hp.connect(g);
    g.connect(graph.drums);
    const tail = gain(0.35);
    g.connect(tail);
    tail.connect(graph.fx);
    const body = osc('triangle', 196, t, t + 0.2);
    body.frequency.exponentialRampToValueAtTime(158, t + 0.12);
    const bg = gain(0);
    env(bg, t, 0.3 * v, 0.002, 0.13);
    body.connect(bg);
    bg.connect(graph.drums);
    const ring = osc('sine', 330, t, t + 0.14);
    const rg = gain(0);
    env(rg, t, 0.08 * v, 0.002, 0.1);
    ring.connect(rg);
    rg.connect(graph.drums);
  }

  function hat(t, v, open) {
    const g = gain(0);
    const len = open ? 0.24 : 0.05;
    env(g, t, 0.52 * v, 0.001, len);
    graph.hat.connect(g);
    const p = panner((step % 2 ? 0.45 : -0.45) + (rnd() - 0.5) * 0.2);
    g.connect(p);
    p.connect(glitch ? graph.crush : graph.drums);
    later(t + len + 0.05, () => {
      try { graph.hat.disconnect(g); } catch (_) {}
    });
  }

  function bass(t, midi, len, bright) {
    const f0 = hz(midi);
    const saw = osc('sawtooth', f0, t, t + len + 0.05);
    const sub = osc('sine', f0, t, t + len + 0.05);
    const lp = biquad('lowpass', 120, 5);
    lp.frequency.setValueAtTime(120, t);
    lp.frequency.exponentialRampToValueAtTime(150 + 720 * bright, t + 0.012);
    lp.frequency.exponentialRampToValueAtTime(150, t + 0.22);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.006);
    g.gain.setValueAtTime(0.55, t + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const sg = gain(0.6);
    saw.connect(lp);
    lp.connect(g);
    sub.connect(sg);
    sg.connect(g);
    g.connect(graph.bass);
  }

  function pluck(t, midi, v, cutoff, place) {
    const f0 = hz(midi);
    const end = t + 0.45;
    const a = osc('square', f0, t, end);
    const b = osc('sawtooth', f0 * 1.0035, t, end);
    const s = osc('triangle', f0 / 2, t, end);
    const sg = gain(0.35);
    const lp = biquad('lowpass', cutoff, 7);
    lp.frequency.setValueAtTime(Math.min(16000, cutoff * 2.6), t);
    lp.frequency.exponentialRampToValueAtTime(cutoff, t + 0.1);
    const g = gain(0);
    env(g, t, 0.32 * v, 0.003, 0.32);
    a.connect(lp);
    b.connect(lp);
    s.connect(sg);
    sg.connect(lp);
    lp.connect(g);
    const p = panner(place);
    g.connect(p);
    p.connect(graph.arp);
  }

  function pad(t, midis, len) {
    const lp = biquad('lowpass', 1400, 0.7);
    graph.padSweep.out.connect(lp.frequency);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 1.2);
    g.gain.setValueAtTime(0.14, t + len);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 1.6);
    const end = t + len + 1.7;
    midis.forEach((m, i) => {
      [-11, 0, 11].forEach((det, j) => {
        const v = osc('sawtooth', hz(m), t, end);
        v.detune.setValueAtTime(det + (i % 2 ? 3 : -3), t);
        const p = panner((j - 1) * 0.7);
        v.connect(p);
        p.connect(lp);
      });
    });
    lp.connect(g);
    g.connect(graph.pad);
    later(end, () => {
      try { graph.padSweep.out.disconnect(lp.frequency); } catch (_) {}
    });
  }

  function leadNote(t, midi, len, v) {
    const L = graph.lead;
    const f = hz(midi);
    L.a.frequency.setTargetAtTime(f, t, 0.028);
    L.b.frequency.setTargetAtTime(f, t, 0.028);
    L.amp.gain.setTargetAtTime(0.2 * v, t, 0.035);
    L.amp.gain.setTargetAtTime(0.0001, t + len * 0.9, 0.09);
    L.filter.frequency.setTargetAtTime(1600 + 1800 * v, t, 0.08);
  }

  function drop(t, v) {
    const m = BELLS[Math.floor(rnd() * BELLS.length)];
    const end = t + 1.6;
    const a = osc('triangle', hz(m), t, end);
    const b = osc('sine', hz(m) * 2, t, end);
    const g = gain(0);
    env(g, t, 0.2 * v, 0.002, 0.9 + rnd() * 0.6);
    const g2 = gain(0.22);
    a.connect(g);
    b.connect(g2);
    g2.connect(g);
    const p = panner((rnd() * 2 - 1) * 0.85);
    g.connect(p);
    p.connect(graph.fx);
  }

  function burst(t, beat, count) {
    const n = count || 5 + Math.floor(rnd() * 6);
    const gap = beat / 8;
    for (let i = 0; i < n; i++) {
      const tt = t + i * gap;
      const blip = osc('square', BLIPS[Math.floor(rnd() * BLIPS.length)], tt, tt + 0.06);
      const bp = biquad('bandpass', 1200 + rnd() * 4000, 2.5);
      const g = gain(0);
      env(g, tt, 0.13, 0.001, 0.035);
      blip.connect(bp);
      bp.connect(g);
      const p = panner((rnd() * 2 - 1) * 0.7);
      g.connect(p);
      p.connect(graph.crush);
    }
  }

  function riser(t, len) {
    const n = noiseSrc(t, t + len);
    const bp = biquad('bandpass', 300, 3.5);
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(6500, t + len);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + len * 0.92);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(bp);
    bp.connect(g);
    g.connect(graph.fx);
  }

  function bell(t, midi, place, v) {
    const f = hz(midi);
    const end = t + 2.6;
    const car = osc('sine', f, t, end);
    const mod = osc('sine', f * 3.5, t, end);
    const depth = gain(f * 2.4);
    depth.gain.setValueAtTime(f * 2.4, t);
    depth.gain.exponentialRampToValueAtTime(1, t + 1.6);
    mod.connect(depth);
    depth.connect(car.frequency);
    const g = gain(0);
    env(g, t, 0.24 * v, 0.003, 2.2);
    car.connect(g);
    const p = panner(place);
    g.connect(p);
    p.connect(graph.impact);
  }

  function impact(t, x, y) {
    const sub = osc('sine', 92, t, t + 0.7);
    sub.frequency.exponentialRampToValueAtTime(31, t + 0.55);
    const sg = gain(0);
    env(sg, t, 0.75, 0.004, 0.6);
    sub.connect(sg);
    sg.connect(graph.drums);
    const n = noiseSrc(t, t + 0.6);
    const bp = biquad('bandpass', 7000, 2.2);
    bp.frequency.setValueAtTime(7000, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + 0.5);
    const ng = gain(0);
    env(ng, t, 0.16, 0.01, 0.48);
    n.connect(bp);
    bp.connect(ng);
    const np = panner(x * 2 - 1);
    ng.connect(np);
    np.connect(graph.impact);
    const top = Math.max(0, Math.min(BELLS.length - 5, Math.round((1 - y) * (BELLS.length - 5))));
    const place = Math.max(-0.9, Math.min(0.9, x * 2 - 1));
    [0, 2, 4].forEach((k, i) => {
      bell(t + i * 0.035, BELLS[top + k] - 12, place * (1 - i * 0.3), 1 - i * 0.18);
    });
  }

  function crash(t) {
    const n = noiseSrc(t, t + 1.8);
    const hp = biquad('highpass', 5200, 0.6);
    const g = gain(0);
    env(g, t, 0.2, 0.004, 1.6);
    n.connect(hp);
    hp.connect(g);
    g.connect(graph.impact);
  }

  function warpDip(t) {
    const w = graph.warp.delayTime;
    w.cancelScheduledValues(t);
    w.setValueAtTime(WARP_BASE, t);
    w.linearRampToValueAtTime(WARP_BASE + 0.024, t + 0.13);
    w.linearRampToValueAtTime(WARP_BASE, t + 0.72);
  }

  function stutter(t) {
    if (t < stutterUntil) return;
    const s32 = 60 / bpm / 8;
    const g = graph.gate.gain;
    g.cancelScheduledValues(t);
    for (let i = 0; i < 8; i++) g.setValueAtTime(i % 2 ? 0.1 : 1, t + i * s32);
    g.setValueAtTime(1, t + 8 * s32);
    stutterUntil = t + 8 * s32;
  }

  function cutoffTarget() {
    if (paused) return 650;
    if (held) return 240 * Math.pow(26, 1 - heldY);
    return OPEN;
  }

  function steerFilter(time) {
    if (!graph || stopped) return;
    const f = graph.tone.frequency;
    const t = ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setTargetAtTime(cutoffTarget(), t, time);
    graph.tone.Q.cancelScheduledValues(t);
    graph.tone.Q.setTargetAtTime(held ? 7.5 : 0.5, t, time);
  }

  function steerEcho(x) {
    if (!graph || stopped) return;
    const beat = 60 / bpm;
    const t = ctx.currentTime;
    const time = held ? beat * (0.5 + 0.5 * Math.max(0, Math.min(1, x))) : beat * 0.75;
    for (const d of graph.delays) d.delayTime.setTargetAtTime(time, t, 0.12);
    graph.feedback.gain.setTargetAtTime(held ? 0.6 : 0.36, t, 0.15);
  }

  function scheduleStep(t) {
    if (step === 0 && mutationQueued) {
      mutationQueued = false;
      variation += 1;
      crash(t);
    }
    const sec = section(bar);
    const beat = 60 / bpm;
    const s16 = beat / 4;
    const chord = progression()[bar % 4];
    const bright = sec === 'boot' ? 0.34 : sec === 'drop' ? 0.3 : sec === 'surge' ? 1 : 0.62;
    const drums = sec === 'rise' || sec === 'run' || sec === 'surge';
    const cycle = (bar - 4) % 24;
    if (step === 0) {
      pad(t, [chord, chord + 2, chord + 4, chord + 6].map((d) => degree(d, 52)), beat * 4);
      if (sec === 'drop' && section(bar + 1) !== 'drop') riser(t, beat * 4);
      if ((sec === 'surge' && rnd() < 0.6) || (glitch && rnd() < 0.75)) burst(t + beat * (1 + Math.floor(rnd() * 3)), beat);
    }
    if (drums) {
      if (KICKS[(bar >> 1) % 2][step]) kick(t, step === 0 ? 1 : 0.84);
      if ((sec === 'run' || sec === 'surge') && (step === 4 || step === 12)) snare(t, 1);
      if (SIGIL[step] || (sec !== 'rise' && step % 2 === 0)) hat(t, SIGIL[step] ? 0.9 : 0.45, sec === 'surge' && step === 14);
    } else if (sec === 'boot' && step === 0 && bar > 0) {
      kick(t, 0.45);
    }
    if (sec !== 'boot') {
      const b = BASSLINES[variation % 2][step];
      if (b >= 0 && (sec !== 'drop' || step % 8 === 0)) bass(t, degree(chord, 28) + b, s16 * (b === 12 ? 0.9 : 1.6), bright);
    }
    const letter = letterAt(step + bar * 5 + variation * 7);
    if (letter % (5 + (variation % 2)) !== 1) {
      const d = chord + (letter % 7) + (letter % 3 === 0 ? 7 : 0);
      const sweep = 0.6 + 0.4 * Math.sin((bar * 16 + step) / 22);
      pluck(t, degree(d, 64), step % 4 === 0 ? 1 : 0.68, 600 + 3400 * bright * sweep, (step % 2 ? 1 : -1) * (0.35 + 0.45 * Math.abs(Math.sin(step * 0.9))));
    }
    const leadOn = sec === 'surge' || sec === 'drop' || (sec === 'run' && cycle >= 8);
    if (leadOn && (step === 0 || step === 10)) {
      const l = letterAt(bar * 2 + (step ? 1 : 0) + variation * 3);
      const len = (step === 0 ? 10 : 6) * s16;
      leadNote(t, degree(chord + (l % 5) + 7, 52), len, sec === 'drop' ? 0.55 : sec === 'surge' ? 1 : 0.8);
    }
    if (rnd() < 0.07 * density * (sec === 'boot' ? 1.8 : 1)) drop(t, 0.7 + rnd() * 0.3);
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
    steerFilter(0.15);
  }

  function setMuted(muted) {
    if (stopped) return;
    if (!muted) {
      start(900);
      return;
    }
    on = false;
    held = false;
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
    held = false;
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
        if (graph) {
          for (const n of graph.persistent) {
            try { n.stop(); } catch (_) {}
          }
        }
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
    if (graph) steerEcho(0.5);
  }

  const live = () => on && !stopped && graph && ctx.state === 'running';
  const clamp = (v) => Math.max(0, Math.min(1, Number(v) || 0));

  function press(x, y) {
    if (!live()) return;
    const cx = clamp(x);
    const cy = clamp(y);
    const t = ctx.currentTime + 0.005;
    held = true;
    heldY = cy;
    if (t - lastImpact > 0.12) {
      lastImpact = t;
      impact(t, cx, cy);
      warpDip(t);
      stutter(t);
      if (glitch) burst(t + 0.06, 60 / bpm, 4);
    }
    steerFilter(0.06);
    steerEcho(cx);
    if (!mutationQueued) {
      mutationQueued = true;
      const barStart = nextTime + ((16 - step) % 16) * (60 / bpm / 4);
      if (barStart - t > 0.25) riser(t, barStart - t);
    }
  }

  function drag(x, y) {
    if (!held || !live()) return;
    heldY = clamp(y);
    steerFilter(0.05);
    steerEcho(clamp(x));
  }

  function release() {
    if (!held) return;
    held = false;
    if (!graph) return;
    steerFilter(0.22);
    steerEcho(0.5);
  }

  return {
    context: ctx,
    start,
    stop,
    setMuted,
    isOn: () => on && !stopped,
    press,
    drag,
    release,
    ping(x, y) {
      press(x, y);
      setTimeout(release, 180);
    },
    setGlitch(value) { glitch = !!value; },
    setSpeed,
    setDensity(value) { density = Math.max(0.2, Math.min(3, Number(value) || 1)); },
    setPaused(value) {
      paused = !!value;
      if (graph && on) steerFilter(0.25);
    }
  };
}
