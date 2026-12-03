// Console interactive 1600x900 du grille-pain mécanique (français).
// Affiche le schéma électromécanique en temps réel, les mesures physiques liées à physics.js,
// les commandes de thermostat (1..6), vues, modes d'affichage, timeline et étiquettes 3D.
import {clamp} from './physics.js';

export const C = {
  ink: '#2a2521',
  mute: '#8b7f70',
  faint: '#d9cdbb',
  line: '#e8ddcc',
  panel: 'rgba(252,249,244,.94)',
  or: '#e3562a',
  green: '#2fa36b',
  blue: '#2e78b5',
  brass: '#c98f22',
};

export const VIEWS = ['hero', 'bilame', 'aimant', 'chariot', 'resistances', 'face'];
export const VIEW_LABEL = {
  hero: 'VUE 3/4',
  bilame: 'BILAME',
  aimant: 'AIMANT',
  chariot: 'CHARIOT',
  resistances: 'NICHROME',
  face: 'FACE',
};

export const DISPLAY = ['labels', 'shell', 'exploded', 'flux', 'orbit'];
export const DISPLAY_LABEL = {
  labels: 'ÉTIQUETTES',
  shell: 'COQUE',
  exploded: 'ÉCLATÉ',
  flux: 'FLUX MAG.',
  orbit: 'ORBITE',
};

const CSS = `
#app{font-family:Inter,system-ui,sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.ui{position:absolute;inset:0;pointer-events:none}
.mo{font-family:'JetBrains Mono',ui-monospace,monospace}
.cp{position:absolute;background:${C.panel};border:1px solid ${C.line};border-radius:6px;box-shadow:0 2px 10px rgba(120,90,50,.08)}
.ph{position:absolute;display:flex;align-items:center;gap:8px;font:700 10.5px 'JetBrains Mono',monospace;letter-spacing:1.6px}
.ph i{display:block;width:3px;height:13px;background:${C.or}}
.pn{position:absolute;font:500 9.5px 'JetBrains Mono',monospace;color:${C.mute};letter-spacing:1px}
.sm{font:500 9px 'JetBrains Mono',monospace;letter-spacing:1.4px;color:${C.mute};text-transform:uppercase;white-space:nowrap}
.bt{position:absolute;height:22px;padding:0 9px;display:flex;align-items:center;justify-content:center;border:1px solid ${C.faint};border-radius:4px;background:#fffdf9;font:700 9.2px 'JetBrains Mono',monospace;letter-spacing:1.1px;color:${C.ink};white-space:nowrap;user-select:none}
.bt.on{background:${C.or};border-color:${C.or};color:#fff}
.bt.alt{background:${C.ink};border-color:${C.ink};color:#fff}
.call{position:absolute;white-space:nowrap;padding:4px 8px;background:rgba(252,249,244,.92);border:1px solid ${C.line};border-radius:4px;box-shadow:0 1px 4px rgba(80,60,30,.08)}
.call b{display:flex;align-items:center;gap:6px;font:700 9.5px 'JetBrains Mono',monospace;letter-spacing:1.1px;color:${C.ink}}
.call b i{display:block;width:6px;height:6px;border-radius:1px;background:${C.or}}
.call span{display:block;font:500 8px 'JetBrains Mono',monospace;letter-spacing:.9px;color:${C.mute};margin-top:1px}
.cur{position:absolute;left:0;top:0;z-index:50;filter:drop-shadow(0 1px 2px rgba(0,0,0,.3))}
.ring{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:1.5px solid ${C.or};opacity:0;z-index:49}
`;

const el = (h) => {
  const d = document.createElement('div');
  d.innerHTML = h.trim();
  return d.firstElementChild;
};

const PHASE_EXPLAIN = {
  idle: 'Le ressort maintient le chariot en haut. Le contacteur principal est ouvert : aucun courant ne circule.',
  latch: 'En abaissant la manette de 58 mm, le ressort se comprime (13,9 N), le contacteur se ferme et l’électro-aimant aimante la palette.',
  toast: 'Les résistances nichrome chauffent à 680 °C. Le laiton se dilate 15× plus que l’invar : le bilame se courbe vers le contact de coupure.',
  trip: 'Le bilame touche le contact de coupure : le courant de l’électro-aimant tombe à 0 A et le ressort propulse le pain vers le haut !',
  cool: 'Le chariot en remontant rouvre le contacteur principal (0 W). Les résistances s’éteignent et le bilame se redresse en refroidissant.',
};

