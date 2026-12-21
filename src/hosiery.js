import * as THREE from 'three';
import { ClothPiece } from './cloth-engine.js?v=63';

/**
 * ClothLab 3D — Haute Couture Hosiery & Sheer Nylon Physics Engine
 *
 * Independent layering system worn cleanly underneath ALL 9 garments (or standalone):
 *  - Real Beer-Lambert view-dependent Fresnel denier translucency (15D / 40D / 80D / Glossy / Fishnet)
 *  - Exact 24-sector anatomical leg SDF shrink-wrap (±2mm contour hugging, zero kneecap/ankle clipping)
 *  - Authentic Lycra hoop tension: slicing with 3D Scissors snaps open oval nylon tears exposing skin;
 *    Grab Cloth rips tears wider; releasing Thigh-High / Knee-High cuff rings glides stockings into
 *    3D accordion folds around the calf & ankle (especially crisp in 0.22x bullet-time!).
 */

export const HOSIERY_STYLES = [
  { id: 'none',       labelKey: 'hosNone',      name: '无丝袜' },
  { id: 'thigh_high', labelKey: 'hosThighHigh', name: '过膝长袜' },
  { id: 'tights',     labelKey: 'hosTights',    name: '连裤丝袜' },
  { id: 'knee_high',  labelKey: 'hosKneeHigh',  name: '中筒小腿袜' },
];

export const HOSIERY_COLORS = [
  { id: 'black',    labelKey: 'hosColBlack',    name: '经典黑丝', hex: 0x101218, sheenHex: 0x5c6b82, swatch: 'radial-gradient(circle at 35% 30%, #3a404d 0%, #14171f 62%, #06070a 100%)' },
  { id: 'mocha',    labelKey: 'hosColMocha',    name: '焦糖深咖', hex: 0x3b2319, sheenHex: 0x996d57, swatch: 'radial-gradient(circle at 35% 30%, #6d4635 0%, #3e251b 62%, #1d100b 100%)' },
  { id: 'burgundy', labelKey: 'hosColBurgundy', name: '酒红丝绒', hex: 0x501122, sheenHex: 0xb04864, swatch: 'radial-gradient(circle at 35% 30%, #8c2640 0%, #521324 62%, #24060e 100%)' },
  { id: 'taupe',    labelKey: 'hosColTaupe',    name: '雾灰紫',   hex: 0x3b374a, sheenHex: 0x948eb0, swatch: 'radial-gradient(circle at 35% 30%, #6a6482 0%, #3e3a4d 62%, #1e1c26 100%)' },
  { id: 'ivory',    labelKey: 'hosColIvory',    name: '象牙白丝', hex: 0xeef1f7, sheenHex: 0xffffff, swatch: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #e7ebf2 62%, #c4ccd9 100%)' },
];

export const HOSIERY_FINISHES = [
  {
    id: '15d', labelKey: 'hosFin15d', name: '15D 透肤',
    centerAlpha: 0.23, edgeAlpha: 0.87, fresnelExp: 1.75,
    gloss: 0.34, roughness: 0.42, clearcoat: 0.24, sheen: 0.62, pattern: 'smooth',
  },
  {
    id: '40d', labelKey: 'hosFin40d', name: '40D 经典',
    centerAlpha: 0.50, edgeAlpha: 0.94, fresnelExp: 1.65,
    gloss: 0.26, roughness: 0.46, clearcoat: 0.18, sheen: 0.56, pattern: 'smooth',
  },
  {
    id: '80d', labelKey: 'hosFin80d', name: '80D 哑光',
    centerAlpha: 0.82, edgeAlpha: 0.99, fresnelExp: 1.55,
    gloss: 0.10, roughness: 0.64, clearcoat: 0.06, sheen: 0.72, pattern: 'smooth',
  },
  {
    id: 'glossy', labelKey: 'hosFinGlossy', name: '丝光油亮',
    centerAlpha: 0.34, edgeAlpha: 0.92, fresnelExp: 1.68,
    gloss: 0.96, roughness: 0.17, clearcoat: 0.88, sheen: 0.92, pattern: 'smooth',
  },
  {
    id: 'fishnet', labelKey: 'hosFinFishnet', name: '菱格渔网',
    centerAlpha: 0.88, edgeAlpha: 0.98, fresnelExp: 1.40,
    gloss: 0.30, roughness: 0.48, clearcoat: 0.18, sheen: 0.45, pattern: 'fishnet',
  },
];

const texCache = new Map();

function getMicroNylonBump() {
  if (texCache.has('nylon_bump')) return texCache.get('nylon_bump');
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  // Subtle micro-denier knit ribs (horizontal course + vertical wale)
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = (y % 4 === 0) ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, 0, 1, size);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 28);
  tex.needsUpdate = true;
  texCache.set('nylon_bump', tex);
  return tex;
}

