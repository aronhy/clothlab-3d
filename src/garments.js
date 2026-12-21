import * as THREE from 'three';
import { ClothPiece, RibbonTail } from './cloth-engine.js?v=12';

/** Exact radial surface point on the mesh-measured 36-sector torso SDF. */
function torsoSurfacePoint(collider, y, angleRad, clearance = 0.014) {
  const slice = collider.sampleTorsoSlice(y);
  if (!slice) return new THREE.Vector3(Math.sin(angleRad) * (0.14 + clearance), y, Math.cos(angleRad) * (0.10 + clearance));
  const r = collider.sampleTorsoRadiusAt(slice, angleRad) + clearance;
  return new THREE.Vector3((slice.cx ?? 0) + Math.sin(angleRad) * r, y, (slice.cz ?? 0) + Math.cos(angleRad) * r);
}

function buildGridConstraints(positions, cols, rows, wrapU = false, compOverrides = null) {
  const dist = (a, b) => {
    const a3 = a * 3, b3 = b * 3;
    return Math.hypot(
      positions[a3] - positions[b3],
      positions[a3 + 1] - positions[b3 + 1],
      positions[a3 + 2] - positions[b3 + 2],
    );
  };
  const idx = (c, r) => r * cols + (wrapU ? ((c + cols) % cols) : c);
  const structural = [];
  const bend = [];
  const maxC = wrapU ? cols : cols - 1;

  for (let r = 0; r < rows; r++) for (let c = 0; c < maxC; c++) {
    const a = idx(c, r), b = idx(c + 1, r);
    structural.push([a, b, dist(a, b), compOverrides ? compOverrides(c, r, 'h') : 1.0]);
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
    const a = idx(c, r), b = idx(c, r + 1);
    structural.push([a, b, dist(a, b), compOverrides ? compOverrides(c, r, 'v') : 1.0]);
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < maxC; c++) {
    const a = idx(c, r), b = idx(c + 1, r), d = idx(c, r + 1), e = idx(c + 1, r + 1);
    structural.push([a, e, dist(a, e), 1.4]);
    structural.push([b, d, dist(b, d), 1.4]);
  }
  const maxBendC = wrapU ? cols : cols - 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < maxBendC; c++) bend.push([idx(c, r), idx(c + 2, r), dist(idx(c, r), idx(c + 2, r))]);
  for (let r = 0; r < rows - 2; r++) for (let c = 0; c < cols; c++) bend.push([idx(c, r), idx(c, r + 2), dist(idx(c, r), idx(c, r + 2))]);
  return { structural, bend };
}

