// Géométrie 3D procédurale du grille-pain mécanique (Three.js).
// Chaque pièce est positionnée à partir de DIM (physics.js) et animée par update(state, opts).
import * as THREE from 'three';
import {DIM, clamp, lerp} from './physics.js';

const V3 = THREE.Vector3;

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function breadShape(w, h) {
  const s = new THREE.Shape();
  const hw = w / 2;
  s.moveTo(-hw + 0.006, 0);
  s.lineTo(hw - 0.006, 0);
  s.quadraticCurveTo(hw, 0, hw, 0.006);
  s.lineTo(hw, h * 0.72);
  // Couronne bombée typique d'une tranche de pain de mie
  s.bezierCurveTo(hw + 0.005, h * 0.88, hw * 0.55, h * 1.02, 0, h * 1.0);
  s.bezierCurveTo(-hw * 0.55, h * 1.02, -hw - 0.005, h * 0.88, -hw, h * 0.72);
  s.lineTo(-hw, 0.006);
  s.quadraticCurveTo(-hw, 0, -hw + 0.006, 0);
  return s;
}

/**
 * Crée un ressort hélicoïdal centré en (0, 0..1, 0) afin de pouvoir l'étirer/comprimer proprement sur Y.
 */
function buildHelixGeometry(radius, turns, wireRadius, segs = 180) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * turns * Math.PI * 2;
    pts.push(new V3(Math.cos(a) * radius, u, Math.sin(a) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segs, wireRadius, 8, false);
}

/**
 * Crée un ruban rectangulaire segmenté le long de Y (0..L) pour déformation exacte du bilame.
 */
function buildStripGeometry(length, width, thickness, segs = 28) {
  const geo = new THREE.BoxGeometry(thickness, length, width, 1, segs, 1);
  // Décaler pour que la base soit à y = 0 et le sommet à y = length
  geo.translate(0, length / 2, 0);
  // Mémoriser les positions de repos
  geo.userData.basePos = new Float32Array(geo.attributes.position.array);
  return geo;
}

/**
 * Déforme un ruban du bilame selon un arc de cercle exact de courbure kappa (1/m).
 * offsetX permet de placer la couche Laiton (-h/4) et la couche Invar (+h/4) côte à côte sans jeu.
 */
function bendStripGeometry(geo, kappa, offsetX) {
  const base = geo.userData.basePos;
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  if (Math.abs(kappa) < 1e-4) {
    for (let i = 0; i < n; i++) {
      pos[i * 3] = base[i * 3] + offsetX;
      pos[i * 3 + 1] = base[i * 3 + 1];
      pos[i * 3 + 2] = base[i * 3 + 2];
    }
  } else {
    const R = 1 / kappa;
    for (let i = 0; i < n; i++) {
      const bx = base[i * 3] + offsetX;
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      const theta = by * kappa; // angle le long de l'arc
      const r = R - bx;
      // Courbure vers +X quand kappa > 0
      pos[i * 3] = R - r * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(theta);
      pos[i * 3 + 2] = bz;
    }
  }
  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
}

