import * as THREE from 'three';
import { sharedUniforms, SQUARE_VERT, SQUARE_FRAG } from './stage.js';

const SPARK_MAX = 1100;

function createSparks(scene) {
  const px = new Float32Array(SPARK_MAX);
  const py = new Float32Array(SPARK_MAX);
  const pz = new Float32Array(SPARK_MAX);
  const vx = new Float32Array(SPARK_MAX);
  const vy = new Float32Array(SPARK_MAX);
  const vz = new Float32Array(SPARK_MAX);
  const life = new Float32Array(SPARK_MAX);
  const max = new Float32Array(SPARK_MAX);
  const size = new Float32Array(SPARK_MAX);
  const drag = new Float32Array(SPARK_MAX);
  const gain = new Float32Array(SPARK_MAX);
  let count = 0;

  const geo = new THREE.BufferGeometry();
  const position = new Float32Array(SPARK_MAX * 3);
  const aSize = new Float32Array(SPARK_MAX);
  const aAlpha = new Float32Array(SPARK_MAX);
  const attrs = [
    ['position', new THREE.BufferAttribute(position, 3)],
    ['aSize', new THREE.BufferAttribute(aSize, 1)],
    ['aAlpha', new THREE.BufferAttribute(aAlpha, 1)]
  ];
  for (const [name, a] of attrs) {
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
  }
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: sharedUniforms.uScale,
      uMinSize: { value: 1.6 },
      uFog: { value: 0.0072 },
      uColor: { value: new THREE.Color().setScalar(2.1) }
    },
    vertexShader: SQUARE_VERT,
    fragmentShader: SQUARE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  scene.add(points);

  let budget = 1;

  function emit(x, y, z, n, speed, lifeBase, sizeBase, o) {
    const bx = o && o.vx || 0;
    const by = o && o.vy || 0;
    const bz = o && o.vz || 0;
    const flat = o && o.flat;
    const dragK = o && o.drag != null ? o.drag : 2.2;
    const total = Math.max(1, Math.round(n * budget));
    for (let k = 0; k < total; k++) {
      if (count >= SPARK_MAX) return;
      const i = count++;
      const u = flat ? (Math.random() - 0.5) * 0.4 : Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - u * u));
      const s = speed * (0.25 + Math.random() * 0.75);
      px[i] = x;
      py[i] = y;
      pz[i] = z;
      vx[i] = Math.cos(th) * r * s + bx;
      vy[i] = Math.sin(th) * r * s + by;
      vz[i] = u * s + bz;
      max[i] = life[i] = lifeBase * (0.6 + Math.random() * 0.7);
      size[i] = sizeBase * (0.55 + Math.random() * 0.9);
      drag[i] = dragK;
      gain[i] = 1;
    }
  }

  function trail(x, y, z, vxx, vyy, vzz, lifeBase, sizeBase, brightness) {
    if (count >= SPARK_MAX) return;
    const i = count++;
    px[i] = x;
    py[i] = y;
    pz[i] = z;
    vx[i] = vxx;
    vy[i] = vyy;
    vz[i] = vzz;
    max[i] = life[i] = lifeBase;
    size[i] = sizeBase;
    drag[i] = 0.6;
    gain[i] = brightness == null ? 1 : brightness;
  }

  function update(dt) {
    let i = 0;
    while (i < count) {
      life[i] -= dt;
      if (life[i] <= 0) {
        const last = --count;
        px[i] = px[last]; py[i] = py[last]; pz[i] = pz[last];
        vx[i] = vx[last]; vy[i] = vy[last]; vz[i] = vz[last];
        life[i] = life[last]; max[i] = max[last]; size[i] = size[last]; drag[i] = drag[last]; gain[i] = gain[last];
        continue;
      }
      const d = Math.exp(-drag[i] * dt);
      vx[i] *= d;
      vy[i] *= d;
      vz[i] *= d;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
      const a = life[i] / max[i];
      position[i * 3] = px[i];
      position[i * 3 + 1] = py[i];
      position[i * 3 + 2] = pz[i];
      aSize[i] = size[i] * (0.35 + 0.65 * a);
      aAlpha[i] = a * 0.9 * gain[i];
      i++;
    }
    geo.setDrawRange(0, count);
    if (count > 0) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  function clear() {
    count = 0;
    geo.setDrawRange(0, 0);
  }

  function setBudget(v) {
    budget = v;
  }

  return { emit, trail, update, clear, setBudget };
}

