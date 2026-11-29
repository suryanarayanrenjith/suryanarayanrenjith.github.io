import './zenith.css';
import { ZENITH_MARKUP } from './template.js';
import { createZenith } from './game.js';
import { createRig } from './rig.js';
import { ZENITH_POS } from './stage.js';

const FONT_SHEETS = ['/vendor/fonts/orbitron.css', '/vendor/fonts/share-tech-mono.css'];

function ensureFonts() {
  for (const href of FONT_SHEETS) {
    if (document.querySelector(`link[data-zn-font="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-zn-font', href);
    document.head.appendChild(link);
  }
}

function hasWebGL2() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch (_) {
    return false;
  }
}

export function mountZenith({ light, bgm, onExit, onState, onIntroDone, forceFallback }) {
  ensureFonts();
  const root = document.createElement('div');
  root.id = 'zenith';
  root.className = 'zn-root no-touch zn-intro zn-fresh' + (light ? ' zn-light' : '');
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'Zenith Approach');
  root.innerHTML = ZENITH_MARKUP;
  if (bgm && typeof bgm.play === 'function') {
    const slot = root.querySelector('#zn-bgm');
    bgm.id = 'zn-bgm';
    bgm.loop = true;
    bgm.setAttribute('playsinline', '');
    bgm.setAttribute('aria-hidden', 'true');
    if (slot) slot.replaceWith(bgm);
    else root.appendChild(bgm);
  }
  document.body.appendChild(root);

  const canvas3d = root.querySelector('#zn-canvas3d');
  const canvas2d = root.querySelector('#zn-canvas2d');
  const host = !forceFallback && window.__suryaStarfield && window.__webglStarfieldActive && !window.__canvasFallbackActive
    ? window.__suryaStarfield
    : null;
  const webgl = !forceFallback && (!!host || hasWebGL2());
  if (host) canvas3d.hidden = true;
  if (!webgl) {
    canvas3d.hidden = true;
    canvas2d.hidden = false;
  }

  let game;
  try {
    game = createZenith({
      root,
      surface: root.querySelector('#zn-surface'),
      canvas3d,
      canvas2d,
      host,
      webgl,
      light,
      onExit,
      onState,
      onIntroDone() {
        root.classList.remove('zn-intro');
        if (onIntroDone) onIntroDone();
      }
    });
  } catch (err) {
    root.remove();
    throw err;
  }
  if (game.kind === '2d') {
    canvas3d.hidden = true;
    canvas2d.hidden = false;
  }

  return {
    kind: game.kind,
    describe: game.describe,
    mode: game.mode,
    togglePause: game.togglePause,
    pause: game.pause,
    zenithScreen: game.zenithScreen,
    summary: game.summary,
    setLight(on) {
      root.classList.toggle('zn-light', !!on);
      game.setLight(on);
    },
    async exit() {
      root.classList.add('zn-outro');
      await game.outro();
      game.dispose();
      root.style.opacity = '0';
      await new Promise((r) => setTimeout(r, 380));
      root.remove();
    }
  };
}

export function predictZenith(w, h) {
  const out = { x: w / 2, y: h / 2, visible: true, depth: 0 };
  try {
    const rig = createRig({ reducedMotion: true });
    rig.resize(w, h);
    rig.updateCamera(8, { x: 0, y: 0, bank: 0, fovOffset: 0 });
    rig.camera.updateMatrixWorld(true);
    rig.project(ZENITH_POS.x, ZENITH_POS.y, ZENITH_POS.z, out);
  } catch (_) {}
  return out;
}