function buildGridGeometry(positions, uvs, cols, rows, wrapU = false) {
  const indices = [];
  const maxC = wrapU ? cols : cols - 1;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < maxC; c++) {
    const cn = (c + 1) % cols;
    const a = r * cols + c, b = r * cols + cn, d = (r + 1) * cols + c, e = (r + 1) * cols + cn;
    indices.push(a, d, b, b, d, e);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** 1. Hero Default: Tailored Chantilly Wrap Skirt + Sweetheart Halter Shawl */
function buildLaceEnsemble(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const hipBaseY = collider.hipY + 0.084;
  const hipCutY = collider.hipY - 0.115;
  const pieces = [];
  const ribbons = [];

  // --- Front wrap skirt (32×20 high-res with subtle soft radial pleats & gentle tulip flare) ---
  const sCols = 32, sRows = 20, sPos = [], sUV = [];
  for (let r = 0; r < sRows; r++) {
    const v = r / (sRows - 1);
    const halfSpan = Math.PI * (isMale ? (0.58 - 0.01 * v) : (0.56 - 0.02 * v));
    for (let c = 0; c < sCols; c++) {
      const u = c / (sCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const hipDip = Math.cos((u - 0.5) * Math.PI) * (isMale ? 0.026 : 0.044);
      const hemCurve = (isMale ? 0.35 : 0.29) + 0.055 * Math.cos((u - 0.5) * Math.PI);
      const y = (hipBaseY - hipDip) - v * hemCurve;
      // Subtle sculpted vertical gather pleats (break flat curtain silhouette!)
      const pleat = Math.sin(u * Math.PI * 10.0) * 0.011 * v * (0.4 + 0.6 * v);
      const flare = 0.018 + v * v * 0.038 + pleat;
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, flare);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.16;
        pt.y = y;
        pt.x *= 1.0 + 0.095 * t;
        pt.z = pt.z * (1.0 + 0.05 * t) + 0.016 * t + pleat * 0.55;
      }
      collider.pushPointOutside(pt, 0.015);
      sPos.push(pt.x, pt.y, pt.z);
      sUV.push(u * 1.25, 1.0 - v);
    }
  }
  const sGeom = buildGridGeometry(sPos, sUV, sCols, sRows, false);
  const { structural: sStruct, bend: sBend } = buildGridConstraints(
    sPos, sCols, sRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.11 : (r === 2 && dir === 'h' ? 0.26 : 1.0)),
  );
  const rTieIdx = 0, rTieIdx2 = sCols, lTieIdx = sCols - 1, lTieIdx2 = sCols * 2 - 1;
  const rAnchor = [sPos[rTieIdx * 3], sPos[rTieIdx * 3 + 1], sPos[rTieIdx * 3 + 2]];
  const lAnchor = [sPos[lTieIdx * 3], sPos[lTieIdx * 3 + 1], sPos[lTieIdx * 3 + 2]];

  const skirt = new ClothPiece({
    id: 'skirt', geometry: sGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: sStruct, bendPairs: sBend,
    thickness: 0.0085, drag: 0.022, friction: 0.54, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'skirt_right', label: '左侧腰系带', side: 'right', anchor: rAnchor, ringOffset: [-0.058, -0.145, 0.052], members: [{ idx: rTieIdx, offset: [0, 0, 0] }, { idx: rTieIdx2, offset: [sPos[rTieIdx2 * 3] - rAnchor[0], sPos[rTieIdx2 * 3 + 1] - rAnchor[1], sPos[rTieIdx2 * 3 + 2] - rAnchor[2]] }], bowAnchor: rAnchor, bowIdx: rTieIdx, bowScale: 0.88 },
      { id: 'skirt_left', label: '右侧腰系带', side: 'left', anchor: lAnchor, ringOffset: [0.058, -0.145, 0.052], members: [{ idx: lTieIdx, offset: [0, 0, 0] }, { idx: lTieIdx2, offset: [sPos[lTieIdx2 * 3] - lAnchor[0], sPos[lTieIdx2 * 3 + 1] - lAnchor[1], sPos[lTieIdx2 * 3 + 2] - lAnchor[2]] }], bowAnchor: lAnchor, bowIdx: lTieIdx, bowScale: 0.88 },
    ],
  });
  pieces.push(skirt);

  ribbons.push(new RibbonTail({ parentCloth: skirt, anchorIdx: rTieIdx, fastenerId: 'skirt_right', segments: 10, segLen: 0.0175, width: 0.0078, color: 0x15161b, initialDir: [-0.34, -0.90, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: skirt, anchorIdx: rTieIdx, segments: 9, segLen: 0.0155, width: 0.0054, color: 0x1f2129, initialDir: [-0.14, -0.94, 0.30] }));
  ribbons.push(new RibbonTail({ parentCloth: skirt, anchorIdx: lTieIdx, fastenerId: 'skirt_left', segments: 10, segLen: 0.0175, width: 0.0078, color: 0x15161b, initialDir: [0.34, -0.90, 0.28], ringDrift: [3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: skirt, anchorIdx: lTieIdx, segments: 9, segLen: 0.0155, width: 0.0054, color: 0x1f2129, initialDir: [0.14, -0.94, 0.30] }));

  // --- Rear wrap panel (24×16 generous side overlap & soft matching pleats) ---
  const bCols = 24, bRows = 16, bPos = [], bUV = [];
  for (let r = 0; r < bRows; r++) {
    const v = r / (bRows - 1);
    const halfSpan = Math.PI * (0.48 - 0.02 * v);
    for (let c = 0; c < bCols; c++) {
      const u = c / (bCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const y = (hipBaseY + 0.022 - Math.cos((u - 0.5) * Math.PI) * 0.009) - v * ((isMale ? 0.35 : 0.30) + 0.045 * Math.cos((u - 0.5) * Math.PI));
      const pleat = Math.sin(u * Math.PI * 8.0) * 0.009 * v;
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, 0.026 + v * v * 0.036 + pleat);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.16;
        pt.y = y; pt.x *= 1.0 + 0.095 * t; pt.z = pt.z * (1.0 + 0.06 * t) - 0.022 * t;
      }
      collider.pushPointOutside(pt, 0.016);
      bPos.push(pt.x, pt.y, pt.z); bUV.push(u * 1.15, 1.0 - v);
    }
  }
  const bGeom = buildGridGeometry(bPos, bUV, bCols, bRows, false);
  const { structural: bStruct, bend: bBend } = buildGridConstraints(bPos, bCols, bRows, false);
  pieces.push(new ClothPiece({
    id: 'skirt_back', geometry: bGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bStruct, bendPairs: bBend,
    thickness: 0.0105, drag: 0.022, friction: 0.54, density: fabricSpec.density, selfCollide: false,
    fasteners: [
      { id: 'skirt_left', hiddenRing: true, side: 'left', anchor: lAnchor, members: [{ idx: 0, offset: [0, 0, 0] }] },
      { id: 'skirt_right', hiddenRing: true, side: 'right', anchor: rAnchor, members: [{ idx: bCols - 1, offset: [0, 0, 0] }] },
    ],
  }));

  // --- Contoured Sweetheart Halter Shawl (narrower top corners = ZERO boxy deltoid overhang!) ---
  const tCols = 30, tRows = 16, tPos = [], tUV = [];
  const topBaseY = collider.shoulderY - (isMale ? 0.042 : 0.028);
  const shawlLen = isMale ? 0.255 : 0.225;
  for (let r = 0; r < tRows; r++) {
    const v = r / (tRows - 1);
    // Taper gracefully inward at the neckline so corners sit cleanly inside deltoid ridges!
    const halfSpan = Math.PI * (0.37 + 0.14 * Math.pow(v, 0.85));
    for (let c = 0; c < tCols; c++) {
      const u = c / (tCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      // Sweetheart / scoop curve (dips softly in center, rises cleanly over collarbone peak)
      const peakL = Math.exp(-(((u - 0.24) / 0.20) ** 2));
      const peakR = Math.exp(-(((u - 0.76) / 0.20) ** 2));
      const necklineLift = (isMale ? 0.014 : 0.026) * (peakL + peakR) - (isMale ? 0.024 : 0.036) * Math.exp(-(((u - 0.5) / 0.16) ** 2));
      const hemScallop = (isMale ? 0.012 : 0.024) * Math.cos((u - 0.5) * Math.PI);
      const y = (topBaseY + necklineLift) - v * (shawlLen + hemScallop);
      const pleat = Math.sin(u * Math.PI * 7.0) * 0.0085 * v * v;
      const pt = torsoSurfacePoint(collider, y, ang, 0.018 + 0.012 * Math.cos((u - 0.5) * Math.PI) + v * v * 0.028 + pleat);
      collider.pushPointOutside(pt, 0.015);
      tPos.push(pt.x, pt.y, pt.z); tUV.push(u * 1.25, 1.0 - v);
    }
  }
  const tGeom = buildGridGeometry(tPos, tUV, tCols, tRows, false);
  const { structural: tStruct, bend: tBend } = buildGridConstraints(tPos, tCols, tRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.14 : 1.0));
  const shRIdx = 3, shLIdx = tCols - 4;
  const shRAnchor = [tPos[shRIdx * 3], tPos[shRIdx * 3 + 1] + 0.008, tPos[shRIdx * 3 + 2] + 0.006];
  const shLAnchor = [tPos[shLIdx * 3], tPos[shLIdx * 3 + 1] + 0.008, tPos[shLIdx * 3 + 2] + 0.006];
  const neckSideX = isMale ? 0.068 : 0.056;
  const neckStrapY = collider.neckY + 0.028;
  const napeY = collider.neckY + 0.024;
  const shawl = new ClothPiece({
    id: 'shawl', geometry: tGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: tStruct, bendPairs: tBend,
    thickness: 0.009, drag: 0.024, friction: 0.50, density: fabricSpec.density * 0.90, selfCollide: true,
    fasteners: [
      { id: 'shawl_right', label: '左肩系带', side: 'right', anchor: shRAnchor, strapTarget: [-neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073], members: [{ idx: shRIdx, offset: [0, -0.008, -0.006] }, { idx: 0, offset: [tPos[0] - shRAnchor[0], tPos[1] - shRAnchor[1], tPos[2] - shRAnchor[2]] }], bowAnchor: shRAnchor, bowIdx: shRIdx, bowScale: 0.72 },
      { id: 'shawl_left', label: '右肩系带', side: 'left', anchor: shLAnchor, strapTarget: [neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073], members: [{ idx: shLIdx, offset: [0, -0.008, -0.006] }, { idx: tCols - 1, offset: [tPos[(tCols - 1) * 3] - shLAnchor[0], tPos[(tCols - 1) * 3 + 1] - shLAnchor[1], tPos[(tCols - 1) * 3 + 2] - shLAnchor[2]] }], bowAnchor: shLAnchor, bowIdx: shLIdx, bowScale: 0.72 },
    ],
  });
  pieces.push(shawl);
  ribbons.push(new RibbonTail({ parentCloth: shawl, anchorIdx: shRIdx, fastenerId: 'shawl_right', segments: 6, segLen: 0.0125, width: 0.0058, color: 0x131418, initialDir: [-0.26, -0.82, 0.48], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: shawl, anchorIdx: shLIdx, fastenerId: 'shawl_left', segments: 6, segLen: 0.0125, width: 0.0058, color: 0x131418, initialDir: [0.26, -0.82, 0.48], ringDrift: [1.4, 0.0, 2.2] }));
  return { id: 'lace_ensemble', label: isMale ? '裹裙+披肩 (男)' : '蕾丝裹裙+披肩', pieces, ribbons };
}

