import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MannequinCollider, RibbonTail, extractLegSlicesFromRoot } from './cloth-engine.js?v=63';
import { createFabricLibrary } from './textures.js?v=52';
import { GARMENT_PRESETS, pickRandomLook } from './garments.js?v=63';
import {
  HOSIERY_STYLES, HOSIERY_COLORS, HOSIERY_FINISHES,
  getHosierySpec, syncBodyHosieryUniforms, makeHosieryMaterial, buildHosiery,
} from './hosiery.js?v=64';
import { POSE_PRESETS, PoseEngine } from './pose-engine.js?v=66';
import { importCustomGarmentFile } from './cloth-importer.js?v=63';
import { WebcamHandTracker } from './hand-tracker.js';
import { ClothAudio } from './audio.js?v=52';
import { getLang, setLang, detectBrowserLang, hasSavedLangPreference, t, tGarment, tFabric, tFastener } from './i18n.js?v=64';
import {
  SKIN_FINISHES, IRIS_COLORS, LIP_COLORS, HAIR_COLORS,
  DEFAULT_AVATAR, AVATAR_PRESETS, computeBodyMetrics,
  evalBodyDeformCPU, evalSquishOffsetCPU, evalRegionalSoftness,
  createBodyUniforms, attachBodyDeformShader, updateBodyUniforms,
  applyAvatarToCollider, getHeadRigTransform,
  createIrisCanvasTexture, createFaceMakeupCanvas, paintFaceMakeupTexture, buildEyelashWing,
  loadSavedAvatar, saveAvatar, buildAvatarShareUrl, randomizeAvatar,
} from './character-creator.js?v=62';
import { VrmAvatarController } from './vrm-avatar.js?v=32';
import { CreatorPassExporter } from './creator-export.js?v=64';

const canvas = document.getElementById('viewport');
const fxCanvas = document.getElementById('fxOverlay');
const fxCtx = fxCanvas.getContext('2d');
let fxHasContent = false;
function resizeFxOverlay() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  fxCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  fxCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeFxOverlay();

const FABRIC_FLECK_COLORS = {
  black_lace: '#2a2e36',
  crimson_lace: '#cf2a42',
  rose_lace: '#f098b0',
  sheer_mesh: '#3b414c',
  obsidian_satin: '#1b212e',
  ivory_satin: '#f6f0e4',
  champagne_silk: '#ebd5b8',
  burgundy_velvet: '#8a1f36',
  mist_organza: '#cfd8e2',
  indigo_denim: '#436088',
};
const cutTrail = [];
const cutFlecks = [];
const mistPuffs = [];

function spawnMistBurst() {
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.46;
  for (let i = 0; i < 42; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * 140;
    const spd = 25 + Math.random() * 95;
    mistPuffs.push({
      x: cx + Math.cos(ang) * dist * 0.65,
      y: cy + Math.sin(ang) * dist * 0.95,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd * 0.6 - 12,
      r: 10 + Math.random() * 26,
      life: 0,
      maxLife: 0.65 + Math.random() * 0.55,
    });
  }
}

function spawnCutFlecks(x, y, count = 3) {
  const col = FABRIC_FLECK_COLORS[state.fabricId] || '#e8edf2';
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 18 + Math.random() * 54;
    cutFlecks.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 16,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 9,
      len: 4 + Math.random() * 6.5,
      wid: 1.4 + Math.random() * 1.4,
      seed: Math.random() * Math.PI * 2,
      color: col,
      life: 0,
      maxLife: 0.65 + Math.random() * 0.45,
    });
  }
}

function stepAndDrawFxOverlay(dt) {
  if (!cutTrail.length && !cutFlecks.length && !mistPuffs.length) {
    if (fxHasContent) {
      fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      fxHasContent = false;
    }
    return;
  }
  fxHasContent = true;
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  // Fine water mist spray burst particles
  for (let i = mistPuffs.length - 1; i >= 0; i--) {
    const m = mistPuffs[i];
    m.life += dt;
    if (m.life >= m.maxLife) { mistPuffs.splice(i, 1); continue; }
    const p = m.life / m.maxLife;
    m.vx *= 0.93;
    m.vy = m.vy * 0.93 + 18 * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const r = m.r * (0.7 + p * 1.15);
    const alpha = Math.sin(p * Math.PI) * 0.24;
    const g = fxCtx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
    g.addColorStop(0, `rgba(218, 245, 255, ${alpha})`);
    g.addColorStop(1, 'rgba(218, 245, 255, 0)');
    fxCtx.fillStyle = g;
    fxCtx.beginPath();
    fxCtx.arc(m.x, m.y, r, 0, Math.PI * 2);
    fxCtx.fill();
  }

  // Crisp razor-thin metallic tailor's glint trail
  fxCtx.lineCap = 'round';
  for (let i = cutTrail.length - 1; i >= 0; i--) {
    const s = cutTrail[i];
    s.life += dt;
    if (s.life >= s.maxLife) { cutTrail.splice(i, 1); continue; }
    const a = 1 - s.life / s.maxLife;
    const ease = a * a;
    fxCtx.beginPath();
    fxCtx.moveTo(s.x0, s.y0);
    fxCtx.lineTo(s.x1, s.y1);
    if (s.hot) {
      fxCtx.strokeStyle = `rgba(255, 240, 186, ${ease * 0.94})`;
      fxCtx.lineWidth = 1.6 * a + 0.5;
      fxCtx.stroke();
      fxCtx.strokeStyle = `rgba(120, 248, 212, ${ease * 0.24})`;
      fxCtx.lineWidth = 5.0 * a;
      fxCtx.stroke();
    } else {
      fxCtx.strokeStyle = `rgba(220, 236, 245, ${ease * 0.34})`;
      fxCtx.lineWidth = 1.0 * a;
      fxCtx.stroke();
    }
  }

  // Light air-drifting silk/lace snippets with realistic aerodynamic flutter sway
  for (let i = cutFlecks.length - 1; i >= 0; i--) {
    const f = cutFlecks[i];
    f.life += dt;
    if (f.life >= f.maxLife) { cutFlecks.splice(i, 1); continue; }
    const flutter = Math.sin(f.life * 10.5 + f.seed) * 38;
    f.vy = Math.min(92, f.vy + 115 * dt);
    f.vx *= 0.94;
    f.x += (f.vx + flutter) * dt;
    f.y += f.vy * dt;
    f.rot += (f.vrot + Math.cos(f.life * 8.0 + f.seed) * 2.5) * dt;
    const a = 1 - f.life / f.maxLife;
    fxCtx.save();
    fxCtx.translate(f.x, f.y);
    fxCtx.rotate(f.rot);
    fxCtx.globalAlpha = a * 0.85;
    fxCtx.fillStyle = f.color;
    fxCtx.fillRect(-f.len * 0.5, -f.wid * 0.5, f.len, f.wid);
    fxCtx.restore();
  }
}
const isMobileViewport = () => window.innerWidth <= 768;
const isTouchPrimary = () => window.matchMedia?.('(pointer: coarse)')?.matches || isMobileViewport();
const isLandscapePhone = () => window.innerHeight <= 520;
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchPrimary() ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

// Soft cool-slate studio gradient dome matching reference video luminance
const bgGeo = new THREE.SphereGeometry(28, 32, 24);
const bgMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: {
    cTop: { value: new THREE.Color('#3e4c56') },
    cMid: { value: new THREE.Color('#77858f') },
    cBot: { value: new THREE.Color('#84919a') },
  },
  vertexShader: `varying vec3 vWorldPos; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBot; varying vec3 vWorldPos; void main() { float h = normalize(vWorldPos).y; vec3 col = mix(cBot, cMid, smoothstep(-0.22, 0.10, h)); col = mix(col, cTop, smoothstep(0.10, 0.72, h)); gl_FragColor = vec4(col, 1.0); }`,
});
const bgMesh = new THREE.Mesh(bgGeo, bgMat);
scene.add(bgMesh);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0.0, 1.08, 3.22);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.0, 0.94, 0.0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.35;
controls.maxDistance = 6.0;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

// Sculptural gallery studio lighting (crisp directional relief on clavicles, joints & limbs while keeping luminous porcelain!)
const hemiLight = new THREE.HemisphereLight(0xf7fbff, 0x6c7b88, 0.98);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.48);
keyLight.position.set(1.55, 3.45, 2.75);
keyLight.castShadow = true;
const shadowRes = isMobileViewport() ? 1024 : 2048;
keyLight.shadow.mapSize.set(shadowRes, shadowRes);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 11.0;
const sExt = 1.75;
keyLight.shadow.camera.left = -sExt; keyLight.shadow.camera.right = sExt; keyLight.shadow.camera.top = sExt + 0.7; keyLight.shadow.camera.bottom = -sExt;
keyLight.shadow.bias = -0.00075; keyLight.shadow.normalBias = 0.032; keyLight.shadow.radius = 6;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xe4eff9, 0.78);
fillLight.position.set(-2.5, 1.9, 1.7);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xf5faff, 0.96);
rimLight.position.set(-0.6, 2.5, -2.5);
scene.add(rimLight);

const STUDIO_LIGHT_PRESETS = {
  gallery: {
    labelKey: 'lightGallery',
    cTop: '#3e4c56', cMid: '#77858f', cBot: '#84919a', floor: 0x87949e, exposure: 1.12,
    hemiSky: 0xf7fbff, hemiGnd: 0x6c7b88, hemiInt: 0.98,
    keyCol: 0xffffff, keyInt: 1.48, keyPos: [1.55, 3.45, 2.75],
    fillCol: 0xe4eff9, fillInt: 0.78, fillPos: [-2.5, 1.9, 1.7],
    rimCol: 0xf5faff, rimInt: 0.96, rimPos: [-0.6, 2.5, -2.5],
  },
  sunset: {
    labelKey: 'lightSunset',
    cTop: '#31253a', cMid: '#8a5d5b', cBot: '#9c7868', floor: 0x8d6e62, exposure: 1.10,
    hemiSky: 0xffebd6, hemiGnd: 0x5c4146, hemiInt: 0.86,
    keyCol: 0xffc688, keyInt: 1.62, keyPos: [2.4, 2.45, 2.1],
    fillCol: 0xd0a8d8, fillInt: 0.62, fillPos: [-2.4, 1.8, 1.9],
    rimCol: 0xff9d5c, rimInt: 1.48, rimPos: [-0.9, 2.35, -2.6],
  },
  neon: {
    labelKey: 'lightNeon',
    cTop: '#12182b', cMid: '#242246', cBot: '#1d273c', floor: 0x2a334a, exposure: 1.16,
    hemiSky: 0x76b8ff, hemiGnd: 0x381948, hemiInt: 0.72,
    keyCol: 0x6ef2ff, keyInt: 1.45, keyPos: [2.2, 2.8, 2.2],
    fillCol: 0xff5ec4, fillInt: 1.18, fillPos: [-2.4, 1.9, 1.4],
    rimCol: 0x9f7aff, rimInt: 1.55, rimPos: [0.0, 2.4, -2.7],
  },
  spotlight: {
    labelKey: 'lightSpot',
    cTop: '#10141a', cMid: '#202630', cBot: '#29303b', floor: 0x333b46, exposure: 1.08,
    hemiSky: 0xc2d0de, hemiGnd: 0x161a20, hemiInt: 0.42,
    keyCol: 0xfffaf2, keyInt: 2.08, keyPos: [0.65, 4.1, 1.95],
    fillCol: 0x8299b5, fillInt: 0.36, fillPos: [-2.4, 1.5, 1.6],
    rimCol: 0xdceeff, rimInt: 1.38, rimPos: [-0.5, 2.7, -2.4],
  },
};

function applyStudioLightPreset(id, announce = false) {
  const p = STUDIO_LIGHT_PRESETS[id] || STUDIO_LIGHT_PRESETS.gallery;
  state.lightPreset = id;
  bgMat.uniforms.cTop.value.set(p.cTop);
  bgMat.uniforms.cMid.value.set(p.cMid);
  bgMat.uniforms.cBot.value.set(p.cBot);
  floorMesh.material.color.setHex(p.floor);
  renderer.toneMappingExposure = p.exposure;
  hemiLight.color.setHex(p.hemiSky);
  hemiLight.groundColor.setHex(p.hemiGnd);
  hemiLight.intensity = p.hemiInt;
  keyLight.color.setHex(p.keyCol);
  keyLight.intensity = p.keyInt;
  keyLight.position.set(...p.keyPos);
  fillLight.color.setHex(p.fillCol);
  fillLight.intensity = p.fillInt;
  fillLight.position.set(...p.fillPos);
  rimLight.color.setHex(p.rimCol);
  rimLight.intensity = p.rimInt;
  rimLight.position.set(...p.rimPos);
  document.querySelectorAll('#railLights .light-dot').forEach((d) => d.classList.toggle('active', d.dataset.light === id));
  if (announce) showToast(t(p.labelKey), 1400);
}

// ---------- 3D Translucent Airflow Streamlines (Visual Breeze & Spiral Vortex) ----------
const windStreamGroup = new THREE.Group();
windStreamGroup.visible = false;
scene.add(windStreamGroup);
const windStreams = [];
{
  const segs = 13;
  for (let i = 0; i < 22; i++) {
    const positions = new Float32Array((segs + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: i % 3 === 0 ? 0x8efae0 : 0xe4f3ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    windStreamGroup.add(line);
    windStreams.push({
      line, geo, mat, segs,
      phase: (i / 22) * Math.PI * 2 + Math.random() * 0.6,
      radius: 0.24 + (i % 6) * 0.075,
      baseY: 0.14 + (i / 22) * 1.38,
      speed: 1.5 + (i % 5) * 0.34,
      zLane: -0.35 + ((i * 7) % 11) * 0.07,
    });
  }
}

function updateWindStreamlines(dt, timeSec, wx, wy, wz, vortex) {
  const windMag = Math.hypot(wx, wy, wz);
  const active = vortex > 0.05 || windMag > 0.35;
  windStreamGroup.visible = active;
  if (!active) return;
  const isVortex = vortex > 0.12;
  const norm = Math.min(1.0, Math.max(vortex, windMag / 5.5));
  for (let i = 0; i < windStreams.length; i++) {
    const st = windStreams[i];
    const arr = st.geo.getAttribute('position').array;
    const tShift = timeSec * st.speed * (isVortex ? 1.55 : 1.0);
    if (isVortex) {
      const cycle = ((st.baseY + timeSec * 0.56 * st.speed * 0.45) % 1.56) + 0.08;
      const headAng = st.phase + tShift * 2.15;
      const alphaEnv = Math.sin(Math.min(1, Math.max(0, (cycle - 0.08) / 1.56)) * Math.PI);
      st.mat.opacity = (0.14 + norm * 0.34) * alphaEnv;
      for (let s = 0; s <= st.segs; s++) {
        const u = s / st.segs;
        const ang = headAng - u * 1.55;
        const y = cycle - u * 0.24;
        const r = st.radius * (0.86 + 0.28 * Math.sin(y * 2.4 + st.phase));
        const s3 = s * 3;
        arr[s3] = Math.cos(ang) * r;
        arr[s3 + 1] = Math.max(0.03, y);
        arr[s3 + 2] = Math.sin(ang) * r;
      }
    } else {
      const span = 1.65;
      const dirX = Math.abs(wx) > 0.15 ? Math.sign(wx) : 1;
      const travel = ((st.phase * 0.35 + timeSec * (0.85 + norm * 1.1)) % 1.0);
      const headX = (-0.82 + travel * span) * dirX;
      const alphaEnv = Math.sin(travel * Math.PI);
      st.mat.opacity = (0.12 + norm * 0.28) * alphaEnv;
      for (let s = 0; s <= st.segs; s++) {
        const u = s / st.segs;
        const x = headX - dirX * u * (0.28 + norm * 0.22);
        const waveY = Math.sin(x * 4.5 + timeSec * 4.2 + st.phase) * 0.032;
        const waveZ = Math.cos(x * 3.8 + st.phase) * 0.04;
        const s3 = s * 3;
        arr[s3] = x;
        arr[s3 + 1] = st.baseY + waveY;
        arr[s3 + 2] = st.zLane + waveZ;
      }
    }
    st.geo.getAttribute('position').needsUpdate = true;
  }
}

// Procedural studio softbox PMREM envMap (traces subtle museum porcelain clearcoat highlights across every joint!)
function createStudioSoftboxEnv(webglRenderer) {
  const pmrem = new THREE.PMREMGenerator(webglRenderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x525e68);
  const addPanel = (w, h, color, pos, lookAt) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(...lookAt);
    envScene.add(m);
  };
  addPanel(5.5, 3.8, 0xffffff, [2.2, 4.2, 3.4], [0, 1, 0]);
  addPanel(3.4, 4.5, 0xdbe8f5, [-4.2, 2.2, 2.4], [0, 1, 0]);
  addPanel(4.2, 2.4, 0xf2f7fc, [-0.8, 3.4, -4.0], [0, 1, 0]);
  addPanel(5.0, 5.0, 0x7a8894, [0, -2.6, 0], [0, 0, 0]);
  const rt = pmrem.fromScene(envScene, 0.045);
  pmrem.dispose();
  return rt.texture;
}
const studioPorcelainEnv = createStudioSoftboxEnv(renderer);

const floorAlphaCanvas = document.createElement('canvas');
floorAlphaCanvas.width = 512; floorAlphaCanvas.height = 512;
{
  const c = floorAlphaCanvas.getContext('2d');
  const g = c.createRadialGradient(256, 256, 40, 256, 256, 250);
  g.addColorStop(0.0, '#ffffff'); g.addColorStop(0.30, '#e8e8e8'); g.addColorStop(0.64, '#606060'); g.addColorStop(1.0, '#000000');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
}
const floorMesh = new THREE.Mesh(
  new THREE.CircleGeometry(7.2, 72).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x87949e, roughness: 0.95, metalness: 0.0, transparent: true, alphaMap: new THREE.CanvasTexture(floorAlphaCanvas) }),
);
floorMesh.receiveShadow = true;
scene.add(floorMesh);

function buildStageRing(radius, thickness, opacity) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius - thickness, radius, 96).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xf7fbff, transparent: true, opacity, depthWrite: false }),
  );
  m.position.y = 0.0012;
  return m;
}
const stageDecorGroup = new THREE.Group();
stageDecorGroup.add(buildStageRing(0.56, 0.0040, 0.42));
stageDecorGroup.add(buildStageRing(0.60, 0.0015, 0.22));
{
  const pts = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const len = i % 4 === 0 ? 0.022 : 0.011;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.56, 0.0013, Math.sin(a) * 0.56));
    pts.push(new THREE.Vector3(Math.cos(a) * (0.56 + len), 0.0013, Math.sin(a) * (0.56 + len)));
  }
  stageDecorGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf5f9fd, transparent: true, opacity: 0.26 })));
}
scene.add(stageDecorGroup);

const CAMERA_PRESETS = {
  full:  { pos: new THREE.Vector3(0.0, 1.08, 3.22), target: new THREE.Vector3(0.0, 0.94, 0.0) },
  waist: { pos: new THREE.Vector3(0.0, 0.98, 1.26), target: new THREE.Vector3(0.0, 0.88, 0.0) },
  upper: { pos: new THREE.Vector3(0.0, 1.48, 1.56), target: new THREE.Vector3(0.0, 1.38, 0.0) },
  legs:  { pos: new THREE.Vector3(0.38, 0.56, 1.48), target: new THREE.Vector3(0.0, 0.46, 0.0) },
  back:  { pos: new THREE.Vector3(0.0, 1.08, -2.42), target: new THREE.Vector3(0.0, 0.96, 0.0) },
  top:   { pos: new THREE.Vector3(0.18, 1.72, 0.92), target: new THREE.Vector3(0.0, 0.06, 0.02) },
  side:  { pos: new THREE.Vector3(2.55, 1.06, 0.52), target: new THREE.Vector3(0.0, 0.94, 0.0) },
};
let activeCamKey = 'full';
let camLerp = null;

/**
 * Detect W3C Dual-Screen / Foldable Viewport Segments (iPhone Duo / Fold / Surface Duo)
 * and shift camera view offset so the 3D mannequin NEVER sits split across a physical hinge/crease!
 */
function applyFoldableViewOffset() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const segs = window.viewport?.segments;
  if (Array.isArray(segs) && segs.length === 2) {
    const [a, b] = segs;
    const isSideBySide = Math.abs(b.left - a.left) > Math.abs(b.top - a.top);
    if (isSideBySide) {
      // Shift 3D center into the right pane center (clear of hinge + left wardrobe rail)
      const rightCenterX = b.left + b.width * 0.5;
      const shiftX = (w * 0.5) - rightCenterX;
      camera.setViewOffset(w, h, shiftX, 0, w, h);
      return 'dual-horizontal';
    }
    // Tabletop / Flex mode: shift 3D center into the top pane above the horizontal fold
    const topCenterY = a.top + a.height * 0.5;
    const shiftY = (h * 0.5) - topCenterY;
    camera.setViewOffset(w, h, 0, shiftY, w, h);
    return 'dual-vertical';
  }
  camera.clearViewOffset();
  return 'single';
}

function applyPortraitCameraFit(pos, tgt, key) {
  const foldMode = applyFoldableViewOffset();
  const asp = camera.aspect || (window.innerWidth / Math.max(1, window.innerHeight));

  if (foldMode === 'dual-horizontal') {
    // Frame cleanly inside the right half-pane width
    const offset = pos.clone().sub(tgt).multiplyScalar(1.18);
    pos.copy(tgt).add(offset);
    return;
  }
  if (foldMode === 'dual-vertical') {
    // Frame cleanly inside the top half-pane height
    const offset = pos.clone().sub(tgt).multiplyScalar(1.24);
    pos.copy(tgt).add(offset);
    return;
  }
  if (isLandscapePhone()) {
    // Keep slight breathing room beside the compact left rail on phone landscape
    const offset = pos.clone().sub(tgt).multiplyScalar(1.06);
    pos.copy(tgt).add(offset);
    return;
  }
  if (asp >= 0.92) return;
  // Pull camera slightly back on narrow/short portrait phones & unfolded square inner displays
  const ratio = Math.min(1.52, 0.90 / Math.max(0.40, asp));
  const shortBonus = window.innerHeight < 740 ? Math.min(0.14, (740 - window.innerHeight) / 900) : 0;
  const distScale = (key === 'full' ? (1.0 + (ratio - 1.0) * 0.62) : (1.0 + (ratio - 1.0) * 0.45)) + shortBonus;
  const offset = pos.clone().sub(tgt).multiplyScalar(distScale);
  const dockShare = isMobileViewport() ? (130 / Math.max(480, window.innerHeight)) : 0;
  if (key === 'full' || key === 'back' || key === 'side') {
    tgt.y -= (0.045 + dockShare * 0.32);
  } else if (key === 'waist' || key === 'upper') {
    tgt.y -= (0.02 + dockShare * 0.14);
  }
  pos.copy(tgt).add(offset);
}

// Apply portrait framing immediately on initial mobile load
{
  const initPos = CAMERA_PRESETS.full.pos.clone();
  const initTgt = CAMERA_PRESETS.full.target.clone();
  applyPortraitCameraFit(initPos, initTgt, 'full');
  camera.position.copy(initPos);
  controls.target.copy(initTgt);
  controls.update();
}

