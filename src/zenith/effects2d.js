const SPARK_MAX = 700;
const CHUNK_MAX = 160;
const RING_MAX = 16;

export function createEffects2D() {
  const sx = new Float32Array(SPARK_MAX);
  const sy = new Float32Array(SPARK_MAX);
  const sz = new Float32Array(SPARK_MAX);
  const svx = new Float32Array(SPARK_MAX);
  const svy = new Float32Array(SPARK_MAX);
  const svz = new Float32Array(SPARK_MAX);
  const slife = new Float32Array(SPARK_MAX);
  const smax = new Float32Array(SPARK_MAX);
  const ssize = new Float32Array(SPARK_MAX);
  const sdrag = new Float32Array(SPARK_MAX);
  const sgain = new Float32Array(SPARK_MAX);
  let sparkCount = 0;
  let budget = 1;

  const chunks = [];
  for (let i = 0; i < CHUNK_MAX; i++) chunks.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, spin: 0, size: 0, life: 0, max: 1, shard: false });
  let chunkCount = 0;

  const rings = [];
  for (let i = 0; i < RING_MAX; i++) rings.push({ x: 0, y: 0, z: 0, r0: 0, r1: 1, life: 0, max: 1, alpha: 1 });
  let ringCursor = 0;

  const blastState = { x: 0, y: 0, z: 0, r: 0, speed: 0, maxR: 1, active: false };
  let flashLevel = 0;

  function emit(x, y, z, n, speed, lifeBase, sizeBase, o) {
    const bx = (o && o.vx) || 0;
    const by = (o && o.vy) || 0;
    const bz = (o && o.vz) || 0;
    const dragK = o && o.drag != null ? o.drag : 2.2;
    const total = Math.max(1, Math.round(n * budget * 0.7));
    for (let k = 0; k < total; k++) {
      if (sparkCount >= SPARK_MAX) return;
      const i = sparkCount++;
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - u * u));
      const s = speed * (0.25 + Math.random() * 0.75);
      sx[i] = x; sy[i] = y; sz[i] = z;
      svx[i] = Math.cos(th) * r * s + bx;
      svy[i] = Math.sin(th) * r * s + by;
      svz[i] = u * s + bz;
      smax[i] = slife[i] = lifeBase * (0.6 + Math.random() * 0.7);
      ssize[i] = sizeBase * (0.55 + Math.random() * 0.9);
      sdrag[i] = dragK;
      sgain[i] = 1;
    }
  }

  function trail(x, y, z, vx, vy, vz, lifeBase, sizeBase, brightness) {
    if (sparkCount >= SPARK_MAX) return;
    const i = sparkCount++;
    sx[i] = x; sy[i] = y; sz[i] = z;
    svx[i] = vx; svy[i] = vy; svz[i] = vz;
    smax[i] = slife[i] = lifeBase;
    ssize[i] = sizeBase;
    sdrag[i] = 0.6;
    sgain[i] = brightness == null ? 1 : brightness;
  }

  function spawnChunks(x, y, z, n, radius, o, shard) {
    const bz = (o && o.vz) || 0;
    const speed = (o && o.speed) || 5 + radius * 3;
    for (let k = 0; k < n; k++) {
      if (chunkCount >= CHUNK_MAX) return;
      const c = chunks[chunkCount++];
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = speed * (0.35 + Math.random() * 0.65);
      c.x = x + Math.cos(th) * r * radius * 0.4;
      c.y = y + Math.sin(th) * r * radius * 0.4;
      c.z = z + u * radius * 0.4;
      c.vx = Math.cos(th) * r * sp;
      c.vy = Math.sin(th) * r * sp;
      c.vz = u * sp + bz;
      c.a = Math.random() * Math.PI * 2;
      c.spin = (Math.random() - 0.5) * 14;
      c.size = radius * (0.12 + Math.random() * 0.22);
      c.max = c.life = ((o && o.life) || 1.1) * (0.6 + Math.random() * 0.6);
      c.shard = shard;
    }
  }

  function spawnRing(x, y, z, r0, r1, duration, alpha) {
    let ring = null;
    for (let i = 0; i < RING_MAX; i++) {
      const c = rings[(ringCursor + i) % RING_MAX];
      if (c.life <= 0) { ring = c; ringCursor = (ringCursor + i + 1) % RING_MAX; break; }
    }
    if (!ring) {
      ring = rings[ringCursor];
      ringCursor = (ringCursor + 1) % RING_MAX;
    }
    ring.x = x; ring.y = y; ring.z = z;
    ring.r0 = r0; ring.r1 = r1;
    ring.life = ring.max = duration;
    ring.alpha = alpha;
  }

  const sparks = {
    emit,
    trail,
    update() {},
    clear() { sparkCount = 0; },
    setBudget(v) { budget = v; }
  };

  function explode(x, y, z, radius, vz, intense) {
    emit(x, y, z, 12 + radius * 16, 8 + radius * 5, 0.55, 0.13 + radius * 0.05, { vz: vz * 0.35 });
    spawnChunks(x, y, z, Math.round(3 + radius * 5), radius, { vz: vz * 0.4 }, false);
    spawnRing(x, y, z, radius * 0.5, radius * 3.2 + 1, 0.5, intense ? 1 : 0.7);
    flashLevel = Math.max(flashLevel, intense ? 0.35 : 0.12);
  }

  function impact(x, y, z) {
    emit(x, y, z, 5, 6, 0.22, 0.1, { vz: 6 });
  }

  function update(dt) {
    let i = 0;
    while (i < sparkCount) {
      slife[i] -= dt;
      if (slife[i] <= 0) {
        const last = --sparkCount;
        sx[i] = sx[last]; sy[i] = sy[last]; sz[i] = sz[last];
        svx[i] = svx[last]; svy[i] = svy[last]; svz[i] = svz[last];
        slife[i] = slife[last]; smax[i] = smax[last]; ssize[i] = ssize[last]; sdrag[i] = sdrag[last]; sgain[i] = sgain[last];
        continue;
      }
      const d = Math.exp(-sdrag[i] * dt);
      svx[i] *= d; svy[i] *= d; svz[i] *= d;
      sx[i] += svx[i] * dt; sy[i] += svy[i] * dt; sz[i] += svz[i] * dt;
      i++;
    }
    let j = 0;
    const cd = Math.exp(-0.9 * dt);
    while (j < chunkCount) {
      const c = chunks[j];
      c.life -= dt;
      if (c.life <= 0) {
        const last = chunks[--chunkCount];
        chunks[chunkCount] = c;
        chunks[j] = last;
        continue;
      }
      c.vx *= cd; c.vy *= cd; c.vz *= cd;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.a += c.spin * dt;
      j++;
    }
    for (const ring of rings) if (ring.life > 0) ring.life -= dt;
    if (blastState.active) {
      blastState.r += blastState.speed * dt;
      if (blastState.r >= blastState.maxR) blastState.active = false;
    }
    flashLevel = Math.max(0, flashLevel - dt * 2.5);
  }

  function clear() {
    sparkCount = 0;
    chunkCount = 0;
    for (const ring of rings) ring.life = 0;
    blastState.active = false;
    flashLevel = 0;
  }

  function draw(ctx, view) {
    const { project, scaleAt, ink, pt } = view;
    for (let r = 0; r < RING_MAX; r++) {
      const ring = rings[r];
      if (ring.life <= 0) continue;
      project(ring.x, ring.y, ring.z, pt);
      if (!pt.visible) continue;
      const t = 1 - ring.life / ring.max;
      const e = 1 - Math.pow(1 - t, 3);
      const rad = (ring.r0 + (ring.r1 - ring.r0) * e) * scaleAt(ring.z);
      ctx.globalAlpha = ring.alpha * (1 - t) * (1 - t);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.5, rad), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (blastState.active) {
      project(blastState.x, blastState.y, blastState.z, pt);
      const t = blastState.r / blastState.maxR;
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, blastState.r * scaleAt(blastState.z), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = ink;
    for (let k = 0; k < chunkCount; k++) {
      const c = chunks[k];
      project(c.x, c.y, c.z, pt);
      if (!pt.visible) continue;
      const s = Math.max(1, c.size * scaleAt(c.z) * Math.min(1, (c.life / c.max) * 2.5));
      ctx.globalAlpha = Math.min(1, (c.life / c.max) * 1.6) * (c.shard ? 0.9 : 0.55);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(c.a);
      ctx.beginPath();
      if (c.shard) {
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.8, s * 0.7);
        ctx.lineTo(-s * 0.8, s * 0.7);
      } else {
        ctx.rect(-s * 0.6, -s * 0.6, s * 1.2, s * 1.2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < sparkCount; i++) {
      project(sx[i], sy[i], sz[i], pt);
      if (!pt.visible) continue;
      const a = slife[i] / smax[i];
      const s = Math.max(1, ssize[i] * (0.35 + 0.65 * a) * scaleAt(sz[i]));
      ctx.globalAlpha = Math.min(1, a * 0.9 * sgain[i]);
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  return {
    sparks,
    rocks: { spawn: (x, y, z, n, r, o) => spawnChunks(x, y, z, n, r, o, false), update() {}, clear() {} },
    shards: { spawn: (x, y, z, n, r, o) => spawnChunks(x, y, z, n, r, o, true), update() {}, clear() {} },
    rings: { spawn: spawnRing, update() {}, clear() {} },
    blast: {
      fire(x, y, z, speed, maxR) {
        blastState.x = x; blastState.y = y; blastState.z = z;
        blastState.r = 0.5; blastState.speed = speed; blastState.maxR = maxR;
        blastState.active = true;
      },
      update() {},
      clear() { blastState.active = false; }
    },
    flash(x, y, z, intensity) { flashLevel = Math.max(flashLevel, Math.min(0.5, intensity / 600)); },
    explode,
    impact,
    update,
    clear,
    draw,
    flashLevel: () => flashLevel
  };
}