/** 2. NEW Couture Preset: Accordion-Pleated Asymmetric Midi Sarong + One-Shoulder Wrap Top */
function buildPleatedSarong(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const waistY = collider.waistY - 0.028;
  const hipCutY = collider.hipY - 0.115;
  const pieces = [];
  const ribbons = [];

  const cols = 36, rows = 22, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const halfSpan = Math.PI * 0.90;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      // Wrap smoothly from right hip around front & back to left hip high-slit!
      const ang = -Math.PI * 0.56 + u * halfSpan * 2.0;
      const diagLen = (isMale ? 0.54 : 0.48) + 0.30 * Math.pow(u, 0.9); // diagonal asymmetric midi hem!
      const y = (waistY - v * diagLen);
      // Wrap cleanly from screen-left hip (-X) around front (+Z) & outer hips (+X) so knots stay on BOTH hips!
      const wrapAng = -Math.PI * 0.58 + u * (Math.PI * 1.16);
      const pleat = Math.sin(u * Math.PI * 14.0) * 0.015 * (0.18 + 0.82 * v);
      const flare = 0.019 + v * v * 0.056 + pleat;
      let pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), wrapAng, flare);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.24;
        pt.y = y;
        pt.x *= 1.0 + 0.14 * t;
        pt.z *= 1.0 + 0.14 * t;
      }
      collider.pushPointOutside(pt, 0.014);
      pos.push(pt.x, pt.y, pt.z);
      uv.push(u * 2.0, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(
    pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.10 : 1.0),
  );
  const knotR = 0, knotL = cols - 1, midIdx = Math.floor(cols * 0.5);
  const rA = [pos[knotR * 3], pos[knotR * 3 + 1], pos[knotR * 3 + 2]];
  const lA = [pos[knotL * 3], pos[knotL * 3 + 1], pos[knotL * 3 + 2]];

  const sarong = new ClothPiece({
    id: 'sarong', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend,
    thickness: 0.0082, drag: 0.025, friction: 0.52, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'sarong_right', label: '左侧高开衩结', side: 'right', anchor: rA, members: [{ idx: knotR, offset: [0, 0, 0] }, { idx: cols, offset: [pos[cols * 3] - rA[0], pos[cols * 3 + 1] - rA[1], pos[cols * 3 + 2] - rA[2]] }], bowAnchor: rA, bowIdx: knotR, bowScale: 0.94 },
      { id: 'sarong_left', label: '右侧收腰暗扣', side: 'left', anchor: lA, members: [{ idx: knotL, offset: [0, 0, 0] }, { idx: cols * 2 - 1, offset: [pos[(cols * 2 - 1) * 3] - lA[0], pos[(cols * 2 - 1) * 3 + 1] - lA[1], pos[(cols * 2 - 1) * 3 + 2] - lA[2]] }, { idx: midIdx, offset: [pos[midIdx * 3] - lA[0], pos[midIdx * 3 + 1] - lA[1], pos[midIdx * 3 + 2] - lA[2]] }], bowAnchor: lA, bowIdx: knotL, bowScale: 0.88 },
    ],
  });
  pieces.push(sarong);
  ribbons.push(new RibbonTail({ parentCloth: sarong, anchorIdx: knotR, fastenerId: 'sarong_right', segments: 11, segLen: 0.018, width: 0.0096, color: 0x16171c, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: sarong, anchorIdx: knotR, segments: 10, segLen: 0.016, width: 0.0066, color: 0x22252e, initialDir: [-0.14, -0.94, 0.26] }));
  ribbons.push(new RibbonTail({ parentCloth: sarong, anchorIdx: knotL, fastenerId: 'sarong_left', segments: 10, segLen: 0.0175, width: 0.0085, color: 0x16171c, initialDir: [0.34, -0.90, 0.26], ringDrift: [3.2, 0.0, 2.2] }));

  // Matching asymmetric one-shoulder wrap top (higher chest line & mid-edge stabilizer so bust stays cleanly draped!)
  const tc = 26, tr = 14, tPos = [], tUV = [];
  for (let r = 0; r < tr; r++) {
    const v = r / (tr - 1);
    const halfSpan = Math.PI * (0.42 + 0.08 * v);
    for (let c = 0; c < tc; c++) {
      const u = c / (tc - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      // Gentle chic diagonal sweep across upper chest (0.058 drop instead of 0.115 sag!)
      const topY = (collider.shoulderY - 0.022) - (1.0 - u) * 0.058;
      const y = topY - v * 0.22;
      const pt = torsoSurfacePoint(collider, y, ang, 0.019 + 0.012 * Math.cos((u - 0.5) * Math.PI) + v * 0.020);
      collider.pushPointOutside(pt, 0.015);
      tPos.push(pt.x, pt.y, pt.z); tUV.push(u * 1.1, 1.0 - v);
    }
  }
  const tGeom = buildGridGeometry(tPos, tUV, tc, tr, false);
  const { structural: tS, bend: tB } = buildGridConstraints(tPos, tc, tr, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.12 : 1.0));
  const shIdx = tc - 3, midTopIdx = Math.floor(tc * 0.36);
  const shA = [tPos[shIdx * 3], tPos[shIdx * 3 + 1] + 0.006, tPos[shIdx * 3 + 2] + 0.006];
  const top = new ClothPiece({
    id: 'sarong_top', geometry: tGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: tS, bendPairs: tB, thickness: 0.0085, drag: 0.024, friction: 0.52, density: fabricSpec.density * 0.9, selfCollide: true,
    fasteners: [
      { id: 'sarong_sh', label: '单肩绑结', side: 'left', anchor: shA, strapTarget: [isMale ? 0.068 : 0.056, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073], members: [{ idx: shIdx, offset: [0, -0.006, -0.006] }, { idx: tc - 1, offset: [tPos[(tc - 1) * 3] - shA[0], tPos[(tc - 1) * 3 + 1] - shA[1], tPos[(tc - 1) * 3 + 2] - shA[2]] }, { idx: midTopIdx, offset: [tPos[midTopIdx * 3] - shA[0], tPos[midTopIdx * 3 + 1] - shA[1], tPos[midTopIdx * 3 + 2] - shA[2]] }, { idx: 0, offset: [tPos[0] - shA[0], tPos[1] - shA[1], tPos[2] - shA[2]] }], bowAnchor: shA, bowIdx: shIdx, bowScale: 0.76 },
    ],
  });
  pieces.push(top);
  ribbons.push(new RibbonTail({ parentCloth: top, anchorIdx: shIdx, fastenerId: 'sarong_sh', segments: 7, segLen: 0.013, width: 0.0062, color: 0x16171c, initialDir: [0.28, -0.82, 0.45], ringDrift: [1.8, 0.0, 2.2] }));

  return { id: 'pleated_sarong', label: '百褶高开衩裹裙', pieces, ribbons };
}

