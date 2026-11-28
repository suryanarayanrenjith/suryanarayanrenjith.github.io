const CORNERS = '<span class="overlay-card-corner tl"></span><span class="overlay-card-corner tr"></span><span class="overlay-card-corner bl"></span><span class="overlay-card-corner br"></span>';

export const ZENITH_MARKUP = `
<canvas class="zn-canvas" id="zn-canvas3d" aria-hidden="true"></canvas>
<canvas class="zn-canvas" id="zn-canvas2d" aria-hidden="true" hidden></canvas>
<div class="zn-surface" id="zn-surface" tabindex="-1" aria-label="Zenith Approach play field"></div>
<audio id="zn-bgm" preload="auto" loop playsinline aria-hidden="true">
  <source id="zn-bgmSource" src="/assets/Zenith_Approach.mp3" type="audio/mpeg">
</audio>
<div id="zn-fxLayer" aria-hidden="true"></div>
<div class="center-stack" aria-hidden="true">
  <div class="banner" id="zn-banner"><span class="banner-title" id="zn-bannerTitle"></span><span class="banner-sub" id="zn-bannerSub"></span></div>
  <div class="combo" id="zn-combo"><span class="combo-value" id="zn-comboValue">0</span><span class="combo-label">&times; combo</span></div>
  <div class="combo-bar" id="zn-comboBar"></div>
  <div class="powerups" id="zn-powerups">
    <span class="pu" data-pu="focus"><span>Focus</span><span class="pu-time"></span></span>
    <span class="pu" data-pu="rapid"><span>Rapid</span><span class="pu-time"></span></span>
    <span class="pu" data-pu="spread"><span>Spread</span><span class="pu-time"></span></span>
    <span class="pu" data-pu="shield"><span>Shield</span><span class="pu-time"></span></span>
  </div>
</div>
<div id="zn-hud">
  <div class="col">
    <div class="row"><span class="label">Score</span><span class="value" id="zn-hScore">0</span></div>
    <div class="row"><span class="label">Best</span><span class="value dim" id="zn-hBest">0</span></div>
    <div class="row"><span class="label">Combo</span><span class="value" id="zn-hCombo">0</span></div>
    <div class="row"><span class="label">Rank</span><span class="value rank" id="zn-hRank">D</span></div>
  </div>
  <div class="col right">
    <div class="row"><span class="label">Level</span><span class="value" id="zn-hLevel">1</span></div>
    <div class="meter"><span class="meter-label">Approach</span><div class="blast-bar"><div class="blast-fill" id="zn-approachFill"></div></div></div>
    <div class="meter"><span class="meter-label">Lives</span><div id="zn-hLives" class="lives-row" role="img" aria-label="Lives"></div></div>
    <div class="meter"><span class="meter-label">Heat</span><div class="blast-bar"><div class="blast-fill" id="zn-heatFill"></div></div></div>
    <div class="meter"><span class="meter-label">Blast</span><div class="blast-bar"><div class="blast-fill" id="zn-blastFill"></div></div></div>
    <div class="meter"><span class="meter-label">Focus</span><div class="blast-bar"><div class="blast-fill" id="zn-focusFill"></div></div></div>
    <div id="zn-hStorm">Calm</div>
  </div>
</div>
<div class="overlay hidden" id="zn-startScreen" role="dialog" aria-label="Zenith Approach">
  <div class="overlay-card">
    ${CORNERS}
    <span class="overlay-card-ghost" aria-hidden="true">Z</span>
    <p class="eyebrow">Surya &middot; arcade module 01 &middot; live starfield</p>
    <h1 aria-label="Zenith Approach"><span>ZENITH</span><span>APPROACH</span></h1>
    <div class="sub">Survive the approach</div>
    <p class="boot-status" id="zn-bootStatus" role="status">Initialising renderer</p>
    <div class="start-actions">
      <button class="btn" id="zn-startBtn" type="button" disabled>Launch</button>
      <button class="btn ghost exit" type="button" data-action="exit"><span class="exit-glyph">&#8617;</span> Exit</button>
    </div>
    <div class="controls" id="zn-controlsCheatSheet" aria-label="Controls"></div>
    <div class="toggle-row">
      <button class="chip-btn" type="button" data-action="mute">Sound <span class="chip-state">On</span></button>
      <button class="chip-btn chip-switch" type="button" data-action="matrix"><span class="chip-glyph" aria-hidden="true">&#9672;</span> Enter the Matrix</button>
    </div>
  </div>
</div>
<div class="overlay hidden" id="zn-overScreen" role="dialog" aria-label="Mission report">
  <div class="overlay-card">
    ${CORNERS}
    <span class="overlay-card-ghost" aria-hidden="true">END</span>
    <p class="eyebrow">Telemetry &middot; mission report</p>
    <h1 aria-label="Mission Over"><span>MISSION</span><span>OVER</span></h1>
    <div class="sub" id="zn-oReason">Hull breached</div>
    <div class="score-rank" id="zn-oRank" aria-label="Rank">D</div>
    <div class="score-line"><span>Score</span> <span id="zn-oScore">0</span></div>
    <div class="score-line"><span>Best</span> <span id="zn-oBest">0</span></div>
    <div class="score-line muted"><span>Level</span> <span id="zn-oLevel">1</span></div>
    <div class="score-line muted"><span>Grazes</span> <span id="zn-oGraze">0</span></div>
    <div class="score-line muted"><span>Escapes</span> <span id="zn-oEscapes">0</span></div>
    <div class="score-line muted"><span>Time Alive</span> <span id="zn-oTime">00:00</span></div>
    <div class="score-line muted"><span>Max Combo</span> <span id="zn-oMaxCombo">0</span></div>
    <div class="score-line new-best" id="zn-oNewBest" hidden>&raquo; new record &laquo;</div>
    <div class="pause-actions">
      <button class="btn" id="zn-retryBtn" type="button">Retry</button>
      <button class="btn ghost" id="zn-menuBtn" type="button">Main Menu</button>
      <button class="btn ghost exit" type="button" data-action="exit" aria-label="Exit to site"><span class="exit-glyph">&#8617;</span> Exit</button>
    </div>
    <div class="toggle-row">
      <button class="chip-btn chip-switch" type="button" data-action="matrix"><span class="chip-glyph" aria-hidden="true">&#9672;</span> Enter the Matrix</button>
    </div>
  </div>
</div>
<div id="zn-touch-controls" aria-label="Touch controls">
  <button class="touch-btn focus-btn" id="zn-btnFocus" type="button" aria-label="Focus"><span class="touch-btn-glyph" aria-hidden="true">&#9678;</span><span class="touch-btn-text">Focus</span></button>
  <button class="touch-btn blast-btn" id="zn-btnBlast" type="button" aria-label="Blast"><span class="touch-btn-glyph" aria-hidden="true">&#10070;</span><span class="touch-btn-text">Blast</span></button>
</div>
<div class="overlay hidden" id="zn-pauseScreen" role="dialog" aria-label="Paused">
  <div class="overlay-card">
    ${CORNERS}
    <span class="overlay-card-ghost" aria-hidden="true">II</span>
    <p class="eyebrow">Standby &middot; mission paused</p>
    <h1 aria-label="Paused"><span>PAUSED</span></h1>
    <div class="sub" id="zn-pReason">Awaiting your signal</div>
    <div class="score-line"><span>Score</span> <span id="zn-pScore">0</span></div>
    <div class="score-line muted"><span>Level</span> <span id="zn-pLevel">1</span></div>
    <div class="score-line muted"><span>Time</span> <span id="zn-pTime">00:00</span></div>
    <div class="pause-actions">
      <button class="btn" id="zn-resumeBtn" type="button">Resume</button>
      <button class="btn ghost" id="zn-quitBtn" type="button">Abort Run</button>
      <button class="btn ghost exit" type="button" data-action="exit" aria-label="Exit to site"><span class="exit-glyph">&#8617;</span> Exit</button>
    </div>
    <div class="toggle-row">
      <button class="chip-btn" type="button" data-action="mute">Sound <span class="chip-state">On</span></button>
      <button class="chip-btn chip-switch" type="button" data-action="matrix"><span class="chip-glyph" aria-hidden="true">&#9672;</span> Enter the Matrix</button>
    </div>
  </div>
</div>
<div id="zn-mobile-hint"></div>
`;
