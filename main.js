// Point d'entrée principal du simulateur interactif de grille-pain mécanique.
// Supporte à la fois la page interactive temps réel (orbite, zoom, boutons, auto-tour)
// et le mode capture déterministe window.SIM.render(t) pour capture.mjs.
import {warmComposer} from 'teardown-kit/warm.js';
import {createConsole, VIEWS} from './console.js';
import {DURATION, lerpCam, tourCamAt, tourDisplayAt, VIEW_FN} from './film.js';
import {clamp, simState, ss} from './physics.js';
import {createToasterStage} from './stage.js';

const W = 1600;
const H = 900;
const IDLE_TO_TOUR = 25;

const CSS = `
html,body{background:#f2e8dc;overflow:hidden;margin:0;padding:0}
#app{position:absolute!important;inset:auto!important;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
#gl{position:absolute;inset:0;width:${W}px;height:${H}px;touch-action:none;cursor:grab}
#gl.drag{cursor:grabbing}
.bt{pointer-events:auto;cursor:pointer;transition:filter .12s}
.bt:hover{filter:brightness(.94)}
.hit{position:absolute;pointer-events:auto;cursor:ew-resize}
.tourchip{position:absolute;left:800px;top:116px;transform:translateX(-50%);display:flex;align-items:center;gap:7px;height:24px;padding:0 12px;border:1px solid #e8ddcc;border-radius:4px;background:rgba(252,249,244,.95);color:#2a2521;font:700 9px 'JetBrains Mono',monospace;letter-spacing:1.3px;white-space:nowrap;cursor:pointer;pointer-events:auto;box-shadow:0 1px 6px rgba(100,70,30,.08)}
.tourchip i{display:block;width:6px;height:6px;border-radius:50%;background:#e3562a}
.tourchip.on i{animation:blink 1.2s steps(2) infinite}
@keyframes blink{50%{opacity:.15}}
`;

document.title = 'Grille-Pain Mécanique — Bilame & Électro-Aimant';
const style = document.createElement('style');
style.textContent = CSS;
document.head.appendChild(style);

const app = document.getElementById('app');
const canvas = document.createElement('canvas');
canvas.id = 'gl';
app.appendChild(canvas);

const stage = createToasterStage({canvas});
const ui = createConsole(app);

// Paliers de qualité (GPU intégré vs dédié)
const TIERS = [
  {samples: 4, ao: true, shadow: 2048, pr: 2},
  {samples: 2, ao: false, shadow: 1024, pr: 1.5},
  {samples: 2, ao: false, shadow: 1024, pr: 1},
];
const isCapture = !!window.__CAPTURE || new URLSearchParams(location.search).has('capture');
const light = !isCapture && (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700);
let tier = light ? 2 : 0;
let scale = 1;

function fit() {
  scale = Math.min(innerWidth / W, innerHeight / H);
  app.style.transform = `translate(${(innerWidth - W * scale) / 2}px, ${(innerHeight - H * scale) / 2}px) scale(${scale})`;
  const pr = isCapture ? devicePixelRatio || 1 : clamp((devicePixelRatio || 1) * scale, 0.75, TIERS[tier].pr);
  stage.resize(W, H, pr);
}
stage.setQuality(TIERS[tier]);
fit();
addEventListener('resize', fit);

const toStage = (cx, cy) => {
  const r = app.getBoundingClientRect();
  return [(cx - r.left) / scale, (cy - r.top) / scale];
};

// Chip auto-tour
const tourChip = document.createElement('div');
tourChip.className = 'tourchip';
ui.root.appendChild(tourChip);
if (isCapture) tourChip.style.display = 'none';

// ============================================================ ÉTAT INTERACTIF
let T = 0;
let tau = 4.2; // Démarre directement en phase de chauffe pour un premier rendu vivant !
let level = 4;
let speed = 1.0;
let paused = false;
let view = 'hero';
let prevCam = {...VIEW_FN.hero(0)};
let viewChangeT = -10;

let labelsOn = true;
let shellMode = 0; // 0 = coupe, 1 = rayons X, 2 = fermé
let explodedTarget = 0;
let explodedT = -10;
let fluxOn = true;
let orbitOn = false;

const off = {az: 0, el: 0, k: 1};
let autoTour = !isCapture;
let lastInput = 0;

function takeOver() {
  lastInput = T;
  if (!autoTour) return;
  autoTour = false;
  prevCam = {...tourCamAt(tau)};
  viewChangeT = T;
}

function startTour() {
  autoTour = true;
  paused = false;
  speed = 1.0;
  Object.assign(off, {az: 0, el: 0, k: 1});
}

tourChip.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  lastInput = T;
  if (autoTour) takeOver();
  else startTour();
});

// Boutons thermostat 1..6
for (let lv = 1; lv <= 6; lv++) {
  ui.btn[`lv${lv}`].addEventListener('click', () => {
    takeOver();
    level = lv;
  });
}

// Boutons vues
for (const v of VIEWS) {
  ui.btn[v].addEventListener('click', () => {
    takeOver();
    prevCam = currentCam();
    view = v;
    viewChangeT = T;
    Object.assign(off, {az: 0, el: 0, k: 1});
  });
}