function createChunks(scene, geometry, material, maxCount) {
  const mesh = new THREE.InstancedMesh(geometry, material, maxCount);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const items = [];
  for (let i = 0; i < maxCount; i++) {
    items.push({
      p: new THREE.Vector3(),
      v: new THREE.Vector3(),
      axis: new THREE.Vector3(1, 0, 0),
      angle: 0,
      spin: 0,
      scale: 1,
      life: 0,
      max: 1
    });
  }
  let count = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();

  function spawn(x, y, z, n, radius, o) {
    const bz = o && o.vz || 0;
    const speed = o && o.speed || 5 + radius * 3;
    for (let k = 0; k < n; k++) {
      if (count >= maxCount) return;
      const it = items[count++];
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = speed * (0.35 + Math.random() * 0.65);
      it.p.set(x + Math.cos(th) * r * radius * 0.4, y + Math.sin(th) * r * radius * 0.4, z + u * radius * 0.4);
      it.v.set(Math.cos(th) * r * sp, Math.sin(th) * r * sp, u * sp + bz);
      it.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      it.angle = Math.random() * Math.PI * 2;
      it.spin = (Math.random() - 0.5) * 14;
      it.scale = radius * (0.12 + Math.random() * 0.22);
      it.max = it.life = (o && o.life || 1.1) * (0.6 + Math.random() * 0.6);
    }
  }

  function update(dt) {
    let i = 0;
    const d = Math.exp(-0.9 * dt);
    while (i < count) {
      const it = items[i];
      it.life -= dt;
      if (it.life <= 0) {
        const last = items[--count];
        items[count] = it;
        items[i] = last;
        continue;
      }
      it.v.multiplyScalar(d);
      it.p.addScaledVector(it.v, dt);
      it.angle += it.spin * dt;
      const a = it.life / it.max;
      const sc = it.scale * Math.min(1, a * 2.5);
      q.setFromAxisAngle(it.axis, it.angle);
      s.set(sc, sc, sc);
      m.compose(it.p, q, s);
      mesh.setMatrixAt(i, m);
      i++;
    }
    mesh.count = count;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }

  function clear() {
    count = 0;
    mesh.count = 0;
  }

  return { spawn, update, clear };
}