/** 3. NEW Couture Preset: Bias-Cut Backless Halter Dress */
function buildHalterDress(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const topY = collider.shoulderY - (isMale ? 0.036 : 0.022);
  const dressLen = isMale ? 0.92 : 0.88;
  const hipCutY = collider.hipY - 0.115;
  const cols = 30, rows = 26, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const y = topY - v * dressLen;
    // Fitted halter bodice -> flared A-line bias skirt!
    const halfSpan = v < 0.34
      ? Math.PI * (0.28 + (v / 0.34) * 0.24)
      : Math.PI * (0.52 + (v - 0.34) * 0.16);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const cowlDip = v < 0.15 ? (1.0 - v / 0.15) * 0.028 * Math.exp(-(((u - 0.5) / 0.22) ** 2)) : 0;
      const pleat = Math.sin(u * Math.PI * 10.0) * 0.014 * Math.max(0, (v - 0.32) / 0.68);
      const clearance = 0.018 + Math.max(0, v - 0.32) * 0.075 + pleat;
      let pt = y >= hipCutY
        ? torsoSurfacePoint(collider, y - cowlDip, ang, clearance)
        : new THREE.Vector3(Math.sin(ang) * ((isMale ? 0.19 : 0.18) + (hipCutY - y) * 0.26 + pleat), y, Math.cos(ang) * (0.12 + (hipCutY - y) * 0.18 + pleat * 0.7) + 0.024);
      collider.pushPointOutside(pt, 0.014);
      pos.push(pt.x, pt.y, pt.z); uv.push(u * 1.4, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.14 : 1.0));
  const waistRow = 10;
  const neckC = Math.floor(cols * 0.5), nL = Math.max(0, neckC - 4), nR = Math.min(cols - 1, neckC + 4);
  const wR = waistRow * cols, wL = waistRow * cols + cols - 1;
  const nA = [0, (pos[nL * 3 + 1] + pos[nR * 3 + 1]) * 0.5 + 0.018, (pos[nL * 3 + 2] + pos[nR * 3 + 2]) * 0.5 + 0.014];
  const rA = [pos[wR * 3], pos[wR * 3 + 1], pos[wR * 3 + 2]];
  const lA = [pos[wL * 3], pos[wL * 3 + 1], pos[wL * 3 + 2]];
  const nSideX = isMale ? 0.068 : 0.056;

  const dress = new ClothPiece({
    id: 'halter_dress', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend,
    thickness: 0.0085, drag: 0.026, friction: 0.50, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'dress_neck', label: '挂脖领扣', side: 'center', anchor: nA, strapPairs: [
        { from: [pos[nL * 3], pos[nL * 3 + 1], pos[nL * 3 + 2] + 0.008], to: [-nSideX, collider.neckY + 0.028, -0.020], nape: [0.0, collider.neckY + 0.024, -0.073], midZ: 0.028 },
        { from: [pos[nR * 3], pos[nR * 3 + 1], pos[nR * 3 + 2] + 0.008], to: [nSideX, collider.neckY + 0.028, -0.020], nape: [0.0, collider.neckY + 0.024, -0.073], midZ: 0.028 },
      ], members: [{ idx: nL, offset: [pos[nL * 3] - nA[0], pos[nL * 3 + 1] - nA[1], pos[nL * 3 + 2] - nA[2]] }, { idx: nR, offset: [pos[nR * 3] - nA[0], pos[nR * 3 + 1] - nA[1], pos[nR * 3 + 2] - nA[2]] }], bowAnchor: nA, bowIdx: -1, bowScale: 0.78 },
      { id: 'dress_right', label: '左侧腰绑带', side: 'right', anchor: rA, members: [{ idx: wR, offset: [0, 0, 0] }, { idx: wR + cols, offset: [pos[(wR + cols) * 3] - rA[0], pos[(wR + cols) * 3 + 1] - rA[1], pos[(wR + cols) * 3 + 2] - rA[2]] }], bowAnchor: rA, bowIdx: wR, bowScale: 0.84 },
      { id: 'dress_left', label: '右侧腰绑带', side: 'left', anchor: lA, members: [{ idx: wL, offset: [0, 0, 0] }, { idx: wL + cols, offset: [pos[(wL + cols) * 3] - lA[0], pos[(wL + cols) * 3 + 1] - lA[1], pos[(wL + cols) * 3 + 2] - lA[2]] }], bowAnchor: lA, bowIdx: wL, bowScale: 0.84 },
    ],
  });
  return {
    id: 'halter_dress', label: '系带露背连衣裙', pieces: [dress],
    ribbons: [
      new RibbonTail({ parentCloth: dress, anchorIdx: neckC, fastenerId: 'dress_neck', segments: 5, segLen: 0.0125, width: 0.0056, color: 0x15161b, initialDir: [0.0, -0.82, 0.56], ringDrift: [0.0, 0.0, 2.4] }),
      new RibbonTail({ parentCloth: dress, anchorIdx: wR, fastenerId: 'dress_right', segments: 10, segLen: 0.0175, width: 0.0080, color: 0x15161b, initialDir: [-0.34, -0.90, 0.28], ringDrift: [-3.2, 0.0, 2.2] }),
      new RibbonTail({ parentCloth: dress, anchorIdx: wL, fastenerId: 'dress_left', segments: 10, segLen: 0.0175, width: 0.0080, color: 0x15161b, initialDir: [0.34, -0.90, 0.28], ringDrift: [3.2, 0.0, 2.2] }),
    ],
  };
}

