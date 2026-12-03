// Chorégraphie des vues caméra et visite guidée automatique (auto-tour).
// Utilisé à la fois par le mode interactif (lorsqu'inactif) et par capture.mjs pour les captures de contrôle.
import {CYCLE_DUR, clamp, lerp, ss} from './physics.js';

export const DURATION = CYCLE_DUR;

// Vues caméra : az (deg), el (deg), d (distance en m), tx/ty/tz (cible 3D)
export const VIEW_FN = {
  hero: (t) => ({az: 34 + Math.sin(t * 0.18) * 5, el: 22, d: 0.68, tx: 0.012, ty: 0.090, tz: 0.0}),
  bilame: () => ({az: 36, el: 14, d: 0.28, tx: 0.098, ty: 0.096, tz: 0.030}),
  aimant: () => ({az: 132, el: 18, d: 0.27, tx: 0.094, ty: 0.044, tz: -0.020}),
  chariot: () => ({az: 84, el: 14, d: 0.48, tx: 0.055, ty: 0.092, tz: 0.0}),
  resistances: () => ({az: -28, el: 38, d: 0.58, tx: -0.020, ty: 0.112, tz: 0.0}),
  face: () => ({az: 4, el: 12, d: 0.62, tx: 0.010, ty: 0.092, tz: 0.0}),
};

// Script de visite guidée : alterne vues clés pour montrer tout le mécanisme sur un cycle de 22 s
export const TOUR_BEATS = [
  {t: 0.0, view: 'hero', labels: 1, shellMode: 0, exploded: 0, flux: 0},
  {t: 2.2, view: 'aimant', labels: 1, shellMode: 0, exploded: 0, flux: 1},
  {t: 6.2, view: 'bilame', labels: 1, shellMode: 0, exploded: 0, flux: 1},
  {t: 11.2, view: 'hero', labels: 1, shellMode: 0, exploded: 0, flux: 1},
  {t: 15.5, view: 'resistances', labels: 0, shellMode: 0, exploded: 1, flux: 0},
  {t: 19.0, view: 'hero', labels: 1, shellMode: 0, exploded: 0, flux: 0},
];

function wrapDeg(d) {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

export function lerpCam(a, b, k) {
  return {
    az: a.az + wrapDeg(b.az - a.az) * k,
    el: lerp(a.el, b.el, k),
    d: lerp(a.d, b.d, k),
    tx: lerp(a.tx, b.tx, k),
    ty: lerp(a.ty, b.ty, k),
    tz: lerp(a.tz, b.tz, k),
  };
}

export function tourBeatAt(t) {
  let idx = 0;
  for (let i = 0; i < TOUR_BEATS.length; i++) {
    if (t >= TOUR_BEATS[i].t) idx = i;
  }
  return {idx, beat: TOUR_BEATS[idx]};
}

export function tourCamAt(t) {
  const {idx, beat} = tourBeatAt(t);
  const cur = VIEW_FN[beat.view](t);
  if (idx === 0) return cur;
  const prev = VIEW_FN[TOUR_BEATS[idx - 1].view](t);
  const k = ss(beat.t, beat.t + 1.1, t);
  return lerpCam(prev, cur, k);
}

export function tourDisplayAt(t) {
  const {idx, beat} = tourBeatAt(t);
  const prev = idx > 0 ? TOUR_BEATS[idx - 1] : beat;
  const k = idx > 0 ? ss(beat.t, beat.t + 0.8, t) : 1;
  return {
    view: beat.view,
    labels: beat.labels,
    shellMode: beat.shellMode,
    exploded: lerp(prev.exploded, beat.exploded, k),
    flux: lerp(prev.flux, beat.flux, k),
  };
}