function goToCamera(key) {
  const p = CAMERA_PRESETS[key];
  if (!p) return;
  activeCamKey = key;
  const endPos = p.pos.clone();
  const endTgt = p.target.clone();
  if (key === 'face' || key === 'upper') {
    if ((avatar.headMode === 'vrm_full' || avatar.headMode === 'vrm_head') && vrmCtrl?.vrm) {
      const hy = vrmCtrl.headLocalPos.y * vrmCtrl.vrm.scene.scale.y + vrmCtrl.vrm.scene.position.y;
      endTgt.y = key === 'face' ? hy + 0.04 : hy - 0.24;
      endPos.y = endTgt.y + 0.02;
      endPos.z = key === 'face' ? 0.60 : 1.56;
    } else {
      const ht = getHeadRigTransform(avatar);
      const dy = (ht.topY - 1.808);
      endPos.y += dy;
      endTgt.y += dy;
    }
  } else if (key === 'full') {
    const hRatio = (avatar.height * (0.85 + 0.15 * avatar.legs));
    endPos.z = 3.22 * Math.max(0.92, hRatio);
    endTgt.y = 0.94 * hRatio;
  } else if (key === 'legs') {
    const lRatio = avatar.height * (0.76 + 0.24 * avatar.legs);
    endPos.y = 0.56 * lRatio;
    endTgt.y = 0.46 * lRatio;
    endPos.z = 1.48 * Math.max(0.92, lRatio);
  }
  applyPortraitCameraFit(endPos, endTgt, key);
  camLerp = { startPos: camera.position.clone(), endPos, startTgt: controls.target.clone(), endTgt, t: 0 };
  document.querySelectorAll('#cameraButtons .btn, #railCamButtons .rail-cam-btn').forEach((b) => b.classList.toggle('active', b.dataset.cam === key));
}

const state = {
  mode: 'untie', garmentId: 'lace_bikini', fabricId: 'black_lace', garmentCategory: 'all', squishFeel: 'natural',
  hosieryStyle: 'none', hosieryColor: 'black', hosieryFinish: '15d',
  poseId: 'stand',
  windMode: 'off', turntable: false, slowMo: false, savedSpeed: 1.0, wetCloth: false, lightPreset: 'gallery',
  gravity: -9.8, stiffness: 0.35, wind: 0.0, speed: 1.0, jiggle: 1.0,
  showColliders: false, wireframe: false, audioEnabled: true, webcamActive: false,
};

const SQUISH_FEEL_PRESETS = {
  natural: { k: 158, c: 4.8, depth: 1.06, wave: 1.05, bounce: 1.08 },
  jelly:   { k: 112, c: 2.6, depth: 1.34, wave: 1.58, bounce: 1.48 },
  firm:    { k: 245, c: 8.4, depth: 0.72, wave: 0.52, bounce: 0.65 },
};

const audio = new ClothAudio();
state.audioEnabled = audio.enabled;
audio.setFabric(state.fabricId);

// Safely unlock Web Audio on the very first user gesture anywhere in the window
const autoUnlockAudio = () => {
  audio.unlock();
  audio.setFabric(state.fabricId);
};
window.addEventListener('pointerdown', autoUnlockAudio, { capture: true, passive: true });
window.addEventListener('keydown', autoUnlockAudio, { capture: true, passive: true });
const fabricLib = createFabricLibrary();
const loader = new GLTFLoader();
const vrmCtrl = new VrmAvatarController(scene, renderer);
const poseEngine = new PoseEngine(scene);
let mannequinRoot = null;
let collider = null;
let colliderDebugGroup = null;
let lastCustomFile = null;
let customPinCounter = 1;

const garmentGroup = new THREE.Group();
scene.add(garmentGroup);
const hosieryGroup = new THREE.Group();
scene.add(hosieryGroup);
const ringGroup = new THREE.Group();
scene.add(ringGroup);

let activeGarment = null;
let activeHosiery = null;
let ringVisuals = [];

function getAllClothPieces() {
  const out = [];
  if (activeGarment) out.push(...activeGarment.pieces);
  if (activeHosiery) out.push(...activeHosiery.pieces);
  return out;
}

let toastTimer = null;
const toastEl = document.getElementById('toast');
function showToast(msg, ms = 2400) {
  toastEl.textContent = msg; toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

const avatar = loadSavedAvatar();
avatar.headMode = 'blank';
avatar.hair = 'none';
if (!SKIN_FINISHES[avatar.skin]) avatar.skin = DEFAULT_AVATAR.skin;
if (typeof avatar.weight !== 'number' || Number.isNaN(avatar.weight)) avatar.weight = 1.0;
const loadedFromShareHash = window.location.hash.includes('avatar=');
const LAST_RANDOM_GARMENT_KEY = 'clothlab_last_garment';
{
  const qs = new URLSearchParams(window.location.search);
  const qGarment = qs.get('garment');
  const qFabric = qs.get('fabric');
  const qHos = qs.get('hosiery');
  const qHosCol = qs.get('hcolor');
  const qHosFin = qs.get('hfinish');
  const qPose = qs.get('pose');
  if (qHos && HOSIERY_STYLES.some((s) => s.id === qHos)) state.hosieryStyle = qHos;
  if (qHosCol && HOSIERY_COLORS.some((c) => c.id === qHosCol)) state.hosieryColor = qHosCol;
  if (qHosFin && HOSIERY_FINISHES.some((f) => f.id === qHosFin)) state.hosieryFinish = qHosFin;
  if (qPose && POSE_PRESETS.some((p) => p.id === qPose)) state.poseId = qPose;
  if (qGarment && GARMENT_PRESETS.some((g) => g.id === qGarment)) {
    state.garmentId = qGarment;
    const preset = GARMENT_PRESETS.find((g) => g.id === qGarment);
    state.fabricId = (qFabric && fabricLib[qFabric]) ? qFabric : (preset?.defaultFabric || 'black_lace');
  } else if (loadedFromShareHash && avatar.garmentId && GARMENT_PRESETS.some((g) => g.id === avatar.garmentId)) {
    state.garmentId = avatar.garmentId;
    if (avatar.fabricId && fabricLib[avatar.fabricId]) state.fabricId = avatar.fabricId;
  } else {
    // Random fresh curated outfit on every visit/reload (never repeats the immediate previous garment!)
    let prevId = null;
    try { prevId = localStorage.getItem(LAST_RANDOM_GARMENT_KEY); } catch {}
    const look = pickRandomLook(prevId, 'all');
    state.garmentId = look.garmentId;
    state.fabricId = fabricLib[look.fabricId] ? look.fabricId : 'black_lace';
  }
  try { localStorage.setItem(LAST_RANDOM_GARMENT_KEY, state.garmentId); } catch {}
  audio.setFabric(state.fabricId);
}
delete avatar.garmentId;
delete avatar.fabricId;

const bodyUniforms = createBodyUniforms(avatar);
let baseColliderData = null;
let avatarMeta = null;
const avatarHeadGroup = new THREE.Group();
scene.add(avatarHeadGroup);
let sculptHeadMesh = null;
let sculptAssetsPromise = null;
let makeupCanvas = null;
let makeupTex = null;
const sculptHeadMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.0, clearcoat: 0.24, clearcoatRoughness: 0.18, sheen: 0.14 });
const hairMat = new THREE.MeshPhysicalMaterial({ color: 0x181a20, roughness: 0.44, metalness: 0.04, clearcoat: 0.18, clearcoatRoughness: 0.36, sheen: 0.52, sheenRoughness: 0.46, sheenColor: new THREE.Color(0xffffff) });
let leftEyeGrp = null, rightEyeGrp = null, eyeMat = null, eyeTex = null;
const hairCache = new Map();
let activeHairKey = 'none';
let activeHairObj = null;

// Creamy satin-porcelain / photoreal skin finish with baked Vertex AO, studio softbox reflections & synced GPU sculpting!
const porcelainMat = new THREE.MeshPhysicalMaterial({
  color: 0xf1f4f8, roughness: 0.24, metalness: 0.0, clearcoat: 0.34, clearcoatRoughness: 0.15,
  sheen: 0.14, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xffffff),
  vertexColors: true, envMap: studioPorcelainEnv, envMapIntensity: 0.42,
});
attachBodyDeformShader(porcelainMat, bodyUniforms, false);
const porcelainDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
attachBodyDeformShader(porcelainDepthMat, bodyUniforms, true);

function applySkinAndFaceVisuals() {
  const skinSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
  porcelainMat.color.setHex(skinSpec.color);
  porcelainMat.roughness = skinSpec.roughness;
  porcelainMat.metalness = skinSpec.metalness;
  porcelainMat.clearcoat = skinSpec.clearcoat;
  porcelainMat.clearcoatRoughness = skinSpec.clearcoatRoughness;
  porcelainMat.sheen = skinSpec.sheen;
  porcelainMat.sheenRoughness = skinSpec.sheenRoughness ?? 0.50;
  porcelainMat.sheenColor.setHex(skinSpec.sheenColor ?? 0xffffff);
  porcelainMat.emissive.setHex(skinSpec.sssColor ?? 0x000000);
  porcelainMat.emissiveIntensity = skinSpec.sssStrength ?? 0.0;
  porcelainMat.envMapIntensity = skinSpec.envMapIntensity ?? 0.32;

  sculptHeadMat.roughness = skinSpec.roughness;
  sculptHeadMat.metalness = skinSpec.metalness;
  sculptHeadMat.clearcoat = skinSpec.clearcoat;
  sculptHeadMat.clearcoatRoughness = skinSpec.clearcoatRoughness;
  sculptHeadMat.sheen = skinSpec.sheen;
  sculptHeadMat.sheenRoughness = skinSpec.sheenRoughness ?? 0.50;
  if (sculptHeadMat.sheenColor) sculptHeadMat.sheenColor.setHex(skinSpec.sheenColor ?? 0xffffff);
  sculptHeadMat.emissive.setHex(skinSpec.sssColor ?? 0x000000);
  sculptHeadMat.emissiveIntensity = skinSpec.sssStrength ?? 0.0;

  const hSpec = HAIR_COLORS[avatar.hairColor] || HAIR_COLORS.black;
  hairMat.color.setHex(hSpec.color === null ? skinSpec.color : hSpec.color);
  hairMat.roughness = hSpec.color === null ? skinSpec.roughness : 0.44;
  hairMat.metalness = hSpec.color === null ? skinSpec.metalness : 0.04;
  hairMat.sheenColor.setHex(hSpec.color === 0x181a20 ? 0x7d8796 : 0xffffff);

  if (makeupCanvas && makeupTex) {
    paintFaceMakeupTexture(makeupCanvas, avatar);
    makeupTex.needsUpdate = true;
  }
  if (eyeMat) {
    if (eyeTex) eyeTex.dispose();
    eyeTex = createIrisCanvasTexture(avatar.iris);
    eyeMat.map = eyeTex;
    eyeMat.needsUpdate = true;
  }
}

function applyFaceMorphsAndEyes() {
  if (!sculptHeadMesh) return;
  const dict = sculptHeadMesh.morphTargetDictionary;
  const infl = sculptHeadMesh.morphTargetInfluences;
  if (dict && infl) {
    if (dict.slimFace !== undefined) infl[dict.slimFace] = avatar.slimFace;
    if (dict.chinSharp !== undefined) infl[dict.chinSharp] = avatar.chinSharp;
    if (dict.cheekFull !== undefined) infl[dict.cheekFull] = avatar.cheekFull;
    if (dict.noseHeight !== undefined) infl[dict.noseHeight] = avatar.noseHeight;
    if (dict.lipFull !== undefined) infl[dict.lipFull] = avatar.lipFull;
    if (dict.browArch !== undefined) infl[dict.browArch] = avatar.browArch;
  }
  if (leftEyeGrp && rightEyeGrp && avatarMeta) {
    const [rx, ry, rz] = avatarMeta.eyeSocketRight;
    const [lx, ly, lz] = avatarMeta.eyeSocketLeft;
    rightEyeGrp.position.set(rx * avatar.eyeSpacing, ry, rz - 0.0012);
    leftEyeGrp.position.set(lx * avatar.eyeSpacing, ly, lz - 0.0012);
    rightEyeGrp.scale.setScalar(avatar.eyeSize);
    leftEyeGrp.scale.setScalar(avatar.eyeSize);
    rightEyeGrp.rotation.z = avatar.eyeSlant;
    leftEyeGrp.rotation.z = -avatar.eyeSlant;
  }
}

async function setHairstyle(styleId) {
  avatar.hair = styleId;
  activeHairKey = styleId;
  if (activeHairObj) { activeHairObj.visible = false; activeHairObj = null; }
  if (styleId === 'none') { syncAvatarUI(); saveAvatar(avatar); return; }
  const urlMap = {
    bob: './assets/hair_bob.glb?v=22',
    ponytail: './assets/hair_ponytail.glb?v=22',
    waves: './assets/hair_waves.glb?v=22',
    bun: './assets/hair_bun.glb?v=27',
  };
  const url = urlMap[styleId];
  if (!url) return;
  let obj = hairCache.get(styleId);
  if (!obj) {
    try {
      const gltf = await loader.loadAsync(url);
      obj = gltf.scene;
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material = hairMat; } });
      avatarHeadGroup.add(obj);
      hairCache.set(styleId, obj);
    } catch (err) {
      console.warn('Hair load failed:', styleId, err);
      return;
    }
  }
  if (activeHairKey === styleId) {
    obj.visible = true;
    activeHairObj = obj;
  }
  syncAvatarUI();
  saveAvatar(avatar);
}

function getMannequinNeckWorld() {
  const ht = getHeadRigTransform(avatar);
  return { y: (1.522 * ht.scale) + ht.posY, scale: ht.scale };
}

function applyAvatarBody(rebuildCloth = false) {
  const vrmReady = Boolean(vrmCtrl.vrm);
  const sculptReady = Boolean(sculptHeadMesh);
  updateBodyUniforms(bodyUniforms, avatar, vrmReady, sculptReady);
  const ht = getHeadRigTransform(avatar);
  avatarHeadGroup.position.set(0, ht.posY, 0);
  avatarHeadGroup.scale.setScalar(ht.scale);
  const isVrmFull = avatar.headMode === 'vrm_full';
  const isVrmFullActive = isVrmFull && vrmReady;
  const isVrmHead = avatar.headMode === 'vrm_head';
  const showSculpt = avatar.headMode === 'sculpt' && sculptReady;

  if (mannequinRoot) mannequinRoot.visible = !isVrmFullActive;
  garmentGroup.visible = !isVrmFullActive;
  ringGroup.visible = !isVrmFullActive;
  avatarHeadGroup.visible = !isVrmFullActive && !(isVrmHead && vrmReady);
  if (sculptHeadMesh) {
    sculptHeadMesh.visible = showSculpt;
    if (leftEyeGrp) leftEyeGrp.visible = showSculpt;
    if (rightEyeGrp) rightEyeGrp.visible = showSculpt;
  }
  if (isVrmHead && vrmReady) {
    vrmCtrl.syncToMannequin(getMannequinNeckWorld());
  } else if (!isVrmFullActive) {
    vrmCtrl.setMode('off');
  }
  if (baseColliderData && collider) {
    applyAvatarToCollider(baseColliderData, avatar, collider);
    poseEngine.setAvatarScale(avatar);
    poseEngine.syncCollider(collider);
    updateHipHitZones();
    if (colliderDebugGroup) {
      scene.remove(colliderDebugGroup);
      colliderDebugGroup = collider.buildDebugGroup();
      colliderDebugGroup.visible = state.showColliders && !isVrmFullActive;
      scene.add(colliderDebugGroup);
    }
  }
  if (rebuildCloth && activeGarment && state.garmentId !== 'custom_imported' && !isVrmFullActive) {
    const allTied = ringVisuals.length > 0 && ringVisuals.every((r) => r.active);
    const noCuts = activeGarment.pieces.every((p) => p.cutCount === 0);
    if (allTied && noCuts) loadGarment(state.garmentId, state.fabricId);
  }
  if (rebuildCloth && state.hosieryStyle !== 'none' && !isVrmFullActive) {
    const hosNoCuts = !activeHosiery || activeHosiery.pieces.every((p) => p.cutCount === 0);
    const hosAllTied = !activeHosiery || activeHosiery.pieces.every((p) => p.fasteners.every((f) => f.active));
    if (hosNoCuts && hosAllTied) loadHosiery(state.hosieryStyle, state.hosieryColor, state.hosieryFinish, false);
  }
  saveAvatar(avatar);
}

async function activateHeadMode(mode, focusFace = false) {
  avatar.headMode = mode;
  if (mode === 'vrm_head' || mode === 'vrm_full') {
    showToast(t('toastVrmLoading'), 2400);
    try {
      if (!vrmCtrl.vrm) await vrmCtrl.ensureSampleLoaded();
      // Gently warm porcelain body to match VRoid anime skin if user was still on cool default porcelain
      if (mode === 'vrm_head' && avatar.skin === 'porcelain') {
        avatar.skin = 'ivory';
        applySkinAndFaceVisuals();
      }
      vrmCtrl.setMode(mode, getMannequinNeckWorld());
      document.getElementById('vrmModelName').textContent = vrmCtrl.metaName;
      showToast(t('toastVrmOk', { name: vrmCtrl.metaName }), 2400);
    } catch (err) {
      avatar.headMode = 'blank';
      vrmCtrl.setMode('off');
      showToast(t('toastVrmFail', { msg: err.message }), 3600);
    }
  } else if (mode === 'sculpt') {
    vrmCtrl.setMode('off');
    if (!sculptHeadMesh) {
      try {
        await ensureSculptAssetsLoaded();
      } catch (err) {
        console.warn('Sculpt head load failed:', err);
        avatar.headMode = 'blank';
      }
    }
  } else {
    vrmCtrl.setMode('off');
  }
  applyAvatarBody(false);
  syncAvatarUI();
  if (focusFace) goToCamera(mode === 'vrm_full' ? 'full' : 'face');
}

async function loadUserVrmFile(file) {
  showToast(t('toastVrmLoading'), 2800);
  try {
    await vrmCtrl.loadFromFile(file);
    document.getElementById('vrmModelName').textContent = vrmCtrl.metaName;
    if (avatar.headMode !== 'vrm_head' && avatar.headMode !== 'vrm_full') {
      avatar.headMode = 'vrm_head';
    }
    if (avatar.headMode === 'vrm_head' && avatar.skin === 'porcelain') {
      avatar.skin = 'ivory';
      applySkinAndFaceVisuals();
    }
    vrmCtrl.setMode(avatar.headMode, getMannequinNeckWorld());
    applyAvatarBody(false);
    syncAvatarUI();
    goToCamera(avatar.headMode === 'vrm_full' ? 'full' : 'upper');
    showToast(t('toastVrmOk', { name: vrmCtrl.metaName }), 3000);
  } catch (err) {
    showToast(t('toastVrmFail', { msg: err.message }), 3800);
  }
}

function ensureSculptAssetsLoaded() {
  if (sculptHeadMesh) return Promise.resolve();
  if (!sculptAssetsPromise) {
    sculptAssetsPromise = loadAvatarAssets().catch((err) => {
      sculptAssetsPromise = null;
      throw err;
    });
  }
  return sculptAssetsPromise;
}

async function loadAvatarAssets() {
  const [meta, headGltf] = await Promise.all([
    fetch('./assets/avatar_meta.json?v=23', { cache: 'no-store' }).then((r) => r.json()),
    loader.loadAsync('./assets/face_sculpt.glb?v=23'),
  ]);
  avatarMeta = meta;
  makeupCanvas = createFaceMakeupCanvas();
  makeupTex = new THREE.CanvasTexture(makeupCanvas);
  makeupTex.flipY = false; // glTF UV origin is top-left!
  makeupTex.colorSpace = THREE.SRGBColorSpace;
  sculptHeadMat.map = makeupTex;

  headGltf.scene.traverse((o) => {
    if (o.isMesh && !sculptHeadMesh) {
      sculptHeadMesh = o;
      o.castShadow = true;
      o.receiveShadow = true;
      o.material = sculptHeadMat;
    }
  });
  avatarHeadGroup.add(headGltf.scene);

  eyeTex = createIrisCanvasTexture(avatar.iris);
  eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeTex, roughness: 0.04, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04 });
  const eyeGeo = new THREE.SphereGeometry(0.0112, 24, 18);
  const makeEye = (sideSign) => {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(eyeGeo, eyeMat);
    ball.scale.set(1.06, 0.86, 0.64);
    ball.rotation.y = -Math.PI * 0.5;
    g.add(ball);
    g.add(buildEyelashWing(sideSign));
    return g;
  };
  rightEyeGrp = makeEye(1);
  leftEyeGrp = makeEye(-1);
  avatarHeadGroup.add(rightEyeGrp, leftEyeGrp);

  applySkinAndFaceVisuals();
  applyFaceMorphsAndEyes();
  applyAvatarBody(false);
  if (avatar.hair && avatar.hair !== 'none') await setHairstyle(avatar.hair);
}

async function loadFemaleMannequin() {
  const v = '?v=64';
  const [collData, gltf] = await Promise.all([
    fetch(`./assets/colliders_female.json?v=35`, { cache: 'no-store' }).then((r) => r.json()),
    loader.loadAsync(`./assets/mannequin_female.glb${v}`),
  ]);
  baseColliderData = collData;
  const root = gltf.scene;
  mannequinRoot = root;
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      porcelainMat.vertexColors = Boolean(obj.geometry?.attributes?.color);
      porcelainMat.needsUpdate = true;
      obj.material = porcelainMat;
      obj.customDepthMaterial = porcelainDepthMat;
      obj.frustumCulled = false;
    }
  });
  scene.add(root);
  poseEngine.bindMannequin(root);
  poseEngine.setAvatarScale(avatar);
  const { legSlicesL, legSlicesR } = extractLegSlicesFromRoot(root);
  baseColliderData.legSlicesL = legSlicesL;
  baseColliderData.legSlicesR = legSlicesR;
  collider = new MannequinCollider(collData);
  applyAvatarToCollider(baseColliderData, avatar, collider);
  colliderDebugGroup = collider.buildDebugGroup();
  colliderDebugGroup.visible = state.showColliders;
  scene.add(colliderDebugGroup);
  applySkinAndFaceVisuals();
  applyAvatarBody(false);
  loadGarment(state.garmentId || 'lace_ensemble', state.fabricId);
  loadHosiery(state.hosieryStyle, state.hosieryColor, state.hosieryFinish, false);
  if (state.poseId && state.poseId !== 'stand') {
    selectPoseById(state.poseId, true, true, false);
  }
  if (avatar.headMode === 'vrm_head' || avatar.headMode === 'vrm_full' || avatar.headMode === 'sculpt') {
    activateHeadMode(avatar.headMode, false);
  }
  if (loadedFromShareHash) showToast(t('toastAvatarLoaded'), 2800);
}

// ---------- Seamless One-Piece Dual-Pose Translucent Ghost Hand ----------
const handState = {
  loaded: false,
  pivot: new THREE.Group(),
  openMesh: null, openPre: null, openMat: null,
  pinchMesh: null, pinchPre: null, pinchMat: null,
  openTip: new THREE.Vector3(0.046, 0.112, 0.043),
  pinchTip: new THREE.Vector3(0.024, 0.056, 0.079),
  targetPos: new THREE.Vector3(0.32, 0.90, 0.30),
  curPos: new THREE.Vector3(0.32, 0.90, 0.30),
  pinchAmount: 0,
  targetPinch: 0,
  visible: false,
  curOpacity: 0,
  lastActiveTime: 0,
  scale: 1.24,
};
handState.pivot.rotation.order = 'ZXY';
scene.add(handState.pivot);

function createGhostMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, side: THREE.FrontSide,
    uniforms: { uColor: { value: new THREE.Color('#dce3ea') }, uRim: { value: new THREE.Color('#ffffff') }, uOpacity: { value: 0.0 } },
    vertexShader: `varying vec3 vNormalV; varying vec3 vViewDir; varying float vLocalY; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vNormalV = normalize(normalMatrix * normal); vViewDir = normalize(-mv.xyz); vLocalY = position.y; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform vec3 uRim; uniform float uOpacity; varying vec3 vNormalV; varying vec3 vViewDir; varying float vLocalY; void main() { float ndotv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0); float fres = pow(1.0 - ndotv, 2.1); vec3 col = mix(uColor, uRim, fres * 0.58); float wristFade = smoothstep(-0.128, -0.055, vLocalY); gl_FragColor = vec4(col, uOpacity * (0.64 + 0.36 * fres) * wristFade); }`,
  });
}

function updateHandPose(dt, nowMs) {
  if (!handState.loaded) return;
  const smooth = 1.0 - Math.exp(-dt * 18.0);
  handState.curPos.lerp(handState.targetPos, smooth);
  handState.pinchAmount += (handState.targetPinch - handState.pinchAmount) * smooth;
  const idleExpired = !state.webcamActive && !activeRingDrag && !activeClothDrag && !activeSquishDrag && (nowMs - handState.lastActiveTime > 1800);
  const targetOp = (handState.visible && !idleExpired) ? 0.58 : 0.0;
  handState.curOpacity += (targetOp - handState.curOpacity) * (1.0 - Math.exp(-dt * 10.0));

  const vis = handState.curOpacity > 0.015;
  handState.pivot.visible = vis;
  if (!vis) return;

  const sideSign = handState.curPos.x >= 0 ? 1 : -1;
  handState.pivot.scale.set(handState.scale * (sideSign > 0 ? 1 : -1), handState.scale, handState.scale);
  // Broad O-pinch silhouette facing straight toward the camera ('ZXY': yaw sideways first, then tilt wrist cleanly in screen plane!)
  handState.pivot.rotation.set(0.06, sideSign > 0 ? -1.46 : 1.46, sideSign > 0 ? 0.34 : -0.34);

  // Align exact thumb+index pinch midpoint right onto curPos (the ring rim!)
  const activeTipLocal = handState.openTip.clone().lerp(handState.pinchTip, handState.pinchAmount);
  const tipOffsetWorld = activeTipLocal.clone().multiply(handState.pivot.scale).applyEuler(handState.pivot.rotation);
  handState.pivot.position.copy(handState.curPos).sub(tipOffsetWorld);

  // Smooth cross-fade between open & O-pinch seamless one-piece hands
  const openW = Math.max(0, 1.0 - handState.pinchAmount * 1.35);
  const pinchW = Math.min(1.0, handState.pinchAmount * 1.35);
  handState.openMat.uniforms.uOpacity.value = handState.curOpacity * openW;
  handState.pinchMat.uniforms.uOpacity.value = handState.curOpacity * pinchW;
  handState.openMesh.visible = openW > 0.04;
  handState.openPre.visible = openW > 0.25 && openW >= pinchW;
  handState.pinchMesh.visible = pinchW > 0.04;
  handState.pinchPre.visible = pinchW >= openW;
}

// ---------- Articulated 3D Chrome & Brass Dressmaker's Scissors ----------
const scissorsState = {
  root: new THREE.Group(),
  bladeTop: new THREE.Group(),
  bladeBot: new THREE.Group(),
  targetPos: new THREE.Vector3(0.18, 0.92, 0.24),
  curPos: new THREE.Vector3(0.18, 0.92, 0.24),
  rollAngle: 2.48,
  targetRoll: 2.48,
  openAngle: 0.26,
  targetOpen: 0.26,
  snipPhase: 0.0,
  visible: false,
  lastActiveTime: 0,
  scaleCur: 0.001,
};

function buildScissors3D() {
  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf0f6, metalness: 0.88, roughness: 0.16, clearcoat: 0.55, clearcoatRoughness: 0.14,
    envMap: studioPorcelainEnv, envMapIntensity: 0.95,
  });
  const handleMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1f27, metalness: 0.34, roughness: 0.28, clearcoat: 0.38, clearcoatRoughness: 0.22,
    envMap: studioPorcelainEnv, envMapIntensity: 0.65,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8c146, metalness: 0.84, roughness: 0.20, clearcoat: 0.45,
    envMap: studioPorcelainEnv, envMapIntensity: 0.9,
  });

  const makeBladeHalf = (sign) => {
    const grp = new THREE.Group();
    const shape = new THREE.Shape();
    // Sharp inner cutting edge along y = 0, sculpted spine curving to razor tip at x = +0.088
    shape.moveTo(-0.044, 0.0);
    shape.lineTo(0.088, 0.0);
    shape.quadraticCurveTo(0.056, sign * 0.0115, 0.006, sign * 0.0128);
    shape.lineTo(-0.044, sign * 0.0085);
    shape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.0020, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0007, bevelSegments: 2,
    });
    bladeGeo.translate(0, 0, sign > 0 ? 0.0003 : -0.0023);
    const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
    bladeMesh.castShadow = true;
    grp.add(bladeMesh);

    // Satin-black sculpted handle shank
    const shankCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.036, sign * 0.0045, sign * 0.0012),
      new THREE.Vector3(-0.056, sign * 0.0085, sign * 0.0012),
      new THREE.Vector3(-0.068, sign * 0.0155, sign * 0.0012),
    );
    const shank = new THREE.Mesh(new THREE.TubeGeometry(shankCurve, 12, 0.0033, 10, false), handleMat);
    shank.castShadow = true;
    grp.add(shank);

    // Ergonomic oval finger loop (smaller thumb loop on top, elongated dressmaker's loop on bottom)
    const loopRadius = sign > 0 ? 0.0145 : 0.0178;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(loopRadius, 0.0034, 12, 32), handleMat);
    loop.position.set(sign > 0 ? -0.082 : -0.088, sign * (sign > 0 ? 0.022 : 0.025), sign * 0.0012);
    loop.scale.set(sign > 0 ? 1.18 : 1.38, 0.86, 0.72);
    loop.rotation.z = sign * 0.22;
    loop.castShadow = true;
    grp.add(loop);

    // Delicate gold collar accent where steel meets satin handle
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0040, 0.0040, 0.0055, 12), goldMat);
    collar.rotation.z = Math.PI * 0.5;
    collar.position.set(-0.038, sign * 0.0045, sign * 0.0012);
    grp.add(collar);
    return grp;
  };

  scissorsState.bladeTop = makeBladeHalf(1);
  scissorsState.bladeBot = makeBladeHalf(-1);

  // Brass center pivot screw matching ClothLab's signature golden rings
  const pivotScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0076, 18), goldMat);
  pivotScrew.rotation.x = Math.PI * 0.5;
  const pivotCap = new THREE.Mesh(new THREE.TorusGeometry(0.0032, 0.0007, 8, 20), steelMat);
  pivotCap.position.z = 0.0040;

  scissorsState.root.add(scissorsState.bladeTop, scissorsState.bladeBot, pivotScrew, pivotCap);
  scissorsState.root.scale.setScalar(1.38);
  scissorsState.root.visible = false;
  scene.add(scissorsState.root);
}
buildScissors3D();

const _scQuatRoll = new THREE.Quaternion();
const _scZAxis = new THREE.Vector3(0, 0, 1);
const _scCamDir = new THREE.Vector3();
const _scNotchOff = new THREE.Vector3();

function updateScissorsPose(dt, nowMs) {
  const active = state.mode === 'cut' && (scissorsState.visible || Boolean(activeCutStroke)) && (Boolean(activeCutStroke) || nowMs - scissorsState.lastActiveTime < 2200);
  const targetScale = active ? 1.38 : 0.001;
  scissorsState.scaleCur += (targetScale - scissorsState.scaleCur) * (1.0 - Math.exp(-dt * 18.0));
  scissorsState.root.visible = scissorsState.scaleCur > 0.05;
  if (!scissorsState.root.visible) return;

  const smooth = 1.0 - Math.exp(-dt * 24.0);
  scissorsState.curPos.lerp(scissorsState.targetPos, smooth);

  // Shortest-angle wrap for smooth blade roll rotation along cut direction
  let dRoll = scissorsState.targetRoll - scissorsState.rollAngle;
  while (dRoll > Math.PI) dRoll -= Math.PI * 2;
  while (dRoll < -Math.PI) dRoll += Math.PI * 2;
  scissorsState.rollAngle += dRoll * Math.min(1, dt * 16.0);

  if (activeCutStroke) {
    scissorsState.targetOpen = 0.035 + 0.24 * (0.5 + 0.5 * Math.sin(scissorsState.snipPhase));
  } else {
    // Gently poised open blades on hover
    scissorsState.targetOpen = 0.26 + Math.sin(nowMs * 0.004) * 0.025;
  }
  scissorsState.openAngle += (scissorsState.targetOpen - scissorsState.openAngle) * Math.min(1, dt * 22.0);
  scissorsState.bladeTop.rotation.z = scissorsState.openAngle;
  scissorsState.bladeBot.rotation.z = -scissorsState.openAngle;

  // Orient parallel to viewport plane, slightly tilted toward the cloth so the blade tips look tactile & 3D
  scissorsState.root.quaternion.copy(camera.quaternion);
  _scQuatRoll.setFromAxisAngle(_scZAxis, scissorsState.rollAngle);
  scissorsState.root.quaternion.multiply(_scQuatRoll);
  scissorsState.root.scale.setScalar(scissorsState.scaleCur);

  // Place the cutting V-notch (+0.044m along local +X) right on the cursor cutting spot, lifted slightly toward camera
  _scNotchOff.set(0.044 * scissorsState.scaleCur, 0, 0).applyQuaternion(scissorsState.root.quaternion);
  _scCamDir.copy(camera.position).sub(scissorsState.curPos).normalize();
  scissorsState.root.position.copy(scissorsState.curPos).sub(_scNotchOff).addScaledVector(_scCamDir, 0.024);
}

function buildBowMesh(scale = 0.82) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x15161b, roughness: 0.28, metalness: 0.14, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const loopGeo = new THREE.TorusGeometry(0.0155, 0.0040, 10, 24);
  const left = new THREE.Mesh(loopGeo, mat);
  left.position.set(-0.0145, 0.0025, 0.001); left.rotation.set(0.18, 0.32, 0.34); left.scale.set(1.28, 0.62, 0.72);
  const right = new THREE.Mesh(loopGeo, mat);
  right.position.set(0.0145, 0.0025, 0.001); right.rotation.set(0.18, -0.32, -0.34); right.scale.set(1.28, 0.62, 0.72);
  // Subtle pleated secondary tail stubs under knot
  const stubGeo = new THREE.BoxGeometry(0.0072, 0.016, 0.0022);
  const sl = new THREE.Mesh(stubGeo, mat); sl.position.set(-0.006, -0.009, 0.002); sl.rotation.set(0.12, 0.0, 0.32);
  const sr = new THREE.Mesh(stubGeo, mat); sr.position.set(0.006, -0.009, 0.002); sr.rotation.set(0.12, 0.0, -0.32);
  // Crisp wrapped satin center knot
  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.0105, 0.0095, 0.0085), mat);
  knot.position.set(0, 0.0005, 0.0025);
  g.add(left, right, sl, sr, knot);
  g.scale.setScalar(scale);
  return g;
}

function buildStrapMesh(startArr, endArr, midZ = 0.028, napeArr = null) {
  const s = new THREE.Vector3(...startArr);
  const e = new THREE.Vector3(...endArr);
  let curve;
  if (napeArr) {
    const nape = new THREE.Vector3(...napeArr);
    const sideSign = e.x >= 0 ? 1 : -1;
    const clav = new THREE.Vector3(
      s.x * 0.68 + e.x * 0.32,
      s.y * 0.42 + e.y * 0.58 + 0.014,
      Math.max(s.z * 0.58 + e.z * 0.42 + midZ * 0.45, 0.036),
    );
    const rearSide = new THREE.Vector3(
      sideSign * Math.abs(e.x) * 0.72,
      (e.y + nape.y) * 0.5 + 0.002,
      e.z * 0.28 + nape.z * 0.72 - 0.008,
    );
    curve = new THREE.CatmullRomCurve3([s, clav, e, rearSide, nape]);
  } else {
    const mid = s.clone().lerp(e, 0.5);
    mid.y += 0.016; mid.z += midZ;
    curve = new THREE.QuadraticBezierCurve3(s, mid, e);
  }
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x15161b, roughness: 0.32, metalness: 0.10 });
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, napeArr ? 28 : 14, 0.0033, 8, false), mat);
  m.castShadow = true;
  return { mesh: m };
}

function rebuildRings() {
  while (ringGroup.children.length > 0) ringGroup.remove(ringGroup.children[0]);
  ringVisuals = [];
  const allPieces = getAllClothPieces();
  if (!allPieces.length) return;
  const byId = new Map();
  for (const piece of allPieces) {
    for (const f of piece.fasteners) {
      if (!byId.has(f.id)) byId.set(f.id, { id: f.id, label: f.label || f.id, side: f.side || 'center', primary: null, entries: [] });
      const entry = byId.get(f.id);
      entry.entries.push({ piece, f });
      if (!f.hiddenRing && !entry.primary) entry.primary = f;
    }
  }
  const allRibbons = activeGarment ? activeGarment.ribbons : [];
  for (const item of byId.values()) {
    if (!item.primary) continue;
    const f = item.primary;
    // Bind directly to real physics-driven soft RibbonTail if available!
    const ribbon = allRibbons.find((r) => r.fastenerId === item.id) || null;
    const grp = new THREE.Group();
    const basePos = ribbon ? ribbon.getTipVector() : f.ringBaseVec.clone();
    grp.position.copy(basePos);

    const outerMat = new THREE.MeshBasicMaterial({ color: 0x161a1f, transparent: true, opacity: 0.92, depthTest: false });
    const outerMesh = new THREE.Mesh(new THREE.TorusGeometry(0.0282, 0.0014, 10, 36), outerMat);
    const innerEdgeMesh = new THREE.Mesh(new THREE.TorusGeometry(0.0196, 0.0012, 10, 36), outerMat);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xf8c146, transparent: true, opacity: 1.0, depthTest: false });
    const innerMesh = new THREE.Mesh(new THREE.TorusGeometry(0.0239, 0.0038, 12, 36), innerMat);
    outerMesh.renderOrder = 42; innerEdgeMesh.renderOrder = 42; innerMesh.renderOrder = 43;
    const hitMesh = new THREE.Mesh(new THREE.CircleGeometry(0.064, 24), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
    hitMesh.userData.ringId = item.id;
    grp.add(outerMesh, innerEdgeMesh, innerMesh, hitMesh);
    ringGroup.add(grp);

    let bowMesh = null;
    const bowPiece = item.entries[0]?.piece || null;
    const bowIdx = (f.bowIdx !== undefined && f.bowIdx !== null) ? f.bowIdx : (f.members?.[0]?.idx ?? -1);
    if (f.bowAnchor) {
      bowMesh = buildBowMesh(f.bowScale ?? 0.82);
      bowMesh.position.set(...f.bowAnchor);
      bowMesh.lookAt(f.bowAnchor[0] * 1.4, f.bowAnchor[1], f.bowAnchor[2] + 0.6);
      ringGroup.add(bowMesh);
    }

    const strapMeshes = [];
    if (f.strapTarget && f.anchor) {
      const sObj = buildStrapMesh(f.anchor, f.strapTarget, 0.028, f.strapNape || null);
      ringGroup.add(sObj.mesh);
      strapMeshes.push(sObj.mesh);
    }
    if (f.strapPairs) {
      for (const sp of f.strapPairs) {
        const sObj = buildStrapMesh(sp.from, sp.to, sp.midZ ?? 0.032, sp.nape || null);
        ringGroup.add(sObj.mesh);
        strapMeshes.push(sObj.mesh);
      }
    }

    // Only draw fallback straight cordLine if this fastener has NO physical RibbonTail!
    let cordLine = null;
    if (!ribbon) {
      cordLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...f.anchor), basePos.clone()]),
        new THREE.LineBasicMaterial({ color: 0x1b1e23, transparent: true, opacity: 0.68 }),
      );
      ringGroup.add(cordLine);
    }

    ringVisuals.push({
      id: item.id, label: item.label, side: item.side, group: grp, outerMat, innerMat, hitMesh,
      bowMesh, bowPiece, bowIdx, strapMeshes, cordLine, ribbon, primaryFastener: f,
      anchorBase: f.anchorVec.clone(), basePos: basePos.clone(), curPos: basePos.clone(), entries: item.entries,
      active: f.active !== false, hovered: false, grabbed: false, fade: f.active !== false ? 1.0 : 0.0,
    });
  }
  updateStats();
}

function applyWetStateToMaterial(mat, wet) {
  if (!mat) return;
  if (!mat.userData.drySpec) {
    mat.userData.drySpec = {
      colorHex: mat.color ? mat.color.getHex() : 0xffffff,
      roughness: mat.roughness ?? 0.5,
      clearcoat: mat.clearcoat ?? 0.0,
      clearcoatRoughness: mat.clearcoatRoughness ?? 0.35,
      sheen: mat.sheen ?? 0.15,
      opacity: mat.opacity ?? 1.0,
      transparent: Boolean(mat.transparent),
    };
  }
  const d = mat.userData.drySpec;
  if (wet) {
    if (mat.color) mat.color.setHex(d.colorHex).multiplyScalar(0.82);
    if (mat.roughness !== undefined) mat.roughness = Math.max(0.08, d.roughness * 0.52);
    if (mat.clearcoat !== undefined) mat.clearcoat = Math.min(1.0, d.clearcoat + 0.56);
    if (mat.clearcoatRoughness !== undefined) mat.clearcoatRoughness = 0.12;
    if (mat.sheen !== undefined) mat.sheen = Math.min(1.0, d.sheen + 0.28);
    if (d.transparent || d.opacity < 0.99 || mat.alphaMap) {
      mat.transparent = true;
      mat.opacity = Math.max(0.46, d.opacity * 0.85);
    }
  } else {
    if (mat.color) mat.color.setHex(d.colorHex);
    if (mat.roughness !== undefined) mat.roughness = d.roughness;
    if (mat.clearcoat !== undefined) mat.clearcoat = d.clearcoat;
    if (mat.clearcoatRoughness !== undefined) mat.clearcoatRoughness = d.clearcoatRoughness;
    if (mat.sheen !== undefined) mat.sheen = d.sheen;
    mat.opacity = d.opacity;
    mat.transparent = d.transparent;
  }
  mat.needsUpdate = true;
}

function applyWetClothToGarment() {
  if (activeGarment) {
    for (const p of activeGarment.pieces) applyWetStateToMaterial(p.material, state.wetCloth);
  }
  if (activeHosiery) {
    const spec = getHosierySpec({ style: state.hosieryStyle, color: state.hosieryColor, finish: state.hosieryFinish });
    for (const p of activeHosiery.pieces) {
      const m = p.material;
      if (!m) continue;
      if (state.wetCloth) {
        m.roughness = Math.max(0.10, (m.userData.baseRoughness ?? spec.finish.roughness) * 0.42);
        m.clearcoat = Math.min(1.0, (m.userData.baseClearcoat ?? spec.finish.clearcoat) + 0.55);
        if (m.userData.hosieryUniforms) m.userData.hosieryUniforms.uHosGloss.value = Math.min(1.0, spec.finish.gloss + 0.45);
      } else {
        m.roughness = m.userData.baseRoughness ?? spec.finish.roughness;
        m.clearcoat = m.userData.baseClearcoat ?? spec.finish.clearcoat;
        if (m.userData.hosieryUniforms) m.userData.hosieryUniforms.uHosGloss.value = spec.finish.gloss;
      }
      m.needsUpdate = true;
    }
    if (bodyUniforms.uHosieryGloss) {
      bodyUniforms.uHosieryGloss.value = state.wetCloth ? Math.min(1.0, spec.finish.gloss + 0.45) : spec.finish.gloss;
    }
  }
}

function loadHosiery(styleId, colorId = state.hosieryColor, finishId = state.hosieryFinish, playSfx = false) {
  state.hosieryStyle = styleId || 'none';
  state.hosieryColor = colorId || 'black';
  state.hosieryFinish = finishId || '15d';
  const cfg = { style: state.hosieryStyle, color: state.hosieryColor, finish: state.hosieryFinish };
  syncBodyHosieryUniforms(bodyUniforms, cfg);

  while (hosieryGroup.children.length > 0) hosieryGroup.remove(hosieryGroup.children[0]);
  activeHosiery = null;

  if (state.hosieryStyle !== 'none' && collider) {
    activeHosiery = poseEngine.withRestCollider(collider, () => buildHosiery(collider, cfg, studioPorcelainEnv));
    if (activeHosiery) {
      for (const p of activeHosiery.pieces) {
        p.material.wireframe = state.wireframe;
        poseEngine.snapClothToCurrentPose(p, collider);
        hosieryGroup.add(p.mesh);
      }
      applyWetClothToGarment();
      const warmParams = { substeps: 6, gravity: -3.2, airDrag: 0.30, stretchCompliance: 0.000024, bendCompliance: 0.0028, windX: 0, windY: 0, windZ: 0 };
      for (let i = 0; i < 6; i++) {
        for (const p of activeHosiery.pieces) p.step(1 / 60, warmParams, collider, null);
      }
    }
  }
  rebuildRings();
  updateStats();
  syncUIButtons();
  if (playSfx) audio.playSwitchFabric(state.hosieryFinish === 'fishnet' ? 'black_lace' : 'ivory_satin');
}

function updateHosieryAppearance(colorId = state.hosieryColor, finishId = state.hosieryFinish, playSfx = false) {
  state.hosieryColor = colorId || 'black';
  state.hosieryFinish = finishId || '15d';
  if (state.hosieryStyle === 'none') {
    loadHosiery('thigh_high', state.hosieryColor, state.hosieryFinish, playSfx);
    return;
  }
  const cfg = { style: state.hosieryStyle, color: state.hosieryColor, finish: state.hosieryFinish };
  syncBodyHosieryUniforms(bodyUniforms, cfg);
  if (activeHosiery) {
    for (const p of activeHosiery.pieces) {
      const nextMat = makeHosieryMaterial(cfg, studioPorcelainEnv);
      nextMat.wireframe = state.wireframe;
      p.material = nextMat;
      p.mesh.material = nextMat;
      p.mesh.castShadow = state.hosieryFinish === 'fishnet';
    }
    applyWetClothToGarment();
  }
  syncUIButtons();
  if (playSfx) audio.playSwitchFabric(state.hosieryFinish === 'fishnet' ? 'black_lace' : 'ivory_satin');
}

