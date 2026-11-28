import './zenith.css';
import { ZENITH_MARKUP } from './template.js';
import { createZenith } from './game.js';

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

export function mountZenith({ light, onExit, onSwitch, onState, onIntroDone, forceFallback }) {
  ensureFonts();
  const root = document.createElement('div');
  root.id = 'zenith';
  root.className = 'zn-root no-touch zn-intro zn-fresh' + (light ? ' zn-light' : '');
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'Zenith Approach');
  root.innerHTML = ZENITH_MARKUP;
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
      onSwitch,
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
