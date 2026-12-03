// Modèle physique et cinématique d'un grille-pain mécanique à bilame et électro-aimant.
// Dimensions réelles en mètres, grandeurs physiques cohérentes (Timoshenko, Hooke, force magnétique).
// Une seule source de vérité : la géométrie 3D et les jauges de la console lisent exactement ce module.

export const DIM = {
  // Châssis extérieur (m)
  W: 0.260,
  D: 0.156,
  H: 0.184,
  FOOT_H: 0.012,
  BASE_Y: 0.012,

  // Fentes à pain (2 tranches)
  SLOT_X: -0.024,
  SLOT_L: 0.142,
  SLOT_W: 0.032,
  SLOT_Z: [-0.029, 0.029],

  // Pain
  BREAD_L: 0.114,
  BREAD_H: 0.104,
  BREAD_T: 0.016,

  // Chariot & ressort de rappel
  ROD_X: 0.072,
  ROD_Z: 0.0,
  ROD_Y0: 0.018,
  ROD_Y1: 0.172,
  CARRIAGE_TOP_Y: 0.116, // position haute (repos)
  STROKE: 0.058,         // course verticale 58 mm
  SPRING_L0: 0.096,      // longueur libre du ressort (m)
  SPRING_K: 240,         // raideur 240 N/m -> F_max = 13.92 N

  // Électro-aimant & palette (baie de commande arrière)
  MAG_X: 0.096,
  MAG_Y: 0.038,
  MAG_Z: -0.026,
  MAG_FORCE_HOLD: 22.0,  // Force de maintien magnétique à l'entrefer nul (N)

  // Contacteur principal (au bas de la course)
  SW_X: 0.094,
  SW_Y: 0.026,
  SW_Z: 0.0,

  // Bilame thermostatique (Invar + Laiton)
  BIM_X: 0.098,
  BIM_Y0: 0.056,         // ancrage inférieur
  BIM_Z: 0.030,
  BIM_L: 0.078,          // longueur active 78 mm
  BIM_W: 0.010,          // largeur 10 mm
  BIM_H: 0.0010,         // épaisseur totale 1.0 mm
  ALPHA_INVAR: 1.2e-6,   // /K
  ALPHA_BRASS: 19.0e-6,  // /K (environ 15.8x l'invar)

  // Molette thermostat (façade avant-droite)
  DIAL_X: 0.098,
  DIAL_Y: 0.072,
  DIAL_Z: 0.079,

  // Électrique
  V_MAINS: 230,          // V
  P_HEATER: 850,         // W
  T_AMBIENT: 22,         // °C
  T_HEATER_MAX: 680,     // °C
};

