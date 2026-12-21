import * as THREE from 'three';

/**
 * ClothLab 3D Character Creator Engine:
 *  - Zero-lag GPU vertex-shader body sculpting on the 112k-vert mannequin (with live Jacobian normals & matching floor shadow depth!)
 *  - Exact 1:1 CPU MannequinCollider deformation so XPBD cloth drapes tightly with zero clipping
 *  - Real sculpted BJD face (6 glTF Shape Keys) + glossy procedural iris eyes + curved upper lashes + 1024px painted makeup texture (brows, blush, glossy cupid's bow lips)
 *  - 4 silky sculpted hairstyles + 6 skin finishes + 5 iris tints + 5 lip tints + 6 hair colors
 *  - Presets, randomize, localStorage persistence, and URL hash (#avatar=...) share links!
 */

export const SKIN_FINISHES = {
  porcelain:  { labelKey: 'skinPorcelain',  color: 0xf0f3f7, roughness: 0.24, metalness: 0.0,  clearcoat: 0.34, clearcoatRoughness: 0.15, sheen: 0.14, sheenRoughness: 0.45, sheenColor: 0xffffff, sssColor: 0x000000, sssStrength: 0.00, envMapIntensity: 0.42, blushAlpha: 0.0,  swatch: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #eef2f7 60%, #cfd8e3 100%)' },
  fair:       { labelKey: 'skinFair',       color: 0xffece2, roughness: 0.46, metalness: 0.0,  clearcoat: 0.09, clearcoatRoughness: 0.40, sheen: 0.42, sheenRoughness: 0.54, sheenColor: 0xffd0c4, sssColor: 0xf28b78, sssStrength: 0.08, envMapIntensity: 0.22, blushAlpha: 0.28, swatch: 'radial-gradient(circle at 35% 30%, #fff4ee 0%, #f8dfd2 62%, #dfb6a3 100%)' },
  ivory:      { labelKey: 'skinIvory',      color: 0xfbe0ca, roughness: 0.48, metalness: 0.0,  clearcoat: 0.10, clearcoatRoughness: 0.42, sheen: 0.44, sheenRoughness: 0.54, sheenColor: 0xffc4a6, sssColor: 0xe67c5e, sssStrength: 0.10, envMapIntensity: 0.22, blushAlpha: 0.30, swatch: 'radial-gradient(circle at 35% 30%, #ffebd8 0%, #f1ccb0 62%, #d19e7e 100%)' },
  peach:      { labelKey: 'skinPeach',      color: 0xf6ccb0, roughness: 0.47, metalness: 0.0,  clearcoat: 0.12, clearcoatRoughness: 0.38, sheen: 0.46, sheenRoughness: 0.52, sheenColor: 0xffa68c, sssColor: 0xd9664d, sssStrength: 0.11, envMapIntensity: 0.24, blushAlpha: 0.36, swatch: 'radial-gradient(circle at 35% 30%, #fbd9c2 0%, #e9b696 62%, #c48766 100%)' },
  honey:      { labelKey: 'skinHoney',      color: 0xe2ab80, roughness: 0.44, metalness: 0.0,  clearcoat: 0.15, clearcoatRoughness: 0.34, sheen: 0.46, sheenRoughness: 0.50, sheenColor: 0xf7b278, sssColor: 0xb85830, sssStrength: 0.11, envMapIntensity: 0.28, blushAlpha: 0.22, swatch: 'radial-gradient(circle at 35% 30%, #efc29d 0%, #d89c6f 62%, #a96d46 100%)' },
  bronze:     { labelKey: 'skinBronze',     color: 0xc27e54, roughness: 0.40, metalness: 0.02, clearcoat: 0.20, clearcoatRoughness: 0.30, sheen: 0.48, sheenRoughness: 0.48, sheenColor: 0xe89c64, sssColor: 0x913c1c, sssStrength: 0.12, envMapIntensity: 0.32, blushAlpha: 0.14, swatch: 'radial-gradient(circle at 35% 30%, #d4946a 0%, #b37046 62%, #7f4626 100%)' },
  cocoa:      { labelKey: 'skinCocoa',      color: 0x7e4d36, roughness: 0.37, metalness: 0.03, clearcoat: 0.24, clearcoatRoughness: 0.26, sheen: 0.50, sheenRoughness: 0.46, sheenColor: 0xc97e54, sssColor: 0x5c2414, sssStrength: 0.12, envMapIntensity: 0.36, blushAlpha: 0.08, swatch: 'radial-gradient(circle at 35% 30%, #9b644a 0%, #744530 62%, #4a281a 100%)' },
  obsidian:   { labelKey: 'skinObsidian',   color: 0x20242c, roughness: 0.20, metalness: 0.16, clearcoat: 0.62, clearcoatRoughness: 0.14, sheen: 0.16, sheenRoughness: 0.42, sheenColor: 0x7c8ea6, sssColor: 0x000000, sssStrength: 0.00, envMapIntensity: 0.52, blushAlpha: 0.0,  swatch: 'radial-gradient(circle at 35% 30%, #485262 0%, #232832 62%, #0e1116 100%)' },
};

const LEGACY_SKIN_ALIAS = {
  alabaster: 'porcelain',
  champagne: 'honey',
};

export const IRIS_COLORS = {
  obsidian: { color: '#1b1d22', ring: '#0b0c10', swatch: '#22242a' },
  amber:    { color: '#8f5932', ring: '#472814', swatch: '#9c6338' },
  slate:    { color: '#5c7c99', ring: '#2b3e52', swatch: '#6588a8' },
  emerald:  { color: '#3f7d68', ring: '#1a3d31', swatch: '#458a72' },
  violet:   { color: '#7a5c8f', ring: '#382447', swatch: '#86669c' },
};

export const LIP_COLORS = {
  none:  { color: null,      alpha: 0.0,  swatch: '#e8e8ea' },
  nude:  { color: '#cf8b8a', alpha: 0.52, swatch: '#cf8b8a' },
  rose:  { color: '#b95868', alpha: 0.68, swatch: '#b95868' },
  ruby:  { color: '#9c2c3c', alpha: 0.78, swatch: '#9c2c3c' },
  berry: { color: '#6e2e49', alpha: 0.76, swatch: '#6e2e49' },
};

export const HAIR_COLORS = {
  black:   { color: 0x181a20, brow: '#262429', swatch: '#1c1e24' },
  brown:   { color: 0x4b3328, brow: '#3d2a22', swatch: '#52382b' },
  blonde:  { color: 0xd0b48a, brow: '#8f7553', swatch: '#d5ba92' },
  silver:  { color: 0xcbd2db, brow: '#88909c', swatch: '#cfd6e0' },
  sakura:  { color: 0xd8a3b2, brow: '#946273', swatch: '#dca8b7' },
  match:   { color: null,     brow: '#6f737c', swatch: '#eef1f5' },
};

export const HAIR_STYLES = ['none', 'bob', 'ponytail', 'waves', 'bun'];

export const DEFAULT_AVATAR = {
  headMode: 'blank',    // 'blank' | 'sculpt' (blank keeps viral gallery look; sculpt available in Character tab)
  skin: 'porcelain',
  hair: 'none',
  hairColor: 'black',
  iris: 'amber',
  lip: 'rose',
  // Body sculpting
  height: 1.00,         // 0.89..1.11 -> ~150..186 cm (base 168 cm)
  weight: 1.00,         // 0.78..1.32 -> organic soft-tissue fullness / kg
  bust: 1.00,
  waist: 1.00,
  hips: 1.00,
  shoulders: 1.00,
  legs: 1.00,
  // Face sculpting
  slimFace: 0.25,       // 0..1
  chinSharp: 0.20,      // 0..1
  cheekFull: 0.15,      // 0..1
  noseHeight: 0.35,     // 0..1
  lipFull: 0.35,        // 0..1
  browArch: 0.30,       // 0..1
  eyeSize: 1.00,        // 0.78..1.25
  eyeSpacing: 1.00,     // 0.85..1.18
  eyeSlant: 0.08,       // -0.25..0.35 rad
};

export const AVATAR_PRESETS = {
  golden: {
    labelKey: 'presetGolden',
    height: 1.00, weight: 1.00, bust: 1.00, waist: 1.00, hips: 1.00, shoulders: 1.00, legs: 1.00,
    slimFace: 0.25, chinSharp: 0.20, cheekFull: 0.15, noseHeight: 0.35, lipFull: 0.35, browArch: 0.30,
    eyeSize: 1.00, eyeSpacing: 1.00, eyeSlant: 0.08,
  },
  hourglass: {
    labelKey: 'presetHourglass',
    height: 1.01, weight: 1.04, bust: 1.24, waist: 0.84, hips: 1.22, shoulders: 0.97, legs: 1.02,
    slimFace: 0.45, chinSharp: 0.35, cheekFull: 0.25, noseHeight: 0.45, lipFull: 0.65, browArch: 0.55,
    eyeSize: 1.06, eyeSpacing: 0.98, eyeSlant: 0.14,
  },
  runway: {
    labelKey: 'presetRunway',
    height: 1.06, weight: 0.94, bust: 0.92, waist: 0.92, hips: 0.95, shoulders: 1.05, legs: 1.11,
    slimFace: 0.65, chinSharp: 0.45, cheekFull: 0.05, noseHeight: 0.60, lipFull: 0.28, browArch: 0.65,
    eyeSize: 0.96, eyeSpacing: 1.04, eyeSlant: 0.18,
  },
  petite: {
    labelKey: 'presetPetite',
    height: 0.93, weight: 0.95, bust: 1.02, waist: 0.96, hips: 1.04, shoulders: 0.93, legs: 0.96,
    slimFace: 0.10, chinSharp: 0.05, cheekFull: 0.55, noseHeight: 0.20, lipFull: 0.45, browArch: 0.12,
    eyeSize: 1.18, eyeSpacing: 1.02, eyeSlant: -0.02,
  },
  curvy: {
    labelKey: 'presetCurvy',
    height: 0.99, weight: 1.18, bust: 1.16, waist: 1.06, hips: 1.18, shoulders: 1.01, legs: 0.98,
    slimFace: 0.12, chinSharp: 0.10, cheekFull: 0.48, noseHeight: 0.30, lipFull: 0.58, browArch: 0.28,
    eyeSize: 1.05, eyeSpacing: 1.00, eyeSlant: 0.06,
  },
  athletic: {
    labelKey: 'presetAthletic',
    height: 1.03, weight: 1.04, bust: 0.98, waist: 0.96, hips: 1.08, shoulders: 1.07, legs: 1.05,
    slimFace: 0.42, chinSharp: 0.34, cheekFull: 0.12, noseHeight: 0.46, lipFull: 0.34, browArch: 0.42,
    eyeSize: 1.00, eyeSpacing: 1.02, eyeSlant: 0.10,
  },
};

export const BASE_HEIGHT_CM = 168;

/**
 * Compute coherent real-world Asian fashion model measurements from the active body morph parameters.
 * Default golden mannequin (height=1.0, weight=1.0, bust/waist/hips=1.0) -> 168 cm · 49.5 kg · 86-60-90 cm (C).
 */
export function computeBodyMetrics(p) {
  const h = p.height || 1.0;
  const w = p.weight || 1.0;
  const bust = p.bust || 1.0;
  const waist = p.waist || 1.0;
  const hips = p.hips || 1.0;
  const shoulders = p.shoulders || 1.0;
  const legs = p.legs || 1.0;

  const heightCm = Math.round(h * BASE_HEIGHT_CM);
  const hScale = Math.pow(h, 0.55);
  const wDelta = w - 1.0;

  const bustCm = Math.round(86 * hScale * (1 + wDelta * 0.32) * (1 + (bust - 1.0) * 0.38));
  const underbustCm = Math.round(72 * hScale * (1 + wDelta * 0.30) * (1 + (waist - 1.0) * 0.10));
  const waistCm = Math.round(60 * hScale * (1 + wDelta * 0.42) * (1 + (waist - 1.0) * 0.46));
  const hipsCm = Math.round(90 * hScale * (1 + wDelta * 0.38) * (1 + (hips - 1.0) * 0.42));
  const shoulderCm = Math.round(38 * hScale * (1 + wDelta * 0.12) * (1 + (shoulders - 1.0) * 0.42));
  const legCm = Math.round(heightCm * (0.478 + (legs - 1.0) * 0.24));

  const diff = bustCm - underbustCm;
  let cup = 'A';
  if (diff < 9.5) cup = 'AA';
  else if (diff < 12.0) cup = 'A';
  else if (diff < 14.0) cup = 'B';
  else if (diff < 17.5) cup = 'C';
  else if (diff < 20.5) cup = 'D';
  else if (diff < 24.5) cup = 'E';
  else if (diff < 27.5) cup = 'F';
  else cup = 'G';

  const shapeMass = 1.0 + (bust - 1.0) * 0.11 + (waist - 1.0) * 0.18 + (hips - 1.0) * 0.20 + (shoulders - 1.0) * 0.06;
  const weightKg = Math.round(50.5 * Math.pow(h, 1.85) * Math.pow(w, 1.18) * Math.max(0.78, shapeMass) * 10) / 10;
  const hM = heightCm / 100;
  const bmi = Math.round((weightKg / (hM * hM)) * 10) / 10;
  const whr = (waistCm / Math.max(1, hipsCm)).toFixed(2);

  return {
    heightCm,
    weightKg,
    bmi,
    bustCm,
    underbustCm,
    cup,
    waistCm,
    hipsCm,
    shoulderCm,
    legCm,
    whr,
  };
}

const STORAGE_KEY = 'clothlab_avatar_v1';

/**
 * Pure shared CPU body deformation formula — MUST stay 1:1 with GLSL deformBody() below!
 * Anchor heights match colliders_female.json (height=1.80, hip=0.976, waist=1.128, chest=1.320, shoulder=1.438, neck=1.502).
 */
export function evalBodyDeformCPU(x, y, z, p, out = { x: 0, y: 0, z: 0 }) {
  const legScale = p.legs;
  const height = p.height;
  const weight = (p.weight ?? 1.0) - 1.0;
  const bust = p.bust - 1.0;
  const waist = p.waist - 1.0;
  const hips = p.hips - 1.0;
  const shoulders = p.shoulders - 1.0;

  // 1. Vertical leg elongation (smoothly stretches [0.06..0.94] keeping feet flat on y=0.0!)
  let ny = y;
  const legBot = 0.06;
  const legTop = 0.94;
  if (y > legBot) {
    const legT = Math.min(1.0, (y - legBot) / (legTop - legBot));
    // Smooth cumulative integral curve so slope is continuous at ankles & pelvis
    const smoothLen = legT - Math.sin(legT * Math.PI * 2.0) / (Math.PI * 2.0);
    ny = y + (legScale - 1.0) * 0.48 * smoothLen;
  }

  let nx = x;
  let nz = z;

  // 1b. Organic full-body weight / soft-tissue fullness (torso, belly, glutes, thighs, calves, upper arms; protects head/neck/ankles/hands!)
  if (Math.abs(weight) > 0.0005) {
    const ss = (e0, e1, v) => {
      const t = Math.max(0.0, Math.min(1.0, (v - e0) / (e1 - e0)));
      return t * t * (3.0 - 2.0 * t);
    };
    const torsoBand = ss(0.84, 0.96, y) * (1.0 - ss(1.38, 1.49, y));
    const armSplitX = 0.245 + (0.175 - 0.245) * Math.max(0.0, Math.min(1.0, (y - 0.95) / 0.42));
    const torsoMask = 1.0 - ss(armSplitX - 0.025, armSplitX + 0.035, Math.abs(x));
    const bellyFocus = Math.exp(-(((y - 1.06) / 0.16) ** 2));
    const torsoW = torsoBand * torsoMask;
    nx *= 1.0 + weight * (0.20 + 0.06 * bellyFocus) * torsoW;
    nz *= 1.0 + weight * ((z > 0.0 ? 0.24 : 0.22) + 0.08 * bellyFocus) * torsoW;

    // Gentle outward arm clearance + subtle upper-arm fullness (protects wrists/hands below y=0.92)
    const armMask = (1.0 - torsoMask) * ss(0.84, 1.04, y) * (1.0 - ss(1.42, 1.50, y));
    if (armMask > 0.001) {
      const sgn = x >= 0.0 ? 1.0 : -1.0;
      const at = Math.max(0.0, Math.min(1.0, (y - 0.88) / 0.50));
      const armCx = sgn * (0.34 + (0.17 - 0.34) * at);
      const armCz = 0.11 + (-0.025 - 0.11) * at;
      const upperArmEnv = ss(0.95, 1.24, y);
      nx = armCx + (nx - armCx) * (1.0 + weight * 0.22 * upperArmEnv * armMask) + sgn * weight * 0.022 * armMask;
      nz = armCz + (nz - armCz) * (1.0 + weight * 0.22 * upperArmEnv * armMask);
    }

    // Thighs & calves expand radially around each leg's bone axis so ankles stay planted and inner thighs stay natural
    const legBand = ss(0.11, 0.24, y) * (1.0 - ss(0.85, 0.95, y));
    if (legBand > 0.001) {
      const sgn = x >= 0.0 ? 1.0 : -1.0;
      const lt = Math.max(0.0, Math.min(1.0, (y - 0.15) / 0.72));
      const legCx = sgn * (0.124 + (0.090 - 0.124) * lt);
      const legCz = -0.012;
      const thighFocus = 0.55 + 0.45 * ss(0.42, 0.78, y);
      const scaleL = 1.0 + weight * 0.24 * thighFocus * legBand;
      let lx = legCx + (nx - legCx) * scaleL;
      // Keep inner-thigh vertices strictly on their side of the midline (prevent left/right crossover!)
      if (sgn > 0.0) lx = Math.max(0.003, lx);
      else lx = Math.min(-0.003, lx);
      nx = lx;
      nz = legCz + (nz - legCz) * scaleL;
    }
  }

  // 2. Hips / Glutes envelope around y=0.953
  const hipEnv = Math.exp(-(((y - 0.952) / 0.115) ** 2));
  nx *= 1.0 + hips * 0.24 * hipEnv;
  nz *= 1.0 + hips * (z < 0.0 ? 0.28 : 0.14) * hipEnv;

  // 3. Waist cinch/expand around y=1.114
  const waistEnv = Math.exp(-(((y - 1.114) / 0.088) ** 2));
  nx *= 1.0 + waist * 0.26 * waistEnv;
  nz *= 1.0 + waist * 0.20 * waistEnv;

  // 4. Bust fullness (focused smoothly on front chest around y=1.291)
  const chestEnv = Math.exp(-(((y - 1.291) / 0.086) ** 2));
  const frontW = Math.max(0.0, Math.min(1.0, (z + 0.02) / 0.12));
  const frontS = frontW * frontW * (3.0 - 2.0 * frontW);
  const lateralMask = Math.exp(-(((Math.abs(x) - 0.058) / 0.088) ** 2));
  nz += bust * 0.058 * chestEnv * frontS * (0.65 + 0.35 * lateralMask);
  nx *= 1.0 + bust * 0.11 * chestEnv * frontS;

  // 5. Shoulder width (gently shifts arms & upper ribcage outward without kinking neck or torso bottom!)
  const shEnv = Math.max(0.0, Math.min(1.0, (y - 1.04) / 0.34));
  const shEnvS = shEnv * shEnv * (3.0 - 2.0 * shEnv);
  const neckGuard = 1.0 - Math.max(0.0, Math.min(1.0, (y - 1.49) / 0.07));
  nx *= 1.0 + shoulders * 0.22 * shEnvS * neckGuard;

  // 6. Global height scale (keeps feet firmly on y=0.0!)
  out.x = nx * height;
  out.y = ny * height;
  out.z = nz * height;
  return out;
}

/**
 * Compute world-space translation & scale for the separate sculpted head/hair rig so it sits
 * seamlessly on the deformed mannequin neck socket at all heights, leg lengths, and shoulder widths.
 */
export function getHeadRigTransform(p) {
  const neckBase = evalBodyDeformCPU(0, 1.588, 0, p);
  const headTop = evalBodyDeformCPU(0, 1.808, 0, p);
  const headScale = p.height;
  // Because head mesh origin is world (0,0,0) and neck base is y=1.588, offset = neckBase.y - 1.588 * headScale
  return {
    posY: neckBase.y - 1.588 * headScale,
    scale: headScale,
    topY: headTop.y,
  };
}

/**
 * Synchronize MannequinCollider's 36-sector torsoSlices and tapered capsules 1:1 with the deformed body!
 */
export function applyAvatarToCollider(baseData, p, collider) {
  const out = { x: 0, y: 0, z: 0 };
  const deformSliceList = (rawList) => (rawList || []).map((s) => {
    const c = evalBodyDeformCPU(s.cx ?? 0, s.y, s.cz ?? 0, p, { x: 0, y: 0, z: 0 });
    const k = s.radii ? s.radii.length : 0;
    const radii = k > 0 ? new Array(k) : null;
    for (let i = 0; i < k; i++) {
      const ang = (i / k) * Math.PI * 2.0;
      const sx = (s.cx ?? 0) + Math.sin(ang) * s.radii[i];
      const sz = (s.cz ?? 0) + Math.cos(ang) * s.radii[i];
      evalBodyDeformCPU(sx, s.y, sz, p, out);
      radii[i] = Math.hypot(out.x - c.x, out.z - c.z);
    }
    const rightPt = evalBodyDeformCPU((s.cx ?? 0) + s.rx, s.y, s.cz ?? 0, p, { x: 0, y: 0, z: 0 });
    const frontPt = evalBodyDeformCPU(s.cx ?? 0, s.y, (s.cz ?? 0) + s.rzFront, p, { x: 0, y: 0, z: 0 });
    const backPt = evalBodyDeformCPU(s.cx ?? 0, s.y, (s.cz ?? 0) - s.rzBack, p, { x: 0, y: 0, z: 0 });
    return {
      y: c.y,
      cx: c.x,
      cz: c.z,
      rx: Math.abs(rightPt.x - c.x),
      rzFront: Math.max(0.015, frontPt.z - c.z),
      rzBack: Math.max(0.015, c.z - backPt.z),
      radii,
    };
  }).sort((a, b) => a.y - b.y);

  const slices = deformSliceList(baseData.torsoSlices);
  const legSlicesL = deformSliceList(baseData.legSlicesL);
  const legSlicesR = deformSliceList(baseData.legSlicesR);

  const capsules = (baseData.capsules || []).map((cap) => {
    const a = evalBodyDeformCPU(cap.a[0], cap.a[1], cap.a[2], p, { x: 0, y: 0, z: 0 });
    const b = evalBodyDeformCPU(cap.b[0], cap.b[1], cap.b[2], p, { x: 0, y: 0, z: 0 });
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const wDelta = (p.weight ?? 1.0) - 1.0;
    const ss = (e0, e1, v) => {
      const t = Math.max(0.0, Math.min(1.0, (v - e0) / (e1 - e0)));
      return t * t * (3.0 - 2.0 * t);
    };
    const capRadMul = (name, y) => {
      if (Math.abs(wDelta) < 0.0005) return 1.0;
      if (name.startsWith('leg_')) {
        const legBand = ss(0.11, 0.24, y) * (1.0 - ss(0.85, 0.95, y));
        const thighFocus = 0.55 + 0.45 * ss(0.42, 0.78, y);
        return 1.0 + wDelta * 0.24 * thighFocus * legBand;
      }
      if (name.startsWith('arm_')) {
        const armEnv = ss(0.95, 1.24, y) * (1.0 - ss(1.42, 1.50, y));
        return 1.0 + wDelta * 0.22 * armEnv;
      }
      return 1.0;
    };
    const rScaleA = p.height * capRadMul(cap.name || '', cap.a[1]);
    const rScaleB = p.height * capRadMul(cap.name || '', cap.b[1]);
    return {
      name: cap.name,
      ax: a.x, ay: a.y, az: a.z,
      bx: b.x, by: b.y, bz: b.z,
      abx, aby, abz,
      invLenSq: lenSq > 1e-10 ? 1.0 / lenSq : 0.0,
      ra: cap.ra * rScaleA,
      rb: cap.rb * rScaleB,
    };
  });

  collider.restTorsoSlices = slices;
  collider.restLegSlicesL = legSlicesL;
  collider.restLegSlicesR = legSlicesR;
  collider.restCapsules = capsules.map((c) => ({ ...c }));
  collider.torsoSlices = slices;
  collider.legSlicesL = legSlicesL;
  collider.legSlicesR = legSlicesR;
  collider.capsules = capsules;
  collider.height = evalBodyDeformCPU(0, baseData.height ?? 1.80, 0, p).y;
  collider.waistY = evalBodyDeformCPU(0, baseData.waistY ?? 1.128, 0, p).y;
  collider.hipY = evalBodyDeformCPU(0, baseData.hipY ?? 0.976, 0, p).y;
  collider.chestY = evalBodyDeformCPU(0, baseData.chestY ?? 1.320, 0, p).y;
  collider.shoulderY = evalBodyDeformCPU(0, baseData.shoulderY ?? 1.438, 0, p).y;
  collider.neckY = evalBodyDeformCPU(0, baseData.neckY ?? 1.502, 0, p).y;
}

export const GLSL_DEFORM_FUNC = /* glsl */ `
uniform float uHeight;
uniform float uWeight;
uniform float uBust;
uniform float uWaist;
uniform float uHips;
uniform float uShoulders;
uniform float uLegs;
uniform float uHideBlankHead;
uniform vec3 uGluteJiggleL;
uniform vec3 uGluteJiggleR;
uniform vec3 uSquishCenter0;
uniform vec3 uSquishDisp0;
uniform vec3 uSquishNorm0;
uniform vec3 uSquishAxis0;
uniform vec4 uSquishParams0;
uniform vec3 uSquishCenter1;
uniform vec3 uSquishDisp1;
uniform vec3 uSquishNorm1;
uniform vec3 uSquishAxis1;
uniform vec4 uSquishParams1;
uniform vec3 uSquishCenter2;
uniform vec3 uSquishDisp2;
uniform vec3 uSquishNorm2;
uniform vec3 uSquishAxis2;
uniform vec4 uSquishParams2;

vec3 clApplySquish(vec3 p, vec3 center, vec3 disp, vec3 nrm, vec3 axis, vec4 params) {
  float rad = params.x;
  if (rad < 0.001) return p;
  vec3 d = p - center;
  float dist2 = dot(d, d);
  float r2 = rad * rad;
  if (dist2 > r2 * 8.5) return p;

  float w = exp(-dist2 / r2);
  vec3 outP = p + disp * w;

  // 1. Incompressible soft-tissue volume preservation (pressing inward raises a realistic surrounding rim bulge)
  float dn = dot(d, nrm);
  vec3 tangent = d - nrm * dn;
  float rNorm = sqrt(max(0.0, dist2)) / rad;
  float pressDepth = dot(disp, nrm);
  float bulgeRing = exp(-pow((rNorm - 1.12) / 0.56, 2.0));
  outP += nrm * (-pressDepth * 0.44 * bulgeRing);
  float tLen = length(tangent);
  if (tLen > 0.0005) {
    outP += (tangent / tLen) * (-pressDepth * 0.16 * bulgeRing);
  }

  // 2. Two-finger anisotropic pinch fold along surface tangent
  float pinch = params.y;
  if (abs(pinch) > 0.0005) {
    float across = dot(tangent, axis);
    vec3 acrossVec = axis * across;
    outP -= acrossVec * (pinch * 0.54 * w);
    outP -= (tangent - acrossVec) * (pinch * 0.16 * w);
    float ridgeW = w * exp(-pow(across / (rad * 0.56), 2.0));
    outP += nrm * (pinch * 0.017 * ridgeW);
  }

  // 3. Damped traveling elastic surface wave after release
  float waveAmp = params.z;
  if (abs(waveAmp) > 0.0001) {
    float waveEnv = exp(-dist2 / (r2 * 2.8)) * smoothstep(0.0, 0.35, rNorm);
    float ripple = cos(rNorm * 3.8 - params.w) * waveAmp * waveEnv;
    outP += nrm * ripple;
  }

  return outP;
}

vec3 clDeformPos(vec3 pos) {
  float x = pos.x;
  float y = pos.y;
  float z = pos.z;

  // Hide/tuck original blank egg head neatly inside sculpted/VRM head when active (seam-free at neck!)
  if (uHideBlankHead > 0.5 && y > 1.528) {
    float startY = uHideBlankHead > 1.5 ? 1.528 : 1.592;
    if (y > startY) {
      float ht = clamp((y - startY) / 0.036, 0.0, 1.0);
      float hs = ht * ht * (3.0 - 2.0 * ht);
      vec3 pivot = vec3(0.0, startY + 0.055, 0.0);
      float shrink = uHideBlankHead > 1.5 ? 0.35 : 0.48;
      x = mix(x, pivot.x + (x - pivot.x) * shrink, hs);
      y = mix(y, pivot.y + (y - pivot.y) * shrink, hs);
      z = mix(z, pivot.z + (z - pivot.z) * shrink, hs);
    }
  }

  float ny = y;
  if (y > 0.06) {
    float legT = min(1.0, (y - 0.06) / 0.88);
    float smoothLen = legT - sin(legT * 6.2831853) / 6.2831853;
    ny = y + (uLegs - 1.0) * 0.48 * smoothLen;
  }

  float nx = x;
  float nz = z;

  float wDelta = uWeight - 1.0;
  if (abs(wDelta) > 0.0005) {
    float torsoBand = smoothstep(0.84, 0.96, y) * (1.0 - smoothstep(1.38, 1.49, y));
    float armSplitX = mix(0.245, 0.175, clamp((y - 0.95) / 0.42, 0.0, 1.0));
    float torsoMask = 1.0 - smoothstep(armSplitX - 0.025, armSplitX + 0.035, abs(x));
    float bellyFocus = exp(-pow((y - 1.06) / 0.16, 2.0));
    float torsoW = torsoBand * torsoMask;
    nx *= 1.0 + wDelta * (0.20 + 0.06 * bellyFocus) * torsoW;
    nz *= 1.0 + wDelta * ((z > 0.0 ? 0.24 : 0.22) + 0.08 * bellyFocus) * torsoW;

    float armMask = (1.0 - torsoMask) * smoothstep(0.84, 1.04, y) * (1.0 - smoothstep(1.42, 1.50, y));
    if (armMask > 0.001) {
      float sgnA = x >= 0.0 ? 1.0 : -1.0;
      float at = clamp((y - 0.88) / 0.50, 0.0, 1.0);
      float armCx = sgnA * mix(0.34, 0.17, at);
      float armCz = mix(0.11, -0.025, at);
      float upperArmEnv = smoothstep(0.95, 1.24, y);
      nx = armCx + (nx - armCx) * (1.0 + wDelta * 0.22 * upperArmEnv * armMask) + sgnA * wDelta * 0.022 * armMask;
      nz = armCz + (nz - armCz) * (1.0 + wDelta * 0.22 * upperArmEnv * armMask);
    }

    float legBand = smoothstep(0.11, 0.24, y) * (1.0 - smoothstep(0.85, 0.95, y));
    if (legBand > 0.001) {
      float sgnL = x >= 0.0 ? 1.0 : -1.0;
      float lt = clamp((y - 0.15) / 0.72, 0.0, 1.0);
      float legCx = sgnL * mix(0.124, 0.090, lt);
      float legCz = -0.012;
      float thighFocus = 0.55 + 0.45 * smoothstep(0.42, 0.78, y);
      float scaleL = 1.0 + wDelta * 0.24 * thighFocus * legBand;
      float lx = legCx + (nx - legCx) * scaleL;
      nx = sgnL > 0.0 ? max(0.003, lx) : min(-0.003, lx);
      nz = legCz + (nz - legCz) * scaleL;
    }
  }

  float hipEnv = exp(-pow((y - 0.952) / 0.115, 2.0));
  nx *= 1.0 + (uHips - 1.0) * 0.24 * hipEnv;
  nz *= 1.0 + (uHips - 1.0) * (z < 0.0 ? 0.28 : 0.14) * hipEnv;

  float waistEnv = exp(-pow((y - 1.114) / 0.088, 2.0));
  nx *= 1.0 + (uWaist - 1.0) * 0.26 * waistEnv;
  nz *= 1.0 + (uWaist - 1.0) * 0.20 * waistEnv;

  float chestEnv = exp(-pow((y - 1.291) / 0.086, 2.0));
  float frontW = clamp((z + 0.02) / 0.12, 0.0, 1.0);
  float frontS = frontW * frontW * (3.0 - 2.0 * frontW);
  float lateralMask = exp(-pow((abs(x) - 0.058) / 0.088, 2.0));
  nz += (uBust - 1.0) * 0.058 * chestEnv * frontS * (0.65 + 0.35 * lateralMask);
  nx *= 1.0 + (uBust - 1.0) * 0.11 * chestEnv * frontS;

  float shEnv = clamp((y - 1.04) / 0.34, 0.0, 1.0);
  float shEnvS = shEnv * shEnv * (3.0 - 2.0 * shEnv);
  float neckGuard = 1.0 - clamp((y - 1.48) / 0.07, 0.0, 1.0);
  nx *= 1.0 + (uShoulders - 1.0) * 0.22 * shEnvS * neckGuard;

  // 7. Soft-body elastic glute jiggle waves (zero CPU cost, live normals & shadows!)
  float backMask = smoothstep(0.025, -0.045, z);
  if (backMask > 0.001) {
    float wL = exp(-pow((x - 0.078) / 0.114, 2.0) - pow((y - 0.948) / 0.120, 2.0) - pow((z + 0.100) / 0.120, 2.0)) * backMask;
    float wR = exp(-pow((x + 0.078) / 0.114, 2.0) - pow((y - 0.948) / 0.120, 2.0) - pow((z + 0.100) / 0.120, 2.0)) * backMask;
    nx += uGluteJiggleL.x * wL + uGluteJiggleR.x * wR;
    ny += uGluteJiggleL.y * wL + uGluteJiggleR.y * wR;
    nz += uGluteJiggleL.z * wL + uGluteJiggleR.z * wR;
  }

  vec3 worldP = vec3(nx * uHeight, ny * uHeight, nz * uHeight);
  worldP = clApplySquish(worldP, uSquishCenter0, uSquishDisp0, uSquishNorm0, uSquishAxis0, uSquishParams0);
  worldP = clApplySquish(worldP, uSquishCenter1, uSquishDisp1, uSquishNorm1, uSquishAxis1, uSquishParams1);
  worldP = clApplySquish(worldP, uSquishCenter2, uSquishDisp2, uSquishNorm2, uSquishAxis2, uSquishParams2);
  return worldP;
}
`;

/**
 * Shared 1:1 CPU mirror of GLSL clApplySquish() so MannequinCollider stays seamlessly coupled
 * with volume-preserving indentations, rim bulges, pinch crests & traveling rebound waves!
 */
export function evalSquishOffsetCPU(px, py, pz, s, out) {
  const rad = s.radius;
  if (!s.active || rad < 0.001) { out.x = 0; out.y = 0; out.z = 0; return false; }
  const dx = px - s.center.x, dy = py - s.center.y, dz = pz - s.center.z;
  const dist2 = dx * dx + dy * dy + dz * dz;
  const r2 = rad * rad;
  if (dist2 > r2 * 8.5) { out.x = 0; out.y = 0; out.z = 0; return false; }

  const w = Math.exp(-dist2 / r2);
  let ox = s.disp.x * w;
  let oy = s.disp.y * w;
  let oz = s.disp.z * w;

  const nx = s.normal.x, ny = s.normal.y, nz = s.normal.z;
  const dn = dx * nx + dy * ny + dz * nz;
  const tx = dx - nx * dn, ty = dy - ny * dn, tz = dz - nz * dn;
  const rNorm = Math.sqrt(Math.max(0, dist2)) / rad;
  const pressDepth = s.disp.x * nx + s.disp.y * ny + s.disp.z * nz;
  const bArg = (rNorm - 1.12) / 0.56;
  const bulgeRing = Math.exp(-(bArg * bArg));
  const nPush = -pressDepth * 0.44 * bulgeRing;
  ox += nx * nPush; oy += ny * nPush; oz += nz * nPush;

  const tLen = Math.hypot(tx, ty, tz);
  if (tLen > 0.0005) {
    const tPush = (-pressDepth * 0.16 * bulgeRing) / tLen;
    ox += tx * tPush; oy += ty * tPush; oz += tz * tPush;
  }

  const pinch = s.pinch;
  if (Math.abs(pinch) > 0.0005) {
    const ax = s.axis.x, ay = s.axis.y, az = s.axis.z;
    const across = tx * ax + ty * ay + tz * az;
    const avx = ax * across, avy = ay * across, avz = az * across;
    const k1 = pinch * 0.54 * w;
    const k2 = pinch * 0.16 * w;
    ox -= avx * k1 + (tx - avx) * k2;
    oy -= avy * k1 + (ty - avy) * k2;
    oz -= avz * k1 + (tz - avz) * k2;
    const rArg = across / (rad * 0.56);
    const ridgeW = w * Math.exp(-(rArg * rArg));
    const rPush = pinch * 0.017 * ridgeW;
    ox += nx * rPush; oy += ny * rPush; oz += nz * rPush;
  }

  const waveAmp = s.waveAmp || 0;
  if (Math.abs(waveAmp) > 0.0001) {
    const ss = Math.max(0, Math.min(1, rNorm / 0.35));
    const smoothS = ss * ss * (3 - 2 * ss);
    const waveEnv = Math.exp(-dist2 / (r2 * 2.8)) * smoothS;
    const ripple = Math.cos(rNorm * 3.8 - (s.wavePhase || 0)) * waveAmp * waveEnv;
    ox += nx * ripple; oy += ny * ripple; oz += nz * ripple;
  }

  out.x = ox; out.y = oy; out.z = oz;
  return true;
}

/**
 * Anatomical regional soft-tissue compliance map:
 * Plush fleshy zones (hips/glutes, upper thighs, front bust, soft abdomen) sink deeper & bounce slower;
 * bony/joint zones (head, clavicles, shins, forearms) stay firm & tight.
 */
export function evalRegionalSoftness(point, avatar) {
  const h = Math.max(0.85, avatar.height || 1.0);
  const wSoft = 1.0 + Math.max(-0.22, Math.min(0.32, (avatar.weight || 1.0) - 1.0)) * 0.48;
  const legOff = ((avatar.legs || 1.0) - 1.0) * 0.42;
  const x = point.x / h;
  const y = (point.y / h) - (point.y > 0.90 * h ? legOff : legOff * Math.max(0, point.y / (0.90 * h)));
  const z = point.z / h;
  const ax = Math.abs(x);

  // Head / neck / feet / forearms / lower shins -> firm sculpted feel
  if (y > 1.47) return { softness: 0.36, kMul: 1.95, cMul: 1.75, radius: 0.062 };
  if (y < 0.46) return { softness: 0.40, kMul: 1.85, cMul: 1.65, radius: 0.064 };
  if (ax > 0.21) return { softness: 0.62 * wSoft, kMul: 1.35 / wSoft, cMul: 1.25, radius: 0.068 };

  // Glutes / hips (plush softest elastic bounce)
  if (y >= 0.84 && y <= 1.04 && z < 0.02) {
    return { softness: 1.32 * wSoft, kMul: 0.72 / wSoft, cMul: 0.74, radius: 0.122 };
  }
  // Front bust (soft & bouncy)
  if (y >= 1.22 && y <= 1.37 && z > 0.025 && ax < 0.15) {
    return { softness: 1.26 * wSoft, kMul: 0.76 / wSoft, cMul: 0.76, radius: 0.106 };
  }
  // Upper thighs (soft cushion)
  if (y >= 0.64 && y < 0.88 && ax < 0.19) {
    return { softness: 1.15 * wSoft, kMul: 0.84 / wSoft, cMul: 0.84, radius: 0.108 };
  }
  // Soft abdomen & waist flanks
  if (y >= 1.02 && y < 1.22) {
    return { softness: (z > 0.01 ? 1.12 : 0.86) * wSoft, kMul: (z > 0.01 ? 0.88 : 1.12) / wSoft, cMul: 0.90, radius: 0.105 };
  }
  // Calves / upper back / shoulders
  return { softness: 0.80 * wSoft, kMul: 1.16 / wSoft, cMul: 1.12, radius: 0.088 };
}

export function createBodyUniforms(avatar) {
  return {
    uHeight:        { value: avatar.height },
    uWeight:        { value: avatar.weight ?? 1.0 },
    uBust:          { value: avatar.bust },
    uWaist:         { value: avatar.waist },
    uHips:          { value: avatar.hips },
    uShoulders:     { value: avatar.shoulders },
    uLegs:          { value: avatar.legs },
    uHideBlankHead: { value: 0.0 },
    uGluteJiggleL:  { value: new THREE.Vector3() },
    uGluteJiggleR:  { value: new THREE.Vector3() },
    uSquishCenter0: { value: new THREE.Vector3() },
    uSquishDisp0:   { value: new THREE.Vector3() },
    uSquishNorm0:   { value: new THREE.Vector3(0, 0, 1) },
    uSquishAxis0:   { value: new THREE.Vector3(1, 0, 0) },
    uSquishParams0: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSquishCenter1: { value: new THREE.Vector3() },
    uSquishDisp1:   { value: new THREE.Vector3() },
    uSquishNorm1:   { value: new THREE.Vector3(0, 0, 1) },
    uSquishAxis1:   { value: new THREE.Vector3(1, 0, 0) },
    uSquishParams1: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSquishCenter2: { value: new THREE.Vector3() },
    uSquishDisp2:   { value: new THREE.Vector3() },
    uSquishNorm2:   { value: new THREE.Vector3(0, 0, 1) },
    uSquishAxis2:   { value: new THREE.Vector3(1, 0, 0) },
    uSquishParams2: { value: new THREE.Vector4(0, 0, 0, 0) },
    // Seamless GPU Fresnel hosiery foot sock & pantyhose waist brief (synced 1:1 with XPBD leg tubes!)
    uHosieryMode:        { value: 0.0 }, // 0=off, 1=foot sock (thigh/knee high), 2=foot + pantyhose waist brief
    uHosieryColor:       { value: new THREE.Color(0x111318) },
    uHosieryCenterAlpha: { value: 0.28 },
    uHosieryEdgeAlpha:   { value: 0.88 },
    uHosieryGloss:       { value: 0.25 },
    uHosieryPattern:     { value: 0.0 }, // 0=smooth, 1=ribbed, 2=fishnet
  };
}

export function attachBodyDeformShader(material, uniforms, isDepth = false) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_DEFORM_FUNC}${isDepth ? '' : '\nvarying vec3 vClOrigPos;'}`);

    if (!isDepth) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        vClOrigPos = position;
        vec3 baseNrm = normalize(normal);
        vec3 refUp = abs(baseNrm.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(refUp, baseNrm));
        vec3 t2 = normalize(cross(baseNrm, t1));
        float eps = 0.003;
        vec3 dp0 = clDeformPos(position);
        vec3 dp1 = clDeformPos(position + t1 * eps) - dp0;
        vec3 dp2 = clDeformPos(position + t2 * eps) - dp0;
        vec3 objectNormal = normalize(cross(dp1, dp2));
        if (dot(objectNormal, baseNrm) < 0.0) objectNormal = -objectNormal;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif
        `
      );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vClOrigPos;
          uniform float uHosieryMode;
          uniform vec3 uHosieryColor;
          uniform float uHosieryCenterAlpha;
          uniform float uHosieryEdgeAlpha;
          uniform float uHosieryGloss;
          uniform float uHosieryPattern;
          `
        )
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
          if (uHosieryMode > 0.5) {
            float hy = vClOrigPos.y;
            float hx = abs(vClOrigPos.x);
            // Foot sock (y=0.0..0.098): smoothly tucks right beneath XPBD ankle cuff with zero seam!
            float footMask = (1.0 - smoothstep(0.082, 0.100, hy)) * (1.0 - smoothstep(0.20, 0.25, hx));
            // Pantyhose high-waist brief (only when uHosieryMode > 1.5 = full tights!)
            float briefMask = 0.0;
            float waistband = 0.0;
            if (uHosieryMode > 1.5) {
              float armSplit = mix(0.245, 0.185, clamp((hy - 0.92) / 0.30, 0.0, 1.0));
              float torsoOnly = 1.0 - smoothstep(armSplit - 0.025, armSplit + 0.015, hx);
              // Covers seamlessly from upper-thigh overlap (0.80) up to natural waist (1.055)
              briefMask = smoothstep(0.79, 0.825, hy) * (1.0 - smoothstep(1.042, 1.058, hy)) * torsoOnly;
              waistband = smoothstep(1.012, 1.024, hy) * (1.0 - smoothstep(1.044, 1.056, hy)) * torsoOnly;
            }
            float hMask = clamp(max(footMask, briefMask), 0.0, 1.0);
            if (hMask > 0.002) {
              float ndotv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
              float fres = pow(1.0 - ndotv, 1.72);
              float hAlpha = mix(uHosieryCenterAlpha, uHosieryEdgeAlpha, fres);
              // Subtle reinforced sheer density on toes & waistband just like real luxury tights
              float toeReinforce = footMask * smoothstep(0.085, 0.145, vClOrigPos.z) * 0.22;
              hAlpha = clamp(hAlpha + toeReinforce + waistband * 0.34 + briefMask * 0.10, 0.0, 0.98);
              if (uHosieryPattern > 1.5) {
                // Luxury couture fishnet always pairs with a clean sheer-matte reinforced foot sock & panty brief (zero stretched stripes!)
                float footSheer = footMask * clamp(0.44 + 0.38 * fres + toeReinforce * 1.4, 0.0, 0.92);
                float briefSheer = briefMask * clamp(0.56 + 0.32 * fres + waistband * 0.35, 0.0, 0.95);
                hAlpha = max(footSheer, briefSheer);
              } else if (uHosieryPattern > 0.5) {
                float rib = 0.5 + 0.5 * sin((vClOrigPos.x + vClOrigPos.z) * 260.0);
                hAlpha = clamp(hAlpha * (0.86 + 0.20 * rib), 0.0, 0.98);
              }
              float blend = hMask * hAlpha;
              // Real Beer-Lambert nylon tint over underlying porcelain/natural skin tone
              vec3 nylonTint = uHosieryColor * (0.88 + 0.18 * (1.0 - fres));
              diffuseColor.rgb = mix(diffuseColor.rgb, nylonTint, blend);
              // Crisp glossy nylon sheen highlight along shin/instep curvature
              float targetRough = mix(0.52, 0.15, uHosieryGloss);
              roughnessFactor = mix(roughnessFactor, targetRough, hMask * (0.65 + 0.35 * fres));
            }
          }
          #include <lights_physical_fragment>
          `
        );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed = clDeformPos(position);'
    );
  };
  material.customProgramCacheKey = () => (isDepth ? 'cl_body_depth_v5' : 'cl_body_pbr_v5');
}