function selectPoseById(poseId, instant = false, moveCamera = true, announce = true) {
  const preset = poseEngine.setPose(poseId, instant);
  state.poseId = preset.id;
  if (collider) {
    poseEngine.syncCollider(collider);
    if (instant) {
      for (const p of getAllClothPieces()) poseEngine.snapClothToCurrentPose(p, collider);
      const warmParams = { substeps: 8, gravity: -7.2, airDrag: 0.24, stretchCompliance: 0.000018, bendCompliance: 0.0022, windX: 0, windY: 0, windZ: 0 };
      for (let i = 0; i < 16; i++) {
        for (const p of getAllClothPieces()) p.step(1 / 60, warmParams, collider, null);
        if (activeGarment) for (const r of activeGarment.ribbons) r.step(1 / 60, warmParams, collider);
      }
      for (const rv of ringVisuals) {
        if (rv.primaryFastener) {
          rv.anchorBase.copy(rv.primaryFastener.anchorVec);
          rv.basePos.copy(rv.primaryFastener.ringBaseVec);
          if (!rv.ribbon) rv.curPos.copy(rv.primaryFastener.ringBaseVec);
        }
      }
    }
  }
  if (moveCamera && preset.camera) {
    const hRatio = avatar.height * (0.85 + 0.15 * avatar.legs);
    const endPos = new THREE.Vector3(...preset.camera.pos);
    const endTgt = new THREE.Vector3(...preset.camera.target);
    if (preset.id === 'stand') {
      endPos.z = 3.22 * Math.max(0.92, hRatio);
      endTgt.y = 0.94 * hRatio;
      activeCamKey = 'full';
    } else {
      endPos.y *= Math.max(0.92, hRatio);
      endTgt.y *= Math.max(0.92, hRatio);
    }
    applyPortraitCameraFit(endPos, endTgt, preset.id === 'stand' ? 'full' : 'waist');
    if (instant) {
      camera.position.copy(endPos);
      controls.target.copy(endTgt);
      controls.update();
      camLerp = null;
    } else {
      camLerp = { startPos: camera.position.clone(), endPos, startTgt: controls.target.clone(), endTgt, t: 0 };
    }
  }
  syncUIButtons();
  if (announce) {
    audio.playClick(1.08);
    showToast(t('toastPoseChanged', { pose: t(preset.labelKey) }), 1800);
  }
}

function attachGarmentRuntime(garmentObj) {
  while (garmentGroup.children.length > 0) garmentGroup.remove(garmentGroup.children[0]);
  activeGarment = garmentObj;
  const fabricSpec = fabricLib[state.fabricId] || fabricLib.black_lace;
  for (const p of activeGarment.pieces) {
    p.material.wireframe = state.wireframe;
    p.mesh.renderOrder = p.material.transparent ? 4 : 3;
    applyWetStateToMaterial(p.material, state.wetCloth);
    poseEngine.snapClothToCurrentPose(p, collider);
    garmentGroup.add(p.mesh);
  }
  for (const r of activeGarment.ribbons) {
    r.material.wireframe = state.wireframe;
    r.reset();
    garmentGroup.add(r.mesh);
  }
  const warmSteps = poseEngine.isPosed ? 16 : 8;
  const warmParams = { substeps: 8, gravity: -6.5, airDrag: 0.24, stretchCompliance: 0.000018, bendCompliance: 0.0020 * fabricSpec.bendFactor, windX: 0, windY: 0, windZ: 0 };
  for (let i = 0; i < warmSteps; i++) {
    for (const p of activeGarment.pieces) p.step(1 / 60, warmParams, collider, null);
    for (const r of activeGarment.ribbons) r.step(1 / 60, warmParams, collider);
  }
  rebuildRings();
  updateStats();
  syncUIButtons();
}

function loadGarment(garmentId, fabricId, playSfx = false) {
  state.garmentId = garmentId; state.fabricId = fabricId;
  audio.setFabric(fabricId);
  document.getElementById('customFitPanel').classList.add('hidden');
  if (!collider) return;
  const preset = GARMENT_PRESETS.find((g) => g.id === garmentId) || GARMENT_PRESETS[0];
  const built = poseEngine.withRestCollider(collider, () => preset.build(collider, fabricLib[fabricId] || fabricLib.black_lace));
  attachGarmentRuntime(built);
  if (playSfx) audio.playSwitchGarment();
}

async function applyCustomImportFile(file, announce = true) {
  if (!collider) return;
  try {
    const imported = await importCustomGarmentFile(file, collider, fabricLib[state.fabricId] || fabricLib.black_lace, {
      fitMode: document.getElementById('importFitMode').value,
      scale: parseFloat(document.getElementById('sldImpScale').value),
      offsetY: parseFloat(document.getElementById('sldImpY').value),
      offsetZ: parseFloat(document.getElementById('sldImpZ').value),
    });
    lastCustomFile = file; state.garmentId = 'custom_imported';
    document.getElementById('customFitPanel').classList.remove('hidden');
    attachGarmentRuntime(imported);
    if (announce) showToast(t('toastImportOk', { name: file.name, verts: imported.meta.verts, tris: imported.meta.tris }));
  } catch (err) {
    showToast(t('toastImportFail', { msg: err.message }), 3600);
  }
}

function untieRingById(id) {
  const rv = ringVisuals.find((r) => r.id === id);
  if (!rv || !rv.active) return false;
  rv.active = false; rv.hovered = false; rv.grabbed = false;
  if (rv.ribbon) { rv.ribbon.pinnedTipTarget = null; rv.ribbon.ringAttached = false; }
  for (const { piece, f } of rv.entries) piece.releaseFastener(f.id);
  if (rv.bowMesh) rv.bowMesh.visible = false;
  if (rv.strapMeshes) rv.strapMeshes.forEach((m) => { m.visible = false; });
  audio.playUntie(); updateStats();
  return true;
}

function removeRingById(id) {
  const allPieces = getAllClothPieces();
  if (!allPieces.length) return;
  for (const p of allPieces) p.removeFastenerById(id);
  rebuildRings(); audio.playPinRemove(); showToast(t('toastPinRemoved'));
}

function addPinOnGarmentHit(hit) {
  const id = `custom_${Date.now()}_${customPinCounter}`;
  const label = t('customPinLabel', { n: customPinCounter++ });
  const f = hit.piece.addFastenerAt(id, label, hit.point, 0.024);
  const rib = new RibbonTail({ parentCloth: hit.piece, anchorIdx: f.members[0].idx, fastenerId: id, segments: 8, segLen: 0.017, width: 0.008, color: 0x16171b, initialDir: [f.side === 'right' ? -0.15 : (f.side === 'left' ? 0.15 : 0), -1, 0.08] });
  activeGarment.ribbons.push(rib); garmentGroup.add(rib.mesh);
  rebuildRings(); audio.playPinAdd();
  showToast(t('toastPinAdded', { label }));
}

function resetAll() {
  const allPieces = getAllClothPieces();
  if (!allPieces.length) return;
  for (const p of allPieces) {
    p.reset();
    if (poseEngine.isPosed) poseEngine.snapClothToCurrentPose(p, collider);
  }
  if (activeGarment) {
    for (const r of activeGarment.ribbons) r.reset();
  }
  if (poseEngine.isPosed && collider) {
    const warmParams = { substeps: 8, gravity: -6.5, airDrag: 0.26, stretchCompliance: 0.000018, bendCompliance: 0.0022, windX: 0, windY: 0, windZ: 0 };
    for (let i = 0; i < 12; i++) {
      for (const p of allPieces) p.step(1 / 60, warmParams, collider, null);
      if (activeGarment) for (const r of activeGarment.ribbons) r.step(1 / 60, warmParams, collider);
    }
  }
  for (const rv of ringVisuals) {
    rv.active = true; rv.hovered = false; rv.grabbed = false; rv.fade = 1.0;
    if (rv.primaryFastener) {
      rv.anchorBase.copy(rv.primaryFastener.anchorVec);
      rv.basePos.copy(rv.primaryFastener.ringBaseVec);
    }
    const bp = rv.ribbon ? rv.ribbon.getTipVector() : rv.basePos;
    rv.curPos.copy(bp); rv.group.position.copy(bp);
    rv.group.visible = true; rv.group.scale.setScalar(1);
    rv.outerMat.opacity = 0.90; rv.innerMat.opacity = 1.0;
    if (rv.bowMesh) rv.bowMesh.visible = true;
    if (rv.strapMeshes) rv.strapMeshes.forEach((m) => { m.visible = true; });
    if (rv.cordLine) rv.cordLine.visible = true;
  }
  audio.playReset(); updateStats();
}

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(99, 99);
const dragPlane = new THREE.Plane();
const dragStartWorld = new THREE.Vector3();
const tmpVec = new THREE.Vector3();
let activeRingDrag = null, activeClothDrag = null, activeSquishDrag = null, activeCutStroke = null, hoveredRing = null, pointerDownPos = { x: 0, y: 0 }, hintFaded = false;

const tooltip = document.getElementById('ringTooltip');
const hintBar = document.getElementById('hintBar');
function fadeHint() { if (!hintFaded) { hintFaded = true; hintBar.classList.add('faded'); } }

// ---------- Soft-Body Elastic Glute Jiggle Springs & Tap Hit Zones ----------
const hipHitGroup = new THREE.Group();
scene.add(hipHitGroup);
const hipHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false, side: THREE.FrontSide });
const hipHitGeo = new THREE.SphereGeometry(0.105, 12, 10);
const hipHitL = new THREE.Mesh(hipHitGeo, hipHitMat); hipHitL.userData.hipSide = 'L';
const hipHitR = new THREE.Mesh(hipHitGeo, hipHitMat); hipHitR.userData.hipSide = 'R';
hipHitGroup.add(hipHitL, hipHitR);

const jiggleSim = {
  L: { pos: new THREE.Vector3(), vel: new THREE.Vector3() },
  R: { pos: new THREE.Vector3(), vel: new THREE.Vector3() },
  patFlashTimer: 0,
  vrmReactTimer: 0,
  vrmPrevExpr: 'neutral',
  altSide: 'L',
};

function updateHipHitZones() {
  const cL = evalBodyDeformCPU(0.078, 0.948, -0.102, avatar);
  const cR = evalBodyDeformCPU(-0.078, 0.948, -0.102, avatar);
  const scale = avatar.height * (0.92 + 0.14 * avatar.hips);
  hipHitL.position.set(cL.x, cL.y, cL.z);
  hipHitR.position.set(cR.x, cR.y, cR.z);
  hipHitL.scale.setScalar(scale);
  hipHitR.scale.setScalar(scale);
}

function getHipHit() {
  if (avatar.headMode === 'vrm_full') return null;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects([hipHitL, hipHitR], false);
  if (!hits.length) return null;
  if (hits[0].point.z > -0.01 && camera.position.z > 0.1) return null;
  return { side: hits[0].object.userData.hipSide, point: hits[0].point.clone() };
}

function triggerHipPat(side = null, hitPoint = null) {
  if (avatar.headMode === 'vrm_full') return;
  const s = side || jiggleSim.altSide;
  jiggleSim.altSide = s === 'L' ? 'R' : 'L';
  const amp = Math.max(0.1, state.jiggle);
  const primary = s === 'L' ? jiggleSim.L : jiggleSim.R;
  const other = s === 'L' ? jiggleSim.R : jiggleSim.L;
  const sSign = s === 'L' ? 1 : -1;

  // Crisp inward press then juicy underdamped rebound (clamped cleanly so hips never pierce skirt!)
  primary.pos.z += 0.011 * amp;
  primary.vel.x += sSign * 0.24 * amp;
  primary.vel.y += 0.24 * amp;
  primary.vel.z -= 0.72 * amp;

  other.vel.x -= sSign * 0.12 * amp;
  other.vel.y += 0.11 * amp;
  other.vel.z -= 0.28 * amp;

  // Gentle outward ripple on nearby skirt vertices (zero position teleport, zero upward flip!)
  const imp = hitPoint || (s === 'L' ? hipHitL.position : hipHitR.position);
  if (activeGarment) {
    for (const p of activeGarment.pieces) {
      for (let i = 0; i < p.count; i++) {
        const i3 = i * 3;
        const dx = p.pos[i3] - imp.x;
        const dy = p.pos[i3 + 1] - imp.y;
        const dz = p.pos[i3 + 2] - imp.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.040 && p.pos[i3 + 2] < 0.0) {
          const w = (1.0 - Math.sqrt(d2) / 0.20) * 0.0055 * amp;
          p.prevPos[i3] -= sSign * w * 0.28;
          p.prevPos[i3 + 1] += w * 0.12;
          p.prevPos[i3 + 2] += w * 0.72;
        }
      }
    }
  }

  handState.targetPos.set(imp.x, imp.y, imp.z - 0.015);
  handState.targetPinch = 0.0;
  handState.visible = true;
  handState.lastActiveTime = performance.now() - 1250;
  jiggleSim.patFlashTimer = 0.22;

  audio.unlock();
  audio.playPat(amp * 0.85);

  if (avatar.headMode === 'vrm_head' && vrmCtrl?.vrm) {
    if (jiggleSim.vrmReactTimer <= 0) jiggleSim.vrmPrevExpr = vrmCtrl.expression;
    vrmCtrl.setExpression('surprised');
    jiggleSim.vrmReactTimer = 0.75;
  }
}

function stepGluteJiggle(dt) {
  const feel = SQUISH_FEEL_PRESETS[state.squishFeel] || SQUISH_FEEL_PRESETS.natural;
  const k = feel.k * 0.94;
  const c = feel.c * 1.15;
  for (const side of ['L', 'R']) {
    const j = jiggleSim[side];
    const ax = -k * j.pos.x - c * j.vel.x;
    const ay = -k * j.pos.y - c * j.vel.y;
    const az = -k * j.pos.z - c * j.vel.z;
    j.vel.x += ax * dt; j.vel.y += ay * dt; j.vel.z += az * dt;
    j.pos.x += j.vel.x * dt; j.pos.y += j.vel.y * dt; j.pos.z += j.vel.z * dt;
    j.pos.clampLength(0, 0.026);
  }
  bodyUniforms.uGluteJiggleL.value.copy(jiggleSim.L.pos);
  bodyUniforms.uGluteJiggleR.value.copy(jiggleSim.R.pos);
  if (jiggleSim.patFlashTimer > 0) jiggleSim.patFlashTimer -= dt;
  if (jiggleSim.vrmReactTimer > 0) {
    jiggleSim.vrmReactTimer -= dt;
    if (jiggleSim.vrmReactTimer <= 0 && avatar.headMode === 'vrm_head' && vrmCtrl?.vrm) {
      vrmCtrl.setExpression(jiggleSim.vrmPrevExpr || 'neutral');
    }
  }
}

// ---------- Generalized 3D Volume-Preserving Soft-Body "Squish / Pinch" Engine ----------
const squishHaloGroup = new THREE.Group();
const squishHaloMat = new THREE.MeshBasicMaterial({ color: 0x62f5c8, transparent: true, opacity: 0.0, depthTest: false, side: THREE.DoubleSide });
const squishHaloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0018, 10, 44), squishHaloMat);
const squishHaloInnerMat = new THREE.MeshBasicMaterial({ color: 0xf8c146, transparent: true, opacity: 0.0, depthTest: false, side: THREE.DoubleSide });
const squishHaloInner = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0024, 10, 32), squishHaloInnerMat);
squishHaloOuter.renderOrder = 44;
squishHaloInner.renderOrder = 45;
squishHaloGroup.add(squishHaloOuter, squishHaloInner);
squishHaloGroup.visible = false;
scene.add(squishHaloGroup);
let squishHaloTargetOp = 0.0;
let squishHaloScale = 1.0;
let squishHaloPress = 0.0;

function makeSquishSlot() {
  return {
    active: false,
    held: false,
    age: 0,
    radius: 0.108,
    softness: 1.0,
    kMul: 1.0,
    cMul: 1.0,
    center: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 0, 1),
    axis: new THREE.Vector3(1, 0, 0),
    disp: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    targetDisp: new THREE.Vector3(),
    pinch: 0,
    pinchVel: 0,
    targetPinch: 0,
    waveAmp: 0,
    wavePhase: 0,
  };
}
const squishSlots = [makeSquishSlot(), makeSquishSlot(), makeSquishSlot()];
const activeSquishCache = [];
const squishNormalMat = new THREE.Matrix3();
const squishZAxis = new THREE.Vector3(0, 0, 1);

function computeTangentAxis(normal, dragDelta = null) {
  const axis = new THREE.Vector3();
  if (dragDelta && dragDelta.lengthSq() > 1e-6) {
    // Orient two-finger pinch axis perpendicular to drag direction on the tangent plane
    const proj = dragDelta.clone().addScaledVector(normal, -dragDelta.dot(normal));
    if (proj.lengthSq() > 1e-6) {
      axis.crossVectors(normal, proj.normalize()).normalize();
      return axis;
    }
  }
  const ref = Math.abs(normal.y) < 0.85 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  axis.crossVectors(normal, ref).normalize();
  return axis;
}

function getMannequinHit() {
  if (!mannequinRoot || avatar.headMode === 'vrm_full') return null;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObject(mannequinRoot, true);
  if (!hits.length) return null;
  const h = hits[0];
  const def = evalBodyDeformCPU(h.point.x, h.point.y, h.point.z, avatar);
  const point = new THREE.Vector3(def.x, def.y, def.z);
  const normal = new THREE.Vector3(0, 0, 1);
  if (h.face) {
    squishNormalMat.getNormalMatrix(h.object.matrixWorld);
    normal.copy(h.face.normal).applyMatrix3(squishNormalMat).normalize();
  }
  const toCam = camera.position.clone().sub(point).normalize();
  if (normal.dot(toCam) < 0) normal.negate();
  const region = evalRegionalSoftness(point, avatar);
  return { point, normal, radius: region.radius, softness: region.softness, kMul: region.kMul, cMul: region.cMul };
}

function claimSquishSlot() {
  for (const s of squishSlots) if (!s.active) return s;
  let best = null;
  for (const s of squishSlots) {
    if (!s.held && (!best || s.age > best.age)) best = s;
  }
  return best || squishSlots[0];
}

function stepSoftSquish(dt) {
  const feel = SQUISH_FEEL_PRESETS[state.squishFeel] || SQUISH_FEEL_PRESETS.natural;
  activeSquishCache.length = 0;

  for (let i = 0; i < 3; i++) {
    const s = squishSlots[i];
    if (s.active) {
      s.age += dt;
      const k = s.held ? (270.0 * Math.min(1.4, s.kMul)) : (feel.k * s.kMul);
      const c = s.held ? 24.0 : (feel.c * s.cMul);
      const ax = k * (s.targetDisp.x - s.disp.x) - c * s.vel.x;
      const ay = k * (s.targetDisp.y - s.disp.y) - c * s.vel.y;
      const az = k * (s.targetDisp.z - s.disp.z) - c * s.vel.z;
      s.vel.x += ax * dt; s.vel.y += ay * dt; s.vel.z += az * dt;
      s.disp.x += s.vel.x * dt; s.disp.y += s.vel.y * dt; s.disp.z += s.vel.z * dt;
      s.disp.clampLength(0, 0.048);

      const ap = k * (s.targetPinch - s.pinch) - c * s.pinchVel;
      s.pinchVel += ap * dt;
      s.pinch += s.pinchVel * dt;
      s.pinch = Math.max(-0.56, Math.min(0.56, s.pinch));

      // Damped outward-traveling elastic surface ripple wave after release
      if (!s.held && Math.abs(s.waveAmp) > 0.00008) {
        s.wavePhase += dt * (11.5 + feel.k * 0.045);
        s.waveAmp *= Math.exp(-dt * (2.6 + feel.c * 0.36) * s.cMul);
      } else if (s.held) {
        s.waveAmp *= Math.exp(-dt * 12.0);
      } else {
        s.waveAmp = 0;
      }

      if (activeGarment) {
        for (const p of activeGarment.pieces) {
          p.applySquishResponse(s.center, s.disp, s.vel, s.normal, s.radius);
        }
      }

      if (!s.held && s.disp.lengthSq() < 1e-8 && s.vel.lengthSq() < 1e-6 && Math.abs(s.pinch) < 0.002 && Math.abs(s.pinchVel) < 0.01 && Math.abs(s.waveAmp) < 0.0001) {
        s.active = false;
        s.disp.set(0, 0, 0); s.vel.set(0, 0, 0);
        s.pinch = 0; s.pinchVel = 0; s.waveAmp = 0;
      } else {
        activeSquishCache.push(s);
      }
    }

    const uCenter = i === 0 ? bodyUniforms.uSquishCenter0 : (i === 1 ? bodyUniforms.uSquishCenter1 : bodyUniforms.uSquishCenter2);
    const uDisp   = i === 0 ? bodyUniforms.uSquishDisp0   : (i === 1 ? bodyUniforms.uSquishDisp1   : bodyUniforms.uSquishDisp2);
    const uNorm   = i === 0 ? bodyUniforms.uSquishNorm0   : (i === 1 ? bodyUniforms.uSquishNorm1   : bodyUniforms.uSquishNorm2);
    const uAxis   = i === 0 ? bodyUniforms.uSquishAxis0   : (i === 1 ? bodyUniforms.uSquishAxis1   : bodyUniforms.uSquishAxis2);
    const uParams = i === 0 ? bodyUniforms.uSquishParams0 : (i === 1 ? bodyUniforms.uSquishParams1 : bodyUniforms.uSquishParams2);
    uCenter.value.copy(s.center);
    uDisp.value.copy(s.disp);
    uNorm.value.copy(s.normal);
    uAxis.value.copy(s.axis);
    uParams.value.set(s.active ? s.radius : 0, s.active ? s.pinch : 0, s.active ? s.waveAmp : 0, s.wavePhase);
  }

  // Sync active squishes 1:1 into XPBD MannequinCollider so cloth dimples & bounces with zero clipping!
  if (collider) {
    collider.setActiveSquishes(activeSquishCache.length > 0 ? activeSquishCache : null, evalSquishOffsetCPU);
  }

  // Dual-ring elastic pressure gauge halo
  const haloTarget = state.mode === 'squish' ? squishHaloTargetOp : 0.0;
  squishHaloMat.opacity += (haloTarget - squishHaloMat.opacity) * Math.min(1, dt * 16);
  squishHaloInnerMat.opacity += ((activeSquishDrag ? 0.92 : haloTarget * 0.42) - squishHaloInnerMat.opacity) * Math.min(1, dt * 18);
  squishHaloGroup.visible = squishHaloMat.opacity > 0.015;
  if (squishHaloGroup.visible) {
    squishHaloOuter.scale.setScalar(squishHaloScale);
    squishHaloInner.scale.setScalar(Math.max(0.45, squishHaloScale * (1.0 - squishHaloPress * 0.42)));
  }
}

function getCutWorldPoint(ndcX, ndcY, usePlaneFallback = true) {
  raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const allPieces = getAllClothPieces();
  if (allPieces.length) {
    const hits = raycaster.intersectObjects(allPieces.map((p) => p.mesh), false);
    if (hits.length) return { point: hits[0].point.clone(), onCloth: true };
  }
  if (usePlaneFallback && raycaster.ray.intersectPlane(dragPlane, tmpVec)) {
    return { point: tmpVec.clone(), onCloth: false };
  }
  return null;
}