/** 4. Upgraded Tailored Studio Apron */
function buildStudioApron(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const topY = collider.shoulderY - 0.042;
  const totalLen = isMale ? 0.84 : 0.78;
  const hipCutY = collider.hipY - 0.115;
  const cols = 26, rows = 26, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const y = topY - v * totalLen;
    // Narrow curved halter bib widening smoothly at waist
    const halfAng = v < 0.34 ? 0.34 + Math.pow(v / 0.34, 1.15) * 0.96 : 1.30 + (v - 0.34) * 0.22;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const ang = (u - 0.5) * 2.0 * halfAng;
      const pleat = Math.sin(u * Math.PI * 8.0) * 0.010 * Math.max(0, v - 0.36);
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, 0.018 + v * 0.032 + pleat);
      if (y < hipCutY) { const t = (hipCutY - y) / 0.20; pt.y = y; pt.x *= 1.0 + 0.13 * t; pt.z += 0.022 * t + pleat * 0.5; }
      collider.pushPointOutside(pt, 0.014);
      pos.push(pt.x, pt.y, pt.z); uv.push(u, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r === 9 && dir === 'h' ? 0.14 : 1.0));
  const waistRow = 9, neckIdxL = cols - 1, neckIdxR = 0, wRIdx = waistRow * cols, wLIdx = waistRow * cols + cols - 1;
  const neckCenter = [0, pos[neckIdxR * 3 + 1] + 0.018, (pos[neckIdxR * 3 + 2] + pos[neckIdxL * 3 + 2]) * 0.5 + 0.012];
  const rAnchor = [pos[wRIdx * 3], pos[wRIdx * 3 + 1], pos[wRIdx * 3 + 2]];
  const lAnchor = [pos[wLIdx * 3], pos[wLIdx * 3 + 1], pos[wLIdx * 3 + 2]];
  const aSideX = isMale ? 0.068 : 0.050;
  const apron = new ClothPiece({
    id: 'apron', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend, thickness: 0.0085, drag: 0.024, friction: 0.50, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'apron_neck', label: '挂脖系带', side: 'center', anchor: neckCenter, strapPairs: [
        { from: [pos[neckIdxR * 3], pos[neckIdxR * 3 + 1], pos[neckIdxR * 3 + 2] + 0.008], to: [-aSideX, collider.neckY - 0.006, 0.002], midZ: 0.036 },
        { from: [pos[neckIdxL * 3], pos[neckIdxL * 3 + 1], pos[neckIdxL * 3 + 2] + 0.008], to: [aSideX, collider.neckY - 0.006, 0.002], midZ: 0.036 },
      ], members: [{ idx: neckIdxR, offset: [pos[neckIdxR * 3] - neckCenter[0], -0.018, pos[neckIdxR * 3 + 2] - neckCenter[2]] }, { idx: neckIdxL, offset: [pos[neckIdxL * 3] - neckCenter[0], -0.018, pos[neckIdxL * 3 + 2] - neckCenter[2]] }], bowAnchor: neckCenter, bowIdx: -1, bowScale: 0.78 },
      { id: 'apron_right', label: '左侧腰带', side: 'right', anchor: rAnchor, members: [{ idx: wRIdx, offset: [0, 0, 0] }], bowAnchor: rAnchor, bowIdx: wRIdx, bowScale: 0.88 },
      { id: 'apron_left', label: '右侧腰带', side: 'left', anchor: lAnchor, members: [{ idx: wLIdx, offset: [0, 0, 0] }], bowAnchor: lAnchor, bowIdx: wLIdx, bowScale: 0.88 },
    ],
  });
  return {
    id: 'studio_apron', label: '系带工作室围裙', pieces: [apron],
    ribbons: [
      new RibbonTail({ parentCloth: apron, anchorIdx: wRIdx, fastenerId: 'apron_right', segments: 11, segLen: 0.019, width: 0.010, color: 0x16171b, initialDir: [-0.34, -0.90, 0.24], ringDrift: [-3.2, 0.0, 2.2] }),
      new RibbonTail({ parentCloth: apron, anchorIdx: wLIdx, fastenerId: 'apron_left', segments: 11, segLen: 0.019, width: 0.010, color: 0x16171b, initialDir: [0.34, -0.90, 0.24], ringDrift: [3.2, 0.0, 2.2] }),
    ],
  };
}