function getFishnetAlphaMap() {
  if (texCache.has('fishnet_alpha')) return texCache.get('fishnet_alpha');
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Crisp luxury micro-diamond knit mesh
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.stroke();
  }
  // Tiny reinforcement knot dots at diamond intersections
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y <= size; y += step * 0.5) {
    const rowShift = (Math.round(y / (step * 0.5)) % 2) * (step * 0.5);
    for (let x = rowShift; x <= size; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 4.5);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  texCache.set('fishnet_alpha', tex);
  return tex;
}

export function getHosierySpec(config) {
  const style = HOSIERY_STYLES.find((s) => s.id === config?.style) || HOSIERY_STYLES[0];
  const color = HOSIERY_COLORS.find((c) => c.id === config?.color) || HOSIERY_COLORS[0];
  const finish = HOSIERY_FINISHES.find((f) => f.id === config?.finish) || HOSIERY_FINISHES[0];
  return { style, color, finish };
}

/**
 * Sync the mannequin GPU foot-sock & pantyhose-brief shader uniforms 1:1 with active hosiery settings.
 */
export function syncBodyHosieryUniforms(bodyUniforms, config) {
  if (!bodyUniforms || !bodyUniforms.uHosieryMode) return;
  const { style, color, finish } = getHosierySpec(config);
  if (style.id === 'none') {
    bodyUniforms.uHosieryMode.value = 0.0;
    return;
  }
  bodyUniforms.uHosieryMode.value = style.id === 'tights' ? 2.0 : 1.0;
  bodyUniforms.uHosieryColor.value.setHex(color.hex);
  bodyUniforms.uHosieryCenterAlpha.value = finish.centerAlpha;
  bodyUniforms.uHosieryEdgeAlpha.value = finish.edgeAlpha;
  bodyUniforms.uHosieryGloss.value = finish.gloss;
  bodyUniforms.uHosieryPattern.value = finish.pattern === 'fishnet' ? 2.0 : 0.0;
}

/**
 * Create a physically-based Fresnel sheer nylon material for the XPBD leg stockings.
 */