function getActiveRingHit(includeAll = false, generousTouch = false) {
  const viewingBack = camera.position.z < -0.25;
  const eligible = ringVisuals.filter((r) => (includeAll || r.active) && !(viewingBack && r.anchorBase.z > 0.04));
  if (!eligible.length) return null;
  const hitMeshes = eligible.map((r) => r.hitMesh);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(hitMeshes, false);
  if (hits.length > 0) {
    return ringVisuals.find((r) => r.id === hits[0].object.userData.ringId) || null;
  }
  // Screen-space finger-magnet fallback (38px tap radius on touch/foldable/mobile so golden rings never feel finicky!)
  if (generousTouch || isTouchPrimary()) {
    const w = window.innerWidth, h = window.innerHeight;
    const tapX = (pointerNDC.x * 0.5 + 0.5) * w;
    const tapY = (-pointerNDC.y * 0.5 + 0.5) * h;
    const maxPx = generousTouch ? 38 : 28;
    let best = null, bestD = maxPx;
    for (const rv of eligible) {
      tmpVec.copy(rv.curPos).project(camera);
      if (tmpVec.z > 1) continue;
      const sx = (tmpVec.x * 0.5 + 0.5) * w;
      const sy = (-tmpVec.y * 0.5 + 0.5) * h;
      const d = Math.hypot(sx - tapX, sy - tapY);
      if (d < bestD) { bestD = d; best = rv; }
    }
    return best;
  }
  return null;
}

function getClothHit() {
  const allPieces = getAllClothPieces();
  if (!allPieces.length) return null;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(allPieces.map((p) => p.mesh), false);
  if (!hits.length) return null;
  const h = hits[0];
  const piece = allPieces.find((p) => p.mesh === h.object);
  if (!piece) return null;
  let bestIdx = 0, bestD = Infinity;
  for (const idx of (h.face ? [h.face.a, h.face.b, h.face.c] : [])) {
    const d = Math.hypot(piece.pos[idx * 3] - h.point.x, piece.pos[idx * 3 + 1] - h.point.y, piece.pos[idx * 3 + 2] - h.point.z);
    if (d < bestD) { bestD = d; bestIdx = idx; }
  }
  return { piece, point: h.point.clone(), idx: bestIdx };
}

function handleMoveNDC(ndcX, ndcY, clientX = null, clientY = null, fromWebcam = false) {
  pointerNDC.set(ndcX, ndcY);
  vrmCtrl.setLookTargetNDC(ndcX, ndcY, camera);
  handState.visible = true;
  handState.lastActiveTime = performance.now();

  if (activeRingDrag) {
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, tmpVec)) {
      const delta = tmpVec.clone().sub(dragStartWorld);
      const dist = delta.length();
      const clamped = delta.clone(); if (dist > 0.088) clamped.setLength(0.088);
      activeRingDrag.rv.curPos.copy(activeRingDrag.startRingPos).add(clamped);
      if (activeRingDrag.rv.ribbon) activeRingDrag.rv.ribbon.pinnedTipTarget = activeRingDrag.rv.curPos.clone();
      for (const { f } of activeRingDrag.rv.entries) f.pullVec.copy(clamped).multiplyScalar(0.45);
      handState.targetPos.copy(activeRingDrag.rv.curPos); handState.targetPinch = 1.0;
      activeRingDrag.pulledDist = Math.max(activeRingDrag.pulledDist, dist);
      audio.playPullProgress(dist / 0.068);
      if (dist > 0.068) {
        const id = activeRingDrag.rv.id; activeRingDrag = null; controls.enabled = true;
        untieRingById(id); handState.targetPinch = 0.0;
      }
    }
    return;
  }

  if (activeClothDrag) {
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, tmpVec)) {
      activeClothDrag.piece.moveGrabPatch(tmpVec);
      handState.targetPos.copy(tmpVec); handState.targetPinch = 1.0;
    }
    return;
  }

  if (activeSquishDrag) {
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, tmpVec)) {
      const { slot, startWorld, hitNormal } = activeSquishDrag;
      const feel = SQUISH_FEEL_PRESETS[state.squishFeel] || SQUISH_FEEL_PRESETS.natural;
      const amp = Math.max(0.22, state.jiggle) * slot.softness * feel.depth;
      const delta = tmpVec.clone().sub(startWorld);
      const maxPull = Math.min(0.044, 0.032 * amp);
      if (delta.length() > maxPull) delta.setLength(maxPull);
      if (delta.length() > 0.004) {
        slot.axis.lerp(computeTangentAxis(hitNormal, delta), 0.35).normalize();
      }
      const pressIn = Math.min(0.026, 0.016 * amp);
      slot.targetDisp.copy(hitNormal).multiplyScalar(-pressIn).addScaledVector(delta, 0.88);
      slot.targetDisp.clampLength(0, Math.min(0.046, 0.036 * amp));
      slot.targetPinch = Math.min(0.54, (0.24 + delta.length() * 8.2) * Math.min(1.4, amp));
      const contactPos = slot.center.clone().add(slot.disp);
      handState.targetPos.copy(contactPos);
      handState.targetPinch = 1.0;
      squishHaloGroup.position.copy(contactPos).addScaledVector(hitNormal, 0.004);
      squishHaloGroup.quaternion.setFromUnitVectors(squishZAxis, hitNormal);
      squishHaloMat.color.setHex(0xf8c146);
      squishHaloTargetOp = 0.78;
      squishHaloPress = Math.min(1.0, 0.35 + delta.length() / Math.max(0.005, maxPull));
      if (delta.length() > 0.008) audio.playSquishStretch(delta.length() / Math.max(0.005, maxPull));
    }
    return;
  }

  if (activeCutStroke && clientX !== null && getAllClothPieces().length > 0) {
    const cutPieces = getAllClothPieces();
    const rect = renderer.domElement.getBoundingClientRect();
    const startX = activeCutStroke.prevX;
    const startY = activeCutStroke.prevY;
    const dx = clientX - startX;
    const dy = clientY - startY;
    const distPx = Math.hypot(dx, dy);
    if (distPx < 2.8) return;
    const steps = Math.min(14, Math.max(1, Math.ceil(distPx / 8)));
    let totalStepCut = 0;
    const severedIds = new Set();

    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const sx = startX + dx * frac;
      const sy = startY + dy * frac;
      const nx = ((sx - rect.left) / rect.width) * 2 - 1;
      const ny = -((sy - rect.top) / rect.height) * 2 + 1;
      const curHit = getCutWorldPoint(nx, ny, true);
      if (!curHit) continue;
      if (curHit.onCloth) {
        dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), curHit.point);
      }
      // Take an undo snapshot lazily on the very first triangle cut in this stroke
      if (!activeCutStroke.snapshotSaved && curHit.onCloth) {
        for (const p of cutPieces) p.pushCutSnapshot();
        activeCutStroke.snapshotSaved = true;
      }
      let segCuts = 0;
      for (const p of cutPieces) {
        const res = p.cutSegment(
          activeCutStroke.prevWorld, curHit.point,
          activeCutStroke.prevX - rect.left, activeCutStroke.prevY - rect.top,
          sx - rect.left, sy - rect.top,
          camera, rect.width, rect.height,
        );
        segCuts += res.cutTris;
        for (const fid of res.severedFasteners) severedIds.add(fid);
      }
      cutTrail.push({
        x0: activeCutStroke.prevX - rect.left,
        y0: activeCutStroke.prevY - rect.top,
        x1: sx - rect.left,
        y1: sy - rect.top,
        life: 0,
        maxLife: segCuts > 0 ? 0.32 : 0.18,
        hot: segCuts > 0,
      });
      if (segCuts > 0) {
        spawnCutFlecks(sx - rect.left, sy - rect.top, Math.min(4, 1 + Math.floor(segCuts / 2)));
        totalStepCut += segCuts;
        activeCutStroke.totalCuts += segCuts;
      }
      activeCutStroke.prevX = sx;
      activeCutStroke.prevY = sy;
      activeCutStroke.prevWorld.copy(curHit.point);
    }

    if (totalStepCut > 0) {
      const isGliding = activeCutStroke.totalCuts > 4;
      audio.playSnip(Math.min(1.0, 0.55 + totalStepCut * 0.10), isGliding);
      for (const fid of severedIds) untieRingById(fid);
      updateStats();
    }
    // Animate 3D tailor scissors gliding & snipping along the live stroke direction!
    scissorsState.visible = true;
    scissorsState.lastActiveTime = performance.now();
    scissorsState.targetPos.copy(activeCutStroke.prevWorld);
    scissorsState.targetRoll = Math.atan2(-dy, dx);
    scissorsState.snipPhase += distPx * 0.24;
    handState.visible = false;
    return;
  }

  if (state.mode === 'untie' || state.mode === 'pin') {
    const r = getActiveRingHit(state.mode === 'pin');
    if (r !== hoveredRing) { if (hoveredRing) hoveredRing.hovered = false; hoveredRing = r; if (hoveredRing) audio.playHover(); }
    if (hoveredRing) hoveredRing.hovered = true;
    if (hoveredRing && clientX !== null) {
      renderer.domElement.style.cursor = state.mode === 'pin' ? 'not-allowed' : 'grab';
      const rimSign = hoveredRing.curPos.x >= 0 ? 1 : -1;
      handState.targetPos.set(hoveredRing.curPos.x + rimSign * 0.019, hoveredRing.curPos.y - 0.013, hoveredRing.curPos.z + 0.015);
      handState.targetPinch = 1.0;
      const fLabel = tFastener(hoveredRing.id, hoveredRing.label);
      tooltip.textContent = state.mode === 'pin' ? t('tipDelete', { label: fLabel }) : t('tipUntie', { label: fLabel });
      tooltip.style.left = `${clientX}px`; tooltip.style.top = `${clientY}px`; tooltip.classList.add('show');
    } else if (hoveredRing && fromWebcam) {
      const rimSign = hoveredRing.curPos.x >= 0 ? 1 : -1;
      handState.targetPos.set(hoveredRing.curPos.x + rimSign * 0.019, hoveredRing.curPos.y - 0.013, hoveredRing.curPos.z + 0.015);
      handState.targetPinch = 1.0;
    } else {
      tooltip.classList.remove('show');
      if (state.mode === 'pin') {
        const ch = getClothHit(); renderer.domElement.style.cursor = ch ? 'cell' : 'default';
        if (ch) handState.targetPos.copy(ch.point);
      } else {
        renderer.domElement.style.cursor = 'default'; raycaster.setFromCamera(pointerNDC, camera);
        const p = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), new THREE.Vector3(0, 0.94, 0.22));
        if (raycaster.ray.intersectPlane(p, tmpVec)) handState.targetPos.copy(tmpVec);
      }
      handState.targetPinch = 0.0;
    }
  } else if (state.mode === 'cut') {
    squishHaloTargetOp = 0.0;
    handState.visible = false;
    scissorsState.visible = true;
    scissorsState.lastActiveTime = performance.now();
    scissorsState.targetRoll = 2.48;
    const ch = getClothHit();
    if (ch) {
      scissorsState.targetPos.copy(ch.point);
      if (clientX !== null) {
        tooltip.textContent = t('tipCut');
        tooltip.style.left = `${clientX}px`; tooltip.style.top = `${clientY}px`; tooltip.classList.add('show');
      }
    } else {
      raycaster.setFromCamera(pointerNDC, camera);
      const hoverPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), new THREE.Vector3(0, 0.96, 0.16));
      if (raycaster.ray.intersectPlane(hoverPlane, tmpVec)) scissorsState.targetPos.copy(tmpVec);
      tooltip.classList.remove('show');
    }
  } else if (state.mode === 'drag') {
    squishHaloTargetOp = 0.0;
    tooltip.classList.remove('show');
    const ch = getClothHit(); renderer.domElement.style.cursor = ch ? 'grab' : 'default';
    if (ch) { handState.targetPos.copy(ch.point); handState.targetPinch = 0.45; }
    else handState.targetPinch = 0.0;
  } else if (state.mode === 'wind') {
    squishHaloTargetOp = 0.0;
    tooltip.classList.remove('show'); renderer.domElement.style.cursor = 'crosshair'; handState.visible = false;
  }
}

function handleDownNDC(ndcX, ndcY, clientX = 0, clientY = 0, isTouch = false) {
  audio.unlock(); fadeHint();
  pointerNDC.set(ndcX, ndcY); pointerDownPos = { x: clientX, y: clientY };
  handState.lastActiveTime = performance.now();

  if (state.mode === 'pin') {
    const r = getActiveRingHit(true, isTouch); if (r) { removeRingById(r.id); return true; }
    const ch = getClothHit(); if (ch) { addPinOnGarmentHit(ch); return true; }
    return false;
  }
  if (state.mode === 'untie') {
    const r = getActiveRingHit(false, isTouch);
    if (r) {
      controls.enabled = false; r.grabbed = true; audio.playGrab();
      dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), r.curPos);
      raycaster.setFromCamera(pointerNDC, camera); raycaster.ray.intersectPlane(dragPlane, dragStartWorld);
      activeRingDrag = { rv: r, startRingPos: r.curPos.clone(), pulledDist: 0 };
      if (r.ribbon) r.ribbon.pinnedTipTarget = r.curPos.clone();
      if (!isTouch) { handState.targetPos.copy(r.curPos); handState.targetPinch = 1.0; }
      else handState.visible = false;
      renderer.domElement.style.cursor = 'grabbing'; tooltip.classList.remove('show');
      return true;
    }
  }
  if (state.mode === 'cut') {
    let ch = getClothHit();
    if (!ch && activeGarment) {
      // Wider swipe-start margin on touch/foldable/mobile (~28px) so slicing from just outside a skirt hem never spins the camera!
      const rads = (isTouch || isTouchPrimary()) ? [0.055, 0.135] : [0.038];
      outerProbe: for (const rad of rads) {
        for (const [ox, oy] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad], [rad * 0.72, rad * 0.72], [-rad * 0.72, rad * 0.72], [rad * 0.72, -rad * 0.72], [-rad * 0.72, -rad * 0.72]]) {
          const probe = getCutWorldPoint(ndcX + ox, ndcY + oy, false);
          if (probe && probe.onCloth) { ch = { point: probe.point }; break outerProbe; }
        }
      }
    }
    const mh = !ch ? getMannequinHit() : null;
    if (ch || mh) {
      const startPt = ch ? ch.point : mh.point;
      controls.enabled = false;
      dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), startPt);
      const exactStart = getCutWorldPoint(ndcX, ndcY, true);
      activeCutStroke = {
        prevX: clientX, prevY: clientY,
        prevWorld: (exactStart ? exactStart.point : startPt).clone(),
        snapshotSaved: false,
        totalCuts: 0,
      };
      tooltip.classList.remove('show');
      handState.visible = false;
      scissorsState.visible = true;
      scissorsState.lastActiveTime = performance.now();
      scissorsState.targetPos.copy(activeCutStroke.prevWorld);
      scissorsState.snipPhase = 0.0;
      return true;
    }
    return false;
  }
  if (state.mode === 'drag') {
    const ch = getClothHit();
    if (ch) {
      controls.enabled = false; audio.playGrab();
      dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), ch.point);
      ch.piece.setGrabPatch(ch.idx, ch.point, 0.10);
      activeClothDrag = { piece: ch.piece };
      if (!isTouch) { handState.targetPos.copy(ch.point); handState.targetPinch = 1.0; }
      else handState.visible = false;
      renderer.domElement.style.cursor = 'grabbing';
      return true;
    }
  }
  return false;
}

function handleUp(clientX = 0, clientY = 0, fromWebcam = false, isTouch = false) {
  if (activeRingDrag) {
    const { rv, pulledDist } = activeRingDrag;
    const movedPx = Math.hypot(clientX - pointerDownPos.x, clientY - pointerDownPos.y);
    activeRingDrag = null; controls.enabled = true; rv.grabbed = false;
    if (rv.ribbon) rv.ribbon.pinnedTipTarget = null;
    renderer.domElement.style.cursor = 'default';
    const tapThreshold = isTouch ? 24 : 14;
    if ((!fromWebcam && movedPx < tapThreshold) || pulledDist > 0.036 || fromWebcam) untieRingById(rv.id);
    else { for (const { f } of rv.entries) f.pullVec.set(0, 0, 0); }
    handState.targetPinch = 0.0; handState.lastActiveTime = performance.now() - 1200;
  }
  if (activeClothDrag) {
    activeClothDrag.piece.clearGrabPatch(); activeClothDrag = null;
    controls.enabled = true; renderer.domElement.style.cursor = 'default'; handState.targetPinch = 0.0;
  }
  if (activeSquishDrag) {
    const { slot } = activeSquishDrag;
    const feel = SQUISH_FEEL_PRESETS[state.squishFeel] || SQUISH_FEEL_PRESETS.natural;
    const amp = Math.max(0.22, state.jiggle) * slot.softness;
    const dispLen = slot.disp.length();
    activeSquishDrag = null;
    controls.enabled = true;
    renderer.domElement.style.cursor = state.mode === 'squish' ? 'grab' : 'default';
    slot.held = false;
    slot.vel.addScaledVector(slot.disp, -5.6 * feel.bounce);
    slot.vel.addScaledVector(slot.normal, 0.25 * amp * feel.bounce);
    slot.pinchVel -= slot.pinch * 8.2 * feel.bounce;
    // Launch a damped outward-traveling surface ripple wave proportional to compression & softness
    slot.waveAmp = Math.min(0.011, (0.0028 + dispLen * 0.22) * Math.min(1.4, amp) * feel.wave);
    slot.wavePhase = 0.0;
    slot.targetDisp.set(0, 0, 0);
    slot.targetPinch = 0;
    squishHaloTargetOp = 0.35;
    squishHaloPress = 0.0;
    handState.targetPinch = 0.0;
    handState.lastActiveTime = performance.now() - 1200;
    audio.playSquishRelease(Math.min(1.0, (0.55 + dispLen * 18.0) * Math.min(1.3, state.jiggle) * 0.78), slot.softness, feel.bounce);
  }
  if (activeCutStroke) {
    // Discard empty snapshot if stroke didn't sever any triangles
    if (activeCutStroke.snapshotSaved && activeCutStroke.totalCuts === 0) {
      for (const p of getAllClothPieces()) p.cutUndoStack.pop();
    }
    activeCutStroke = null;
    controls.enabled = true;
  }
}

// Multi-touch pointer guard: 2+ fingers immediately cancel single-finger interactions so pinch-zoom/orbit never glitches
const activeTouchPointers = new Set();
function cancelSingleFingerDragsForMultiTouch() {
  if (activeRingDrag) {
    const { rv } = activeRingDrag;
    activeRingDrag = null; rv.grabbed = false;
    if (rv.ribbon) rv.ribbon.pinnedTipTarget = null;
    for (const { f } of rv.entries) f.pullVec.set(0, 0, 0);
  }
  if (activeClothDrag) { activeClothDrag.piece.clearGrabPatch(); activeClothDrag = null; }
  if (activeSquishDrag) {
    const { slot } = activeSquishDrag;
    activeSquishDrag = null;
    slot.held = false; slot.targetDisp.set(0, 0, 0); slot.targetPinch = 0;
  }
  if (activeCutStroke) {
    if (activeCutStroke.snapshotSaved && activeCutStroke.totalCuts === 0) {
      for (const p of getAllClothPieces()) p.cutUndoStack.pop();
    }
    activeCutStroke = null;
  }
  controls.enabled = true;
  tooltip.classList.remove('show');
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (state.webcamActive) return;
  if (e.pointerType === 'touch' && activeTouchPointers.size >= 2) return;
  const r = renderer.domElement.getBoundingClientRect();
  const isTouch = e.pointerType === 'touch';
  const passX = (isTouch && !activeCutStroke) ? null : e.clientX;
  const passY = (isTouch && !activeCutStroke) ? null : e.clientY;
  handleMoveNDC(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, passX, passY, false);
  if (isTouch) handState.visible = false;
});
// Capture-phase pointerdown strictly runs BEFORE OrbitControls so touching a ring/squish/cut never jerks the camera!
window.addEventListener('pointerdown', (e) => {
  if (e.target !== renderer.domElement) return;
  const isTouch = e.pointerType === 'touch';
  if (isTouch) {
    activeTouchPointers.add(e.pointerId);
    if (activeTouchPointers.size >= 2) {
      cancelSingleFingerDragsForMultiTouch();
      return;
    }
    tooltip.classList.remove('show');
    if (isMobileViewport() && !panel.classList.contains('collapsed')) {
      panel.classList.add('collapsed');
      panelToggle.textContent = t('panelOpen');
    }
  }
  if (e.button === 2) {
    const r = renderer.domElement.getBoundingClientRect();
    pointerNDC.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const hit = getActiveRingHit(true, false); if (hit) removeRingById(hit.id); return;
  }
  if (!isTouch && e.button !== 0) return;
  const r = renderer.domElement.getBoundingClientRect();
  const consumed = handleDownNDC(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, e.clientX, e.clientY, isTouch);
  if (consumed) {
    e.stopImmediatePropagation();
  }
}, { capture: true });
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') activeTouchPointers.delete(e.pointerId);
  handleUp(e.clientX, e.clientY, false, e.pointerType === 'touch');
});
window.addEventListener('pointercancel', (e) => {
  if (e.pointerType === 'touch') activeTouchPointers.delete(e.pointerId);
  cancelSingleFingerDragsForMultiTouch();
});
renderer.domElement.addEventListener('pointerleave', () => { if (!state.webcamActive) handState.visible = false; scissorsState.visible = false; tooltip.classList.remove('show'); });

const dropOverlay = document.getElementById('dropOverlay');
window.addEventListener('dragover', (e) => { e.preventDefault(); dropOverlay.classList.add('show'); });
window.addEventListener('dragleave', (e) => { if (e.relatedTarget === null) dropOverlay.classList.remove('show'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('show');
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  applyCustomImportFile(f, true);
});

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && state.mode === 'cut') {
    e.preventDefault();
    undoLastCutStroke();
    return;
  }
  if (e.code === 'Space' && (e.target === document.body || e.target === canvas)) {
    e.preventDefault();
    toggleSlowMo();
    return;
  }
  if (e.key === 'r' || e.key === 'R') resetAll();
  if (e.key === '1') goToCamera('full');
  if (e.key === '2') goToCamera('upper');
  if (e.key === '3') goToCamera('waist');
  if (e.key === '4') goToCamera('back');
  if (e.key === '5') goToCamera('side');
  if (e.key === '6') goToCamera('top');
});

const camPip = document.getElementById('camPip');
const btnWebcam = document.getElementById('btnWebcam');
const tracker = new WebcamHandTracker({
  videoEl: document.getElementById('camVideo'),
  canvasEl: document.getElementById('camCanvas'),
  statusEl: document.getElementById('camStatus'),
  onUpdate: ({ active, ndcX, ndcY, pinching, justPinched, justReleased }) => {
    if (!active) { if (justReleased) handleUp(0, 0, true); handState.visible = false; return; }
    handleMoveNDC(ndcX, ndcY, null, null, true);
    handState.targetPinch = pinching ? 1.0 : 0.08;
    if (justPinched) handleDownNDC(ndcX, ndcY, 0, 0);
    if (justReleased) handleUp(0, 0, true);
  },
});
let webcamStarting = false;
async function toggleWebcam() {
  if (state.webcamActive) {
    tracker.stop(); state.webcamActive = false; camPip.classList.add('hidden');
    btnWebcam.textContent = t('webcamStart'); btnWebcam.classList.remove('recording'); return;
  }
  camPip.classList.remove('hidden'); webcamStarting = true; btnWebcam.textContent = t('webcamStarting');
  try {
    await tracker.start(); state.webcamActive = true; webcamStarting = false;
    btnWebcam.textContent = t('webcamStop'); btnWebcam.classList.add('recording');
    showToast(t('toastWebcamOn'));
  } catch (err) {
    webcamStarting = false;
    camPip.classList.add('hidden'); btnWebcam.textContent = t('webcamStart');
    showToast(t('toastWebcamFail', { msg: err.message }), 4200);
  }
}
btnWebcam.addEventListener('click', toggleWebcam);
document.getElementById('camClose').addEventListener('click', () => { if (state.webcamActive) toggleWebcam(); else camPip.classList.add('hidden'); });