export function createConsole(app) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const ui = el(`<div class="ui"></div>`);
  app.appendChild(ui);
  const add = (h) => {
    const n = el(h);
    ui.appendChild(n);
    return n;
  };
  const panel = (x, y, w, h, title, n) => {
    add(`<div class="cp" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>`);
    add(`<div class="ph" style="left:${x + 14}px;top:${y + 12}px"><i></i>${title}</div>`);
    add(`<div class="pn" style="right:${1600 - x - w + 14}px;top:${y + 14}px">${n}</div>`);
  };

  // ============================================================ HEADER
  add(`<div style="position:absolute;left:0;top:0;width:154px;height:86px;background:${C.or}"></div>`);
  add(`<div class="mo" style="position:absolute;left:22px;top:22px;color:rgba(255,255,255,.78);font-size:9px;letter-spacing:2px">230V · AC</div>`);
  add(`<div class="mo" style="position:absolute;left:22px;top:37px;color:#fff;font-size:24px;font-weight:700;letter-spacing:1px">850W</div>`);
  add(`<div class="sm" style="position:absolute;left:176px;top:18px;letter-spacing:2.2px">ÉLECTROMÉCANIQUE · COUPE INTERNE</div>`);
  add(`<div style="position:absolute;left:175px;top:34px;font-size:31px;font-weight:700;letter-spacing:-.5px;line-height:1">Grille-Pain Mécanique <span style="color:${C.or};font-weight:400">/</span></div>`);
  add(`<div class="mo" style="position:absolute;left:176px;top:72px;font-size:11px;letter-spacing:1.9px;color:#6d6357">BILAME INVAR–LAITON · ÉLECTRO-AIMANT DE MAINTIEN</div>`);

  add(`<div class="sm" style="position:absolute;right:138px;top:35px;letter-spacing:2px;font-size:9.5px;text-align:right">MODÈLE PHYSIQUE<br>TIMOSHENKO & HOOKE</div>`);
  add(`<div style="position:absolute;right:122px;top:30px;width:1px;height:40px;background:${C.faint}"></div>`);
  add(`<div class="mo" style="position:absolute;right:26px;top:31px;color:${C.or};font-size:11px;font-weight:700;line-height:14px;letter-spacing:1.4px">CHAUFFE<br>DILATE<br>ÉJECTE</div>`);

  // ============================================================ 01 ÉTAT DU MÉCANISME + SCHÉMA SVG
  panel(26, 114, 296, 286, 'ÉTAT DU MÉCANISME', '01');
  const chip = add(`<div style="position:absolute;left:40px;top:152px;width:11px;height:26px;border-radius:2px"></div>`);
  const stTitle = add(`<div style="position:absolute;left:60px;top:150px;font-size:14.5px;font-weight:700"></div>`);
  const stSub = add(`<div class="sm" style="position:absolute;left:60px;top:169px;font-size:8.4px"></div>`);
  add(`<div style="position:absolute;left:40px;top:189px;width:268px;height:1px;background:${C.line}"></div>`);
  const sch = add(`<svg style="position:absolute;left:36px;top:196px" width="276" height="196" viewBox="0 0 276 196"></svg>`);

  // ============================================================ 02 MESURES EN TEMPS RÉEL
  panel(26, 414, 296, 250, 'MESURES EN TEMPS RÉEL', '02');
  const meterDefs = [
    ['TEMP. BILAME', C.or],
    ['FLÈCHE BILAME', C.brass],
    ['FORCE AIMANT', C.blue],
    ['FORCE RESSORT', '#5b6068'],
    ['PUISSANCE', C.or],
    ['BRUNISSAGE', '#9e5c24'],
  ];
  const meters = meterDefs.map(([label, col], i) => {
    const y = 456 + i * 32;
    add(`<div class="sm" style="position:absolute;left:40px;top:${y}px;font-size:8.6px">${label}</div>`);
    add(`<div style="position:absolute;left:130px;top:${y + 4}px;width:76px;height:5px;background:#efe6d8;border-radius:2px"></div>`);
    const fill = add(`<div style="position:absolute;left:130px;top:${y + 4}px;height:5px;background:${col};border-radius:2px"></div>`);
    const val = add(`<div class="mo" style="position:absolute;right:${1600 - 308}px;top:${y - 2}px;font-size:10.6px;font-weight:700"></div>`);
    return {fill, val};
  });

  // ============================================================ 03 PRINCIPE PHYSIQUE
  panel(1296, 114, 278, 214, 'PRINCIPE PHYSIQUE', '03');
  const explainText = add(`<div class="mo" style="position:absolute;left:1310px;top:150px;width:250px;font-size:9.6px;line-height:1.65;color:#4f463d"></div>`);
  add(`<div style="position:absolute;left:1310px;top:256px;width:250px;height:1px;background:${C.line}"></div>`);
  [
    ['15×', 'Δα LAITON'],
    ['22 N', 'AIMANT'],
    ['58 mm', 'COURSE'],
  ].forEach(([v, n], i) => {
    const x = 1310 + i * 86;
    if (i) add(`<div style="position:absolute;left:${x - 9}px;top:266px;width:1px;height:40px;background:${C.line}"></div>`);
    add(`<div style="position:absolute;left:${x}px;top:268px;font-size:18px;font-weight:700">${v}</div>`);
    add(`<div class="sm" style="position:absolute;left:${x}px;top:292px;font-size:8px">${n}</div>`);
  });

  // ============================================================ 04 THERMOSTAT (1-6)
  const btn = {};
  const spots = {};
  const regSpot = (k, x, y, w, h) => {
    spots[k] = [x + w / 2, y + h / 2];
  };

  panel(1296, 342, 278, 86, 'THERMOSTAT (BRUNISSAGE)', '04');
  for (let lv = 1; lv <= 6; lv++) {
    const x = 1310 + (lv - 1) * 42;
    const y = 382;
    const k = `lv${lv}`;
    btn[k] = add(`<div class="bt" style="left:${x}px;top:${y}px;width:36px;height:28px;font-size:11px">${lv}</div>`);
    regSpot(k, x, y, 36, 28);
  }

  // ============================================================ 05 VUES & 06 AFFICHAGE
  const btnRow = (keys, labels, x0, y, wmax = 250) => {
    let x = x0;
    let yy = y;
    for (const k of keys) {
      const w = Math.round(labels[k].length * 7.2 + 20);
      if (x + w > x0 + wmax) {
        x = x0;
        yy += 30;
      }
      btn[k] = add(`<div class="bt" style="left:${x}px;top:${yy}px;width:${w}px;height:23px">${labels[k]}</div>`);
      regSpot(k, x, yy, w, 23);
      x += w + 6;
    }
  };
  panel(1296, 442, 278, 108, 'VUES CAMÉRA', '05');
  btnRow(VIEWS, VIEW_LABEL, 1310, 479);

  panel(1296, 564, 278, 106, 'AFFICHAGE', '06');
  btnRow(DISPLAY, DISPLAY_LABEL, 1310, 601);

  // ============================================================ 07 CYCLE DE GRILLAGE (TIMELINE)
  panel(410, 754, 780, 108, 'CYCLE DE GRILLAGE', '07');
  btn.play = add(`<div class="bt" style="left:426px;top:796px;width:44px;height:44px;border-radius:50%;border:none;background:${C.or};color:#fff;font-size:15px"></div>`);
  regSpot('play', 426, 796, 44, 44);

  const opPhase = add(`<div class="mo" style="position:absolute;left:488px;width:520px;top:790px;text-align:center;font-size:10px;font-weight:700;letter-spacing:1.5px;color:${C.or}"></div>`);
  const TL = {x: 490, w: 516};
  add(`<div style="position:absolute;left:${TL.x}px;top:820px;width:${TL.w}px;height:4px;background:#efe6d8;border-radius:2px"></div>`);
  const tlTripMark = add(`<div style="position:absolute;top:812px;width:2px;height:20px;background:${C.green};border-radius:1px"></div>`);
  const tlFill = add(`<div style="position:absolute;left:${TL.x}px;top:820px;height:4px;background:${C.or};border-radius:2px"></div>`);
  const tlKnob = add(`<div style="position:absolute;top:814px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#fff;border:2px solid ${C.or};box-sizing:border-box"></div>`);
  const tlTime = add(`<div class="mo" style="position:absolute;left:490px;top:835px;font-size:9.6px;color:${C.mute};letter-spacing:1px"></div>`);
  const tlTripLabel = add(`<div class="mo" style="position:absolute;right:${1600 - (TL.x + TL.w)}px;top:835px;font-size:9.4px;color:${C.green};font-weight:600"></div>`);

  add(`<div class="sm" style="position:absolute;left:1028px;top:804px">VITESSE</div>`);
  const SP = {x: 1028, w: 98};
  add(`<div style="position:absolute;left:${SP.x}px;top:822px;width:${SP.w}px;height:4px;background:#efe6d8;border-radius:2px"></div>`);
  const spFill = add(`<div style="position:absolute;left:${SP.x}px;top:822px;height:4px;background:${C.or};border-radius:2px"></div>`);
  const spKnob = add(`<div style="position:absolute;top:816px;width:15px;height:15px;margin-left:-7.5px;border-radius:50%;background:#fff;border:2px solid ${C.or};box-sizing:border-box"></div>`);
  const spVal = add(`<div class="mo" style="position:absolute;left:1132px;top:816px;font-size:10px;font-weight:700"></div>`);

  // ============================================================ PIED DE PAGE
  add(`<div class="sm" style="position:absolute;left:26px;top:882px;letter-spacing:2px">GLISSER : ORBITE &nbsp;·&nbsp; MOLETTE : ZOOM &nbsp;·&nbsp; ESPACE : PAUSE &nbsp;·&nbsp; 1–6 : THERMOSTAT</div>`);
  add(`<div class="sm" style="position:absolute;right:26px;top:882px;letter-spacing:2px">TEARDOWN INTERACTIF <span style="color:${C.or}">//////</span></div>`);

  // ============================================================ ÉTIQUETTES 3D + LIGNES DE RAPPEL
  const leaderSvg = add(`<svg style="position:absolute;inset:0" width="1600" height="900"></svg>`);
  const callMeta = [
    {k: 'nichrome', title: 'RÉSISTANCES NICHROME', sub: '850 W · 680 °C sur mica', side: 'L', y: 185},
    {k: 'ressort', title: 'RESSORT DE RAPPEL', sub: 'k = 240 N/m · F = 13,9 N', side: 'L', y: 660},
    {k: 'bilame', title: 'BILAME INVAR / LAITON', sub: 'Dilatation différentielle 15×', side: 'R', y: 175},
    {k: 'aimant', title: 'ÉLECTRO-AIMANT', sub: 'Maintien 22 N · noyau U', side: 'R', y: 315},
    {k: 'contacteur', title: 'CONTACTEUR PRINCIPAL', sub: 'Lames cuivre 230 V', side: 'R', y: 580},
    {k: 'molette', title: 'MOLETTE & CAME', sub: 'Règle le jeu de coupure', side: 'R', y: 665},
  ];
  const calls = {};
  for (const m of callMeta) {
    const node = add(`<div class="call"><b><i></i>${m.title}</b><span>${m.sub}</span></div>`);
    calls[m.k] = {node, meta: m};
  }

  // Curseur de visite guidée
  const ring = add(`<div class="ring"></div>`);
  const cur = add(`<svg class="cur" width="22" height="26" viewBox="0 0 22 26"><path d="M2 2l16 10-7 2 4 8-3 1.5-4-8-6 4.5z" fill="${C.ink}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`);
  cur.style.display = 'none';

  /**
   * Redessine le schéma électromécanique 2D en SVG à partir du même état physique `s`.
   */
  function drawSchematic(s) {
    const liveWire = s.mainSwitchClosed ? C.or : '#c8bcae';
    const magWire = s.magnetOn ? C.blue : '#c8bcae';
    const swY = s.mainSwitchClosed ? 154 : 142;
    const bimBend = (s.bimDeflectionMm / 10) * 26;
    const tripX = 205 + (s.tripGapMm / 10) * 26;
    const tripColor = s.bimContactTripped ? C.green : C.ink;

    sch.innerHTML = `
      <!-- Légende alimentation -->
      <rect x="6" y="140" width="44" height="24" rx="4" fill="#f3eadc" stroke="${C.faint}"/>
      <text x="28" y="156" text-anchor="middle" font-family="JetBrains Mono" font-size="9.5" font-weight="700" fill="${C.ink}">230V</text>

      <!-- Fil bas vers contacteur principal -->
      <path d="M50 152 H84" stroke="${C.ink}" stroke-width="2" fill="none"/>
      <circle cx="84" cy="152" r="3" fill="${C.ink}"/>
      <circle cx="114" cy="152" r="3" fill="${liveWire}"/>
      <!-- Lame mobile du contacteur -->
      <line x1="84" y1="152" x2="114" y2="${swY}" stroke="${liveWire}" stroke-width="2.6" stroke-linecap="round"/>
      <text x="99" y="176" text-anchor="middle" font-family="JetBrains Mono" font-size="8" fill="${C.mute}">CONTACTEUR</text>

      <!-- Branche résistances nichrome (en haut) -->
      <path d="M114 152 H136 V32 H64 V140" stroke="${liveWire}" stroke-width="2" fill="none"/>
      <rect x="52" y="20" width="96" height="24" rx="4" fill="${s.heaterGlow > 0.15 ? 'rgba(227,86,42,.16)' : '#fffdf9'}" stroke="${liveWire}" stroke-width="1.5"/>
      <path d="M62 32 l6 -6 l6 12 l6 -12 l6 12 l6 -12 l6 12 l6 -12 l6 12 l6 -12 l6 12 l6 -6" stroke="${liveWire}" stroke-width="1.8" fill="none"/>
      <text x="100" y="13" text-anchor="middle" font-family="JetBrains Mono" font-size="8" font-weight="700" fill="${liveWire}">NICHROME ${Math.round(s.powerW)} W</text>

      <!-- Branche électro-aimant -->
      <path d="M136 96 H162" stroke="${magWire}" stroke-width="2" fill="none"/>
      <rect x="162" y="76" width="24" height="40" rx="3" fill="${s.magnetOn ? 'rgba(46,120,181,.16)' : '#fffdf9'}" stroke="${magWire}" stroke-width="1.6"/>
      <path d="M166 84 h16 M166 91 h16 M166 98 h16 M166 105 h16" stroke="${magWire}" stroke-width="1.8"/>
      <text x="174" y="68" text-anchor="middle" font-family="JetBrains Mono" font-size="7.8" font-weight="700" fill="${magWire}">AIMANT</text>
      ${s.magnetOn ? `<circle cx="174" cy="96" r="18" fill="none" stroke="${C.blue}" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>` : ''}

      <!-- Bilame Invar/Laiton courbé en temps réel -->
      <path d="M186 116 V142 H205 V116" stroke="${magWire}" stroke-width="1.6" fill="none"/>
      <!-- Couche Laiton (gauche) -->
      <path d="M203 116 Q${203 + bimBend * 0.45} 78 ${203 + bimBend} 42" stroke="${C.brass}" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      <!-- Couche Invar (droite) -->
      <path d="M207 116 Q${207 + bimBend * 0.45} 78 ${207 + bimBend} 42" stroke="#6c7a8c" stroke-width="3.0" fill="none" stroke-linecap="round"/>
      <text x="205" y="132" text-anchor="middle" font-family="JetBrains Mono" font-size="7.6" fill="${C.brass}" font-weight="700">LAITON</text>
      <text x="205" y="141" text-anchor="middle" font-family="JetBrains Mono" font-size="7.6" fill="#6c7a8c" font-weight="700">+ INVAR</text>

      <!-- Contact de coupure réglé par la came -->
      <line x1="${tripX.toFixed(1)}" y1="34" x2="${tripX.toFixed(1)}" y2="62" stroke="${tripColor}" stroke-width="2.4"/>
      <circle cx="${(tripX - 2).toFixed(1)}" cy="44" r="3" fill="${tripColor}"/>
      <text x="${Math.min(256, tripX).toFixed(1)}" y="25" text-anchor="middle" font-family="JetBrains Mono" font-size="7.6" font-weight="700" fill="${tripColor}">COUPURE</text>
      <text x="238" y="182" text-anchor="middle" font-family="JetBrains Mono" font-size="8" fill="${C.mute}">JEU ${s.tripGapMm.toFixed(1)} mm</text>
    `;
  }

  /**
   * Met à jour toute la console depuis l'état physique `s` et l'état d'interface `u`.
   */
  function update(s, u) {
    chip.style.background = s.phaseColor;
    stTitle.textContent = s.phaseTitle;
    stSub.textContent = s.phaseSub;
    explainText.textContent = PHASE_EXPLAIN[s.phaseId];

    drawSchematic(s);

    // Jauges temps réel
    const mVals = [
      [clamp((s.bimTempC - 20) / 150, 0, 1), `${Math.round(s.bimTempC)} °C`],
      [clamp(s.bimDeflectionMm / 10.5, 0, 1), `${s.bimDeflectionMm.toFixed(1)} / ${s.tripGapMm.toFixed(1)} mm`],
      [clamp(s.magnetForceN / 24, 0, 1), `${s.magnetForceN.toFixed(1)} N`],
      [clamp(s.springForceN / 16, 0, 1), `${s.springForceN.toFixed(1)} N`],
      [clamp(s.powerW / 850, 0, 1), `${Math.round(s.powerW)} W`],
      [clamp(s.toastLevel, 0, 1), `${Math.round(s.toastLevel * 100)} %`],
    ];
    for (let i = 0; i < meters.length; i++) {
      meters[i].fill.style.width = `${Math.round(mVals[i][0] * 76)}px`;
      meters[i].val.textContent = mVals[i][1];
    }

    // Boutons thermostat 1..6
    for (let lv = 1; lv <= 6; lv++) {
      btn[`lv${lv}`].classList.toggle('on', s.level === lv);
    }

    // Boutons vues
    for (const v of VIEWS) {
      btn[v].classList.toggle('alt', u.view === v);
    }

    // Boutons affichage
    btn.labels.classList.toggle('on', !!u.labels);
    btn.shell.classList.toggle('on', u.shellMode > 0);
    btn.shell.textContent = u.shellMode === 0 ? 'COUPE' : u.shellMode === 1 ? 'RAYONS X' : 'FERMÉ';
    btn.exploded.classList.toggle('on', !!u.exploded);
    btn.flux.classList.toggle('on', !!u.flux);
    btn.orbit.classList.toggle('on', !!u.orbit);

    // Timeline
    btn.play.textContent = u.paused ? '▶' : '❚❚';
    opPhase.textContent = `${s.phaseBadge} · ${s.phaseTitle.toUpperCase()}`;
    const frac = clamp(s.tau / u.duration, 0, 1);
    tlFill.style.width = `${Math.round(frac * TL.w)}px`;
    tlKnob.style.left = `${TL.x + frac * TL.w}px`;
    tlTripMark.style.left = `${TL.x + clamp(s.tTrip / u.duration, 0, 1) * TL.w}px`;
    tlTime.textContent = `${s.tau.toFixed(1)} s / ${u.duration.toFixed(0)} s`;
    tlTripLabel.textContent = `DÉCLENCHEMENT À ${s.tTrip.toFixed(1)} s`;

    // Vitesse
    const spK = clamp((u.speed - 0.25) / (2.0 - 0.25), 0, 1);
    spFill.style.width = `${Math.round(spK * SP.w)}px`;
    spKnob.style.left = `${SP.x + spK * SP.w}px`;
    spVal.textContent = `${u.speed.toFixed(1)}×`;

    // Étiquettes 3D & lignes de rappel (filtrées par vue en gros plan pour éviter tout chevauchement)
    const viewFilter = {
      bilame: new Set(['bilame', 'molette']),
      aimant: new Set(['aimant', 'contacteur']),
      resistances: new Set(['nichrome']),
    };
    const allowed = viewFilter[u.view] || null;
    let lines = '';
    const showLabels = !!u.labels && u.anchors2d;
    for (const m of callMeta) {
      const c = calls[m.k];
      if (!showLabels || !u.anchors2d[m.k] || (allowed && !allowed.has(m.k))) {
        c.node.style.display = 'none';
        continue;
      }
      const [ax, ay, az] = u.anchors2d[m.k];
      if (az > 1 || ax < 330 || ax > 1280 || ay < 95 || ay > 745) {
        c.node.style.display = 'none';
        continue;
      }
      c.node.style.display = '';
      const bx = m.side === 'L' ? 350 : 1082;
      const by = m.y;
      c.node.style.left = `${bx}px`;
      c.node.style.top = `${by}px`;
      const lx = m.side === 'L' ? bx + 186 : bx;
      const ly = by + 16;
      lines += `<polyline points="${ax.toFixed(1)},${ay.toFixed(1)} ${((ax + lx) * 0.5).toFixed(1)},${ly} ${lx},${ly}" fill="none" stroke="${C.or}" stroke-width="1.2" opacity=".75"/>`;
      lines += `<circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="3.4" fill="${C.or}" stroke="#fff" stroke-width="1.2"/>`;
    }
    leaderSvg.innerHTML = lines;
  }

  return {root: ui, btn, spots, TL, SP, cur, ring, update};
}