export function makeHosieryMaterial(config, envMap = null) {
  const { style, color, finish } = getHosierySpec(config);
  const isFishnet = finish.pattern === 'fishnet';
  const hasCuffWelt = style.id === 'thigh_high' || style.id === 'knee_high';

  const mat = new THREE.MeshPhysicalMaterial({
    color: color.hex,
    roughness: finish.roughness,
    metalness: finish.gloss > 0.7 ? 0.06 : 0.01,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: finish.gloss > 0.7 ? 0.14 : 0.34,
    sheen: finish.sheen,
    sheenRoughness: finish.gloss > 0.7 ? 0.24 : 0.48,
    sheenColor: new THREE.Color(color.sheenHex),
    bumpMap: getMicroNylonBump(),
    bumpScale: isFishnet ? 0.0022 : 0.0010,
    alphaMap: isFishnet ? getFishnetAlphaMap() : null,
    alphaTest: isFishnet ? 0.24 : 0.0,
    transparent: !isFishnet,
    opacity: 1.0,
    depthWrite: isFishnet,
    side: THREE.DoubleSide,
    envMap,
    envMapIntensity: finish.gloss > 0.7 ? 0.85 : 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const hUniforms = {
    uHosCenterAlpha: { value: finish.centerAlpha },
    uHosEdgeAlpha:   { value: finish.edgeAlpha },
    uHosFresnelExp:  { value: finish.fresnelExp },
    uHosGloss:       { value: finish.gloss },
    uHosHasWelt:     { value: hasCuffWelt ? 1.0 : 0.0 },
    uHosIsFishnet:   { value: isFishnet ? 1.0 : 0.0 },
  };
  mat.userData.hosieryUniforms = hUniforms;
  mat.userData.baseRoughness = finish.roughness;
  mat.userData.baseClearcoat = finish.clearcoat;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHosUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvHosUv = uv;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vHosUv;
        uniform float uHosCenterAlpha;
        uniform float uHosEdgeAlpha;
        uniform float uHosFresnelExp;
        uniform float uHosGloss;
        uniform float uHosHasWelt;
        uniform float uHosIsFishnet;
        `
      )
      .replace(
        '#include <alphatest_fragment>',
        /* glsl */ `
        if (uHosIsFishnet > 0.5 && uHosHasWelt > 0.5 && vHosUv.y > 0.93) {
          diffuseColor.a = max(diffuseColor.a, 0.95);
        }
        #include <alphatest_fragment>
        `
      )
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        {
          float hNdotV = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
          float hFres = pow(1.0 - hNdotV, uHosFresnelExp);
          // Architectural double-band top welt cuff for Thigh-High & Knee-High stockings
          float welt = 0.0;
          if (uHosHasWelt > 0.5) {
            float topBand = smoothstep(0.925, 0.945, vHosUv.y);
            float stripeGap = 1.0 - 0.35 * smoothstep(0.956, 0.962, vHosUv.y) * (1.0 - smoothstep(0.966, 0.972, vHosUv.y));
            welt = topBand * stripeGap;
          }
          if (uHosIsFishnet < 0.5) {
            float hAlpha = mix(uHosCenterAlpha, uHosEdgeAlpha, hFres);
            hAlpha = clamp(hAlpha + welt * 0.38, 0.05, 0.99);
            // Slight ankle feather over bottom 3% so tube melts invisibly into GPU foot sock
            float ankleFeather = smoothstep(0.0, 0.032, vHosUv.y);
            diffuseColor.a *= hAlpha * mix(0.68, 1.0, ankleFeather);
          } else if (welt > 0.25) {
            // Solid knit welt band at top of fishnet stockings
            diffuseColor.a = max(diffuseColor.a, 0.92);
          }
          // Subtle sheer stretch-lightening at center + glossy specular along front curvature
          diffuseColor.rgb *= mix(1.08, 0.86, hFres);
          if (uHosGloss > 0.5) {
            // Luminous oil-sheen front shin ribbon
            float shinGlow = pow(hNdotV, 4.0) * 0.14 * uHosGloss;
            totalEmissiveRadiance += diffuseColor.rgb * shinGlow + vec3(0.028, 0.030, 0.038) * shinGlow;
          }
          roughnessFactor = mix(roughnessFactor, 0.14, uHosGloss * (0.35 + 0.65 * hFres) * (1.0 - welt * 0.5));
        }
        #include <lights_physical_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => `cl_hosiery_v1_${isFishnet ? 'net' : 'sheer'}`;
  return mat;
}

function buildTubularConstraints(positions, cols, rows, hoopShrink = 0.962, vertShrink = 0.992) {
  const dist = (a, b) => {
    const a3 = a * 3, b3 = b * 3;
    return Math.hypot(
      positions[a3] - positions[b3],
      positions[a3 + 1] - positions[b3 + 1],
      positions[a3 + 2] - positions[b3 + 2],
    );
  };
  const idx = (c, r) => r * cols + ((c + cols) % cols);
  const structural = [];
  const bend = [];

  for (let r = 0; r < rows; r++) {
    // Slightly stronger elastic welt tension on top 2 rows
    const rowShrink = r <= 1 ? hoopShrink * 0.985 : hoopShrink;
    const hComp = r <= 1 ? 0.22 : 0.72;
    for (let c = 0; c < cols; c++) {
      const a = idx(c, r), b = idx(c + 1, r);
      structural.push([a, b, dist(a, b) * rowShrink, hComp]);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = idx(c, r), b = idx(c, r + 1);
      structural.push([a, b, dist(a, b) * vertShrink, 0.85]);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = idx(c, r), b = idx(c + 1, r), d = idx(c, r + 1), e = idx(c + 1, r + 1);
      structural.push([a, e, dist(a, e) * 0.985, 1.35]);
      structural.push([b, d, dist(b, d) * 0.985, 1.35]);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) bend.push([idx(c, r), idx(c + 2, r), dist(idx(c, r), idx(c + 2, r))]);
  }
  for (let r = 0; r < rows - 2; r++) {
    for (let c = 0; c < cols; c++) bend.push([idx(c, r), idx(c, r + 2), dist(idx(c, r), idx(c, r + 2))]);
  }
  return { structural, bend };
}

function buildTubularGeometry(positions, uvs, cols, rows) {
  const indices = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const cn = (c + 1) % cols;
      const a = r * cols + c, b = r * cols + cn, d = (r + 1) * cols + c, e = (r + 1) * cols + cn;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Build Left + Right real-time XPBD elastic stockings conforming to collider's exact 24-sector leg SDF.
 */
export function buildHosiery(collider, config, envMap = null) {
  const { style, finish } = getHosierySpec(config);
  if (style.id === 'none') return null;

  const slicesL = collider.legSlicesL || [];
  const slicesR = collider.legSlicesR || [];
  if (slicesL.length < 4 || slicesR.length < 4) return null;

  const yMin = slicesL[0].y;
  const yMax = slicesL[slicesL.length - 1].y;
  const span = Math.max(0.40, yMax - yMin);

  const yBot = yMin + span * 0.030;
  let yTopRatio = 0.875;
  let rows = 34;
  if (style.id === 'tights') {
    yTopRatio = 0.975;
    rows = 36;
  } else if (style.id === 'knee_high') {
    yTopRatio = 0.545;
    rows = 24;
  }
  const yTop = yMin + span * yTopRatio;
  const cols = 24;
  const clearance = 0.0025;

  const pieces = [];
  const buildOneLeg = (side) => {
    const pos = [];
    const uv = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1); // 0=top cuff, 1=ankle
      const y = yTop + (yBot - yTop) * v;
      for (let c = 0; c < cols; c++) {
        const u = c / cols;
        // Start seam at inner-back so front shin & outer profile stay seamless
        const ang = (side === 'L' ? -Math.PI * 0.75 : Math.PI * 0.75) + u * Math.PI * 2.0;
        const pt = collider.legSurfacePoint(side, y, ang, clearance);
        pos.push(pt.x, pt.y, pt.z);
        uv.push(u, 1.0 - v);
      }
    }

    const geom = buildTubularGeometry(pos, uv, cols, rows);
    const { structural, bend } = buildTubularConstraints(pos, cols, rows, 0.962, 0.992);

    // Bottom ankle ring pinned softly so rolled-down stockings stack into crisp bunched ankle folds
    const fixedIndices = [];
    for (let c = 0; c < cols; c++) fixedIndices.push((rows - 1) * cols + c);

    // Tights also pin top upper-thigh edge seamlessly into GPU pantyhose waist brief
    const fasteners = [];
    if (style.id === 'tights') {
      for (let c = 0; c < cols; c++) fixedIndices.push(c);
    } else {
      // Interactive cuff fastener on outer thigh / calf — releasing glides entire stocking down leg!
      const outerAng = side === 'L' ? Math.PI * 0.5 : -Math.PI * 0.5;
      const anchorPt = collider.legSurfacePoint(side, yTop, outerAng, clearance + 0.004);
      const anchor = [anchorPt.x, anchorPt.y, anchorPt.z];
      const members = [];
      for (let c = 0; c < cols; c++) {
        const i3 = c * 3;
        members.push({
          idx: c,
          offset: [pos[i3] - anchor[0], pos[i3 + 1] - anchor[1], pos[i3 + 2] - anchor[2]],
        });
      }
      fasteners.push({
        id: side === 'L' ? 'hosiery_cuff_l' : 'hosiery_cuff_r',
        label: side === 'L' ? '左腿袜口扣' : '右腿袜口扣',
        side: side === 'L' ? 'left' : 'right',
        anchor,
        ringOffset: [side === 'L' ? 0.042 : -0.042, -0.022, 0.036],
        members,
        bowAnchor: anchor,
        bowIdx: -1,
        bowScale: 0.62,
      });
    }

    const mat = makeHosieryMaterial(config, envMap);
    return new ClothPiece({
      id: side === 'L' ? 'hosiery_L' : 'hosiery_R',
      geometry: geom,
      material: mat,
      structuralPairs: structural,
      bendPairs: bend,
      thickness: 0.0023,
      drag: 0.011,
      friction: 0.24,
      density: finish.pattern === 'fishnet' ? 0.72 : 0.65,
      selfCollide: true,
      exactLegSide: side,
      gravityScale: 0.92,
      windScale: 0.10,
      tearStrainRatio: 1.36,
      isHosiery: true,
      castShadow: finish.pattern === 'fishnet',
      renderOrder: 2,
      fixedIndices,
      fasteners,
    });
  };

  pieces.push(buildOneLeg('L'));
  pieces.push(buildOneLeg('R'));
  return {
    id: `hosiery_${style.id}`,
    style: style.id,
    pieces,
    ribbons: [],
  };
}
