// Studio clair pour le grille-pain mécanique : fond lin chaud, ombres VSM douces, GTAO,
// boîte à lumière PMREM, et paliers de qualité pour rester fluide sur GPU intégré.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Pass} from 'three/addons/postprocessing/Pass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {buildToaster} from './toaster.js';

const V3 = THREE.Vector3;
export const COL = {bg: '#f2e8dc', floor: '#ebe0d2', grid: '#d9cbb8'};

const FLOOR_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform vec3 uFloor;
  uniform vec3 uGrid;
  uniform vec3 uBg;
  varying vec3 vW;
  void main() {
    // Grille d'établi discrète tous les 50 mm
    vec2 g = abs(fract(vW.xz / 0.05 + 0.5) - 0.5) / 0.05;
    float line = 1.0 - smoothstep(0.0, 0.0014, min(g.x, g.y));
    // Croix d'axe principale
    float axis = 1.0 - smoothstep(0.0, 0.0022, min(abs(vW.x), abs(vW.z)));
    float m = max(line * 0.35, axis * 0.65);
    vec3 col = mix(uFloor, uGrid, m);
    float d = length(vW.xz);
    float fade = smoothstep(0.32, 0.95, d);
    gl_FragColor = vec4(mix(col, uBg, fade), 1.0);
  }
`;

export function createToasterStage({canvas}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COL.bg);
  scene.fog = new THREE.Fog(COL.bg, 1.2, 3.2);

  const camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.01, 20);

  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: 8}),
  );
  composer.addPass(new RenderPass(scene, camera));

  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.72;
  gtao.updateGtaoMaterial({
    radius: 0.025,
    distanceExponent: 1.4,
    thickness: 0.5,
    scale: 1.0,
    samples: 16,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  gtao.updatePdMaterial({lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16});

  class Toggle extends Pass {
    constructor(fn) {
      super();
      this.needsSwap = false;
      this.fn = fn;
    }
    render() {
      this.fn();
    }
  }

  // Environnement PMREM studio (boîtes à lumière douces)
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color('#eae0d2');
    const panel = (w, h, pos, k) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({color: new THREE.Color(1, 0.98, 0.95).multiplyScalar(k), side: THREE.DoubleSide}),
      );
      m.position.copy(pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    panel(6, 6, new V3(0, 7, 1), 2.2);
    panel(2.5, 6, new V3(6, 3, 4), 2.6);
    panel(2.5, 6, new V3(-6, 3, -3), 1.8);
    panel(8, 1.5, new V3(0, 1.5, 6), 1.4);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 0.85;
    pm.dispose();
  }

  // Éclairage studio 3 points
  const key = new THREE.DirectionalLight('#fff7ec', 2.2);
  key.position.set(0.65, 1.15, 0.75);
  key.castShadow = true;
  const EXT = 0.35;
  Object.assign(key.shadow.camera, {left: -EXT, right: EXT, top: EXT, bottom: -EXT, near: 0.2, far: 3.5});
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.radius = 3.5;
  scene.add(key);

  const fill = new THREE.DirectionalLight('#dfe9f5', 0.75);
  fill.position.set(-0.8, 0.55, -0.4);
  scene.add(fill);

  const hemi = new THREE.HemisphereLight('#fffaf2', '#d7c6b0', 0.65);
  scene.add(hemi);

  // Sol d'établi + récepteur d'ombre avec polygonOffset (évite le z-fighting en post-processing)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.ShaderMaterial({
      vertexShader: FLOOR_VERT,
      fragmentShader: FLOOR_FRAG,
      uniforms: {
        uFloor: {value: new THREE.Color(COL.floor)},
        uGrid: {value: new THREE.Color(COL.grid)},
        uBg: {value: new THREE.Color(COL.bg)},
      },
      side: THREE.DoubleSide,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.0005;
  scene.add(floor);

  const shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({color: '#6b533b', opacity: 0.24, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}),
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  const floorVis = (v) => () => {
    floor.visible = v;
    shadowCatcher.visible = v;
  };
  composer.addPass(new Toggle(floorVis(false)));
  composer.addPass(gtao);
  composer.addPass(new Toggle(floorVis(true)));
  composer.addPass(new OutputPass());

  // Modèle 3D du grille-pain
  const toaster = buildToaster();
  scene.add(toaster.root);

  function setQuality({samples = 4, ao = true, shadow = 2048}) {
    composer.renderTarget1.samples = samples;
    composer.renderTarget2.samples = samples;
    gtao.enabled = ao;
    if (key.shadow.mapSize.x !== shadow) {
      key.shadow.mapSize.set(shadow, shadow);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
  }

  function resize(w, h, pr = 1) {
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    gtao.setSize(w * pr, h * pr);
  }

  const tmpProj = new V3();
  function project(v3, W = 1600, H = 900) {
    tmpProj.copy(v3).project(camera);
    return [(tmpProj.x * 0.5 + 0.5) * W, (-tmpProj.y * 0.5 + 0.5) * H, tmpProj.z];
  }

  function frame(sim, opts, cam) {
    toaster.update(sim, opts);
    const az = (cam.az * Math.PI) / 180;
    const el = (cam.el * Math.PI) / 180;
    const r = cam.d;
    const tx = cam.tx ?? 0.015;
    const ty = cam.ty ?? 0.095;
    const tz = cam.tz ?? 0.0;
    camera.position.set(
      tx + r * Math.cos(el) * Math.sin(az),
      ty + r * Math.sin(el),
      tz + r * Math.cos(el) * Math.cos(az),
    );
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld();
    composer.render();
  }

  return {scene, camera, renderer, composer, toaster, frame, resize, setQuality, project};
}