/** 5. Upgraded Circular-Cut Draped Cloak / Shoulder Cape */
function buildShoulderCape(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const topY = collider.shoulderY + 0.042;
  const totalLen = isMale ? 1.18 : 1.10;
  const hipCutY = collider.hipY - 0.11;
  const cols = 32, rows = 24, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const y = topY - v * totalLen;
    const halfSpan = Math.PI * (0.56 + 0.24 * v);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      // Deep cascading fluted cloak folds + generous outer shoulder clearance to clear arm deltoids!
      const wave = Math.sin(u * Math.PI * 10.0) * (0.012 + 0.028 * v) * v;
      const edgeArmClear = (Math.abs(u - 0.5) > 0.26 ? 0.048 : 0.0) * (1.0 - v * 0.65);
      let pt = y >= hipCutY
        ? torsoSurfacePoint(collider, y, ang, 0.028 + edgeArmClear + v * 0.165 + wave)
        : new THREE.Vector3(Math.sin(ang) * ((isMale ? 0.24 : 0.21) + v * 0.175 + wave), y, Math.cos(ang) * (0.145 + v * 0.12 + wave));
      collider.pushPointOutside(pt, 0.022);
      pos.push(pt.x, pt.y, pt.z); uv.push(u * 1.8, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.14 : 1.0));
  const rIdx = 1, lIdx = cols - 2;
  const rA = [pos[rIdx * 3], pos[rIdx * 3 + 1], pos[rIdx * 3 + 2]], lA = [pos[lIdx * 3], pos[lIdx * 3 + 1], pos[lIdx * 3 + 2]];
  const cape = new ClothPiece({
    id: 'cape', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend, thickness: 0.008, drag: 0.034, friction: 0.44, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'cape_right', label: '左肩搭扣', side: 'right', anchor: rA, members: [{ idx: rIdx, offset: [0, 0, 0] }, { idx: 0, offset: [pos[0] - rA[0], pos[1] - rA[1], pos[2] - rA[2]] }], bowAnchor: rA, bowIdx: rIdx, bowScale: 0.84 },
      { id: 'cape_left', label: '右肩搭扣', side: 'left', anchor: lA, members: [{ idx: lIdx, offset: [0, 0, 0] }, { idx: cols - 1, offset: [pos[(cols - 1) * 3] - lA[0], pos[(cols - 1) * 3 + 1] - lA[1], pos[(cols - 1) * 3 + 2] - lA[2]] }], bowAnchor: lA, bowIdx: lIdx, bowScale: 0.84 },
    ],
  });
  return {
    id: 'shoulder_cape', label: '双肩搭扣斗篷', pieces: [cape],
    ribbons: [
      new RibbonTail({ parentCloth: cape, anchorIdx: rIdx, fastenerId: 'cape_right', segments: 8, segLen: 0.017, width: 0.009, color: 0x16171b, initialDir: [-0.26, -0.88, 0.36], ringDrift: [-1.8, 0.0, 2.2] }),
      new RibbonTail({ parentCloth: cape, anchorIdx: lIdx, fastenerId: 'cape_left', segments: 8, segLen: 0.017, width: 0.009, color: 0x16171b, initialDir: [0.26, -0.88, 0.36], ringDrift: [1.8, 0.0, 2.2] }),
    ],
  };
}