const FABRIC_PEARL_STYLES = {
  black_lace:      'radial-gradient(circle at 32% 30%, #464c58 0%, #1a1d24 58%, #0a0c10 100%)',
  crimson_lace:    'radial-gradient(circle at 32% 30%, #ff5a72 0%, #b81932 54%, #520815 100%)',
  rose_lace:       'radial-gradient(circle at 32% 28%, #ffe1ea 0%, #f092ad 56%, #b54d6b 100%)',
  sheer_mesh:      'repeating-linear-gradient(45deg, rgba(220,230,242,0.22) 0 2px, rgba(20,24,32,0.85) 2px 5px)',
  obsidian_satin:  'radial-gradient(circle at 28% 24%, #8294b4 0%, #242a38 38%, #080a0f 100%)',
  ivory_satin:     'radial-gradient(circle at 32% 28%, #ffffff 0%, #f4ede0 56%, #cfc4b0 100%)',
  champagne_silk:  'radial-gradient(circle at 32% 28%, #fff6e5 0%, #e5c69d 56%, #a8835a 100%)',
  burgundy_velvet: 'radial-gradient(circle at 32% 30%, #b53a54 0%, #6d152a 58%, #320612 100%)',
  mist_organza:    'radial-gradient(circle at 32% 28%, #f2f7fc 0%, #c0cddb 58%, #798796 100%)',
  indigo_denim:    'repeating-linear-gradient(-45deg, #4b6e9e 0 2px, #2b4368 2px 4px)',
};

function selectFabricById(id) {
  const spec = fabricLib[id];
  if (!spec) return;
  audio.unlock();
  state.fabricId = id;
  if (activeGarment) {
    for (const p of activeGarment.pieces) {
      p.material = spec.makeMaterial();
      p.material.wireframe = state.wireframe;
      applyWetStateToMaterial(p.material, state.wetCloth);
      p.mesh.material = p.material;
    }
  }
  audio.playSwitchFabric(id);
  syncUIButtons();
}

const garmentButtonsEl = document.getElementById('garmentButtons');
const railGarmentsEl = document.getElementById('railGarments');
const valRailGarmentEl = document.getElementById('valRailGarment');
const valRailFabricEl = document.getElementById('valRailFabric');
const valRailLightEl = document.getElementById('valRailLight');
const valRailSkinEl = document.getElementById('valRailSkin');
const valRailHosieryEl = document.getElementById('valRailHosiery');
const valRailPoseEl = document.getElementById('valRailPose');

function formatHosieryBadge() {
  if (state.hosieryStyle === 'none') return t('hosNone');
  const { style, color, finish } = getHosierySpec({
    style: state.hosieryStyle,
    color: state.hosieryColor,
    finish: state.hosieryFinish,
  });
  return `${t(finish.labelKey)} ${t(color.labelKey)}`;
}

function syncRailBadges() {
  if (valRailGarmentEl) {
    valRailGarmentEl.textContent = state.garmentId === 'custom_imported'
      ? (lastCustomFile?.name || t('secImportOnly'))
      : tGarment(state.garmentId);
  }
  if (valRailFabricEl) valRailFabricEl.textContent = tFabric(state.fabricId);
  if (valRailLightEl) {
    const lSpec = STUDIO_LIGHT_PRESETS[state.lightPreset];
    if (lSpec) valRailLightEl.textContent = t(lSpec.labelKey);
  }
  if (valRailSkinEl) {
    const sSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
    valRailSkinEl.textContent = t(sSpec.labelKey);
  }
  if (valRailHosieryEl) {
    valRailHosieryEl.textContent = formatHosieryBadge();
  }
  if (valRailPoseEl) {
    const pSpec = POSE_PRESETS.find((p) => p.id === state.poseId) || POSE_PRESETS[0];
    valRailPoseEl.textContent = t(pSpec.labelKey);
  }
}

for (const g of GARMENT_PRESETS) {
  if (garmentButtonsEl) {
    const b = document.createElement('button'); b.className = 'btn'; b.dataset.garment = g.id; b.textContent = tGarment(g.id);
    b.addEventListener('click', () => { audio.unlock(); loadGarment(g.id, state.fabricId, true); });
    garmentButtonsEl.appendChild(b);
  }

  const rb = document.createElement('button');
  rb.className = 'rail-garment-card';
  rb.dataset.garment = g.id;
  rb.dataset.category = g.category || 'dresses';
  rb.title = tGarment(g.id);
  rb.setAttribute('aria-label', tGarment(g.id));
  const img = document.createElement('img');
  img.src = `./assets/thumbs/${g.id}.jpg?v=52`;
  img.alt = tGarment(g.id);
  img.loading = 'eager';
  img.decoding = 'async';
  rb.appendChild(img);
  rb.addEventListener('mouseenter', () => { if (valRailGarmentEl) valRailGarmentEl.textContent = tGarment(g.id); });
  rb.addEventListener('mouseleave', syncRailBadges);
  rb.addEventListener('click', () => {
    audio.unlock();
    try { localStorage.setItem(LAST_RANDOM_GARMENT_KEY, g.id); } catch {}
    loadGarment(g.id, state.fabricId, true);
  });
  railGarmentsEl.appendChild(rb);
}

function applyGarmentCategoryFilter(cat) {
  state.garmentCategory = cat || 'all';
  document.querySelectorAll('#railCatTabs .rail-cat-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === state.garmentCategory));
  document.querySelectorAll('#railGarments .rail-garment-card').forEach((card) => {
    const match = state.garmentCategory === 'all' || card.dataset.category === state.garmentCategory;
    card.classList.toggle('hidden', !match);
  });
}

document.querySelectorAll('#railCatTabs .rail-cat-btn').forEach((b) => {
  b.addEventListener('click', () => {
    audio.unlock();
    audio.playClick(1.06);
    applyGarmentCategoryFilter(b.dataset.cat);
  });
});

function triggerRandomOutfit() {
  audio.unlock();
  const look = pickRandomLook(state.garmentId, isMobileViewport() ? 'all' : state.garmentCategory);
  try { localStorage.setItem(LAST_RANDOM_GARMENT_KEY, look.garmentId); } catch {}
  loadGarment(look.garmentId, look.fabricId, true);
  const activeCard = railGarmentsEl.querySelector(`.rail-garment-card[data-garment="${look.garmentId}"]`);
  if (activeCard && !activeCard.classList.contains('hidden')) {
    activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
  showToast(t('toastRandomLook', { garment: tGarment(look.garmentId), fabric: tFabric(look.fabricId) }), 1900);
}
document.getElementById('btnRandomLook')?.addEventListener('click', triggerRandomOutfit);
document.getElementById('btnMobileRandomLook')?.addEventListener('click', triggerRandomOutfit);
const fabricButtonsEl = document.getElementById('fabricButtons');
const railFabricsEl = document.getElementById('railFabrics');
for (const [id, spec] of Object.entries(fabricLib)) {
  if (fabricButtonsEl) {
    const c = document.createElement('button'); c.className = 'chip'; c.dataset.fabric = id; c.textContent = tFabric(id, spec.label);
    c.addEventListener('click', () => selectFabricById(id));
    fabricButtonsEl.appendChild(c);
  }

  const pearl = document.createElement('button');
  pearl.className = 'fabric-pearl';
  pearl.dataset.fabric = id;
  pearl.style.background = FABRIC_PEARL_STYLES[id] || '#8894a0';
  pearl.title = tFabric(id, spec.label);
  pearl.setAttribute('aria-label', tFabric(id, spec.label));
  pearl.addEventListener('mouseenter', () => { if (valRailFabricEl) valRailFabricEl.textContent = tFabric(id, spec.label); });
  pearl.addEventListener('mouseleave', syncRailBadges);
  pearl.addEventListener('click', () => selectFabricById(id));
  railFabricsEl.appendChild(pearl);
}

// ---- Left Rail Hosiery Layer Controls (Style / Color / Denier & Finish) ----
const railHosieryColorsEl = document.getElementById('railHosieryColors');
const railHosieryFinishesEl = document.getElementById('railHosieryFinishes');
const railHosieryOptsEl = document.getElementById('railHosieryOpts');

document.querySelectorAll('#railHosieryStyles .hos-style-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const st = btn.dataset.hstyle || 'none';
    loadHosiery(st, state.hosieryColor, state.hosieryFinish, true);
    if (st === 'none') {
      showToast(t('toastHosieryOff'), 1500);
    } else {
      const spec = getHosierySpec({ style: st, color: state.hosieryColor, finish: state.hosieryFinish });
      showToast(t('toastHosieryOn', {
        style: t(spec.style.labelKey),
        finish: t(spec.finish.labelKey),
        color: t(spec.color.labelKey),
      }), 2200);
    }
  });
});

if (railHosieryColorsEl) {
  for (const col of HOSIERY_COLORS) {
    const d = document.createElement('button');
    d.className = 'hos-color-dot';
    d.dataset.hcolor = col.id;
    d.style.background = col.swatch;
    d.title = t(col.labelKey);
    d.setAttribute('aria-label', t(col.labelKey));
    d.addEventListener('mouseenter', () => { if (valRailHosieryEl) valRailHosieryEl.textContent = t(col.labelKey); });
    d.addEventListener('mouseleave', syncRailBadges);
    d.addEventListener('click', () => { audio.unlock(); updateHosieryAppearance(col.id, state.hosieryFinish, true); });
    railHosieryColorsEl.appendChild(d);
  }
}

if (railHosieryFinishesEl) {
  for (const fin of HOSIERY_FINISHES) {
    const b = document.createElement('button');
    b.className = 'hos-fin-btn';
    b.dataset.hfinish = fin.id;
    b.dataset.i18n = fin.labelKey;
    b.textContent = t(fin.labelKey);
    b.title = t(fin.labelKey);
    b.addEventListener('click', () => { audio.unlock(); updateHosieryAppearance(state.hosieryColor, fin.id, true); });
    railHosieryFinishesEl.appendChild(b);
  }
}

function syncPoseUI() {
  document.querySelectorAll('#railPoses .pose-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.pose === state.poseId);
  });
}

document.querySelectorAll('#railPoses .pose-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    selectPoseById(btn.dataset.pose || 'stand', false, true, true);
  });
});

function syncHosieryUI() {
  document.querySelectorAll('#railHosieryStyles .hos-style-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.hstyle === state.hosieryStyle);
  });
  if (railHosieryOptsEl) {
    railHosieryOptsEl.classList.toggle('hidden', state.hosieryStyle === 'none');
  }
  document.querySelectorAll('#railHosieryColors .hos-color-dot').forEach((d) => {
    const col = HOSIERY_COLORS.find((c) => c.id === d.dataset.hcolor);
    if (col) { d.title = t(col.labelKey); d.setAttribute('aria-label', t(col.labelKey)); }
    d.classList.toggle('active', d.dataset.hcolor === state.hosieryColor);
  });
  document.querySelectorAll('#railHosieryFinishes .hos-fin-btn').forEach((b) => {
    const fin = HOSIERY_FINISHES.find((f) => f.id === b.dataset.hfinish);
    if (fin) { b.textContent = t(fin.labelKey); b.title = t(fin.labelKey); }
    b.classList.toggle('active', b.dataset.hfinish === state.hosieryFinish);
  });
}

function refreshGarmentButtonLabels() {
  document.querySelectorAll('#garmentButtons .btn').forEach((b) => {
    b.textContent = tGarment(b.dataset.garment);
  });
  document.querySelectorAll('#railGarments .rail-garment-card').forEach((card) => {
    const label = tGarment(card.dataset.garment);
    card.title = label;
    card.setAttribute('aria-label', label);
    const img = card.querySelector('img');
    if (img) img.alt = label;
  });
}

function syncQuickFxUI() {
  const windBtn = document.getElementById('btnFxWind');
  const windLbl = document.getElementById('lblFxWind');
  if (windBtn && windLbl) {
    windBtn.classList.toggle('active', state.windMode === 'breeze');
    windBtn.classList.toggle('hot', state.windMode === 'vortex');
    windLbl.textContent = state.windMode === 'vortex' ? t('fxWindVortex') : (state.windMode === 'breeze' ? t('fxWindBreeze') : t('fxWindOff'));
  }
  document.getElementById('btnFxTurntable')?.classList.toggle('active', state.turntable);
  document.getElementById('btnFxSlowMo')?.classList.toggle('hot', state.slowMo);
  document.getElementById('btnFxWet')?.classList.toggle('active', state.wetCloth);
  document.querySelectorAll('#railLights .light-dot').forEach((d) => {
    const spec = STUDIO_LIGHT_PRESETS[d.dataset.light];
    if (spec) d.title = t(spec.labelKey);
    d.classList.toggle('active', d.dataset.light === state.lightPreset);
  });
  syncRailBadges();
}

function applyLanguage(code, persist = false) {
  const lang = setLang(code, persist);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  document.title = t('pageTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('#langButtons .lang-btn').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
  refreshGarmentButtonLabels();
  document.querySelectorAll('#fabricButtons .chip').forEach((c) => { c.textContent = tFabric(c.dataset.fabric); });
  document.querySelectorAll('#railFabrics .fabric-pearl').forEach((p) => {
    const lbl = tFabric(p.dataset.fabric);
    p.title = lbl;
    p.setAttribute('aria-label', lbl);
  });
  const collapsed = panel.classList.contains('collapsed');
  panelToggle.textContent = collapsed ? t('panelOpen') : t('panelClose');
  document.getElementById('dockHand').title = t('modeUntie');
  document.getElementById('dockDrag').title = t('modeDrag');
  document.getElementById('dockCut').title = t('modeCut');
  document.getElementById('dockUndoCut').title = t('btnUndoCut');
  document.getElementById('dockHealCuts').title = t('btnHealCuts');
  const rlBtn = document.getElementById('btnRandomLook');
  const mrlBtn = document.getElementById('btnMobileRandomLook');
  if (rlBtn) { rlBtn.title = t('btnRandomLook'); rlBtn.setAttribute('aria-label', t('btnRandomLook')); }
  if (mrlBtn) { mrlBtn.title = t('btnRandomLook'); mrlBtn.setAttribute('aria-label', t('btnRandomLook')); }
  const coffeeBtn = document.getElementById('btnBuyCoffee');
  if (coffeeBtn) {
    const cTitle = t('btnCoffeeTitle');
    coffeeBtn.title = cTitle;
    coffeeBtn.setAttribute('aria-label', cTitle);
  }
  syncQuickFxUI();
  syncAudioUI();
  syncVideoRecUI();
  syncAvatarUI();
  syncHosieryUI();
  syncPoseUI();
  syncRailBadges();
  btnWebcam.textContent = state.webcamActive ? t('webcamStop') : (webcamStarting ? t('webcamStarting') : t('webcamStart'));
  if (hoveredRing && tooltip.classList.contains('show')) {
    const fLabel = tFastener(hoveredRing.id, hoveredRing.label);
    tooltip.textContent = state.mode === 'pin' ? t('tipDelete', { label: fLabel }) : t('tipUntie', { label: fLabel });
  }
}

document.querySelectorAll('#langButtons .lang-btn').forEach((b) => b.addEventListener('click', () => {
  audio.unlock();
  audio.playClick(1.04);
  applyLanguage(b.dataset.lang, true);
}));
window.addEventListener('languagechange', () => {
  if (!hasSavedLangPreference()) applyLanguage(detectBrowserLang(), false);
});

function syncMobileContextualDock() {
  const isCut = state.mode === 'cut';
  const hasUntied = ringVisuals.some((r) => !r.active);
  const hasCuts = getAllClothPieces().some((p) => p.cutCount > 0);
  document.getElementById('dockCutActions').classList.toggle('hidden', !isCut);
  document.getElementById('dockQuickReset')?.classList.toggle('hidden', isCut || (!hasUntied && !hasCuts));
}

function syncUIButtons() {
  document.querySelectorAll('#garmentButtons .btn, #railGarments .rail-garment-card').forEach((b) => b.classList.toggle('active', b.dataset.garment === state.garmentId));
  document.querySelectorAll('#fabricButtons .chip, #railFabrics .fabric-pearl').forEach((c) => c.classList.toggle('active', c.dataset.fabric === state.fabricId));
  document.querySelectorAll('#modeButtons .btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.querySelectorAll('#toolDock .dock-btn').forEach((b) => {
    const dm = b.dataset.dockMode;
    const isAct = dm === state.mode || (dm === 'untie' && (state.mode === 'pin' || state.mode === 'wind'));
    b.classList.toggle('active', isAct);
  });
  syncMobileContextualDock();
  syncHosieryUI();
  syncPoseUI();
  syncRailBadges();
  document.getElementById('pinTools').classList.toggle('hidden', state.mode !== 'pin');
  document.getElementById('cutTools').classList.toggle('hidden', state.mode !== 'cut');
  renderer.domElement.classList.toggle('cursor-scissors', state.mode === 'cut');
  if (state.mode !== 'cut') scissorsState.visible = false;
  if (state.mode === 'cut') {
    renderer.domElement.style.cursor = '';
    scissorsState.visible = true;
    scissorsState.lastActiveTime = performance.now();
  }
}

document.querySelectorAll('#modeButtons .btn').forEach((b) => b.addEventListener('click', () => { audio.unlock(); state.mode = b.dataset.mode; audio.playClick(1.06); syncUIButtons(); }));
document.querySelectorAll('#toolDock .dock-btn').forEach((b) => {
  b.addEventListener('click', () => {
    audio.unlock();
    state.mode = b.dataset.dockMode;
    audio.playClick(state.mode === 'cut' ? 1.18 : 1.05);
    syncUIButtons();
  });
});
document.getElementById('dockUndoCut').addEventListener('click', () => undoLastCutStroke());
document.getElementById('dockHealCuts').addEventListener('click', () => { audio.unlock(); resetAll(); showToast(t('toastCutHealed'), 1800); });
document.querySelectorAll('#cameraButtons .btn, #railCamButtons .rail-cam-btn').forEach((b) => b.addEventListener('click', () => { audio.unlock(); audio.playCamera(); goToCamera(b.dataset.cam); }));

// ---------- Left Studio Quick Rail Actions (+ Mobile Bottom Dock Tabs) ----------
const studioRailEl = document.getElementById('studioRail');
const railReopenBtn = document.getElementById('railReopen');
function collapseStudioRail() {
  audio.unlock();
  studioRailEl.classList.add('collapsed');
  railReopenBtn.classList.remove('hidden');
  audio.playClick(0.92);
}
document.getElementById('railCollapse').addEventListener('click', collapseStudioRail);
document.getElementById('mobileRailCollapse').addEventListener('click', collapseStudioRail);
railReopenBtn.addEventListener('click', () => {
  audio.unlock();
  studioRailEl.classList.remove('collapsed');
  railReopenBtn.classList.add('hidden');
  audio.playClick(1.08);
});
document.querySelectorAll('#mobileRailTabs .m-rail-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    audio.unlock();
    const target = tab.dataset.mtab || 'garments';
    studioRailEl.dataset.mobileTab = target;
    document.querySelectorAll('#mobileRailTabs .m-rail-tab').forEach((x) => x.classList.toggle('active', x === tab));
    audio.playClick(1.05);
  });
});

document.getElementById('btnFxWind').addEventListener('click', () => {
  audio.unlock();
  const order = ['off', 'breeze', 'vortex'];
  state.windMode = order[(order.indexOf(state.windMode) + 1) % order.length];
  const sldWind = document.getElementById('sldWind');
  const valWind = document.getElementById('valWind');
  if (state.windMode === 'breeze') {
    state.wind = 2.4; sldWind.value = '2.4'; valWind.textContent = '2.4';
    showToast(t('toastWindBreeze'), 1700);
  } else if (state.windMode === 'vortex') {
    state.wind = 3.8; sldWind.value = '3.8'; valWind.textContent = '3.8';
    showToast(t('toastWindVortex'), 1900);
  } else {
    state.wind = 0.0; sldWind.value = '0'; valWind.textContent = '0.0';
    showToast(t('toastWindOff'), 1400);
  }
  audio.playClick(state.windMode === 'vortex' ? 1.22 : (state.windMode === 'breeze' ? 1.06 : 0.90));
  syncQuickFxUI();
});

document.getElementById('btnFxTurntable').addEventListener('click', () => {
  audio.unlock();
  state.turntable = !state.turntable;
  controls.autoRotate = state.turntable;
  controls.autoRotateSpeed = 2.6;
  audio.playClick(state.turntable ? 1.12 : 0.92);
  syncQuickFxUI();
  showToast(state.turntable ? t('toastTurntableOn') : t('toastTurntableOff'), 1600);
});

function toggleSlowMo() {
  audio.unlock();
  state.slowMo = !state.slowMo;
  const sldSpeed = document.getElementById('sldSpeed');
  const valSpeed = document.getElementById('valSpeed');
  if (state.slowMo) {
    state.savedSpeed = Math.max(0.5, state.speed);
    state.speed = 0.22;
    sldSpeed.value = '0.2';
    valSpeed.textContent = '0.2x';
    showToast(t('toastSlowMoOn'), 1700);
  } else {
    state.speed = state.savedSpeed || 1.0;
    sldSpeed.value = String(state.speed.toFixed(1));
    valSpeed.textContent = `${state.speed.toFixed(1)}x`;
    showToast(t('toastSlowMoOff'), 1500);
  }
  audio.playClick(state.slowMo ? 0.82 : 1.15);
  syncQuickFxUI();
}
document.getElementById('btnFxSlowMo').addEventListener('click', toggleSlowMo);

document.getElementById('btnFxWet').addEventListener('click', () => {
  audio.unlock();
  state.wetCloth = !state.wetCloth;
  applyWetClothToGarment();
  if (state.wetCloth) {
    audio.playMistSpray();
    spawnMistBurst();
    showToast(t('toastWetOn'), 2100);
  } else {
    audio.playClick(0.95);
    showToast(t('toastWetOff'), 1500);
  }
  syncQuickFxUI();
});

document.querySelectorAll('#railLights .light-dot').forEach((d) => {
  d.addEventListener('mouseenter', () => {
    const spec = STUDIO_LIGHT_PRESETS[d.dataset.light];
    if (spec && valRailLightEl) valRailLightEl.textContent = t(spec.labelKey);
  });
  d.addEventListener('mouseleave', syncRailBadges);
  d.addEventListener('click', () => {
    audio.unlock();
    audio.playClick(1.1);
    applyStudioLightPreset(d.dataset.light, true);
    syncRailBadges();
  });
});