export const CYCLE_DUR = 22.0; // secondes (cycle complet de démonstration)

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoother = (x) => {
  const u = clamp(x, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const ss = (a, b, x) => smoother((x - a) / (b - a));

/**
 * Jeu de déclenchement (en mm) selon le réglage du thermostat (niveau 1 à 6).
 * La came excentrique rapproche ou éloigne le contact de coupure du sommet du bilame.
 */
export function tripGapMm(level) {
  const lv = clamp(level, 1, 6);
  return lerp(3.6, 9.6, (lv - 1) / 5);
}

/**
 * Angle de la molette thermostat en radians pour le niveau 1..6.
 */
export function dialAngle(level) {
  const lv = clamp(level, 1, 6);
  return lerp(-1.95, 1.95, (lv - 1) / 5);
}

/**
 * Courbure κ (1/m) et flèche δ (m) du bilame par la formule de Timoshenko.
 * Face laiton côté -X, face invar côté +X -> quand ΔT > 0, le bilame se courbe vers +X.
 */
export function bimetallicDeflection(tempC) {
  const dT = Math.max(0, tempC - DIM.T_AMBIENT);
  const dAlpha = DIM.ALPHA_BRASS - DIM.ALPHA_INVAR;
  const kappa = (1.5 * dAlpha * dT) / DIM.BIM_H; // 1/m
  const deflection = 0.5 * kappa * DIM.BIM_L * DIM.BIM_L; // m
  return {kappa, deflection, deflectionMm: deflection * 1000};
}

/**
 * Instant de déclenchement (en secondes) en fonction du réglage 1..6.
 * Modèle thermique analytique 1er ordre : T(t) = T_amb + ΔT_eq * (1 - exp(-(t - t_latch)/tau_th))
 * garantissant que render(t) est une fonction pure sans état accumulé.
 */
const T_PUSH_START = 1.4;
const T_LATCH = 2.6;
const DT_EQ = 168;   // élévation thermique asymptotique du bilame (°C -> 190 °C max)
const TAU_HEAT = 9.2; // constante de temps de chauffe (s)
const TAU_COOL = 5.0; // constante de temps de refroidissement (s)

export function tripTimeForLevel(level) {
  const gapM = tripGapMm(level) / 1000;
  const dAlpha = DIM.ALPHA_BRASS - DIM.ALPHA_INVAR;
  // deflection = 0.5 * (1.5 * dAlpha * dT / h) * L^2 => dT_trip
  const dTTrip = (gapM * DIM.BIM_H) / (0.75 * dAlpha * DIM.BIM_L * DIM.BIM_L);
  const ratio = clamp(dTTrip / DT_EQ, 0.05, 0.94);
  const heatDur = -TAU_HEAT * Math.log(1 - ratio);
  return T_LATCH + heatDur;
}

/**
 * Calcule l'état complet (mécanique, thermique, électrique, magnétique) à l'instant tau ∈ [0, CYCLE_DUR].
 * Fonction strictement pure (aucun état persistant).
 */
export function simState(tau, level = 4) {
  const t = clamp(tau, 0, CYCLE_DUR);
  const tTrip = tripTimeForLevel(level);
  const tPopEnd = tTrip + 0.28;
  const gapMm = tripGapMm(level);

  // 1. Course du chariot : 0 = haut (repos), 1 = bas (verrouillé)
  let strokeFrac = 0;
  let leverPress = 0; // force exercée par le doigt sur la manette (0..1)
  if (t < T_PUSH_START) {
    strokeFrac = 0;
  } else if (t < T_LATCH) {
    const u = ss(T_PUSH_START, T_LATCH, t);
    strokeFrac = u;
    leverPress = Math.sin(u * Math.PI);
  } else if (t < tTrip) {
    strokeFrac = 1;
  } else if (t < tPopEnd) {
    // Détente rapide du ressort avec léger rebond mécanique amorti
    const u = (t - tTrip) / (tPopEnd - tTrip);
    const bounce = Math.exp(-6.5 * u) * Math.cos(u * Math.PI * 2.2);
    strokeFrac = clamp(bounce, -0.06, 1.0);
  } else {
    // Fin du rebond amorti
    const dt = t - tPopEnd;
    strokeFrac = Math.exp(-14 * dt) * (-0.05 * Math.cos(dt * 28));
  }

  const strokeM = strokeFrac * DIM.STROKE;
  const carriageY = DIM.CARRIAGE_TOP_Y - strokeM;
  const springForceN = Math.max(0, strokeFrac) * DIM.STROKE * DIM.SPRING_K;

  // 2. Contacteur principal (se ferme au-delà de 90 % de la course)
  const mainSwitchClosed = strokeFrac > 0.90 && t < tTrip;

  // 3. Température du bilame (fonction pure continue)
  let bimTempC = DIM.T_AMBIENT;
  const dTTrip = DT_EQ * (1 - Math.exp(-(tTrip - T_LATCH) / TAU_HEAT));
  if (t <= T_LATCH) {
    bimTempC = DIM.T_AMBIENT;
  } else if (t <= tTrip) {
    bimTempC = DIM.T_AMBIENT + DT_EQ * (1 - Math.exp(-(t - T_LATCH) / TAU_HEAT));
  } else {
    bimTempC = DIM.T_AMBIENT + dTTrip * Math.exp(-(t - tTrip) / TAU_COOL);
  }

  const bim = bimetallicDeflection(bimTempC);
  const bimContactTripped = t >= tTrip && bim.deflectionMm >= gapMm * 0.92;

  // 4. Électro-aimant (alimenté tant que le contacteur principal est fermé et le bilame n'a pas coupé)
  const magnetOn = mainSwitchClosed && !bimContactTripped;
  // L'entrefer entre la palette et le noyau en U
  const airGapMm = Math.max(0, (1 - clamp(strokeFrac, 0, 1)) * DIM.STROKE * 1000);
  // Force magnétique : décroît fortement avec l'entrefer (1 / (1 + g/g0)^2)
  const magnetForceN = magnetOn ? DIM.MAG_FORCE_HOLD / Math.pow(1 + airGapMm / 3.5, 2) : 0;
  const magnetCurrentA = magnetOn ? 0.18 : 0.0;

  // 5. Résistances en nichrome
  let heaterTempC = DIM.T_AMBIENT;
  let powerW = 0;
  const tauHeaterRise = 1.6;
  const tauHeaterFall = 2.4;
  if (t > T_LATCH && t <= tTrip) {
    powerW = DIM.P_HEATER;
    heaterTempC = DIM.T_AMBIENT + (DIM.T_HEATER_MAX - DIM.T_AMBIENT) * (1 - Math.exp(-(t - T_LATCH) / tauHeaterRise));
  } else if (t > tTrip) {
    const tPeak = DIM.T_AMBIENT + (DIM.T_HEATER_MAX - DIM.T_AMBIENT) * (1 - Math.exp(-(tTrip - T_LATCH) / tauHeaterRise));
    heaterTempC = DIM.T_AMBIENT + (tPeak - DIM.T_AMBIENT) * Math.exp(-(t - tTrip) / tauHeaterFall);
  }
  const heaterGlow = clamp((heaterTempC - 260) / (DIM.T_HEATER_MAX - 260), 0, 1);

  // 6. Brunissage du pain (réaction de Maillard intégrée sur la chauffe)
  let toastLevel = 0;
  if (t > T_LATCH) {
    const effTime = Math.min(t, tTrip) - T_LATCH;
    // Niveau 1 -> ~0.28 (légèrement doré), Niveau 6 -> ~0.92 (bien grillé)
    const maxToastForMax = 1.0;
    toastLevel = clamp((effTime / 14.5) * maxToastForMax, 0, 0.96);
  }

  // 7. Phase nommée pour la console
  let phaseId = 'idle';
  let phaseTitle = 'Repos — En attente';
  let phaseSub = 'CHARIOT HAUT · CIRCUIT OUVERT · 0 W';
  let phaseBadge = 'REPOS';
  let phaseColor = '#9b8f80';

  if (t >= T_PUSH_START && t < T_LATCH) {
    phaseId = 'latch';
    phaseTitle = 'Enclenchement du chariot';
    phaseSub = 'COMPRESSION RESSORT · FERMETURE CONTACTS';
    phaseBadge = 'ENCLENCHEMENT';
    phaseColor = '#3c79a8';
  } else if (t >= T_LATCH && t < tTrip) {
    phaseId = 'toast';
    phaseTitle = 'Chauffe & dilatation du bilame';
    phaseSub = 'ÉLECTRO-AIMANT ACTIF · NICHROME 680 °C';
    phaseBadge = 'CHAUFFE';
    phaseColor = '#e3562a';
  } else if (t >= tTrip && t < tTrip + 0.9) {
    phaseId = 'trip';
    phaseTitle = 'Déclenchement & éjection';
    phaseSub = 'COUPURE AIMANT · DÉTENTE RESSORT 13,9 N';
    phaseBadge = 'DÉCLENCHEMENT';
    phaseColor = '#2fa36b';
  } else if (t >= tTrip + 0.9) {
    phaseId = 'cool';
    phaseTitle = 'Pain éjecté & refroidissement';
    phaseSub = 'CIRCUIT OUVERT · REDRESSEMENT DU BILAME';
    phaseBadge = 'REFROIDISSEMENT';
    phaseColor = '#2fa36b';
  }

  return {
    tau: t,
    level,
    tTrip,
    tLatch: T_LATCH,
    tPushStart: T_PUSH_START,
    strokeFrac,
    strokeMm: Math.max(0, strokeFrac) * DIM.STROKE * 1000,
    leverPress,
    carriageY,
    springForceN,
    mainSwitchClosed,
    magnetOn,
    magnetForceN,
    magnetCurrentA,
    airGapMm,
    bimTempC,
    bimKappa: bim.kappa,
    bimDeflectionM: bim.deflection,
    bimDeflectionMm: bim.deflectionMm,
    tripGapMm: gapMm,
    bimContactTripped,
    dialAngleRad: dialAngle(level),
    heaterTempC,
    heaterGlow,
    powerW,
    currentA: powerW / DIM.V_MAINS,
    toastLevel,
    phaseId,
    phaseTitle,
    phaseSub,
    phaseBadge,
    phaseColor,
  };
}