/** 6. Upgraded Wide Draped Asymmetric Cowl Shawl Scarf */
function buildSilkScarf(collider, fabricSpec) {
  const isMale = collider.gender === 'male';
  const topY = collider.shoulderY - 0.008;
  const cols = 18, rows = 32, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const y = topY - v * (isMale ? 0.94 : 0.86);
    // Curved chest wrap at top (zero floating shoulder corners!) tapering gracefully downward
    const halfSpan = (isMale ? 0.58 : 0.54) * (1.0 - 0.45 * Math.pow(v, 1.1));
    const sway = Math.sin(v * Math.PI * 1.45) * 0.044;
    const cowlWave = Math.sin(v * Math.PI * 6.0) * 0.010 * (1.0 - v * 0.5);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan + sway * 1.6;
      const pt = torsoSurfacePoint(collider, Math.max(collider.hipY - 0.10, y), ang, 0.018 + v * 0.036 + cowlWave);
      if (y < collider.hipY - 0.10) {
        const t = ((collider.hipY - 0.10) - y) / 0.25;
        pt.y = y; pt.x = (u - 0.5) * (isMale ? 0.18 : 0.16) + sway; pt.z += 0.024 * t;
      }
      collider.pushPointOutside(pt, 0.014);
      pos.push(pt.x, pt.y, pt.z); uv.push(u, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false);
  const rIdx = 0, lIdx = cols - 1;
  const rA = [pos[rIdx * 3], pos[rIdx * 3 + 1], pos[rIdx * 3 + 2]], lA = [pos[lIdx * 3], pos[lIdx * 3 + 1], pos[lIdx * 3 + 2]];
  const scarf = new ClothPiece({
    id: 'scarf', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend, thickness: 0.007, drag: 0.038, friction: 0.42, density: fabricSpec.density * 0.62, selfCollide: true,
    fasteners: [
      { id: 'scarf_right', label: '左锁骨扣', side: 'right', anchor: rA, members: [{ idx: rIdx, offset: [0, 0, 0] }, { idx: 2, offset: [pos[6] - rA[0], pos[7] - rA[1], pos[8] - rA[2]] }], bowAnchor: rA, bowIdx: rIdx, bowScale: 0.72 },
      { id: 'scarf_left', label: '右锁骨扣', side: 'left', anchor: lA, members: [{ idx: lIdx, offset: [0, 0, 0] }, { idx: cols - 3, offset: [pos[(cols - 3) * 3] - lA[0], pos[(cols - 3) * 3 + 1] - lA[1], pos[(cols - 3) * 3 + 2] - lA[2]] }], bowAnchor: lA, bowIdx: lIdx, bowScale: 0.72 },
    ],
  });
  return {
    id: 'silk_scarf', label: '飘逸挂脖丝巾', pieces: [scarf],
    ribbons: [
      new RibbonTail({ parentCloth: scarf, anchorIdx: rIdx, fastenerId: 'scarf_right', segments: 6, segLen: 0.013, width: 0.006, color: 0x15161b, initialDir: [-0.30, -0.82, 0.42], ringDrift: [-1.8, 0.0, 2.2] }),
      new RibbonTail({ parentCloth: scarf, anchorIdx: lIdx, fastenerId: 'scarf_left', segments: 6, segLen: 0.013, width: 0.006, color: 0x15161b, initialDir: [0.30, -0.82, 0.42], ringDrift: [1.8, 0.0, 2.2] }),
    ],
  };
}

export const GARMENT_PRESETS = [
  { id: 'lace_ensemble', label: '蕾丝裹裙+披肩', build: buildLaceEnsemble },
  { id: 'pleated_sarong', label: '百褶高开衩裹裙', build: buildPleatedSarong },
  { id: 'halter_dress', label: '系带露背连衣裙', build: buildHalterDress },
  { id: 'studio_apron', label: '系带工作室围裙', build: buildStudioApron },
  { id: 'shoulder_cape', label: '双肩搭扣斗篷', build: buildShoulderCape },
  { id: 'silk_scarf', label: '飘逸挂脖丝巾', build: buildSilkScarf },
];