document.getElementById('btnCleanSnap').addEventListener('click', () => {
  audio.unlock();
  audio.playShutter();
  const flashEl = document.getElementById('shutterFlash');
  if (flashEl) {
    flashEl.classList.add('flash');
    requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('flash')));
  }
  // Temporarily hide all 3D interactive helpers so exported PNG is a pure gallery studio shot
  const prevRingVis = ringGroup.visible;
  const prevHandVis = handState.pivot.visible;
  const prevScissorVis = scissorsState.root.visible;
  const prevHaloVis = squishHaloGroup.visible;
  const prevDbgVis = colliderDebugGroup ? colliderDebugGroup.visible : false;
  ringGroup.visible = false;
  handState.pivot.visible = false;
  scissorsState.root.visible = false;
  squishHaloGroup.visible = false;
  if (colliderDebugGroup) colliderDebugGroup.visible = false;

  renderer.render(scene, camera);
  let dataUrl = null;
  try { dataUrl = renderer.domElement.toDataURL('image/png'); } catch {}

  ringGroup.visible = prevRingVis;
  handState.pivot.visible = prevHandVis;
  scissorsState.root.visible = prevScissorVis;
  squishHaloGroup.visible = prevHaloVis;
  if (colliderDebugGroup) colliderDebugGroup.visible = prevDbgVis;
  renderer.render(scene, camera);

  if (dataUrl) {
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.download = `ClothLab3D_${state.garmentId}_${stamp}.png`;
    a.href = dataUrl;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(t('toastSnapSaved'), 2100);
  }
});

// ---- 6-second Clean Studio Video Recorder (with subtle domain watermark for free sharing) ----
const VIDEO_CLIP_DURATION_MS = 6000;
const WATERMARK_BRAND = 'ClothLab 3D';
const WATERMARK_URL = 'aronhy.github.io/clothlab-3d';
const clipRec = {
  active: false,
  recorder: null,
  chunks: [],
  canvas: null,
  ctx: null,
  stream: null,
  mimeType: '',
  ext: 'webm',
  startTime: 0,
  elapsedSec: 0,
  lastUiUpdate: 0,
  proWatermarkFree: false,
};

const btnRecordClip = document.getElementById('btnRecordClip');
const lblRecordClip = document.getElementById('lblRecordClip');
const recLivePill = document.getElementById('recLivePill');
const recLiveLabel = document.getElementById('recLiveLabel');

function pickSupportedVideoMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4;codecs=h264', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch {}
  }
  return { mime: '', ext: 'webm' };
}

function syncVideoRecUI() {
  if (!btnRecordClip || !lblRecordClip) return;
  btnRecordClip.classList.toggle('recording', clipRec.active);
  if (recLivePill) recLivePill.classList.toggle('hidden', !clipRec.active);
  if (clipRec.active) {
    const rem = Math.max(0, (VIDEO_CLIP_DURATION_MS / 1000) - clipRec.elapsedSec);
    const secStr = rem.toFixed(1);
    lblRecordClip.textContent = t('btnRecordStop', { sec: secStr });
    if (recLiveLabel) recLiveLabel.textContent = t('recBadgeLabel', { sec: secStr });
  } else {
    lblRecordClip.textContent = t('btnRecordClipShort');
  }
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStudioWatermark(ctx, w, h) {
  if (clipRec.proWatermarkFree) return;
  const minDim = Math.min(w, h);
  const scale = Math.max(0.72, Math.min(1.22, minDim / 720));
  const brandSize = Math.round(15 * scale);
  const urlSize = Math.round(11 * scale);
  const padX = Math.round(12 * scale);
  const padY = Math.round(8 * scale);
  const gap = Math.round(3 * scale);
  const margin = Math.round(16 * scale);

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.font = `700 ${brandSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const brandW = ctx.measureText(WATERMARK_BRAND).width;
  ctx.font = `500 ${urlSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const urlW = ctx.measureText(WATERMARK_URL).width;

  const dotSpace = Math.round(13 * scale);
  const boxW = Math.ceil(Math.max(brandW + dotSpace, urlW) + padX * 2);
  const boxH = Math.ceil(brandSize + gap + urlSize + padY * 2);
  const bx = w - margin - boxW;
  const by = h - margin - boxH;

  drawRoundedRectPath(ctx, bx, by, boxW, boxH, Math.round(10 * scale));
  ctx.fillStyle = 'rgba(14, 18, 24, 0.48)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, scale);
  ctx.strokeStyle = 'rgba(248, 193, 70, 0.36)';
  ctx.stroke();

  // Warm gold accent dot
  const dotR = Math.max(2.6, 3.2 * scale);
  ctx.beginPath();
  ctx.arc(bx + padX + dotR, by + padY + brandSize * 0.52, dotR, 0, Math.PI * 2);
  ctx.fillStyle = '#f8c146';
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 246, 226, 0.94)';
  ctx.font = `700 ${brandSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(WATERMARK_BRAND, bx + padX + dotSpace, by + padY);

  ctx.fillStyle = 'rgba(218, 232, 244, 0.78)';
  ctx.font = `500 ${urlSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(WATERMARK_URL, bx + padX, by + padY + brandSize + gap);
  ctx.restore();
}

function captureVideoFrameIfRecording(now) {
  if (!clipRec.active || !clipRec.ctx || !clipRec.canvas) return;
  const w = clipRec.canvas.width;
  const h = clipRec.canvas.height;
  clipRec.ctx.drawImage(renderer.domElement, 0, 0, w, h);
  if (fxHasContent) {
    clipRec.ctx.drawImage(fxCanvas, 0, 0, w, h);
  }
  drawStudioWatermark(clipRec.ctx, w, h);

  const elapsedMs = now - clipRec.startTime;
  clipRec.elapsedSec = elapsedMs * 0.001;
  if (now - clipRec.lastUiUpdate >= 90) {
    clipRec.lastUiUpdate = now;
    syncVideoRecUI();
  }
  if (elapsedMs >= VIDEO_CLIP_DURATION_MS) {
    stopClipRecording();
  }
}

function startClipRecording() {
  if (clipRec.active) {
    stopClipRecording();
    return;
  }
  audio.unlock();
  const picked = pickSupportedVideoMime();
  if (!picked || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    showToast(t('toastRecUnsupported'), 3200);
    return;
  }

  const srcW = renderer.domElement.width || window.innerWidth;
  const srcH = renderer.domElement.height || window.innerHeight;
  const maxEdge = 1280;
  const ratio = Math.min(1, maxEdge / Math.max(srcW, srcH));
  // H.264 / VP9 encoders require even width and height
  const recW = Math.max(2, Math.floor((srcW * ratio) / 2) * 2);
  const recH = Math.max(2, Math.floor((srcH * ratio) / 2) * 2);

  if (!clipRec.canvas) {
    clipRec.canvas = document.createElement('canvas');
    clipRec.ctx = clipRec.canvas.getContext('2d', { alpha: false });
  }
  clipRec.canvas.width = recW;
  clipRec.canvas.height = recH;
  clipRec.chunks = [];
  clipRec.mimeType = picked.mime;
  clipRec.ext = picked.ext;

  // Render a fresh frame before creating recorder so the initial stream frame is never blank
  renderer.render(scene, camera);
  clipRec.ctx.drawImage(renderer.domElement, 0, 0, recW, recH);
  if (fxHasContent) clipRec.ctx.drawImage(fxCanvas, 0, 0, recW, recH);
  drawStudioWatermark(clipRec.ctx, recW, recH);

  try {
    clipRec.stream = clipRec.canvas.captureStream(30);
    const opts = { videoBitsPerSecond: 4_800_000 };
    if (picked.mime) opts.mimeType = picked.mime;
    clipRec.recorder = new MediaRecorder(clipRec.stream, opts);
  } catch (err) {
    try {
      clipRec.recorder = new MediaRecorder(clipRec.stream);
      clipRec.mimeType = clipRec.recorder.mimeType || '';
      clipRec.ext = clipRec.mimeType.includes('mp4') ? 'mp4' : 'webm';
    } catch (err2) {
      showToast(t('toastRecFail', { msg: err2.message || err.message }), 3200);
      return;
    }
  }

  clipRec.recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) clipRec.chunks.push(ev.data);
  };
  clipRec.recorder.onerror = (ev) => {
    clipRec.active = false;
    syncVideoRecUI();
    showToast(t('toastRecFail', { msg: ev?.error?.message || 'encoder error' }), 3200);
  };
  clipRec.recorder.onstop = () => {
    const finalSec = Math.max(0.5, clipRec.elapsedSec).toFixed(1);
    const mime = clipRec.mimeType || clipRec.recorder?.mimeType || 'video/webm';
    const ext = mime.includes('mp4') ? 'mp4' : clipRec.ext;
    const blob = new Blob(clipRec.chunks, { type: mime });
    clipRec.chunks = [];
    clipRec.stream?.getTracks?.().forEach((tr) => tr.stop());
    clipRec.stream = null;
    clipRec.recorder = null;
    if (blob.size > 0) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.download = `ClothLab3D_${state.garmentId}_${stamp}.${ext}`;
      a.href = url;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      audio.playShutter();
      showToast(t('toastRecSaved', { sec: finalSec }), 2800);
    }
  };

  clipRec.active = true;
  clipRec.startTime = performance.now();
  clipRec.elapsedSec = 0;
  clipRec.lastUiUpdate = 0;
  clipRec.recorder.start(200);
  audio.playClick(1.18);
  syncVideoRecUI();
  showToast(t('toastRecStart'), 2200);
}

function stopClipRecording() {
  if (!clipRec.active) return;
  clipRec.active = false;
  syncVideoRecUI();
  try {
    if (clipRec.recorder && clipRec.recorder.state !== 'inactive') {
      clipRec.recorder.stop();
    }
  } catch {}
}

btnRecordClip?.addEventListener('click', startClipRecording);
recLivePill?.addEventListener('click', stopClipRecording);

// ---- Creator & AI Multi-Pass Reference Exporter (Alpha / Depth / Normal / Wire / ZIP) ----
const creatorExporter = new CreatorPassExporter({
  renderer,
  scene,
  camera,
  bgMesh,
  floorMesh,
  stageDecorGroup,
  windStreamGroup,
  ringGroup,
  handPivot: handState.pivot,
  scissorsRoot: scissorsState.root,
  garmentGroup,
  hosieryGroup,
  poseEngine,
  bodyUniforms,
  avatar,
  getMannequinRoot: () => mannequinRoot,
  getActiveGarment: () => activeGarment,
  getActiveHosiery: () => activeHosiery,
  getCollider: () => collider,
  getColliderDebugGroup: () => colliderDebugGroup,
});

function triggerShutterFeedback() {
  audio.unlock();
  audio.playShutter();
  const flashEl = document.getElementById('shutterFlash');
  if (flashEl) {
    flashEl.classList.add('flash');
    requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('flash')));
  }
}

function runSingleCreatorPass(passType, toastKey) {
  triggerShutterFeedback();
  try {
    const fn = creatorExporter.exportSingle(passType, state.garmentId);
    if (fn) showToast(t(toastKey), 2400);
  } catch (err) {
    console.error('Creator export error:', err);
    showToast(err.message || 'Export failed', 2600);
  }
}

function runCreatorMultiPassZip() {
  triggerShutterFeedback();
  try {
    const m = computeBodyMetrics(avatar);
    const skinSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
    const lightSpec = STUDIO_LIGHT_PRESETS[state.lightPreset] || STUDIO_LIGHT_PRESETS.gallery;
    const res = creatorExporter.exportMultiPassZip({
      garmentId: state.garmentId,
      garmentLabel: tGarment(state.garmentId),
      fabricId: state.fabricId,
      fabricLabel: tFabric(state.fabricId),
      lightPreset: state.lightPreset,
      lightLabel: t(lightSpec.labelKey),
      skinLabel: t(skinSpec.labelKey),
      bodySummary: `${m.heightCm}cm / ${m.weightKg.toFixed(1)}kg / B${m.bustCm}-W${m.waistCm}-H${m.hipsCm} (${m.cup}, WHR ${m.whr})`,
    });
    if (res) showToast(t('toastExportPack'), 3000);
  } catch (err) {
    console.error('Creator ZIP export error:', err);
    showToast(err.message || 'ZIP export failed', 2600);
  }
}

document.getElementById('btnExportAlpha')?.addEventListener('click', () => runSingleCreatorPass('alpha', 'toastExportAlpha'));
document.getElementById('btnExportDepth')?.addEventListener('click', () => runSingleCreatorPass('depth', 'toastExportDepth'));
document.getElementById('btnExportNormal')?.addEventListener('click', () => runSingleCreatorPass('normal', 'toastExportNormal'));
document.getElementById('btnExportWire')?.addEventListener('click', () => runSingleCreatorPass('wire', 'toastExportWire'));
document.getElementById('btnExportAiPack')?.addEventListener('click', runCreatorMultiPassZip);
document.getElementById('btnQuickAiPack')?.addEventListener('click', runCreatorMultiPassZip);
function undoLastCutStroke() {
  const allPieces = getAllClothPieces();
  if (!allPieces.length) return;
  let restored = false;
  for (const p of allPieces) {
    if (p.popCutSnapshot()) restored = true;
  }
  if (restored) {
    audio.unlock();
    audio.playUndo();
    updateStats();
    showToast(t('toastCutUndone'), 1500);
  } else {
    showToast(t('toastNoCutUndo'), 1400);
  }
}

document.getElementById('btnDockQuickReset')?.addEventListener('click', () => { audio.unlock(); resetAll(); });

document.getElementById('btnReset').addEventListener('click', () => { audio.unlock(); resetAll(); });
document.getElementById('btnUndoCut').addEventListener('click', undoLastCutStroke);
document.getElementById('btnHealCuts').addEventListener('click', () => { audio.unlock(); resetAll(); showToast(t('toastCutHealed'), 1800); });
document.getElementById('btnUntieNext').addEventListener('click', () => { audio.unlock(); const n = ringVisuals.find((r) => r.active); if (n) untieRingById(n.id); });
document.getElementById('btnUntieLeft').addEventListener('click', () => { audio.unlock(); const r = ringVisuals.find((i) => i.active && i.side === 'right'); if (r) untieRingById(r.id); });
document.getElementById('btnUntieRight').addEventListener('click', () => { audio.unlock(); const r = ringVisuals.find((i) => i.active && i.side === 'left'); if (r) untieRingById(r.id); });
document.getElementById('btnClearPins').addEventListener('click', () => { if (!activeGarment) return; activeGarment.pieces.forEach((p) => p.clearAllFasteners()); rebuildRings(); showToast(t('toastPinsCleared')); });
document.getElementById('btnSavePins').addEventListener('click', () => {
  if (!activeGarment) return;
  const layout = ringVisuals.map((r) => ({ id: r.id, label: r.label, anchor: r.anchorBase.toArray() }));
  localStorage.setItem(`clothlab_pins_female_${state.garmentId}`, JSON.stringify(layout));
  showToast(t('toastPinsSaved', { count: layout.length }));
});

const importInput = document.getElementById('importFileInput');
document.getElementById('btnImportGarment').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) applyCustomImportFile(f, true); importInput.value = ''; });
document.getElementById('importFitMode').addEventListener('change', () => { if (lastCustomFile && state.garmentId === 'custom_imported') applyCustomImportFile(lastCustomFile, false); });

const bindSlider = (id, labelId, fmt, setter, onFire = null) => {
  const s = document.getElementById(id), l = document.getElementById(labelId);
  const apply = (fire) => { const v = parseFloat(s.value); l.textContent = fmt(v); setter(v); if (fire && onFire) onFire(v); };
  s.addEventListener('input', () => apply(true));
  apply(false);
};
bindSlider('sldGravity', 'valGravity', (v) => `${v.toFixed(1)} m/s²`, (v) => { state.gravity = v; });
bindSlider('sldStiffness', 'valStiffness', (v) => v.toFixed(2), (v) => { state.stiffness = v; });
bindSlider('sldWind', 'valWind', (v) => v.toFixed(1), (v) => { state.wind = v; }, (v) => {
  if (v <= 0.05) state.windMode = 'off';
  else if (state.windMode === 'off') state.windMode = 'breeze';
  syncQuickFxUI();
});
bindSlider('sldSpeed', 'valSpeed', (v) => `${v.toFixed(1)}x`, (v) => { state.speed = v; }, (v) => {
  state.slowMo = v <= 0.31;
  syncQuickFxUI();
});
bindSlider('sldImpScale', 'valImpScale', (v) => v.toFixed(2), () => {}, () => { if (lastCustomFile && state.garmentId === 'custom_imported') applyCustomImportFile(lastCustomFile, false); });
bindSlider('sldImpY', 'valImpY', (v) => `${v.toFixed(2)}m`, () => {}, () => { if (lastCustomFile && state.garmentId === 'custom_imported') applyCustomImportFile(lastCustomFile, false); });
bindSlider('sldImpZ', 'valImpZ', (v) => `${v.toFixed(2)}m`, () => {}, () => { if (lastCustomFile && state.garmentId === 'custom_imported') applyCustomImportFile(lastCustomFile, false); });

document.getElementById('btnColliders').addEventListener('click', (e) => { state.showColliders = !state.showColliders; if (colliderDebugGroup) colliderDebugGroup.visible = state.showColliders; e.currentTarget.classList.toggle('active', state.showColliders); });
document.getElementById('btnWire').addEventListener('click', (e) => {
  state.wireframe = !state.wireframe;
  for (const p of getAllClothPieces()) p.material.wireframe = state.wireframe;
  if (activeGarment) activeGarment.ribbons.forEach((r) => { r.material.wireframe = state.wireframe; });
  e.currentTarget.classList.toggle('active', state.wireframe);
});
const btnAudio = document.getElementById('btnAudio');
const quickAudioToggle = document.getElementById('quickAudioToggle');
const sldAudioVol = document.getElementById('sldAudioVol');
const valAudioVol = document.getElementById('valAudioVol');
sldAudioVol.value = String(Math.round(audio.volume * 100));

function syncAudioUI() {
  const on = state.audioEnabled && audio.volume > 0.001;
  const label = on ? t('audioOn') : t('audioOff');
  btnAudio.textContent = label;
  btnAudio.classList.toggle('active', on);
  quickAudioToggle.classList.toggle('active', on);
  quickAudioToggle.title = label;
  quickAudioToggle.setAttribute('aria-label', label);
  quickAudioToggle.querySelector('.icon-sound-on')?.classList.toggle('hidden', !on);
  quickAudioToggle.querySelector('.icon-sound-off')?.classList.toggle('hidden', on);
  valAudioVol.textContent = `${Math.round(audio.volume * 100)}%`;
}

function toggleAudioMute() {
  audio.unlock();
  state.audioEnabled = !state.audioEnabled;
  if (state.audioEnabled && audio.volume <= 0.01) {
    audio.setVolume(0.75);
    sldAudioVol.value = '75';
  }
  audio.setEnabled(state.audioEnabled);
  syncAudioUI();
  if (state.audioEnabled) audio.playClick(1.18);
}

btnAudio.addEventListener('click', toggleAudioMute);
quickAudioToggle.addEventListener('click', toggleAudioMute);
sldAudioVol.addEventListener('input', () => {
  audio.unlock();
  const pct = parseFloat(sldAudioVol.value) || 0;
  audio.setVolume(pct / 100);
  if (pct > 0 && !state.audioEnabled) {
    state.audioEnabled = true;
    audio.setEnabled(true);
  }
  syncAudioUI();
});
// ---------- Character Creator UI Wiring ----------
function selectSkinById(id, notify = true) {
  const spec = SKIN_FINISHES[id];
  if (!spec) return;
  audio.unlock();
  avatar.skin = id;
  applySkinAndFaceVisuals();
  syncAvatarUI();
  syncHosieryUI();
  syncPoseUI();
  syncRailBadges();
  saveAvatar(avatar);
  audio.playClick(1.06);
  if (notify) showToast(t('toastSkinChanged', { skin: t(spec.labelKey) }), 1500);
}

const skinSwatchesEl = document.getElementById('skinSwatches');
const railSkinsEl = document.getElementById('railSkins');
for (const [id, spec] of Object.entries(SKIN_FINISHES)) {
  const b = document.createElement('button');
  b.className = 'swatch'; b.dataset.skin = id; b.style.background = spec.swatch; b.title = t(spec.labelKey);
  b.setAttribute('aria-label', t(spec.labelKey));
  b.addEventListener('click', () => selectSkinById(id, true));
  skinSwatchesEl.appendChild(b);

  if (railSkinsEl) {
    const sp = document.createElement('button');
    sp.className = 'skin-pearl'; sp.dataset.skin = id; sp.style.background = spec.swatch; sp.title = t(spec.labelKey);
    sp.setAttribute('aria-label', t(spec.labelKey));
    sp.addEventListener('mouseenter', () => { if (valRailSkinEl) valRailSkinEl.textContent = t(spec.labelKey); });
    sp.addEventListener('mouseleave', syncRailBadges);
    sp.addEventListener('click', () => selectSkinById(id, true));
    railSkinsEl.appendChild(sp);
  }
}
const hairColorSwatchesEl = document.getElementById('hairColorSwatches');
for (const [id, spec] of Object.entries(HAIR_COLORS)) {
  const b = document.createElement('button');
  b.className = 'swatch'; b.dataset.hairColor = id; b.style.background = spec.swatch; b.title = id;
  b.addEventListener('click', () => { avatar.hairColor = id; applySkinAndFaceVisuals(); syncAvatarUI(); saveAvatar(avatar); });
  hairColorSwatchesEl.appendChild(b);
}
const irisSwatchesEl = document.getElementById('irisSwatches');
for (const [id, spec] of Object.entries(IRIS_COLORS)) {
  const b = document.createElement('button');
  b.className = 'swatch'; b.dataset.iris = id; b.style.background = spec.swatch; b.title = id;
  b.addEventListener('click', () => { avatar.iris = id; applySkinAndFaceVisuals(); syncAvatarUI(); saveAvatar(avatar); });
  irisSwatchesEl.appendChild(b);
}
const lipSwatchesEl = document.getElementById('lipSwatches');
for (const [id, spec] of Object.entries(LIP_COLORS)) {
  const b = document.createElement('button');
  b.className = 'swatch'; b.dataset.lip = id; b.style.background = spec.swatch; b.title = id;
  b.addEventListener('click', () => { avatar.lip = id; applySkinAndFaceVisuals(); syncAvatarUI(); saveAvatar(avatar); });
  lipSwatchesEl.appendChild(b);
}

const AVATAR_BODY_SLIDERS = [
  ['sldBodyHeight', 'valBodyHeight', 'height'],
  ['sldBodyWeight', 'valBodyWeight', 'weight'],
  ['sldBodyBust', 'valBodyBust', 'bust'],
  ['sldBodyWaist', 'valBodyWaist', 'waist'],
  ['sldBodyHips', 'valBodyHips', 'hips'],
  ['sldBodyShoulders', 'valBodyShoulders', 'shoulders'],
  ['sldBodyLegs', 'valBodyLegs', 'legs'],
];
const AVATAR_FACE_SLIDERS = [
  ['sldFaceSlim', 'valFaceSlim', 'slimFace'],
  ['sldFaceChin', 'valFaceChin', 'chinSharp'],
  ['sldFaceCheek', 'valFaceCheek', 'cheekFull'],
  ['sldFaceNose', 'valFaceNose', 'noseHeight'],
  ['sldFaceLip', 'valFaceLip', 'lipFull'],
  ['sldFaceBrow', 'valFaceBrow', 'browArch'],
  ['sldFaceEyeSize', 'valFaceEyeSize', 'eyeSize'],
  ['sldFaceEyeSpace', 'valFaceEyeSpace', 'eyeSpacing'],
  ['sldFaceEyeSlant', 'valFaceEyeSlant', 'eyeSlant'],
];