export function buildToaster() {
  const root = new THREE.Group();

  // ------------------------------------------------------------ Matériaux (règles studio clair : roughness >= 0.45 sur grandes surfaces)
  const mat = {
    bakelite: new THREE.MeshStandardMaterial({color: '#2b2623', roughness: 0.56, metalness: 0.08}),
    rubber: new THREE.MeshStandardMaterial({color: '#1f1d1b', roughness: 0.85, metalness: 0.0}),
    steel: new THREE.MeshStandardMaterial({color: '#c7c2ba', roughness: 0.46, metalness: 0.72, envMapIntensity: 0.55}),
    darkSteel: new THREE.MeshStandardMaterial({color: '#5b6068', roughness: 0.48, metalness: 0.68, envMapIntensity: 0.55}),
    ironCore: new THREE.MeshStandardMaterial({color: '#464a52', roughness: 0.52, metalness: 0.62, envMapIntensity: 0.5}),
    chromeShell: new THREE.MeshStandardMaterial({
      color: '#dedad2',
      roughness: 0.45,
      metalness: 0.68,
      envMapIntensity: 0.52,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    }),
    mica: new THREE.MeshStandardMaterial({color: '#cbbba2', roughness: 0.78, metalness: 0.05}),
    ceramic: new THREE.MeshStandardMaterial({color: '#e8e0d2', roughness: 0.65, metalness: 0.02}),
    copper: new THREE.MeshStandardMaterial({color: '#c76f38', roughness: 0.42, metalness: 0.80, envMapIntensity: 0.65}),
    coilWire: new THREE.MeshStandardMaterial({color: '#b45824', roughness: 0.44, metalness: 0.78, envMapIntensity: 0.6}),
    brass: new THREE.MeshStandardMaterial({color: '#dfa838', roughness: 0.38, metalness: 0.82, envMapIntensity: 0.7}),
    invar: new THREE.MeshStandardMaterial({color: '#738296', roughness: 0.42, metalness: 0.76, envMapIntensity: 0.65}),
    silver: new THREE.MeshStandardMaterial({color: '#e5e7ea', roughness: 0.35, metalness: 0.88}),
    nichrome: new THREE.MeshStandardMaterial({
      color: '#555250',
      roughness: 0.55,
      metalness: 0.6,
      emissive: new THREE.Color('#ff4208'),
      emissiveIntensity: 0,
    }),
    auxHeater: new THREE.MeshStandardMaterial({
      color: '#625750',
      roughness: 0.5,
      metalness: 0.65,
      emissive: new THREE.Color('#ff5510'),
      emissiveIntensity: 0,
    }),
    accent: new THREE.MeshStandardMaterial({color: '#e3562a', roughness: 0.46, metalness: 0.1}),
    breadCrust: new THREE.MeshStandardMaterial({color: '#b47435', roughness: 0.88, metalness: 0.0}),
    breadCrumb: new THREE.MeshStandardMaterial({color: '#f2e3c6', roughness: 0.92, metalness: 0.0}),
    flux: new THREE.MeshBasicMaterial({color: '#2e88d6', transparent: true, opacity: 0, depthWrite: false}),
    spark: new THREE.MeshBasicMaterial({color: '#ff9030', transparent: true, opacity: 0}),
    wireRed: new THREE.MeshStandardMaterial({color: '#c9452c', roughness: 0.6, metalness: 0.05}),
    wireBlue: new THREE.MeshStandardMaterial({color: '#346a96', roughness: 0.6, metalness: 0.05}),
  };

  const shadow = (m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // ============================================================ 1. SOCLE & PIEDS
  const baseGroup = new THREE.Group();
  root.add(baseGroup);

  const baseShape = roundedRectShape(DIM.W + 0.008, DIM.D + 0.008, 0.016);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {depth: 0.014, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 3});
  baseGeo.rotateX(-Math.PI / 2);
  const basePlate = shadow(new THREE.Mesh(baseGeo, mat.bakelite));
  basePlate.position.y = DIM.FOOT_H;
  baseGroup.add(basePlate);

  // 4 pieds caoutchouc
  const footGeo = new THREE.CylinderGeometry(0.012, 0.014, DIM.FOOT_H, 20);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const f = shadow(new THREE.Mesh(footGeo, mat.rubber));
      f.position.set(sx * (DIM.W / 2 - 0.022), DIM.FOOT_H / 2, sz * (DIM.D / 2 - 0.020));
      baseGroup.add(f);
    }
  }

  // Cloison interne métallique séparant la chambre de chauffe (gauche) de la baie mécanique (droite)
  const bulkhead = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.146, DIM.D - 0.018), mat.darkSteel));
  bulkhead.position.set(0.056, DIM.BASE_Y + 0.086, 0);
  baseGroup.add(bulkhead);

  // ============================================================ 2. CHAMBRE DE CHAUFFE (MICA + NICHROME)
  const heaterGroup = new THREE.Group();
  root.add(heaterGroup);

  const micaZs = [-0.052, 0.0, 0.052];
  for (const mz of micaZs) {
    const board = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.118, 0.0024), mat.mica));
    board.position.set(DIM.SLOT_X, DIM.BASE_Y + 0.088, mz);
    heaterGroup.add(board);

    // Fil chauffant en nichrome enroulé en zigzag sur les deux faces du mica
    const turns = 11;
    const x0 = DIM.SLOT_X - 0.060;
    const x1 = DIM.SLOT_X + 0.060;
    const yBot = DIM.BASE_Y + 0.036;
    const yTop = DIM.BASE_Y + 0.138;
    for (let i = 0; i < turns; i++) {
      const x = lerp(x0, x1, i / (turns - 1));
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.0016, yTop - yBot, 0.0044), mat.nichrome);
      rib.position.set(x, (yBot + yTop) / 2, mz);
      heaterGroup.add(rib);
    }
  }

  // Fils de guidage verticaux des tranches de pain
  const guideGeo = new THREE.CylinderGeometry(0.0008, 0.0008, 0.116, 6);
  for (const sz of DIM.SLOT_Z) {
    for (const dz of [-0.012, 0.012]) {
      for (const dx of [-0.042, 0.0, 0.042]) {
        const g = new THREE.Mesh(guideGeo, mat.steel);
        g.position.set(DIM.SLOT_X + dx, DIM.BASE_Y + 0.090, sz + dz);
        heaterGroup.add(g);
      }
    }
  }

  // ============================================================ 3. TIGE GUIDE & RESSORT DE RAPPEL
  const springGroup = new THREE.Group();
  root.add(springGroup);

  const guideRod = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, DIM.ROD_Y1 - DIM.ROD_Y0, 16), mat.steel));
  guideRod.position.set(DIM.ROD_X, (DIM.ROD_Y0 + DIM.ROD_Y1) / 2, DIM.ROD_Z);
  springGroup.add(guideRod);

  // Support haut de la tige
  const rodTopCap = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 0.026), mat.darkSteel));
  rodTopCap.position.set(DIM.ROD_X - 0.007, DIM.ROD_Y1, DIM.ROD_Z);
  springGroup.add(rodTopCap);

  // Ressort hélicoïdal de compression (entre y = BASE_Y + 0.014 et carriageY - 0.006)
  const springBaseY = DIM.BASE_Y + 0.014;
  const springMesh = shadow(new THREE.Mesh(buildHelixGeometry(0.0085, 11, 0.00135, 190), mat.darkSteel));
  springMesh.position.set(DIM.ROD_X, springBaseY, DIM.ROD_Z);
  springGroup.add(springMesh);

  // ============================================================ 4. CHARIOT, BERCEAUX, LEVIER, PALETTE & PAIN
  const carriageGroup = new THREE.Group();
  root.add(carriageGroup);

  // Douille coulissante sur la tige
  const collar = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 18), mat.steel));
  collar.position.set(DIM.ROD_X, 0, DIM.ROD_Z);
  carriageGroup.add(collar);

  // Traverse reliant les berceaux à pain à la baie de commande
  const crossbar = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.088), mat.steel));
  crossbar.position.set(DIM.ROD_X, 0, 0);
  carriageGroup.add(crossbar);

  // Deux berceaux horizontaux sous les tranches de pain (traversent la cloison par des fentes)
  for (const sz of DIM.SLOT_Z) {
    const cradle = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.0035, 0.016), mat.steel));
    cradle.position.set(DIM.SLOT_X + 0.018, -0.004, sz);
    carriageGroup.add(cradle);
  }

  // Bras et manette extérieure (côté +X)
  const leverArm = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.005, 0.014), mat.steel));
  leverArm.position.set(DIM.ROD_X + 0.036, 0, 0);
  carriageGroup.add(leverArm);

  const leverKnobGeo = new THREE.BoxGeometry(0.028, 0.016, 0.036);
  const leverKnob = shadow(new THREE.Mesh(leverKnobGeo, mat.bakelite));
  leverKnob.position.set(DIM.W / 2 + 0.014, 0, 0);
  carriageGroup.add(leverKnob);

  const leverAccent = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.017, 0.037), mat.accent);
  leverAccent.position.set(DIM.W / 2 + 0.004, 0, 0);
  carriageGroup.add(leverAccent);

  // Doigt isolant en céramique sous le chariot pour actionner le contacteur principal
  const striker = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.010), mat.ceramic));
  striker.position.set(DIM.SW_X, -0.016, DIM.SW_Z);
  carriageGroup.add(striker);

  // Palette ferromagnétique (descend au contact des pôles de l'électro-aimant à y = MAG_Y + 0.019)
  // Quand stroke = 1 : carriageY = CARRIAGE_TOP_Y - STROKE = 0.058 -> palette à y_rel = -0.001 -> y_world = 0.057
  const armatureYRel = (DIM.MAG_Y + 0.019) - (DIM.CARRIAGE_TOP_Y - DIM.STROKE);
  const armatureArm = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.0035, 0.014), mat.steel));
  armatureArm.position.set(DIM.MAG_X - 0.010, armatureYRel + 0.004, DIM.MAG_Z);
  carriageGroup.add(armatureArm);

  const armaturePlate = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0045, 0.026), mat.ironCore));
  armaturePlate.position.set(DIM.MAG_X, armatureYRel, DIM.MAG_Z);
  carriageGroup.add(armaturePlate);

  // Tranches de pain (montées dans un sous-groupe pour pouvoir les élever en vue éclatée)
  const breadGroup = new THREE.Group();
  carriageGroup.add(breadGroup);
  const bShape = breadShape(DIM.BREAD_L, DIM.BREAD_H);
  const bGeo = new THREE.ExtrudeGeometry(bShape, {depth: DIM.BREAD_T, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2});
  bGeo.translate(0, 0, -DIM.BREAD_T / 2);
  // 2 groupes de matériaux sur ExtrudeGeometry : 0 = faces (mie), 1 = tranches (croûte)
  for (const sz of DIM.SLOT_Z) {
    const slice = shadow(new THREE.Mesh(bGeo, [mat.breadCrumb, mat.breadCrust]));
    slice.position.set(DIM.SLOT_X, -0.002, sz);
    breadGroup.add(slice);
  }

  // ============================================================ 5. CONTACTEUR PRINCIPAL (LAMES DE CUIVRE)
  const switchGroup = new THREE.Group();
  root.add(switchGroup);

  const swBlock = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.016), mat.ceramic));
  swBlock.position.set(DIM.SW_X - 0.018, DIM.SW_Y, DIM.SW_Z);
  switchGroup.add(swBlock);

  // Lame inférieure fixe
  const swLower = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0016, 0.008), mat.copper));
  swLower.position.set(DIM.SW_X - 0.002, DIM.SW_Y - 0.003, DIM.SW_Z);
  switchGroup.add(swLower);
  const rivetBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 12), mat.silver);
  rivetBot.position.set(DIM.SW_X + 0.008, DIM.SW_Y - 0.0018, DIM.SW_Z);
  switchGroup.add(rivetBot);

  // Lame supérieure flexible (pivote autour de son ancrage dans le bloc céramique)
  const swUpperPivot = new THREE.Group();
  swUpperPivot.position.set(DIM.SW_X - 0.012, DIM.SW_Y + 0.005, DIM.SW_Z);
  switchGroup.add(swUpperPivot);
  const swUpper = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.0016, 0.008), mat.copper));
  swUpper.position.set(0.0125, 0, 0);
  swUpperPivot.add(swUpper);
  const rivetTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 12), mat.silver);
  rivetTop.position.set(0.020, -0.0012, 0);
  swUpperPivot.add(rivetTop);

  // Étincelle / point lumineux de contact fermé
  const swSpark = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 12, 12), mat.spark);
  swSpark.position.set(DIM.SW_X + 0.008, DIM.SW_Y - 0.0005, DIM.SW_Z);
  switchGroup.add(swSpark);

  // ============================================================ 6. ÉLECTRO-AIMANT (NOYAU EN U + BOBINE + FLUX)
  const magnetGroup = new THREE.Group();
  root.add(magnetGroup);

  // Noyau ferromagnétique en U (base + 2 jambes polaires)
  const coreBase = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.028), mat.ironCore));
  coreBase.position.set(DIM.MAG_X, DIM.MAG_Y - 0.012, DIM.MAG_Z);
  magnetGroup.add(coreBase);

  for (const dz of [-0.010, 0.010]) {
    const leg = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.0065), mat.ironCore));
    leg.position.set(DIM.MAG_X, DIM.MAG_Y + 0.003, DIM.MAG_Z + dz);
    magnetGroup.add(leg);
  }

  // Bobine de fil de cuivre émaillé autour du noyau central
  const bobbinFlangeGeo = new THREE.BoxGeometry(0.026, 0.0022, 0.032);
  for (const dy of [-0.008, 0.011]) {
    const fl = shadow(new THREE.Mesh(bobbinFlangeGeo, mat.bakelite));
    fl.position.set(DIM.MAG_X, DIM.MAG_Y + dy, DIM.MAG_Z);
    magnetGroup.add(fl);
  }
  // Spires de cuivre visibles
  for (let i = 0; i < 8; i++) {
    const wy = lerp(DIM.MAG_Y - 0.006, DIM.MAG_Y + 0.009, i / 7);
    const turn = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0019, 0.030), mat.coilWire));
    turn.position.set(DIM.MAG_X, wy, DIM.MAG_Z);
    magnetGroup.add(turn);
  }

  // Lignes de flux magnétique (anneaux translucides entre les deux pôles)
  const fluxRings = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.011 + i * 0.0045;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0011, 8, 32), mat.flux);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(DIM.MAG_X + (i - 1) * 0.004, DIM.MAG_Y + 0.018, DIM.MAG_Z);
    magnetGroup.add(ring);
    fluxRings.push(ring);
  }

  // ============================================================ 7. BILAME THERMOSTATIQUE (LAITON + INVAR) & CAME
  const bimGroup = new THREE.Group();
  root.add(bimGroup);

  // Socle isolant d'ancrage du bilame
  const bimMount = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.018), mat.ceramic));
  bimMount.position.set(DIM.BIM_X, DIM.BIM_Y0 - 0.006, DIM.BIM_Z);
  bimGroup.add(bimMount);

  // Vis de fixation
  const bimBolt = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.008, 12), mat.steel));
  bimBolt.rotation.z = Math.PI / 2;
  bimBolt.position.set(DIM.BIM_X + 0.008, DIM.BIM_Y0 - 0.003, DIM.BIM_Z);
  bimGroup.add(bimBolt);

  // Deux couches métalliques soudées : Laiton (-X, forte dilatation) et Invar (+X, faible dilatation)
  const halfH = DIM.BIM_H * 0.65; // légèrement épaissi pour la lisibilité visuelle (1.3 mm total)
  const brassGeo = buildStripGeometry(DIM.BIM_L, DIM.BIM_W, halfH, 28);
  const invarGeo = buildStripGeometry(DIM.BIM_L, DIM.BIM_W, halfH, 28);
  const brassMesh = shadow(new THREE.Mesh(brassGeo, mat.brass));
  const invarMesh = shadow(new THREE.Mesh(invarGeo, mat.invar));
  brassMesh.position.set(DIM.BIM_X, DIM.BIM_Y0, DIM.BIM_Z);
  invarMesh.position.set(DIM.BIM_X, DIM.BIM_Y0, DIM.BIM_Z);
  bimGroup.add(brassMesh, invarMesh);

  // Petite résistance auxiliaire enroulée à la base du bilame
  const auxCoil = new THREE.Mesh(buildHelixGeometry(0.0072, 7, 0.0009, 96), mat.auxHeater);
  auxCoil.position.set(DIM.BIM_X, DIM.BIM_Y0 + 0.004, DIM.BIM_Z);
  auxCoil.scale.set(0.35, 0.024, 0.92);
  bimGroup.add(auxCoil);

  // Contact de coupure (déplacé par la came du thermostat)
  const tripAssembly = new THREE.Group();
  bimGroup.add(tripAssembly);

  const tripBladePivot = new THREE.Group();
  tripBladePivot.position.set(0, DIM.BIM_Y0 + 0.012, DIM.BIM_Z);
  tripAssembly.add(tripBladePivot);

  const tripBlade = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.0018, DIM.BIM_L - 0.012, 0.008), mat.copper));
  tripBlade.position.set(0, (DIM.BIM_L - 0.012) / 2, 0);
  tripBladePivot.add(tripBlade);

  const tripTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.0032, 12), mat.silver);
  tripTip.rotation.z = Math.PI / 2;
  tripTip.position.set(-0.0014, DIM.BIM_L - 0.017, 0);
  tripBladePivot.add(tripTip);

  // Arbre et came excentrique reliés à la molette de brunissage (façade avant +Z)
  const dialGroup = new THREE.Group();
  dialGroup.position.set(DIM.DIAL_X, DIM.DIAL_Y, DIM.DIAL_Z);
  root.add(dialGroup);

  // Collerette graduée fixe (autour de la molette)
  const dialBezel = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.020, 0.004, 32), mat.steel));
  dialBezel.rotation.x = Math.PI / 2;
  dialBezel.position.z = -0.001;
  dialGroup.add(dialBezel);

  // Bouton rotatif + arbre + came excentrique
  const dialRot = new THREE.Group();
  dialGroup.add(dialRot);

  const knobBody = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0155, 0.014, 28), mat.bakelite));
  knobBody.rotation.x = Math.PI / 2;
  knobBody.position.z = 0.007;
  dialRot.add(knobBody);

  // Index orange sur la molette
  const knobIndex = new THREE.Mesh(new THREE.BoxGeometry(0.0028, 0.012, 0.003), mat.accent);
  knobIndex.position.set(0, 0.006, 0.0145);
  dialRot.add(knobIndex);

  // Arbre allant de la molette vers la came près du bilame
  const shaftLen = DIM.DIAL_Z - DIM.BIM_Z + 0.004;
  const dialShaft = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, shaftLen, 14), mat.brass));
  dialShaft.rotation.x = Math.PI / 2;
  dialShaft.position.z = -shaftLen / 2;
  dialRot.add(dialShaft);

  // Came excentrique en laiton (décalée vers +X pour pousser la lame de coupure sans toucher le bilame)
  const camDisc = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 24), mat.brass));
  camDisc.rotation.x = Math.PI / 2;
  camDisc.position.set(0.014, 0.002, -shaftLen + 0.007);
  dialRot.add(camDisc);

  // Câblage interne symbolique (fils rouge phase et bleu neutre reliant contacteur, bobine et bilame)
  const addWire = (pts, material) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0012, 6, false), material);
    root.add(m);
    return m;
  };
  addWire([[DIM.SW_X + 0.008, DIM.SW_Y - 0.004, DIM.SW_Z], [DIM.SW_X + 0.018, 0.020, -0.012], [DIM.MAG_X + 0.012, DIM.MAG_Y - 0.004, DIM.MAG_Z]], mat.wireRed);
  addWire([[DIM.MAG_X + 0.012, DIM.MAG_Y + 0.006, DIM.MAG_Z], [DIM.MAG_X + 0.018, 0.044, 0.004], [DIM.BIM_X + 0.005, DIM.BIM_Y0 - 0.004, DIM.BIM_Z]], mat.wireBlue);

  // ============================================================ 8. CARROSSERIE CHROMÉE (AVEC COUPE & MODE FANTÔME)
  const shellGroup = new THREE.Group();
  root.add(shellGroup);

  // On construit la carrosserie en 2 parties :
  // - Partie chambre de chauffe (gauche) avec les 2 fentes à pain
  // - Capot de la baie mécanique (droite, masqué en mode coupe pour voir le bilame et l'électro-aimant !)
  const shellMain = new THREE.Group();
  const shellBay = new THREE.Group();
  shellGroup.add(shellMain, shellBay);

  const shellH = DIM.H - 0.014;
  const shellY0 = DIM.BASE_Y + 0.014;
  const wallT = 0.003;

  // Paroi gauche (-X)
  const leftWall = shadow(new THREE.Mesh(new THREE.BoxGeometry(wallT, shellH, DIM.D), mat.chromeShell));
  leftWall.position.set(-DIM.W / 2 + wallT / 2, shellY0 + shellH / 2, 0);
  shellMain.add(leftWall);

  // Paroi arrière (-Z) couvrant la chambre de chauffe
  const backMainW = DIM.W * 0.72;
  const backWall = shadow(new THREE.Mesh(new THREE.BoxGeometry(backMainW, shellH, wallT), mat.chromeShell));
  backWall.position.set(-DIM.W / 2 + backMainW / 2, shellY0 + shellH / 2, -DIM.D / 2 + wallT / 2);
  shellMain.add(backWall);

  // Paroi avant (+Z) couvrant la chambre de chauffe (laisse la baie de commande à droite ouverte en coupe)
  const frontWall = shadow(new THREE.Mesh(new THREE.BoxGeometry(backMainW, shellH, wallT), mat.chromeShell));
  frontWall.position.set(-DIM.W / 2 + backMainW / 2, shellY0 + shellH / 2, DIM.D / 2 - wallT / 2);
  shellMain.add(frontWall);

  // Plateau supérieur perforé de 2 fentes (sur la chambre de chauffe)
  const topShape = new THREE.Shape();
  const tx0 = -DIM.W / 2;
  const tx1 = -DIM.W / 2 + backMainW;
  const tz0 = -DIM.D / 2;
  const tz1 = DIM.D / 2;
  topShape.moveTo(tx0, tz0);
  topShape.lineTo(tx1, tz0);
  topShape.lineTo(tx1, tz1);
  topShape.lineTo(tx0, tz1);
  topShape.closePath();

  for (const sz of DIM.SLOT_Z) {
    const hole = new THREE.Path();
    const hx0 = DIM.SLOT_X - DIM.SLOT_L / 2;
    const hx1 = DIM.SLOT_X + DIM.SLOT_L / 2;
    const hz0 = sz - DIM.SLOT_W / 2;
    const hz1 = sz + DIM.SLOT_W / 2;
    hole.moveTo(hx0, hz0);
    hole.lineTo(hx1, hz0);
    hole.lineTo(hx1, hz1);
    hole.lineTo(hx0, hz1);
    hole.closePath();
    topShape.holes.push(hole);
  }
  const topGeo = new THREE.ExtrudeGeometry(topShape, {depth: 0.004, bevelEnabled: false});
  topGeo.rotateX(Math.PI / 2);
  const topDeck = shadow(new THREE.Mesh(topGeo, mat.chromeShell));
  topDeck.position.y = shellY0 + shellH + 0.002;
  shellMain.add(topDeck);

  // Capot de la baie de commande droite (visible uniquement en mode "coque fermée" ou "fantôme")
  const bayW = DIM.W - backMainW;
  const bayX = tx1 + bayW / 2;
  const bayTop = shadow(new THREE.Mesh(new THREE.BoxGeometry(bayW, 0.004, DIM.D), mat.chromeShell));
  bayTop.position.set(bayX, shellY0 + shellH, 0);
  shellBay.add(bayTop);
  const bayFront = shadow(new THREE.Mesh(new THREE.BoxGeometry(bayW, shellH, wallT), mat.chromeShell));
  bayFront.position.set(bayX, shellY0 + shellH / 2, DIM.D / 2 - wallT / 2);
  shellBay.add(bayFront);
  const bayBack = shadow(new THREE.Mesh(new THREE.BoxGeometry(bayW, shellH, wallT), mat.chromeShell));
  bayBack.position.set(bayX, shellY0 + shellH / 2, -DIM.D / 2 + wallT / 2);
  shellBay.add(bayBack);
  // Paroi droite avec fente verticale pour le levier
  for (const sz of [-1, 1]) {
    const sidePiece = shadow(new THREE.Mesh(new THREE.BoxGeometry(wallT, shellH, DIM.D / 2 - 0.012), mat.chromeShell));
    sidePiece.position.set(DIM.W / 2 - wallT / 2, shellY0 + shellH / 2, sz * (DIM.D / 4 + 0.006));
    shellBay.add(sidePiece);
  }

  // ============================================================ ANCRES 3D POUR LES ÉTIQUETTES
  const anchors = {
    bilame: new V3(DIM.BIM_X, DIM.BIM_Y0 + DIM.BIM_L * 0.72, DIM.BIM_Z),
    aimant: new V3(DIM.MAG_X, DIM.MAG_Y + 0.008, DIM.MAG_Z),
    ressort: new V3(DIM.ROD_X, DIM.BASE_Y + 0.052, DIM.ROD_Z),
    contacteur: new V3(DIM.SW_X + 0.005, DIM.SW_Y, DIM.SW_Z),
    nichrome: new V3(DIM.SLOT_X, DIM.BASE_Y + 0.112, 0.052),
    molette: new V3(DIM.DIAL_X, DIM.DIAL_Y, DIM.DIAL_Z + 0.012),
  };

  // Couleurs de pain pour interpolation de Maillard
  const colRaw = new THREE.Color('#f4e7cb');
  const colGold = new THREE.Color('#c88234');
  const colDark = new THREE.Color('#7a4116');
  const colTmp = new THREE.Color();

  /**
   * Met à jour toute la géométrie 3D à partir de l'état physique `s` et des options d'affichage.
   * shellMode: 0 = coupe (baie ouverte), 1 = coque transparente/fantôme, 2 = coque opaque fermée
   */
  function update(s, opts = {}) {
    const {exploded = 0, shellMode = 0, fluxBoost = 0, time = 0} = opts;

    // 1. Chariot & levier
    carriageGroup.position.y = s.carriageY + exploded * 0.015;
    breadGroup.position.y = exploded * 0.085;

    // 2. Ressort hélicoïdal (comprimé entre springBaseY et le bas de la douille)
    const springLen = Math.max(0.022, s.carriageY - 0.007 - springBaseY);
    springMesh.scale.y = springLen;

    // 3. Contacteur principal (flexion de la lame supérieure quand le doigt céramique appuie)
    const swPress = clamp((s.strokeFrac - 0.82) / 0.16, 0, 1);
    swUpperPivot.rotation.z = -swPress * 0.28;
    mat.spark.opacity = s.mainSwitchClosed ? 0.55 + 0.35 * Math.sin(time * 24) : 0;
    swSpark.visible = s.mainSwitchClosed;

    // 4. Résistances en nichrome & pain
    mat.nichrome.emissiveIntensity = s.heaterGlow * 0.85; // < 1.0 pour préserver le détail
    mat.auxHeater.emissiveIntensity = s.magnetOn ? 0.72 : s.heaterGlow * 0.3;

    if (s.toastLevel < 0.55) {
      colTmp.copy(colRaw).lerp(colGold, s.toastLevel / 0.55);
    } else {
      colTmp.copy(colGold).lerp(colDark, (s.toastLevel - 0.55) / 0.45);
    }
    mat.breadCrumb.color.copy(colTmp);

    // 5. Électro-aimant & lignes de flux magnétique
    const fluxAlpha = s.magnetOn ? (0.34 + fluxBoost * 0.45) * (0.85 + 0.15 * Math.sin(time * 12)) : 0;
    mat.flux.opacity = fluxAlpha;
    for (let i = 0; i < fluxRings.length; i++) {
      fluxRings[i].visible = s.magnetOn;
      const pulse = 1 + 0.05 * Math.sin(time * 10 - i * 1.1);
      fluxRings[i].scale.setScalar(pulse);
    }

    // 6. Bilame thermostatique (courbure exacte par Timoshenko)
    // On amplifie très légèrement la courbure visuelle (x1.15) tout en gardant le contact exact à tripGap
    const visKappa = s.bimKappa * 1.15;
    bendStripGeometry(brassGeo, visKappa, -halfH * 0.52);
    bendStripGeometry(invarGeo, visKappa, +halfH * 0.52);

    // Position du contact de coupure pilotée par le niveau thermostat (tripGapMm)
    const tripX = DIM.BIM_X + halfH + (s.tripGapMm / 1000) * 1.15 + 0.0022;
    tripAssembly.position.x = tripX;
    // Légère ouverture du contact de coupure quand le bilame le pousse
    const pushOver = Math.max(0, s.bimDeflectionMm - s.tripGapMm * 0.92);
    tripBladePivot.rotation.z = -clamp(pushOver * 0.14, 0, 0.22);

    // 7. Molette thermostat & came excentrique
    dialRot.rotation.z = -s.dialAngleRad;

    // 8. Modes d'affichage : Coupe / Fantôme / Fermé & Vue éclatée
    shellGroup.position.y = exploded * 0.115;
    heaterGroup.position.x = -exploded * 0.032;
    bimGroup.position.x = exploded * 0.036;
    magnetGroup.position.z = -exploded * 0.028;

    if (shellMode === 0) {
      // Coupe technique : chambre habillée en satin semi-opaque, baie mécanique totalement dégagée
      shellMain.visible = true;
      shellBay.visible = false;
      mat.chromeShell.opacity = 0.32;
      mat.chromeShell.depthWrite = false;
    } else if (shellMode === 1) {
      // Coque complète transparente (Rayons X)
      shellMain.visible = true;
      shellBay.visible = true;
      mat.chromeShell.opacity = 0.22;
      mat.chromeShell.depthWrite = false;
    } else {
      // Coque fermée opaque
      shellMain.visible = true;
      shellBay.visible = true;
      mat.chromeShell.opacity = 1.0;
      mat.chromeShell.depthWrite = true;
    }

    // Mise à jour des ancres dynamiques pour les étiquettes
    anchors.bilame.set(DIM.BIM_X + s.bimDeflectionM * 0.8 + exploded * 0.036, DIM.BIM_Y0 + DIM.BIM_L * 0.72, DIM.BIM_Z);
    anchors.aimant.set(DIM.MAG_X, DIM.MAG_Y + 0.008, DIM.MAG_Z - exploded * 0.028);
    anchors.ressort.set(DIM.ROD_X, springBaseY + springLen * 0.55, DIM.ROD_Z);
    anchors.contacteur.set(DIM.SW_X + 0.006, DIM.SW_Y, DIM.SW_Z);
    anchors.nichrome.set(DIM.SLOT_X - exploded * 0.032, DIM.BASE_Y + 0.115, 0.052);
    anchors.molette.set(DIM.DIAL_X, DIM.DIAL_Y, DIM.DIAL_Z + 0.014);
  }

  return {root, anchors, update};
}
