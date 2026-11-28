import * as THREE from 'three';

export const CAMERA_Z = 19;
const FOLLOW_X = 0.3;
const FOLLOW_Y = 0.3;
const CAMERA_LIFT = 3.3;

export function createRig({ reducedMotion, onFovChange }) {
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 2600);
  camera.position.set(0, CAMERA_LIFT, CAMERA_Z);

  const size = { w: 1, h: 1, aspect: 1 };
  const field = { x: 10, y: 6 };
  let baseFov = 46;
  let lastFov = -1;

  const camState = {
    x: 0,
    y: CAMERA_LIFT,
    roll: 0,
    shakeT: 0,
    shakeAmp: 0,
    shakeDur: 0.0001,
    fovKick: 0,
    fovOffset: 0
  };
  const lookTarget = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tmpV = new THREE.Vector3();

  function computeField() {
    const aspect = size.aspect;
    baseFov = aspect < 0.85 ? 56 : 46;
    const halfH = CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    field.y = THREE.MathUtils.clamp(halfH * 0.8, 4.5, 8.4);
    field.x = THREE.MathUtils.clamp(halfH * aspect * 1.06, 3.9, 15);
  }

  function resize(w, h) {
    size.w = Math.max(1, w);
    size.h = Math.max(1, h);
    size.aspect = size.w / size.h;
    camera.aspect = size.aspect;
    computeField();
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    lastFov = camera.fov;
    if (onFovChange) onFovChange();
    return field;
  }

  function shake(amount, duration) {
    const amp = reducedMotion ? amount * 0.25 : amount;
    if (amp >= camState.shakeAmp * (camState.shakeT / camState.shakeDur)) {
      camState.shakeAmp = amp;
      camState.shakeDur = Math.max(0.0001, duration);
      camState.shakeT = duration;
    }
  }

  function kickFov(deg) {
    if (reducedMotion) return;
    camState.fovKick = Math.min(18, camState.fovKick + deg);
  }

  function updateCamera(dt, target) {
    const k = 1 - Math.pow(0.0009, dt);
    camState.x += (target.x * FOLLOW_X - camState.x) * k;
    camState.y += (target.y * FOLLOW_Y + CAMERA_LIFT - camState.y) * k;
    const rollTarget = reducedMotion ? 0 : -target.bank * 0.22;
    camState.roll += (rollTarget - camState.roll) * k;
    let sx = 0;
    let sy = 0;
    if (camState.shakeT > 0) {
      camState.shakeT = Math.max(0, camState.shakeT - dt);
      const f = camState.shakeT / camState.shakeDur;
      const a = camState.shakeAmp * f * f;
      sx = (Math.random() - 0.5) * 2 * a;
      sy = (Math.random() - 0.5) * 2 * a;
    }
    camera.position.set(camState.x + sx, camState.y + sy, CAMERA_Z);
    lookTarget.set(target.x * 0.4 + sx * 0.5, target.y * 0.36 - 1.9 + sy * 0.5, -60);
    camera.up.set(Math.sin(camState.roll), Math.cos(camState.roll), 0);
    camera.lookAt(lookTarget);

    camState.fovKick *= Math.pow(0.02, dt);
    if (camState.fovKick < 0.01) camState.fovKick = 0;
    camState.fovOffset += (target.fovOffset - camState.fovOffset) * (1 - Math.pow(0.02, dt));
    const fov = baseFov + camState.fovOffset + camState.fovKick;
    if (Math.abs(fov - lastFov) > 0.005) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      lastFov = fov;
      if (onFovChange) onFovChange();
    }
  }

  function rayToPlaneZ(nx, ny, z, out) {
    ndc.set(nx, ny);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    if (Math.abs(d.z) < 1e-5) return false;
    const t = (z - o.z) / d.z;
    if (t <= 0) return false;
    out.set(o.x + d.x * t, o.y + d.y * t, z);
    return true;
  }

  function project(x, y, z, out) {
    tmpV.set(x, y, z).project(camera);
    out.x = (tmpV.x * 0.5 + 0.5) * size.w;
    out.y = (-tmpV.y * 0.5 + 0.5) * size.h;
    out.visible = tmpV.z < 1;
    out.depth = tmpV.z;
    return out;
  }

  function worldPerPixel() {
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    return (2 * CAMERA_Z * Math.tan(fovRad / 2)) / size.h;
  }

  return { camera, size, field, resize, shake, kickFov, updateCamera, rayToPlaneZ, project, worldPerPixel };
}