function updateBodyMetricsUI() {
  const m = computeBodyMetrics(avatar);
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setText('specHeight', `${m.heightCm} cm`);
  setText('specWeight', `${m.weightKg.toFixed(1)} kg`);
  setText('specBmi', `${m.bmi.toFixed(1)}`);
  setText('specBwh', `${m.bustCm} · ${m.waistCm} · ${m.hipsCm} cm`);
  setText('specCupWhr', `${m.cup} · ${m.whr}`);
  setText('railBodySummary', `${m.heightCm}cm · ${Math.round(m.weightKg)}kg · ${m.bustCm}-${m.waistCm}-${m.hipsCm}`);
  setText('valBodyHeight', `${m.heightCm} cm`);
  setText('valBodyWeight', `${m.weightKg.toFixed(1)} kg`);
  setText('valBodyBust', `${m.bustCm} cm (${m.cup})`);
  setText('valBodyWaist', `${m.waistCm} cm`);
  setText('valBodyHips', `${m.hipsCm} cm`);
  setText('valBodyShoulders', `${m.shoulderCm} cm`);
  setText('valBodyLegs', `${m.legCm} cm`);
  const skinSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
  setText('valSkinName', t(skinSpec.labelKey));

  let matchedPreset = null;
  for (const [pid, pr] of Object.entries(AVATAR_PRESETS)) {
    const close = ['height', 'weight', 'bust', 'waist', 'hips', 'shoulders', 'legs'].every(
      (k) => Math.abs((avatar[k] ?? 1.0) - (pr[k] ?? 1.0)) < 0.015
    );
    if (close) { matchedPreset = pid; break; }
  }
  document.querySelectorAll('#avatarPresetButtons .btn, #mobileBodyPresets .m-body-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === matchedPreset);
  });
}

function syncAvatarUI() {
  document.querySelectorAll('#headModeButtons .btn').forEach((b) => b.classList.toggle('active', b.dataset.head === avatar.headMode));
  document.querySelectorAll('#hairButtons .btn').forEach((b) => b.classList.toggle('active', b.dataset.hair === avatar.hair));
  document.querySelectorAll('#skinSwatches .swatch, #railSkins .skin-pearl').forEach((b) => {
    const lbl = t(SKIN_FINISHES[b.dataset.skin]?.labelKey || b.dataset.skin);
    b.classList.toggle('active', b.dataset.skin === avatar.skin);
    b.title = lbl;
    b.setAttribute('aria-label', lbl);
  });
  document.querySelectorAll('#hairColorSwatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.hairColor === avatar.hairColor));
  document.querySelectorAll('#irisSwatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.iris === avatar.iris));
  document.querySelectorAll('#lipSwatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.lip === avatar.lip));
  const isSculpt = avatar.headMode === 'sculpt';
  const isVrm = avatar.headMode === 'vrm_head' || avatar.headMode === 'vrm_full';
  document.getElementById('irisLipSection')?.classList.add('hidden');
  document.getElementById('faceSculptSection')?.classList.add('hidden');
  document.getElementById('hairSection')?.classList.add('hidden');
  document.getElementById('vrmControlsSection')?.classList.add('hidden');
  document.querySelectorAll('#vrmExprButtons .chip').forEach((c) => c.classList.toggle('active', c.dataset.expr === vrmCtrl.expression));
  document.getElementById('btnVrmBlink').classList.toggle('active', vrmCtrl.autoBlink);
  document.getElementById('btnVrmTrack').classList.toggle('active', vrmCtrl.eyeTrack);
  document.getElementById('sldVrmScale').value = String(vrmCtrl.headScale);
  document.getElementById('valVrmScale').textContent = vrmCtrl.headScale.toFixed(2);
  document.getElementById('sldVrmOffsetY').value = String(vrmCtrl.headOffsetY);
  document.getElementById('valVrmOffsetY').textContent = `${vrmCtrl.headOffsetY.toFixed(3)}m`;
  for (const [sid, , key] of AVATAR_BODY_SLIDERS) {
    const el = document.getElementById(sid);
    if (el) el.value = String(avatar[key] ?? 1.0);
  }
  for (const [sid, lid, key] of AVATAR_FACE_SLIDERS) {
    const el = document.getElementById(sid);
    const lb = document.getElementById(lid);
    if (el && lb) { el.value = String(avatar[key]); lb.textContent = Number(avatar[key]).toFixed(2); }
  }
  updateBodyMetricsUI();
}

for (const [sid, , key] of AVATAR_BODY_SLIDERS) {
  const s = document.getElementById(sid);
  if (!s) continue;
  s.addEventListener('input', () => {
    avatar[key] = parseFloat(s.value);
    updateBodyMetricsUI();
    applyAvatarBody(false);
  });
  s.addEventListener('change', () => { applyAvatarBody(true); });
}
for (const [sid, lid, key] of AVATAR_FACE_SLIDERS) {
  const s = document.getElementById(sid), l = document.getElementById(lid);
  s.addEventListener('input', () => {
    avatar[key] = parseFloat(s.value); l.textContent = avatar[key].toFixed(2);
    applyFaceMorphsAndEyes();
    if (key === 'lipFull' || key === 'browArch' || key === 'eyeSpacing' || key === 'eyeSlant') applySkinAndFaceVisuals();
    saveAvatar(avatar);
  });
}

function setActiveDrawerTab(id) {
  document.querySelectorAll('#drawerTabs .drawer-tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === id));
  document.getElementById('tabCloth').classList.toggle('hidden', id !== 'cloth');
  document.getElementById('tabAvatar').classList.toggle('hidden', id !== 'avatar');
  syncDrawerToggleButtons();
}

document.querySelectorAll('#drawerTabs .drawer-tab').forEach((tab) => {
  tab.addEventListener('click', () => setActiveDrawerTab(tab.dataset.tab));
});
document.querySelectorAll('#headModeButtons .btn').forEach((b) => {
  b.addEventListener('click', () => activateHeadMode(b.dataset.head, b.dataset.head === 'sculpt' || b.dataset.head === 'vrm_head' || b.dataset.head === 'vrm_full'));
});
const vrmInput = document.getElementById('vrmFileInput');
document.getElementById('btnImportVrm').addEventListener('click', () => vrmInput.click());
vrmInput.addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) loadUserVrmFile(f); vrmInput.value = ''; });
document.querySelectorAll('#vrmExprButtons .chip').forEach((c) => {
  c.addEventListener('click', () => { vrmCtrl.setExpression(c.dataset.expr); syncAvatarUI(); });
});
document.getElementById('btnVrmBlink').addEventListener('click', () => { vrmCtrl.autoBlink = !vrmCtrl.autoBlink; syncAvatarUI(); });
document.getElementById('btnVrmTrack').addEventListener('click', () => { vrmCtrl.eyeTrack = !vrmCtrl.eyeTrack; syncAvatarUI(); });
document.getElementById('sldVrmScale').addEventListener('input', (e) => {
  vrmCtrl.headScale = parseFloat(e.target.value);
  document.getElementById('valVrmScale').textContent = vrmCtrl.headScale.toFixed(2);
  vrmCtrl.setMode(avatar.headMode, getMannequinNeckWorld());
});
document.getElementById('sldVrmOffsetY').addEventListener('input', (e) => {
  vrmCtrl.headOffsetY = parseFloat(e.target.value);
  document.getElementById('valVrmOffsetY').textContent = `${vrmCtrl.headOffsetY.toFixed(3)}m`;
  vrmCtrl.setMode(avatar.headMode, getMannequinNeckWorld());
});
document.querySelectorAll('#hairButtons .btn').forEach((b) => {
  b.addEventListener('click', () => setHairstyle(b.dataset.hair));
});
function applyBodyPresetById(presetId) {
  const pr = AVATAR_PRESETS[presetId];
  if (!pr) return;
  audio.unlock();
  Object.keys(pr).forEach((k) => { if (k !== 'labelKey') avatar[k] = pr[k]; });
  applyFaceMorphsAndEyes(); applySkinAndFaceVisuals(); applyAvatarBody(true); syncAvatarUI();
  audio.playClick(1.08);
  const m = computeBodyMetrics(avatar);
  showToast(`${t(pr.labelKey)} · ${m.heightCm}cm / ${m.weightKg.toFixed(1)}kg / ${m.bustCm}-${m.waistCm}-${m.hipsCm}`, 2000);
}
document.querySelectorAll('#avatarPresetButtons .btn, #mobileBodyPresets .m-body-chip').forEach((b) => {
  b.addEventListener('click', () => applyBodyPresetById(b.dataset.preset));
});
document.getElementById('btnRandomAvatar').addEventListener('click', async () => {
  audio.unlock();
  const next = randomizeAvatar(avatar);
  Object.assign(avatar, next);
  applyFaceMorphsAndEyes(); applySkinAndFaceVisuals(); applyAvatarBody(true);
  await setHairstyle(avatar.hair);
  syncAvatarUI();
  audio.playClick(1.12);
  const m = computeBodyMetrics(avatar);
  const skinSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
  showToast(`${t(skinSpec.labelKey)} · ${m.heightCm}cm / ${m.weightKg.toFixed(1)}kg / ${m.bustCm}-${m.waistCm}-${m.hipsCm}`, 2200);
});
document.getElementById('btnResetAvatar').addEventListener('click', async () => {
  Object.assign(avatar, DEFAULT_AVATAR);
  applyFaceMorphsAndEyes(); applySkinAndFaceVisuals(); applyAvatarBody(true);
  await setHairstyle(avatar.hair);
  syncAvatarUI();
  showToast(t('toastAvatarReset'));
});
document.getElementById('btnShareAvatar').addEventListener('click', async () => {
  const shareUrl = buildAvatarShareUrl(avatar, { garmentId: state.garmentId === 'custom_imported' ? 'lace_ensemble' : state.garmentId, fabricId: state.fabricId });
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast(t('toastShareCopied'), 3000);
  } catch {
    window.history.replaceState(null, '', shareUrl);
    showToast(t('toastShareFail'), 3200);
  }
});

const panel = document.getElementById('controlPanel');
const panelToggle = document.getElementById('panelToggle');
const btnModelDrawer = document.getElementById('btnModelDrawer');
const btnOpenModelSpec = document.getElementById('btnOpenModelSpec');

function syncDrawerToggleButtons() {
  const collapsed = panel.classList.contains('collapsed');
  const avatarOpen = !collapsed && !document.getElementById('tabAvatar').classList.contains('hidden');
  panelToggle.textContent = collapsed ? t('panelOpen') : t('panelClose');
  btnModelDrawer?.classList.toggle('active', avatarOpen);
  document.body.classList.toggle('panel-open', !collapsed);
}

function openModelDrawer(toggleIfAlreadyOpen = false) {
  audio.unlock();
  const collapsed = panel.classList.contains('collapsed');
  const avatarActive = !document.getElementById('tabAvatar').classList.contains('hidden');
  if (toggleIfAlreadyOpen && !collapsed && avatarActive) {
    panel.classList.add('collapsed');
    audio.playClick(0.92);
  } else {
    panel.classList.remove('collapsed');
    setActiveDrawerTab('avatar');
    panel.scrollTo({ top: 0, behavior: 'smooth' });
    audio.playClick(1.08);
  }
  syncDrawerToggleButtons();
}

panelToggle.addEventListener('click', () => {
  audio.unlock();
  const c = panel.classList.toggle('collapsed');
  syncDrawerToggleButtons();
  audio.playClick(c ? 0.92 : 1.08);
});
btnModelDrawer?.addEventListener('click', () => openModelDrawer(true));
btnOpenModelSpec?.addEventListener('click', () => openModelDrawer(true));
['btnBuyCoffee', 'btnPanelCoffee'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', () => {
    audio.unlock();
    audio.playClick(1.12);
  });
});
syncAvatarUI();
applyLanguage(getLang(), false);
syncDrawerToggleButtons();

function updateStats() {
  let verts = 0, cons = 0;
  for (const p of getAllClothPieces()) {
    verts += p.count;
    if (p.cutCount > 0) {
      for (let i = 0; i < p.distCount; i++) if (p.distActive[i]) cons++;
      for (let i = 0; i < p.bendCount; i++) if (p.bendActive[i]) cons++;
    } else {
      cons += p.distCount + p.bendCount;
    }
  }
  if (activeGarment) {
    for (const r of activeGarment.ribbons) { verts += r.count; cons += r.segments; }
  }
  const activePins = ringVisuals.filter((r) => r.active).length;
  document.getElementById('statVerts').textContent = verts;
  document.getElementById('statCons').textContent = cons;
  document.getElementById('statPins').textContent = `${activePins}/${ringVisuals.length}`;
  syncMobileContextualDock();
  syncHosieryUI();
  syncPoseUI();
  syncRailBadges();
}

async function init() {
  try {
    const v = '?v=12';
    const [meta, openGltf, pinchGltf] = await Promise.all([
      fetch(`./assets/ghost_hand_meta.json${v}`, { cache: 'no-store' }).then((r) => r.json()),
      loader.loadAsync(`./assets/ghost_hand_open.glb${v}`),
      loader.loadAsync(`./assets/ghost_hand_pinch.glb${v}`),
    ]);
    handState.openTip.set(...meta.openTip);
    handState.pinchTip.set(...meta.pinchTip);
    const depthPreMat = new THREE.ShaderMaterial({
      transparent: true, colorWrite: false, depthWrite: true, depthTest: false, side: THREE.FrontSide,
      vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `void main() {}`,
    });
    const attachPose = (gltfScene, mat) => {
      let mesh = null;
      gltfScene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      mesh.material = mat; mesh.renderOrder = 41;
      const pre = new THREE.Mesh(mesh.geometry, depthPreMat);
      pre.renderOrder = 40;
      const grp = new THREE.Group();
      grp.add(pre, mesh);
      handState.pivot.add(grp);
      return { mesh, pre };
    };
    handState.openMat = createGhostMaterial();
    handState.pinchMat = createGhostMaterial();
    const op = attachPose(openGltf.scene, handState.openMat);
    const pi = attachPose(pinchGltf.scene, handState.pinchMat);
    handState.openMesh = op.mesh; handState.openPre = op.pre;
    handState.pinchMesh = pi.mesh; handState.pinchPre = pi.pre;
    handState.pivot.visible = false;
    handState.loaded = true;

    await loadFemaleMannequin();
    document.getElementById('loadingOverlay').classList.add('hidden');
  } catch (err) {
    console.error(err);
    document.getElementById('loadingOverlay').innerHTML = `<div style="color:#ff9b9b;font-size:13px;">${t('loadFail', { msg: err.message })}</div>`;
  }
}

let lastTime = performance.now(), fpsFrames = 0, fpsAccum = 0, simTime = 0;
const simHits = { count: 0, speed: 0 };
function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.033, Math.max(0.001, (now - lastTime) * 0.001));
  lastTime = now;
  const simDt = rawDt * state.speed;
  simTime += simDt;

  if (state.webcamActive) tracker.tick(now);
  if (camLerp) {
    camLerp.t = Math.min(1, camLerp.t + rawDt * 2.2);
    const k = 1 - Math.pow(1 - camLerp.t, 3);
    camera.position.lerpVectors(camLerp.startPos, camLerp.endPos, k);
    controls.target.lerpVectors(camLerp.startTgt, camLerp.endTgt, k);
    if (camLerp.t >= 1) camLerp = null;
  }
  controls.update();

  let wx = 0, wy = 0, wz = 0;
  let vortexStrength = state.windMode === 'vortex' ? 1.0 : 0.0;
  const swirlStrength = state.turntable ? -1.15 : 0.0;
  if (state.wind > 0.01) { wx = Math.sin(simTime * 1.4) * state.wind * 1.2 + state.wind * 0.8; wy = Math.cos(simTime * 2.1) * state.wind * 0.25; wz = Math.cos(simTime * 1.1) * state.wind * 0.7; }
  if (state.mode === 'wind' && pointerNDC.x >= -1 && pointerNDC.x <= 1) { wx += pointerNDC.x * 5.2; wz += 2.6; }

  simHits.count = 0; simHits.speed = 0; simHits.tornTris = 0; simHits.ripPoint = null;
  const poseMoving = poseEngine.tick(rawDt);
  if (poseMoving && collider) {
    poseEngine.syncCollider(collider);
    for (const p of getAllClothPieces()) poseEngine.advectClothDuringTransition(p, collider);
  }
  if (activeGarment && collider) {
    const fab = fabricLib[state.fabricId] || fabricLib.black_lace;
    const wet = state.wetCloth;
    const bendComp = (0.016 * Math.pow(1.0 - Math.min(0.96, state.stiffness * 0.92), 2.1)) * fab.bendFactor * (wet ? 1.35 : 1.0);
    const params = {
      substeps: isTouchPrimary() ? 8 : 10,
      gravity: state.gravity * (wet ? 1.26 : 1.0),
      airDrag: wet ? 0.22 : 0.11,
      frictionScale: wet ? 1.48 : 1.0,
      stretchCompliance: 0.000018,
      bendCompliance: Math.max(0.00015, bendComp),
      windX: wx, windY: wy, windZ: wz,
      vortex: vortexStrength,
      swirl: swirlStrength,
    };
    for (const p of activeGarment.pieces) p.step(simDt, params, collider, simHits);
    for (const r of activeGarment.ribbons) r.step(simDt, params, collider);
    if (activeHosiery) {
      const hParams = {
        ...params,
        substeps: isTouchPrimary() ? 6 : 8,
        stretchCompliance: 0.000024,
        bendCompliance: 0.0032,
      };
      for (const hp of activeHosiery.pieces) hp.step(simDt, hParams, collider, simHits);
    }
    if (simHits.tornTris > 0) {
      audio.playFabricRip(Math.min(1.0, 0.6 + simHits.tornTris * 0.15));
      if (simHits.ripPoint) {
        tmpVec.set(simHits.ripPoint[0], simHits.ripPoint[1], simHits.ripPoint[2]).project(camera);
        spawnCutFlecks((tmpVec.x * 0.5 + 0.5) * window.innerWidth, (-tmpVec.y * 0.5 + 0.5) * window.innerHeight, 3);
      }
      updateStats();
    }
    let speedSum = 0, speedSamples = 0;
    for (const p of activeGarment.pieces) {
      const pos = p.pos, prev = p.prevPos;
      for (let i = 0; i < p.count; i += 4) {
        const i3 = i * 3;
        speedSum += Math.hypot(pos[i3] - prev[i3], pos[i3 + 1] - prev[i3 + 1], pos[i3 + 2] - prev[i3 + 2]);
        speedSamples++;
      }
    }
    audio.updatePhysics({
      hitCount: simHits.count,
      avgSlideSpeed: simHits.count > 0 ? simHits.speed / simHits.count : 0,
      clothSpeed: speedSamples > 0 ? speedSum / speedSamples : 0,
      windMag: Math.hypot(wx, wy, wz) + vortexStrength * 4.5,
    });
  }
  updateWindStreamlines(rawDt, simTime, wx, wy, wz, vortexStrength);

  // Every active ring literally tracks the live swinging tip of its soft RibbonTail or posed fastener!
  const pulse = 1.0 + Math.sin(simTime * 4.2) * 0.035;
  const chestSkinMat = poseEngine.isPosed ? poseEngine.skinMatrices.get('chest') : null;
  for (const rv of ringVisuals) {
    if (rv.primaryFastener) {
      rv.anchorBase.copy(rv.primaryFastener.anchorVec);
      rv.basePos.copy(rv.primaryFastener.ringBaseVec);
    }
    if (!rv.active) {
      rv.fade = Math.max(0, rv.fade - rawDt * 4.5);
      rv.outerMat.opacity = 0.90 * rv.fade; rv.innerMat.opacity = 1.0 * rv.fade;
      rv.group.scale.setScalar(0.85 + 0.35 * (1 - rv.fade));
      if (rv.fade <= 0.01) { rv.group.visible = false; if (rv.cordLine) rv.cordLine.visible = false; }
      continue;
    }
    if (!rv.grabbed) {
      if (rv.ribbon) rv.ribbon.getTipVector(rv.curPos);
      else rv.curPos.copy(rv.basePos);
    }
    rv.group.position.copy(rv.curPos); rv.group.lookAt(camera.position);
    const mobileRingBoost = isTouchPrimary() ? 1.18 : 1.0;
    rv.group.scale.setScalar((rv.grabbed ? 1.24 : rv.hovered ? 1.18 : pulse) * mobileRingBoost);
    const frontOccluded = (!poseEngine.isPosed && camera.position.z < -0.25 && rv.anchorBase.z > 0.04);
    rv.outerMat.opacity = frontOccluded ? 0.14 : 0.92;
    rv.innerMat.opacity = frontOccluded ? 0.14 : 1.0;
    rv.innerMat.color.setHex(state.mode === 'pin' && rv.hovered ? 0xff6b78 : (rv.grabbed || rv.hovered ? 0x62f5c8 : 0xf8c146));
    if (rv.bowMesh) {
      if (rv.bowPiece && rv.bowIdx >= 0) {
        const bi3 = rv.bowIdx * 3;
        const bx = rv.bowPiece.pos[bi3], by = rv.bowPiece.pos[bi3 + 1], bz = rv.bowPiece.pos[bi3 + 2];
        rv.bowMesh.position.set(bx, by + 0.004, bz + 0.006);
        rv.bowMesh.lookAt(bx * 1.45, by, bz + 0.65);
      } else {
        rv.bowMesh.position.copy(rv.anchorBase);
        rv.bowMesh.lookAt(camera.position);
      }
    }
    if (rv.strapMeshes && rv.strapMeshes.length) {
      for (const sm of rv.strapMeshes) {
        if (chestSkinMat) {
          sm.matrixAutoUpdate = false;
          sm.matrix.copy(chestSkinMat);
        } else if (!sm.matrixAutoUpdate) {
          sm.matrixAutoUpdate = true;
          sm.position.set(0, 0, 0); sm.rotation.set(0, 0, 0); sm.scale.set(1, 1, 1);
          sm.updateMatrix();
        }
      }
    }
    if (rv.cordLine) {
      const attr = rv.cordLine.geometry.getAttribute('position');
      attr.setXYZ(0, rv.anchorBase.x, rv.anchorBase.y, rv.anchorBase.z);
      attr.setXYZ(1, rv.curPos.x, rv.curPos.y, rv.curPos.z);
      attr.needsUpdate = true;
    }
  }

  updateHandPose(rawDt, now);
  updateScissorsPose(rawDt, now);
  stepAndDrawFxOverlay(rawDt);
  renderer.render(scene, camera);
  captureVideoFrameIfRecording(now);

  fpsFrames++; fpsAccum += rawDt;
  if (fpsAccum >= 0.4) { document.getElementById('statFps').textContent = Math.round(fpsFrames / fpsAccum); fpsFrames = 0; fpsAccum = 0; }
}

let lastLayoutSig = `${window.innerWidth <= 768}-${window.innerHeight <= 520}-${(window.innerWidth / Math.max(1, window.innerHeight)) < 0.92}-${window.viewport?.segments?.length || 1}`;
function handleViewportResize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const asp = w / h;
  camera.aspect = asp;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchPrimary() ? 1.75 : 2));
  renderer.setSize(w, h);
  resizeFxOverlay();
  applyFoldableViewOffset();
  const nextSig = `${w <= 768}-${h <= 520}-${asp < 0.92}-${window.viewport?.segments?.length || 1}`;
  if (nextSig !== lastLayoutSig) {
    lastLayoutSig = nextSig;
    goToCamera(activeCamKey);
  }
}
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
window.visualViewport?.addEventListener('resize', handleViewportResize);

init();
requestAnimationFrame(animate);