// Boutons affichage
ui.btn.labels.addEventListener('click', () => {
  takeOver();
  labelsOn = !labelsOn;
});
ui.btn.shell.addEventListener('click', () => {
  takeOver();
  shellMode = (shellMode + 1) % 3;
});
ui.btn.exploded.addEventListener('click', () => {
  takeOver();
  explodedTarget = explodedTarget ? 0 : 1;
  explodedT = T;
});
ui.btn.flux.addEventListener('click', () => {
  takeOver();
  fluxOn = !fluxOn;
});
ui.btn.orbit.addEventListener('click', () => {
  takeOver();
  orbitOn = !orbitOn;
});
ui.btn.play.addEventListener('click', () => {
  takeOver();
  paused = !paused;
});

// Sliders timeline et vitesse
function makeSlider(x0, w, y, apply) {
  const d = document.createElement('div');
  d.className = 'hit';
  Object.assign(d.style, {left: `${x0 - 8}px`, top: `${y - 12}px`, width: `${w + 16}px`, height: '24px'});
  const move = (e) => {
    const [x] = toStage(e.clientX, e.clientY);
    apply(clamp((x - x0) / w, 0, 1));
    lastInput = T;
  };
  d.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    takeOver();
    d.setPointerCapture(e.pointerId);
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    move(e);
  });
  ui.root.appendChild(d);
}
makeSlider(ui.TL.x, ui.TL.w, 820, (k) => {
  tau = k * DURATION;
});
makeSlider(ui.SP.x, ui.SP.w, 822, (k) => {
  speed = 0.25 + k * (2.0 - 0.25);
});

// Orbite souris & zoom molette sur le canvas 3D
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  takeOver();
  canvas.classList.add('drag');
  canvas.setPointerCapture(e.pointerId);
  drag = {x: e.clientX, y: e.clientY, az: off.az, el: off.el};
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  off.az = drag.az - (e.clientX - drag.x) * 0.35;
  off.el = clamp(drag.el + (e.clientY - drag.y) * 0.25, -20, 62);
  lastInput = T;
});
const endDrag = () => {
  drag = null;
  canvas.classList.remove('drag');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    takeOver();
    off.k = clamp(off.k * Math.exp(e.deltaY * 0.001), 0.5, 2.0);
  },
  {passive: false},
);

// Raccourcis clavier
addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    takeOver();
    paused = !paused;
  } else if (e.key >= '1' && e.key <= '6') {
    takeOver();
    level = Number(e.key);
  }
});

function currentCam() {
  const target = VIEW_FN[view](T);
  const k = ss(viewChangeT, viewChangeT + 0.75, T);
  const base = lerpCam(prevCam, target, k);
  return {
    ...base,
    az: base.az + off.az + (orbitOn ? (T * 18) % 360 : 0),
    el: clamp(base.el + off.el, 4, 78),
    d: base.d * off.k,
  };
}

function drawFrame(tCycle, cam, opts) {
  const s = simState(tCycle, level);
  stage.frame(s, {
    exploded: opts.exploded,
    shellMode: opts.shellMode,
    fluxBoost: opts.flux ? 1 : 0,
    time: tCycle,
  }, cam);

  const anchors2d = {};
  for (const [k, v3] of Object.entries(stage.toaster.anchors)) {
    anchors2d[k] = stage.project(v3, W, H);
  }

  ui.update(s, {
    view: opts.view,
    labels: opts.labels,
    shellMode: opts.shellMode,
    exploded: opts.exploded > 0.5,
    flux: opts.flux > 0.5,
    orbit: opts.orbit,
    paused: opts.paused,
    speed: opts.speed,
    duration: DURATION,
    anchors2d,
  });
}

// ============================================================ MODE CAPTURE (capture.mjs)
if (isCapture) {
  window.SIM = {
    ready: true,
    duration: DURATION,
    fps: 60,
    render(t) {
      const td = tourDisplayAt(t);
      const cam = tourCamAt(t);
      drawFrame(t, cam, {
        view: td.view,
        labels: td.labels,
        shellMode: td.shellMode,
        exploded: td.exploded,
        flux: td.flux,
        orbit: false,
        paused: false,
        speed: 1,
      });
    },
  };
  window.SIM.render(0);
} else {
  // Mode interactif temps réel : pré-compilation des shaders puis boucle rAF
  warmComposer(stage.renderer, stage.composer, stage.scene, stage.camera).catch(() => {});
  let prevMs = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prevMs) / 1000);
    prevMs = now;
    T += dt;

    if (!autoTour && T - lastInput > IDLE_TO_TOUR) {
      startTour();
    }

    if (!paused) {
      tau = (tau + dt * speed) % DURATION;
    }

    tourChip.classList.toggle('on', autoTour);
    tourChip.innerHTML = autoTour
      ? '<i></i>VISITE GUIDÉE · CLIQUER POUR PRENDRE LA MAIN'
      : '<i></i>MODE INTERACTIF · RELANCER LA VISITE';

    if (autoTour) {
      const td = tourDisplayAt(tau);
      const cam = tourCamAt(tau);
      drawFrame(tau, cam, {
        view: td.view,
        labels: td.labels,
        shellMode: td.shellMode,
        exploded: td.exploded,
        flux: td.flux,
        orbit: false,
        paused,
        speed,
      });
    } else {
      const exK = ss(explodedT, explodedT + 0.65, T);
      const exp = explodedTarget ? exK : 1 - exK;
      drawFrame(tau, currentCam(), {
        view,
        labels: labelsOn,
        shellMode,
        exploded: exp,
        flux: fluxOn ? 1 : 0,
        orbit: orbitOn,
        paused,
        speed,
      });
    }

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