export function updateBodyUniforms(uniforms, avatar, vrmReady = false, sculptReady = false) {
  uniforms.uHeight.value = avatar.height;
  uniforms.uWeight.value = avatar.weight ?? 1.0;
  uniforms.uBust.value = avatar.bust;
  uniforms.uWaist.value = avatar.waist;
  uniforms.uHips.value = avatar.hips;
  uniforms.uShoulders.value = avatar.shoulders;
  uniforms.uLegs.value = avatar.legs;
  uniforms.uHideBlankHead.value = (avatar.headMode === 'vrm_head' && vrmReady)
    ? 2.0
    : ((avatar.headMode === 'sculpt' && sculptReady) ? 1.0 : 0.0);
}

/**
 * Paint a crisp 512x512 stylized radial iris eyeball texture with catchlights!
 */
export function createIrisCanvasTexture(irisId = 'amber') {
  const spec = IRIS_COLORS[irisId] || IRIS_COLORS.amber;
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const cx = size / 2, cy = size / 2;

  // Soft warm sclera ivory
  ctx.fillStyle = '#f2f0ec';
  ctx.fillRect(0, 0, size, size);

  // Subtle sclera ambient rim
  const scleraShade = ctx.createRadialGradient(cx, cy, size * 0.22, cx, cy, size * 0.50);
  scleraShade.addColorStop(0, 'rgba(255,255,255,0)');
  scleraShade.addColorStop(1, 'rgba(180,175,172,0.45)');
  ctx.fillStyle = scleraShade;
  ctx.fillRect(0, 0, size, size);

  // Outer limbal ring
  const irisR = size * 0.245;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = spec.ring;
  ctx.fill();

  // Rich radial iris gradient
  const ig = ctx.createRadialGradient(cx, cy + irisR * 0.14, irisR * 0.12, cx, cy, irisR * 0.96);
  ig.addColorStop(0, spec.ring);
  ig.addColorStop(0.36, spec.color);
  ig.addColorStop(0.84, spec.color);
  ig.addColorStop(1, spec.ring);
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.93, 0, Math.PI * 2);
  ctx.fillStyle = ig;
  ctx.fill();

  // Delicate iris fibers
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ctx.rotate((Math.PI * 2) / 64);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(-1.5, irisR * 0.34, 3, irisR * 0.56);
  }
  ctx.restore();

  // Glossy pupil
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = '#09090d';
  ctx.fill();

  // Soft lower iris jewel reflection
  const gem = ctx.createRadialGradient(cx, cy + irisR * 0.52, 2, cx, cy + irisR * 0.52, irisR * 0.42);
  gem.addColorStop(0, 'rgba(255,255,255,0.42)');
  gem.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(cx, cy + irisR * 0.46, irisR * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = gem;
  ctx.fill();

  // Dual crisp studio catchlights!
  ctx.beginPath();
  ctx.ellipse(cx - irisR * 0.36, cy - irisR * 0.34, irisR * 0.19, irisR * 0.15, -0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + irisR * 0.34, cy + irisR * 0.30, irisR * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paint a sleek 1024x1024 facial makeup CanvasTexture directly onto SculptHead's front-centered UV!
 * UV mapping: u = 0.5 + atan2(x, z) / (2*pi) (0.5 front center), v = (y - 1.588) / 0.220 (top-down canvas invert!).
 */
export function createFaceMakeupCanvas() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 1024;
  return cv;
}

export function paintFaceMakeupTexture(canvas, avatar) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const skinSpec = SKIN_FINISHES[avatar.skin] || SKIN_FINISHES.porcelain;
  const lipSpec = LIP_COLORS[avatar.lip] || LIP_COLORS.rose;
  const hairSpec = HAIR_COLORS[avatar.hairColor] || HAIR_COLORS.black;

  // Fill base skin color so seamless everywhere!
  ctx.fillStyle = `#${skinSpec.color.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, W, H);

  // Helper: map physical front coords (x in m, y in m) -> canvas pixel (note flipY=true in Three.js!)
  const toUV = (x, y) => {
    const u = 0.5 + Math.atan2(x, 0.084) / (Math.PI * 2);
    const v = (y - 1.588) / 0.220;
    return [u * W, (1.0 - v) * H];
  };

  // 1. Soft radial cheek blush (glTF flipY=false -> canvas row y = (1 - v) * H!)
  if (skinSpec.blushAlpha > 0.01) {
    for (const s of [-1, 1]) {
      const [bx, by] = toUV(s * 0.036, 1.664);
      const rg = ctx.createRadialGradient(bx, by, 4, bx, by, 62);
      rg.addColorStop(0, `rgba(232,126,132,${skinSpec.blushAlpha})`);
      rg.addColorStop(1, 'rgba(232,126,132,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(bx, by, 62, 42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const [nx, ny] = toUV(0, 1.664);
    const ng = ctx.createRadialGradient(nx, ny, 2, nx, ny, 20);
    ng.addColorStop(0, `rgba(228,132,132,${skinSpec.blushAlpha * 0.42})`);
    ng.addColorStop(1, 'rgba(228,132,132,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(nx, ny, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Soft eyelid eyeshadow / ambient lash shade
  for (const s of [-1, 1]) {
    const [ex, ey] = toUV(s * 0.0273 * avatar.eyeSpacing, 1.696);
    const eg = ctx.createRadialGradient(ex, ey, 4, ex, ey, 38);
    const shCol = avatar.skin === 'obsidian' ? '0,0,0' : '155,105,112';
    eg.addColorStop(0, `rgba(${shCol},0.28)`);
    eg.addColorStop(1, `rgba(${shCol},0)`);
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 42, 22, s * -avatar.eyeSlant * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Delicate arched eyebrows tinted to match hair
  const archLift = avatar.browArch * 0.0065;
  ctx.strokeStyle = avatar.hairColor === 'match' ? (avatar.skin === 'obsidian' ? '#7a8090' : '#6c707a') : hairSpec.brow;
  ctx.lineCap = 'round';
  ctx.globalAlpha = avatar.skin === 'obsidian' ? 0.62 : 0.84;
  for (const s of [-1, 1]) {
    const [x0, y0] = toUV(s * 0.012 * avatar.eyeSpacing, 1.711);
    const [xm, ym] = toUV(s * 0.027 * avatar.eyeSpacing, 1.7155 + archLift);
    const [x1, y1] = toUV(s * 0.043 * avatar.eyeSpacing, 1.7115 + archLift * 0.35);
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(xm, ym, x1, y1);
    ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(xm, ym);
    ctx.lineTo(x1 + s * 6, y1 + 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  // 4. Sculpted glossy Cupid's-bow lips
  if (lipSpec.color && lipSpec.alpha > 0) {
    const lipScale = 0.90 + avatar.lipFull * 0.34;
    const [lx, ly] = toUV(0, 1.637);
    const lw = 38;
    const lhU = 12 * lipScale;
    const lhL = 15 * lipScale;

    ctx.save();
    ctx.translate(lx, ly);

    // Subtle soft lip border halo so lips blend naturally into porcelain skin
    ctx.globalAlpha = lipSpec.alpha * 0.35;
    ctx.fillStyle = lipSpec.color;
    ctx.beginPath();
    ctx.ellipse(0, 2, lw * 1.12, (lhU + lhL) * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper lip (Cupid's bow)
    ctx.globalAlpha = lipSpec.alpha;
    ctx.fillStyle = lipSpec.color;
    ctx.beginPath();
    ctx.moveTo(-lw, 1);
    ctx.bezierCurveTo(-lw * 0.52, -lhU * 1.15, -lw * 0.22, -lhU * 1.25, 0, -lhU * 0.60);
    ctx.bezierCurveTo(lw * 0.22, -lhU * 1.25, lw * 0.52, -lhU * 1.15, lw, 1);
    ctx.quadraticCurveTo(0, 4.5, -lw, 1);
    ctx.fill();

    // Lower plump lip
    ctx.beginPath();
    ctx.moveTo(-lw * 0.94, 2);
    ctx.quadraticCurveTo(0, lhL * 1.68, lw * 0.94, 2);
    ctx.quadraticCurveTo(0, 5, -lw * 0.94, 2);
    ctx.fill();

    // Subtle soft parting line
    ctx.globalAlpha = lipSpec.alpha * 0.52;
    ctx.strokeStyle = '#3b151c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.95, 1.5);
    ctx.quadraticCurveTo(0, 4.8, lw * 0.95, 1.5);
    ctx.stroke();

    // Gloss highlight on lower lip center
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#fff5f5';
    ctx.beginPath();
    ctx.ellipse(0, lhL * 0.58, lw * 0.36, lhL * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Create upper curved lash-liner wing hugging the almond eyeball!
 */
export function buildEyelashWing(sideSign) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = sideSign * ((t - 0.5) * 0.023);
    const arch = Math.sin(t * Math.PI) * 0.0078;
    const wing = t > 0.74 ? (t - 0.74) * 0.012 : 0;
    pts.push(new THREE.Vector3(x, 0.0012 + arch + wing, 0.0052 - Math.abs(t - 0.5) * 0.0042));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 14, 0.00135, 6, false);
  const mat = new THREE.MeshStandardMaterial({ color: 0x16141a, roughness: 0.48, metalness: 0.04 });
  const m = new THREE.Mesh(geo, mat);
  return m;
}

function normalizeLoadedAvatar(parsed) {
  const merged = { ...DEFAULT_AVATAR, ...parsed };
  if (LEGACY_SKIN_ALIAS[merged.skin]) merged.skin = LEGACY_SKIN_ALIAS[merged.skin];
  if (!SKIN_FINISHES[merged.skin]) merged.skin = DEFAULT_AVATAR.skin;
  if (typeof merged.weight !== 'number' || Number.isNaN(merged.weight)) merged.weight = 1.0;
  return merged;
}

export function loadSavedAvatar() {
  // Priority 1: URL hash (#avatar=...) share link
  try {
    const hash = window.location.hash || '';
    const m = hash.match(/avatar=([^&]+)/);
    if (m && m[1]) {
      const parsed = JSON.parse(decodeURIComponent(atob(m[1])));
      if (parsed && typeof parsed === 'object') return normalizeLoadedAvatar(parsed);
    }
  } catch {}
  // Priority 2: localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return normalizeLoadedAvatar(parsed);
    }
  } catch {}
  return { ...DEFAULT_AVATAR };
}

export function saveAvatar(avatar) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(avatar)); } catch {}
}

export function buildAvatarShareUrl(avatar, extra = {}) {
  const payload = btoa(encodeURIComponent(JSON.stringify({ ...avatar, ...extra })));
  const url = new URL(window.location.href);
  url.hash = `avatar=${payload}`;
  return url.toString();
}

export function randomizeAvatar(current) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const r = (lo, hi) => Math.round((lo + Math.random() * (hi - lo)) * 100) / 100;
  return {
    ...current,
    headMode: current.headMode || 'blank',
    skin: pick(['porcelain', 'fair', 'ivory', 'peach', 'honey', 'bronze', 'cocoa']),
    hair: current.hair || 'none',
    hairColor: pick(['black', 'brown', 'blonde', 'silver', 'sakura']),
    iris: pick(Object.keys(IRIS_COLORS)),
    lip: pick(['nude', 'rose', 'ruby', 'berry']),
    height: r(0.91, 1.08),
    weight: r(0.86, 1.24),
    bust: r(0.84, 1.32),
    waist: r(0.78, 1.18),
    hips: r(0.88, 1.28),
    shoulders: r(0.90, 1.12),
    legs: r(0.92, 1.12),
    slimFace: r(0.05, 0.85),
    chinSharp: r(0.0, 0.70),
    cheekFull: r(0.0, 0.60),
    noseHeight: r(0.10, 0.75),
    lipFull: r(0.10, 0.85),
    browArch: r(0.0, 0.80),
    eyeSize: r(0.88, 1.18),
    eyeSpacing: r(0.92, 1.10),
    eyeSlant: r(-0.12, 0.24),
  };
}