function createRings(scene, n) {
  const geo = new THREE.RingGeometry(0.965, 1, 96);
  const rings = [];
  for (let i = 0; i < n; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setScalar(2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    rings.push({ mesh, mat, life: 0, max: 1, r0: 0, r1: 1, alpha: 1 });
  }
  let cursor = 0;

  function spawn(x, y, z, r0, r1, duration, alpha, tilt) {
    let ring = null;
    for (let i = 0; i < n; i++) {
      const c = rings[(cursor + i) % n];
      if (c.life <= 0) { ring = c; cursor = (cursor + i + 1) % n; break; }
    }
    if (!ring) {
      ring = rings[cursor];
      cursor = (cursor + 1) % n;
    }
    ring.mesh.position.set(x, y, z);
    ring.mesh.rotation.set(tilt ? (Math.random() - 0.5) * tilt : 0, tilt ? (Math.random() - 0.5) * tilt : 0, 0);
    ring.life = ring.max = duration;
    ring.r0 = r0;
    ring.r1 = r1;
    ring.alpha = alpha;
    ring.mesh.visible = true;
    ring.mesh.scale.setScalar(r0);
  }

  function update(dt) {
    for (const ring of rings) {
      if (ring.life <= 0) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.max;
      const e = 1 - Math.pow(1 - t, 3);
      ring.mesh.scale.setScalar(ring.r0 + (ring.r1 - ring.r0) * e);
      ring.mat.opacity = ring.alpha * (1 - t) * (1 - t);
    }
  }

  function clear() {
    for (const ring of rings) {
      ring.life = 0;
      ring.mesh.visible = false;
    }
  }

  return { spawn, update, clear };
}

function createBlastWave(scene) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
  gl_FragColor = vec4(vec3(1.8), f * uOpacity);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), mat);
  sphere.visible = false;
  sphere.frustumCulled = false;
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  sphere.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1)), edgeMat));
  scene.add(sphere);
  const state = { r: 0, speed: 0, maxR: 1, active: false };

  function fire(x, y, z, speed, maxR) {
    sphere.position.set(x, y, z);
    state.r = 0.5;
    state.speed = speed;
    state.maxR = maxR;
    state.active = true;
    sphere.visible = true;
  }

  function update(dt) {
    if (!state.active) return;
    state.r += state.speed * dt;
    const t = state.r / state.maxR;
    if (t >= 1) {
      state.active = false;
      sphere.visible = false;
      return;
    }
    sphere.scale.setScalar(state.r);
    sphere.rotation.y += dt * 0.6;
    mat.uniforms.uOpacity.value = (1 - t) * 0.9;
    edgeMat.opacity = (1 - t) * (1 - t) * 0.1;
  }

  function clear() {
    state.active = false;
    sphere.visible = false;
  }

  return { fire, update, clear };
}

function createFlashLights(scene) {
  const lights = [];
  for (let i = 0; i < 2; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 0, 2);
    scene.add(l);
    lights.push(l);
  }

  function flash(x, y, z, intensity) {
    let pick = lights[0];
    for (const l of lights) if (l.intensity < pick.intensity) pick = l;
    if (pick.intensity > intensity) return;
    pick.position.set(x, y, z + 1.5);
    pick.intensity = intensity;
  }

  function update(dt) {
    const k = Math.exp(-9 * dt);
    for (const l of lights) {
      l.intensity *= k;
      if (l.intensity < 0.05) l.intensity = 0;
    }
  }

  function clear() {
    for (const l of lights) l.intensity = 0;
  }

  return { flash, update, clear };
}

export function createEffects(scene) {
  const sparks = createSparks(scene);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7f88, roughness: 0.88, metalness: 0.05, flatShading: true, emissive: 0x0d0d0f });
  const rocks = createChunks(scene, new THREE.DodecahedronGeometry(1, 0), rockMat, 180);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.35, metalness: 0.3, flatShading: true, emissive: 0x222222 });
  const shards = createChunks(scene, new THREE.TetrahedronGeometry(1, 0), hullMat, 48);
  const rings = createRings(scene, 16);
  const blast = createBlastWave(scene);
  const lights = createFlashLights(scene);

  function explode(x, y, z, radius, vz, intense) {
    const r = radius;
    sparks.emit(x, y, z, 12 + r * 16, 8 + r * 5, 0.55, 0.13 + r * 0.05, { vz: vz * 0.35 });
    rocks.spawn(x, y, z, Math.round(3 + r * 5), r, { vz: vz * 0.4 });
    rings.spawn(x, y, z, r * 0.5, r * 3.2 + 1, 0.5, intense ? 1 : 0.7, 1.2);
    lights.flash(x, y, z, 30 + r * 55 + (intense ? 80 : 0));
  }

  function impact(x, y, z) {
    sparks.emit(x, y, z, 5, 6, 0.22, 0.1, { vz: 6 });
  }

  function update(dt) {
    sparks.update(dt);
    rocks.update(dt);
    shards.update(dt);
    rings.update(dt);
    blast.update(dt);
    lights.update(dt);
  }

  function clear() {
    sparks.clear();
    rocks.clear();
    shards.clear();
    rings.clear();
    blast.clear();
    lights.clear();
  }

  return {
    sparks,
    rocks,
    shards,
    rings,
    blast,
    flash: lights.flash,
    explode,
    impact,
    update,
    clear
  };
}
