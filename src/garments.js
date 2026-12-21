import * as THREE from 'three';
import { ClothPiece, RibbonTail } from './cloth-engine.js?v=46';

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
  const aSideX = isMale ? 0.068 : 0.056;
  const apron = new ClothPiece({
    id: 'apron', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend, thickness: 0.0085, drag: 0.024, friction: 0.50, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'apron_neck', label: '挂脖系带', side: 'center', anchor: neckCenter, strapPairs: [
        { from: [pos[neckIdxR * 3], pos[neckIdxR * 3 + 1], pos[neckIdxR * 3 + 2] + 0.008], to: [-aSideX, collider.neckY + 0.028, -0.020], nape: [0.0, collider.neckY + 0.024, -0.073], midZ: 0.028 },
        { from: [pos[neckIdxL * 3], pos[neckIdxL * 3 + 1], pos[neckIdxL * 3 + 2] + 0.008], to: [aSideX, collider.neckY + 0.028, -0.020], nape: [0.0, collider.neckY + 0.024, -0.073], midZ: 0.028 },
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

/** 7. NEW Alluring Couture Preset: String-Tie Triangle Lace Bikini (4-knot untie!) */
function buildLaceBikini(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const neckSideX = 0.056;
  const neckStrapY = collider.neckY + 0.028;
  const napeY = collider.neckY + 0.024;

  // --- Left & Right sculpted triangle halter cups ---
  const buildCup = (sideSign, id) => {
    const cols = 14, rows = 14, pos = [], uv = [];
    const topY = collider.chestY + 0.090;
    const botY = collider.chestY - 0.068;
    const centerAng = sideSign * 0.40;
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const halfAng = 0.065 + Math.pow(v, 0.86) * 0.345;
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const ang = centerAng + (u - 0.5) * 2.0 * halfAng;
        const underCurve = v > 0.65 ? Math.sin(u * Math.PI) * 0.012 * ((v - 0.65) / 0.35) : 0.0;
        const y = topY - v * (topY - botY) - underCurve;
        const pt = torsoSurfacePoint(collider, y, ang, 0.015 + 0.004 * Math.sin(v * Math.PI));
        collider.pushPointOutside(pt, 0.014);
        pos.push(pt.x, pt.y, pt.z);
        uv.push(u * 0.65, 1.0 - v);
      }
    }
    const geom = buildGridGeometry(pos, uv, cols, rows, false);
    const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r >= rows - 2 && dir === 'h' ? 0.14 : 1.0));
    const apexIdx = Math.floor(cols * 0.5);
    const innerBotIdx = sideSign < 0 ? (rows * cols - 1) : ((rows - 1) * cols);
    const outerBotIdx = sideSign < 0 ? ((rows - 1) * cols) : (rows * cols - 1);
    const apexA = [pos[apexIdx * 3], pos[apexIdx * 3 + 1] + 0.004, pos[apexIdx * 3 + 2] + 0.004];
    const outerA = [pos[outerBotIdx * 3], pos[outerBotIdx * 3 + 1], pos[outerBotIdx * 3 + 2]];
    const innerA = [pos[innerBotIdx * 3], pos[innerBotIdx * 3 + 1], pos[innerBotIdx * 3 + 2]];
    return { geom, structural, bend, pos, cols, rows, apexIdx, innerBotIdx, outerBotIdx, apexA, outerA, innerA };
  };

  const cupR = buildCup(-1, 'bikini_cup_r');
  const cupL = buildCup(1, 'bikini_cup_l');
  const centerBow = [
    0.0,
    (cupR.innerA[1] + cupL.innerA[1]) * 0.5 + 0.004,
    Math.max(cupR.innerA[2], cupL.innerA[2]) + 0.008,
  ];

  const pieceR = new ClothPiece({
    id: 'bikini_cup_r', geometry: cupR.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: cupR.structural, bendPairs: cupR.bend,
    thickness: 0.008, drag: 0.028, friction: 0.52, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      {
        id: 'bikini_neck_r', label: '左挂脖系带', side: 'right', anchor: cupR.apexA,
        strapTarget: [-neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073],
        members: [
          { idx: cupR.apexIdx, offset: [0, -0.004, -0.004] },
          { idx: Math.max(0, cupR.apexIdx - 1), offset: [cupR.pos[(cupR.apexIdx - 1) * 3] - cupR.apexA[0], cupR.pos[(cupR.apexIdx - 1) * 3 + 1] - cupR.apexA[1], cupR.pos[(cupR.apexIdx - 1) * 3 + 2] - cupR.apexA[2]] },
          { idx: cupR.outerBotIdx, offset: [cupR.outerA[0] - cupR.apexA[0], cupR.outerA[1] - cupR.apexA[1], cupR.outerA[2] - cupR.apexA[2]] },
        ],
        bowAnchor: cupR.apexA, bowIdx: cupR.apexIdx, bowScale: 0.64,
      },
      {
        id: 'bikini_center', label: '胸前系结', side: 'center', anchor: centerBow,
        members: [
          { idx: cupR.innerBotIdx, offset: [cupR.innerA[0] - centerBow[0], cupR.innerA[1] - centerBow[1], cupR.innerA[2] - centerBow[2]] },
          { idx: cupR.innerBotIdx - cupR.cols, offset: [cupR.pos[(cupR.innerBotIdx - cupR.cols) * 3] - centerBow[0], cupR.pos[(cupR.innerBotIdx - cupR.cols) * 3 + 1] - centerBow[1], cupR.pos[(cupR.innerBotIdx - cupR.cols) * 3 + 2] - centerBow[2]] },
        ],
        bowAnchor: centerBow, bowIdx: -1, bowScale: 0.78,
      },
    ],
  });
  const pieceL = new ClothPiece({
    id: 'bikini_cup_l', geometry: cupL.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: cupL.structural, bendPairs: cupL.bend,
    thickness: 0.008, drag: 0.028, friction: 0.52, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      {
        id: 'bikini_neck_l', label: '右挂脖系带', side: 'left', anchor: cupL.apexA,
        strapTarget: [neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073],
        members: [
          { idx: cupL.apexIdx, offset: [0, -0.004, -0.004] },
          { idx: Math.min(cupL.cols - 1, cupL.apexIdx + 1), offset: [cupL.pos[(cupL.apexIdx + 1) * 3] - cupL.apexA[0], cupL.pos[(cupL.apexIdx + 1) * 3 + 1] - cupL.apexA[1], cupL.pos[(cupL.apexIdx + 1) * 3 + 2] - cupL.apexA[2]] },
          { idx: cupL.outerBotIdx, offset: [cupL.outerA[0] - cupL.apexA[0], cupL.outerA[1] - cupL.apexA[1], cupL.outerA[2] - cupL.apexA[2]] },
        ],
        bowAnchor: cupL.apexA, bowIdx: cupL.apexIdx, bowScale: 0.64,
      },
      {
        id: 'bikini_center', hiddenRing: true, side: 'center', anchor: centerBow,
        members: [
          { idx: cupL.innerBotIdx, offset: [cupL.innerA[0] - centerBow[0], cupL.innerA[1] - centerBow[1], cupL.innerA[2] - centerBow[2]] },
          { idx: cupL.innerBotIdx - cupL.cols, offset: [cupL.pos[(cupL.innerBotIdx - cupL.cols) * 3] - centerBow[0], cupL.pos[(cupL.innerBotIdx - cupL.cols) * 3 + 1] - centerBow[1], cupL.pos[(cupL.innerBotIdx - cupL.cols) * 3 + 2] - centerBow[2]] },
        ],
      },
    ],
  });
  pieces.push(pieceR, pieceL);
  ribbons.push(new RibbonTail({ parentCloth: pieceR, anchorIdx: cupR.apexIdx, fastenerId: 'bikini_neck_r', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.28, -0.82, 0.45], ringDrift: [-1.4, 0.0, 2.0] }));
  ribbons.push(new RibbonTail({ parentCloth: pieceL, anchorIdx: cupL.apexIdx, fastenerId: 'bikini_neck_l', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.28, -0.82, 0.45], ringDrift: [1.4, 0.0, 2.0] }));
  ribbons.push(new RibbonTail({ parentCloth: pieceR, anchorIdx: cupR.innerBotIdx, fastenerId: 'bikini_center', segments: 7, segLen: 0.0135, width: 0.0062, color: 0x15161b, initialDir: [0.0, -0.90, 0.42], ringDrift: [0.0, 0.0, 2.4] }));

  // --- High-cut V-front & cheeky V-back tie-side bikini bottom ---
  const hipHighY = collider.hipY + 0.064;
  const hipLowY = collider.hipY - 0.104;
  const fCols = 20, fRows = 14, fPos = [], fUV = [];
  for (let r = 0; r < fRows; r++) {
    const v = r / (fRows - 1);
    const halfSpan = Math.PI * (0.50 * Math.pow(1.0 - v, 0.85) + 0.11);
    for (let c = 0; c < fCols; c++) {
      const u = c / (fCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      // High-leg V arch: sits high on outer hip bones, sensual front dip at center
      const vDip = Math.cos((u - 0.5) * Math.PI) * 0.042 * (1.0 - v * 0.72);
      const y = (hipHighY - vDip) - v * (hipHighY - hipLowY - vDip * 0.35);
      const pt = torsoSurfacePoint(collider, Math.max(hipLowY, y), ang, 0.015 + 0.003 * v);
      collider.pushPointOutside(pt, 0.014);
      fPos.push(pt.x, pt.y, pt.z);
      fUV.push(u * 0.9, 1.0 - v);
    }
  }
  const fGeom = buildGridGeometry(fPos, fUV, fCols, fRows, false);
  const { structural: fStruct, bend: fBend } = buildGridConstraints(fPos, fCols, fRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.06 : 1.0));
  const bRightIdx = 0, bLeftIdx = fCols - 1;
  const rHipA = [fPos[bRightIdx * 3], fPos[bRightIdx * 3 + 1], fPos[bRightIdx * 3 + 2]];
  const lHipA = [fPos[bLeftIdx * 3], fPos[bLeftIdx * 3 + 1], fPos[bLeftIdx * 3 + 2]];

  const bFront = new ClothPiece({
    id: 'bikini_front', geometry: fGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: fStruct, bendPairs: fBend,
    thickness: 0.008, drag: 0.025, friction: 0.56, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      { id: 'bikini_hip_r', label: '左侧髋蝴蝶结', side: 'right', anchor: rHipA, members: [{ idx: bRightIdx, offset: [0, 0, 0] }, { idx: fCols, offset: [fPos[fCols * 3] - rHipA[0], fPos[fCols * 3 + 1] - rHipA[1], fPos[fCols * 3 + 2] - rHipA[2]] }], bowAnchor: rHipA, bowIdx: bRightIdx, bowScale: 0.86 },
      { id: 'bikini_hip_l', label: '右侧髋蝴蝶结', side: 'left', anchor: lHipA, members: [{ idx: bLeftIdx, offset: [0, 0, 0] }, { idx: fCols * 2 - 1, offset: [fPos[(fCols * 2 - 1) * 3] - lHipA[0], fPos[(fCols * 2 - 1) * 3 + 1] - lHipA[1], fPos[(fCols * 2 - 1) * 3 + 2] - lHipA[2]] }], bowAnchor: lHipA, bowIdx: bLeftIdx, bowScale: 0.86 },
    ],
  });
  pieces.push(bFront);
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bRightIdx, fastenerId: 'bikini_hip_r', segments: 10, segLen: 0.017, width: 0.0072, color: 0x15161b, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bRightIdx, segments: 9, segLen: 0.015, width: 0.0052, color: 0x22252e, initialDir: [-0.15, -0.94, 0.28] }));
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bLeftIdx, fastenerId: 'bikini_hip_l', segments: 10, segLen: 0.017, width: 0.0072, color: 0x15161b, initialDir: [0.36, -0.88, 0.28], ringDrift: [3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bLeftIdx, segments: 9, segLen: 0.015, width: 0.0052, color: 0x22252e, initialDir: [0.15, -0.94, 0.28] }));

  // Cheeky sculpted V-back panel: taut rear waistband pinned cleanly at upper glute curve (ZERO hammock sag!)
  const bkCols = 18, bkRows = 14, bkPos = [], bkUV = [];
  for (let r = 0; r < bkRows; r++) {
    const v = r / (bkRows - 1);
    const halfSpan = Math.PI * (0.48 * Math.pow(1.0 - v, 0.84) + 0.12);
    for (let c = 0; c < bkCols; c++) {
      const u = c / (bkCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const vDip = Math.cos((u - 0.5) * Math.PI) * 0.018 * (1.0 - v * 0.7);
      const y = (hipHighY + 0.004 - vDip) - v * (hipHighY - hipLowY - vDip * 0.3);
      const pt = torsoSurfacePoint(collider, Math.max(hipLowY, y), ang, 0.018 + 0.003 * v);
      collider.pushPointOutside(pt, 0.014);
      bkPos.push(pt.x, pt.y, pt.z);
      bkUV.push(u * 0.9, 1.0 - v);
    }
  }
  const bkGeom = buildGridGeometry(bkPos, bkUV, bkCols, bkRows, false);
  const { structural: bkStruct, bend: bkBend } = buildGridConstraints(bkPos, bkCols, bkRows, false, (c, r, dir) => (r <= 2 && dir === 'h' ? 0.05 : 1.0));
  const bkQ1 = Math.floor(bkCols * 0.33), bkMid = Math.floor(bkCols * 0.5), bkQ2 = Math.floor(bkCols * 0.67);
  pieces.push(new ClothPiece({
    id: 'bikini_back', geometry: bkGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bkStruct, bendPairs: bkBend,
    thickness: 0.009, drag: 0.025, friction: 0.60, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      {
        id: 'bikini_hip_l', hiddenRing: true, side: 'left', anchor: lHipA,
        members: [
          { idx: 0, offset: [0, 0, 0] },
          { idx: bkQ1, offset: [bkPos[bkQ1 * 3] - lHipA[0], bkPos[bkQ1 * 3 + 1] - lHipA[1], bkPos[bkQ1 * 3 + 2] - lHipA[2]] },
          { idx: bkMid, offset: [bkPos[bkMid * 3] - lHipA[0], bkPos[bkMid * 3 + 1] - lHipA[1], bkPos[bkMid * 3 + 2] - lHipA[2]] },
        ],
      },
      {
        id: 'bikini_hip_r', hiddenRing: true, side: 'right', anchor: rHipA,
        members: [
          { idx: bkCols - 1, offset: [0, 0, 0] },
          { idx: bkQ2, offset: [bkPos[bkQ2 * 3] - rHipA[0], bkPos[bkQ2 * 3 + 1] - rHipA[1], bkPos[bkQ2 * 3 + 2] - rHipA[2]] },
        ],
      },
    ],
  }));

  return { id: 'lace_bikini', label: '系带蕾丝比基尼', pieces, ribbons };
}

/** 8. NEW Alluring Asian Couture Preset: High-Slit Backless Cheongsam / Qipao */
function buildCheongsamSlit(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const topY = collider.neckY - 0.004;
  const hipCutY = collider.hipY - 0.115;
  const totalLen = 1.04;
  const neckSideX = 0.056;

  // --- Front contoured bodice -> dramatic narrow bilateral high-slit skirt panel ---
  const fCols = 28, fRows = 30, fPos = [], fUV = [];
  for (let r = 0; r < fRows; r++) {
    const v = r / (fRows - 1);
    const y = topY - v * totalLen;
    // Sleek tailored Mandarin halter bodice (ZERO underarm side-wing flare!) -> bilateral high thigh slit!
    let halfSpan;
    if (v < 0.24) {
      halfSpan = Math.PI * (0.17 + Math.pow(v / 0.24, 1.2) * 0.21);
    } else if (v < 0.48) {
      halfSpan = Math.PI * (0.38 + ((v - 0.24) / 0.24) * 0.06);
    } else {
      const sv = (v - 0.48) / 0.52;
      halfSpan = Math.PI * (0.36 - sv * 0.08);
    }
    for (let c = 0; c < fCols; c++) {
      const u = c / (fCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const slitSway = v > 0.48 ? Math.sin(u * Math.PI * 6.0) * 0.008 * ((v - 0.48) / 0.52) : 0.0;
      const clear = 0.015 + Math.max(0, v - 0.48) * 0.050 + slitSway;
      let pt = y >= hipCutY
        ? torsoSurfacePoint(collider, y, ang, clear)
        : new THREE.Vector3(
            Math.sin(ang) * (0.165 + (hipCutY - y) * 0.14 + slitSway),
            y,
            Math.cos(ang) * (0.115 + (hipCutY - y) * 0.12 + slitSway * 0.6) + 0.032,
          );
      collider.pushPointOutside(pt, 0.015);
      fPos.push(pt.x, pt.y, pt.z);
      fUV.push(u * 1.25, 1.0 - v);
    }
  }
  const fGeom = buildGridGeometry(fPos, fUV, fCols, fRows, false);
  const { structural: fStruct, bend: fBend } = buildGridConstraints(fPos, fCols, fRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.12 : 1.0));

  const neckC = Math.floor(fCols * 0.5);
  const nL = Math.max(0, neckC - 3), nR = Math.min(fCols - 1, neckC + 3);
  const hipRow = 14;
  const hR = hipRow * fCols, hL = hipRow * fCols + fCols - 1;
  const wR = 11 * fCols, wL = 11 * fCols + fCols - 1;
  const nA = [0.0, (fPos[nL * 3 + 1] + fPos[nR * 3 + 1]) * 0.5 + 0.010, (fPos[nL * 3 + 2] + fPos[nR * 3 + 2]) * 0.5 + 0.010];
  const rHipA = [fPos[hR * 3], fPos[hR * 3 + 1], fPos[hR * 3 + 2]];
  const lHipA = [fPos[hL * 3], fPos[hL * 3 + 1], fPos[hL * 3 + 2]];

  const qFront = new ClothPiece({
    id: 'qipao_front', geometry: fGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: fStruct, bendPairs: fBend,
    thickness: 0.0085, drag: 0.025, friction: 0.52, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      {
        id: 'qipao_neck', label: '旗袍盘扣', side: 'center', anchor: nA,
        strapPairs: [
          { from: [fPos[nL * 3], fPos[nL * 3 + 1], fPos[nL * 3 + 2] + 0.006], to: [-neckSideX, collider.neckY + 0.026, -0.020], nape: [0.0, collider.neckY + 0.022, -0.073], midZ: 0.024 },
          { from: [fPos[nR * 3], fPos[nR * 3 + 1], fPos[nR * 3 + 2] + 0.006], to: [neckSideX, collider.neckY + 0.026, -0.020], nape: [0.0, collider.neckY + 0.022, -0.073], midZ: 0.024 },
        ],
        members: [
          { idx: nL, offset: [fPos[nL * 3] - nA[0], fPos[nL * 3 + 1] - nA[1], fPos[nL * 3 + 2] - nA[2]] },
          { idx: nR, offset: [fPos[nR * 3] - nA[0], fPos[nR * 3 + 1] - nA[1], fPos[nR * 3 + 2] - nA[2]] },
          { idx: neckC, offset: [fPos[neckC * 3] - nA[0], fPos[neckC * 3 + 1] - nA[1], fPos[neckC * 3 + 2] - nA[2]] },
        ],
        bowAnchor: nA, bowIdx: -1, bowScale: 0.78,
      },
      {
        id: 'qipao_right', label: '左侧高衩结', side: 'right', anchor: rHipA,
        members: [
          { idx: hR, offset: [0, 0, 0] },
          { idx: wR, offset: [fPos[wR * 3] - rHipA[0], fPos[wR * 3 + 1] - rHipA[1], fPos[wR * 3 + 2] - rHipA[2]] },
        ],
        bowAnchor: rHipA, bowIdx: hR, bowScale: 0.88,
      },
      {
        id: 'qipao_left', label: '右侧高衩结', side: 'left', anchor: lHipA,
        members: [
          { idx: hL, offset: [0, 0, 0] },
          { idx: wL, offset: [fPos[wL * 3] - lHipA[0], fPos[wL * 3 + 1] - lHipA[1], fPos[wL * 3 + 2] - lHipA[2]] },
        ],
        bowAnchor: lHipA, bowIdx: hL, bowScale: 0.88,
      },
    ],
  });
  pieces.push(qFront);
  ribbons.push(new RibbonTail({ parentCloth: qFront, anchorIdx: neckC, fastenerId: 'qipao_neck', segments: 6, segLen: 0.012, width: 0.0056, color: 0x15161b, initialDir: [0.0, -0.86, 0.50], ringDrift: [0.0, 0.0, 2.3] }));
  ribbons.push(new RibbonTail({ parentCloth: qFront, anchorIdx: hR, fastenerId: 'qipao_right', segments: 11, segLen: 0.0175, width: 0.0076, color: 0x15161b, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: qFront, anchorIdx: hL, fastenerId: 'qipao_left', segments: 11, segLen: 0.0175, width: 0.0076, color: 0x15161b, initialDir: [0.36, -0.88, 0.28], ringDrift: [3.2, 0.0, 2.2] }));

  // --- Backless low-waist rear high-slit panel draping smoothly over glutes & legs ---
  const bCols = 22, bRows = 22, bPos = [], bUV = [];
  const backTopY = rHipA[1] + 0.015;
  const backLen = backTopY - (topY - totalLen);
  for (let r = 0; r < bRows; r++) {
    const v = r / (bRows - 1);
    const y = backTopY - v * backLen;
    const halfSpan = Math.PI * (0.43 - v * 0.14);
    for (let c = 0; c < bCols; c++) {
      const u = c / (bCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, 0.024 + v * 0.044);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.30;
        pt.y = y; pt.x *= 1.0 + 0.06 * t; pt.z -= 0.024 * t;
      }
      collider.pushPointOutside(pt, 0.016);
      bPos.push(pt.x, pt.y, pt.z);
      bUV.push(u * 1.1, 1.0 - v);
    }
  }
  const bGeom = buildGridGeometry(bPos, bUV, bCols, bRows, false);
  const { structural: bStruct, bend: bBend } = buildGridConstraints(bPos, bCols, bRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.06 : 1.0));
  const qbQ1 = Math.floor(bCols * 0.35), qbQ2 = Math.floor(bCols * 0.65);
  pieces.push(new ClothPiece({
    id: 'qipao_back', geometry: bGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bStruct, bendPairs: bBend,
    thickness: 0.010, drag: 0.025, friction: 0.52, density: fabricSpec.density, selfCollide: false,
    fasteners: [
      {
        id: 'qipao_left', hiddenRing: true, side: 'left', anchor: lHipA,
        members: [
          { idx: 0, offset: [0, 0, 0] },
          { idx: qbQ1, offset: [bPos[qbQ1 * 3] - lHipA[0], bPos[qbQ1 * 3 + 1] - lHipA[1], bPos[qbQ1 * 3 + 2] - lHipA[2]] },
        ],
      },
      {
        id: 'qipao_right', hiddenRing: true, side: 'right', anchor: rHipA,
        members: [
          { idx: bCols - 1, offset: [0, 0, 0] },
          { idx: qbQ2, offset: [bPos[qbQ2 * 3] - rHipA[0], bPos[qbQ2 * 3 + 1] - rHipA[1], bPos[qbQ2 * 3 + 2] - rHipA[2]] },
        ],
      },
    ],
  }));

  return { id: 'cheongsam_slit', label: '高开衩挂脖旗袍', pieces, ribbons };
}

/** 9. NEW Alluring Couture Preset: Plunging Deep-V Front-Split Sheer Babydoll Slip */
function buildSlipBabydoll(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const strapApexY = collider.shoulderY - 0.032;
  const skirtLen = 0.57;
  const hipCutY = collider.hipY - 0.115;
  const neckSideX = 0.056;

  // Build symmetric Left & Right open-front sheer babydoll panels meeting at an under-bust cleavage bow!
  const buildHalf = (sideSign, id) => {
    const cols = 20, rows = 20, pos = [], uv = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // Center-front edge parts gently below the under-bust bow into a romantic flutter split!
      const startAng = sideSign * (v < 0.24 ? 0.015 : (0.015 + Math.pow((v - 0.24) / 0.76, 1.15) * 0.19));
      const endAng = sideSign * (Math.PI * (0.72 + v * 0.18));
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1); // u=0 at center front, u=1 at open back
        const ang = startAng + u * (endAng - startAng);
        // Plunging deep-V front neckline -> strap peak -> deep low-cut underarm & open-back scoop (ZERO arm grazing!)
        const peak = Math.exp(-(((u - 0.26) / 0.18) ** 2));
        const frontPlunge = Math.exp(-((u / 0.18) ** 2)) * 0.105;
        const backScoop = Math.pow(Math.max(0, (u - 0.28) / 0.72), 1.12) * 0.220;
        const topY = strapApexY + 0.008 * peak - frontPlunge - backScoop;
        const hemWave = Math.sin(u * Math.PI * 5.0) * 0.014;
        const y = topY - v * (skirtLen - frontPlunge * 0.72 - backScoop * 0.78 + hemWave);
        // Snug underarm rib hug -> airy micro-pleated sheer babydoll A-line flare below bust!
        const pleat = Math.sin(u * Math.PI * 9.0) * 0.012 * Math.pow(v, 1.35);
        const flare = 0.016 + Math.pow(v, 1.45) * 0.082 + pleat;
        let pt = y >= hipCutY
          ? torsoSurfacePoint(collider, y, ang, flare)
          : new THREE.Vector3(
              Math.sin(ang) * (0.185 + (hipCutY - y) * 0.34 + pleat),
              y,
              Math.cos(ang) * (0.125 + (hipCutY - y) * 0.26 + pleat * 0.7) + 0.012,
            );
        collider.pushPointOutside(pt, 0.015);
        pos.push(pt.x, pt.y, pt.z);
        uv.push(u * 1.15, 1.0 - v);
      }
    }
    const geom = buildGridGeometry(pos, uv, cols, rows, false);
    const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.14 : 1.0));
    const strapIdx = Math.round(cols * 0.28);
    const bowRow = 4;
    const bowIdx = bowRow * cols;
    const backIdx = cols - 1;
    return {
      geom, structural, bend, pos, cols, rows, strapIdx, bowIdx, backIdx,
      strapA: [pos[strapIdx * 3], pos[strapIdx * 3 + 1] + 0.006, pos[strapIdx * 3 + 2] + 0.005],
      bowA: [pos[bowIdx * 3], pos[bowIdx * 3 + 1], pos[bowIdx * 3 + 2]],
      backA: [pos[backIdx * 3], pos[backIdx * 3 + 1], pos[backIdx * 3 + 2]],
    };
  };

  const hR = buildHalf(-1, 'babydoll_r');
  const hL = buildHalf(1, 'babydoll_l');
  const centerBow = [
    0.0,
    (hR.bowA[1] + hL.bowA[1]) * 0.5 + 0.004,
    Math.max(hR.bowA[2], hL.bowA[2]) + 0.008,
  ];

  const pR = new ClothPiece({
    id: 'babydoll_r', geometry: hR.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: hR.structural, bendPairs: hR.bend,
    thickness: 0.0082, drag: 0.028, friction: 0.46, density: fabricSpec.density * 0.80, selfCollide: true,
    fasteners: [
      {
        id: 'babydoll_sr', label: '左细肩带', side: 'right', anchor: hR.strapA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: hR.strapIdx, offset: [0, -0.006, -0.005] },
          { idx: hR.backIdx, offset: [hR.backA[0] - hR.strapA[0], hR.backA[1] - hR.strapA[1], hR.backA[2] - hR.strapA[2]] },
        ],
        bowAnchor: hR.strapA, bowIdx: hR.strapIdx, bowScale: 0.66,
      },
      {
        id: 'babydoll_center', label: '胸前蝴蝶结', side: 'center', anchor: centerBow,
        members: [
          { idx: hR.bowIdx, offset: [hR.bowA[0] - centerBow[0], hR.bowA[1] - centerBow[1], hR.bowA[2] - centerBow[2]] },
          { idx: 0, offset: [hR.pos[0] - centerBow[0], hR.pos[1] - centerBow[1], hR.pos[2] - centerBow[2]] },
        ],
        bowAnchor: centerBow, bowIdx: -1, bowScale: 0.84,
      },
    ],
  });
  const pL = new ClothPiece({
    id: 'babydoll_l', geometry: hL.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: hL.structural, bendPairs: hL.bend,
    thickness: 0.0082, drag: 0.028, friction: 0.46, density: fabricSpec.density * 0.80, selfCollide: true,
    fasteners: [
      {
        id: 'babydoll_sl', label: '右细肩带', side: 'left', anchor: hL.strapA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: hL.strapIdx, offset: [0, -0.006, -0.005] },
          { idx: hL.backIdx, offset: [hL.backA[0] - hL.strapA[0], hL.backA[1] - hL.strapA[1], hL.backA[2] - hL.strapA[2]] },
        ],
        bowAnchor: hL.strapA, bowIdx: hL.strapIdx, bowScale: 0.66,
      },
      {
        id: 'babydoll_center', hiddenRing: true, side: 'center', anchor: centerBow,
        members: [
          { idx: hL.bowIdx, offset: [hL.bowA[0] - centerBow[0], hL.bowA[1] - centerBow[1], hL.bowA[2] - centerBow[2]] },
          { idx: 0, offset: [hL.pos[0] - centerBow[0], hL.pos[1] - centerBow[1], hL.pos[2] - centerBow[2]] },
        ],
      },
    ],
  });
  pieces.push(pR, pL);
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: hR.strapIdx, fastenerId: 'babydoll_sr', segments: 6, segLen: 0.0125, width: 0.0055, color: 0x15161b, initialDir: [-0.26, -0.82, 0.48], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: hL.strapIdx, fastenerId: 'babydoll_sl', segments: 6, segLen: 0.0125, width: 0.0055, color: 0x15161b, initialDir: [0.26, -0.82, 0.48], ringDrift: [1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: hR.bowIdx, fastenerId: 'babydoll_center', segments: 10, segLen: 0.016, width: 0.0072, color: 0x15161b, initialDir: [-0.14, -0.92, 0.36], ringDrift: [0.0, 0.0, 2.6] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: hL.bowIdx, segments: 9, segLen: 0.0145, width: 0.0054, color: 0x22252e, initialDir: [0.14, -0.92, 0.36] }));

  return { id: 'slip_babydoll', label: '深V系带蕾丝睡裙', pieces, ribbons };
}

/** 10. NEW Alluring Two-Piece: Cropped Sweetheart Bustier & Knife-Pleated Micro-Mini Skirt */
function buildCutoutCorset(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const neckSideX = 0.056;

  // --- Cropped Sweetheart Bustier Top (exposes slender bare waist & navel!) ---
  const tCols = 28, tRows = 14, tPos = [], tUV = [];
  const bustTopY = collider.shoulderY - 0.042;
  const bustLen = 0.168;
  for (let r = 0; r < tRows; r++) {
    const v = r / (tRows - 1);
    const halfSpan = Math.PI * (0.48 + 0.08 * v);
    for (let c = 0; c < tCols; c++) {
      const u = c / (tCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      // Dramatic sweetheart twin bust peaks & plunging center dip
      const peakL = Math.exp(-(((u - 0.28) / 0.17) ** 2));
      const peakR = Math.exp(-(((u - 0.72) / 0.17) ** 2));
      const heart = 0.032 * (peakL + peakR) - 0.046 * Math.exp(-(((u - 0.5) / 0.13) ** 2));
      const botArch = 0.018 * Math.exp(-(((u - 0.5) / 0.24) ** 2)); // subtle V-hem above waist
      const y = (bustTopY + heart) - v * (bustLen + botArch);
      const pt = torsoSurfacePoint(collider, y, ang, 0.016 + 0.008 * Math.cos((u - 0.5) * Math.PI));
      collider.pushPointOutside(pt, 0.014);
      tPos.push(pt.x, pt.y, pt.z);
      tUV.push(u * 1.2, 1.0 - v);
    }
  }
  const tGeom = buildGridGeometry(tPos, tUV, tCols, tRows, false);
  const { structural: tStruct, bend: tBend } = buildGridConstraints(tPos, tCols, tRows, false, (c, r, dir) => ((r <= 1 || r >= tRows - 2) && dir === 'h' ? 0.12 : 1.0));
  const srIdx = Math.round(tCols * 0.28), slIdx = Math.round(tCols * 0.72);
  const srA = [tPos[srIdx * 3], tPos[srIdx * 3 + 1] + 0.006, tPos[srIdx * 3 + 2] + 0.006];
  const slA = [tPos[slIdx * 3], tPos[slIdx * 3 + 1] + 0.006, tPos[slIdx * 3 + 2] + 0.006];

  const bustier = new ClothPiece({
    id: 'corset_top', geometry: tGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: tStruct, bendPairs: tBend,
    thickness: 0.0085, drag: 0.024, friction: 0.54, density: fabricSpec.density * 0.90, selfCollide: true,
    fasteners: [
      {
        id: 'corset_sr', label: '左抹胸肩带', side: 'right', anchor: srA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: srIdx, offset: [0, -0.006, -0.006] },
          { idx: 0, offset: [tPos[0] - srA[0], tPos[1] - srA[1], tPos[2] - srA[2]] },
          { idx: (tRows - 1) * tCols, offset: [tPos[(tRows - 1) * tCols * 3] - srA[0], tPos[(tRows - 1) * tCols * 3 + 1] - srA[1], tPos[(tRows - 1) * tCols * 3 + 2] - srA[2]] },
        ],
        bowAnchor: srA, bowIdx: srIdx, bowScale: 0.70,
      },
      {
        id: 'corset_sl', label: '右抹胸肩带', side: 'left', anchor: slA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: slIdx, offset: [0, -0.006, -0.006] },
          { idx: tCols - 1, offset: [tPos[(tCols - 1) * 3] - slA[0], tPos[(tCols - 1) * 3 + 1] - slA[1], tPos[(tCols - 1) * 3 + 2] - slA[2]] },
          { idx: tRows * tCols - 1, offset: [tPos[(tRows * tCols - 1) * 3] - slA[0], tPos[(tRows * tCols - 1) * 3 + 1] - slA[1], tPos[(tRows * tCols - 1) * 3 + 2] - slA[2]] },
        ],
        bowAnchor: slA, bowIdx: slIdx, bowScale: 0.70,
      },
    ],
  });
  pieces.push(bustier);
  ribbons.push(new RibbonTail({ parentCloth: bustier, anchorIdx: srIdx, fastenerId: 'corset_sr', segments: 6, segLen: 0.012, width: 0.0056, color: 0x15161b, initialDir: [-0.26, -0.82, 0.48], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: bustier, anchorIdx: slIdx, fastenerId: 'corset_sl', segments: 6, segLen: 0.012, width: 0.0056, color: 0x15161b, initialDir: [0.26, -0.82, 0.48], ringDrift: [1.4, 0.0, 2.2] }));

  // --- Low-Rise Knife-Pleated Micro-Mini Wrap Skirt (front + cheeky rear wrap!) ---
  const hipBaseY = collider.hipY + 0.056;
  const hipCutY = collider.hipY - 0.115;
  const miniLen = 0.210;
  const sCols = 32, sRows = 15, sPos = [], sUV = [];
  for (let r = 0; r < sRows; r++) {
    const v = r / (sRows - 1);
    const halfSpan = Math.PI * (0.55 - 0.01 * v);
    for (let c = 0; c < sCols; c++) {
      const u = c / (sCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const dip = Math.cos((u - 0.5) * Math.PI) * 0.030;
      const y = (hipBaseY - dip) - v * (miniLen + 0.025 * Math.cos((u - 0.5) * Math.PI));
      const pleat = Math.sin(u * Math.PI * 14.0) * 0.013 * (0.20 + 0.80 * v);
      const flare = 0.018 + v * v * 0.044 + pleat;
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, flare);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.15;
        pt.y = y; pt.x *= 1.0 + 0.11 * t; pt.z = pt.z * (1.0 + 0.06 * t) + 0.018 * t + pleat * 0.5;
      }
      collider.pushPointOutside(pt, 0.015);
      sPos.push(pt.x, pt.y, pt.z);
      sUV.push(u * 1.4, 1.0 - v);
    }
  }
  const sGeom = buildGridGeometry(sPos, sUV, sCols, sRows, false);
  const { structural: sStruct, bend: sBend } = buildGridConstraints(sPos, sCols, sRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.10 : 1.0));
  const rTie = 0, lTie = sCols - 1;
  const rHipA = [sPos[rTie * 3], sPos[rTie * 3 + 1], sPos[rTie * 3 + 2]];
  const lHipA = [sPos[lTie * 3], sPos[lTie * 3 + 1], sPos[lTie * 3 + 2]];

  const microF = new ClothPiece({
    id: 'micro_front', geometry: sGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: sStruct, bendPairs: sBend,
    thickness: 0.0085, drag: 0.022, friction: 0.52, density: fabricSpec.density, selfCollide: true,
    fasteners: [
      { id: 'micro_right', label: '左侧短裙结', side: 'right', anchor: rHipA, members: [{ idx: rTie, offset: [0, 0, 0] }, { idx: sCols, offset: [sPos[sCols * 3] - rHipA[0], sPos[sCols * 3 + 1] - rHipA[1], sPos[sCols * 3 + 2] - rHipA[2]] }], bowAnchor: rHipA, bowIdx: rTie, bowScale: 0.88 },
      { id: 'micro_left', label: '右侧短裙结', side: 'left', anchor: lHipA, members: [{ idx: lTie, offset: [0, 0, 0] }, { idx: sCols * 2 - 1, offset: [sPos[(sCols * 2 - 1) * 3] - lHipA[0], sPos[(sCols * 2 - 1) * 3 + 1] - lHipA[1], sPos[(sCols * 2 - 1) * 3 + 2] - lHipA[2]] }], bowAnchor: lHipA, bowIdx: lTie, bowScale: 0.88 },
    ],
  });
  pieces.push(microF);
  ribbons.push(new RibbonTail({ parentCloth: microF, anchorIdx: rTie, fastenerId: 'micro_right', segments: 10, segLen: 0.017, width: 0.0076, color: 0x15161b, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: microF, anchorIdx: lTie, fastenerId: 'micro_left', segments: 10, segLen: 0.017, width: 0.0076, color: 0x15161b, initialDir: [0.36, -0.88, 0.28], ringDrift: [3.2, 0.0, 2.2] }));

  // Rear pleated micro-mini panel (taut tailored rear waistband across lower back — ZERO center V-sag!)
  const bCols = 24, bRows = 14, bPos = [], bUV = [];
  for (let r = 0; r < bRows; r++) {
    const v = r / (bRows - 1);
    const halfSpan = Math.PI * (0.48 - 0.01 * v);
    for (let c = 0; c < bCols; c++) {
      const u = c / (bCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const y = (hipBaseY + 0.018) - v * (miniLen + 0.020);
      const pleat = Math.sin(u * Math.PI * 10.0) * 0.011 * v;
      const pt = torsoSurfacePoint(collider, Math.max(hipCutY, y), ang, 0.022 + v * v * 0.042 + pleat);
      if (y < hipCutY) {
        const t = (hipCutY - y) / 0.15;
        pt.y = y; pt.x *= 1.0 + 0.11 * t; pt.z = pt.z * (1.0 + 0.06 * t) - 0.022 * t;
      }
      collider.pushPointOutside(pt, 0.016);
      bPos.push(pt.x, pt.y, pt.z);
      bUV.push(u * 1.25, 1.0 - v);
    }
  }
  const bGeom = buildGridGeometry(bPos, bUV, bCols, bRows, false);
  const { structural: bStruct, bend: bBend } = buildGridConstraints(bPos, bCols, bRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.05 : (r === 2 && dir === 'h' ? 0.14 : 1.0)));
  const mbQ1 = Math.floor(bCols * 0.33), mbMid = Math.floor(bCols * 0.5), mbQ2 = Math.floor(bCols * 0.67);
  pieces.push(new ClothPiece({
    id: 'micro_back', geometry: bGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bStruct, bendPairs: bBend,
    thickness: 0.010, drag: 0.022, friction: 0.56, density: fabricSpec.density, selfCollide: false,
    fasteners: [
      {
        id: 'micro_left', hiddenRing: true, side: 'left', anchor: lHipA,
        members: [
          { idx: 0, offset: [0, 0, 0] },
          { idx: mbQ1, offset: [bPos[mbQ1 * 3] - lHipA[0], bPos[mbQ1 * 3 + 1] - lHipA[1], bPos[mbQ1 * 3 + 2] - lHipA[2]] },
          { idx: mbMid, offset: [bPos[mbMid * 3] - lHipA[0], bPos[mbMid * 3 + 1] - lHipA[1], bPos[mbMid * 3 + 2] - lHipA[2]] },
        ],
      },
      {
        id: 'micro_right', hiddenRing: true, side: 'right', anchor: rHipA,
        members: [
          { idx: bCols - 1, offset: [0, 0, 0] },
          { idx: mbQ2, offset: [bPos[mbQ2 * 3] - rHipA[0], bPos[mbQ2 * 3 + 1] - rHipA[1], bPos[mbQ2 * 3 + 2] - rHipA[2]] },
        ],
      },
    ],
  }));

  return { id: 'cutout_corset', label: '抹胸百褶超短裙', pieces, ribbons };
}

/** Shared helper: sleek high-cut V-front & taut cheeky V-back tie-side brief (zero rear hammock sag) */
function appendTieBrief(pieces, ribbons, collider, fabricSpec, prefix, { leftLabel = '左侧髋蝴蝶结', rightLabel = '右侧髋蝴蝶结', highOffset = 0.056 } = {}) {
  const hipHighY = collider.hipY + highOffset;
  const hipLowY = collider.hipY - 0.104;
  const fCols = 20, fRows = 14, fPos = [], fUV = [];
  for (let r = 0; r < fRows; r++) {
    const v = r / (fRows - 1);
    const halfSpan = Math.PI * (0.49 * Math.pow(1.0 - v, 0.85) + 0.11);
    for (let c = 0; c < fCols; c++) {
      const u = c / (fCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const vDip = Math.cos((u - 0.5) * Math.PI) * 0.040 * (1.0 - v * 0.72);
      const y = (hipHighY - vDip) - v * (hipHighY - hipLowY - vDip * 0.35);
      const pt = torsoSurfacePoint(collider, Math.max(hipLowY, y), ang, 0.015 + 0.003 * v);
      collider.pushPointOutside(pt, 0.014);
      fPos.push(pt.x, pt.y, pt.z);
      fUV.push(u * 0.9, 1.0 - v);
    }
  }
  const fGeom = buildGridGeometry(fPos, fUV, fCols, fRows, false);
  const { structural: fStruct, bend: fBend } = buildGridConstraints(fPos, fCols, fRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.06 : 1.0));
  const bRightIdx = 0, bLeftIdx = fCols - 1;
  const rHipA = [fPos[bRightIdx * 3], fPos[bRightIdx * 3 + 1], fPos[bRightIdx * 3 + 2]];
  const lHipA = [fPos[bLeftIdx * 3], fPos[bLeftIdx * 3 + 1], fPos[bLeftIdx * 3 + 2]];
  const idR = `${prefix}_hip_r`, idL = `${prefix}_hip_l`;

  const bFront = new ClothPiece({
    id: `${prefix}_front`, geometry: fGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: fStruct, bendPairs: fBend,
    thickness: 0.008, drag: 0.024, friction: 0.56, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      { id: idR, label: leftLabel, side: 'right', anchor: rHipA, members: [{ idx: bRightIdx, offset: [0, 0, 0] }, { idx: fCols, offset: [fPos[fCols * 3] - rHipA[0], fPos[fCols * 3 + 1] - rHipA[1], fPos[fCols * 3 + 2] - rHipA[2]] }], bowAnchor: rHipA, bowIdx: bRightIdx, bowScale: 0.84 },
      { id: idL, label: rightLabel, side: 'left', anchor: lHipA, members: [{ idx: bLeftIdx, offset: [0, 0, 0] }, { idx: fCols * 2 - 1, offset: [fPos[(fCols * 2 - 1) * 3] - lHipA[0], fPos[(fCols * 2 - 1) * 3 + 1] - lHipA[1], fPos[(fCols * 2 - 1) * 3 + 2] - lHipA[2]] }], bowAnchor: lHipA, bowIdx: bLeftIdx, bowScale: 0.84 },
    ],
  });
  pieces.push(bFront);
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bRightIdx, fastenerId: idR, segments: 9, segLen: 0.0165, width: 0.0068, color: 0x15161b, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: bFront, anchorIdx: bLeftIdx, fastenerId: idL, segments: 9, segLen: 0.0165, width: 0.0068, color: 0x15161b, initialDir: [0.36, -0.88, 0.28], ringDrift: [3.2, 0.0, 2.2] }));

  const bkCols = 18, bkRows = 14, bkPos = [], bkUV = [];
  for (let r = 0; r < bkRows; r++) {
    const v = r / (bkRows - 1);
    const halfSpan = Math.PI * (0.48 * Math.pow(1.0 - v, 0.84) + 0.12);
    for (let c = 0; c < bkCols; c++) {
      const u = c / (bkCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const vDip = Math.cos((u - 0.5) * Math.PI) * 0.016 * (1.0 - v * 0.7);
      const y = (hipHighY + 0.004 - vDip) - v * (hipHighY - hipLowY - vDip * 0.3);
      const pt = torsoSurfacePoint(collider, Math.max(hipLowY, y), ang, 0.018 + 0.003 * v);
      collider.pushPointOutside(pt, 0.014);
      bkPos.push(pt.x, pt.y, pt.z);
      bkUV.push(u * 0.9, 1.0 - v);
    }
  }
  const bkGeom = buildGridGeometry(bkPos, bkUV, bkCols, bkRows, false);
  const { structural: bkStruct, bend: bkBend } = buildGridConstraints(bkPos, bkCols, bkRows, false, (c, r, dir) => (r <= 2 && dir === 'h' ? 0.05 : 1.0));
  const bkQ1 = Math.floor(bkCols * 0.33), bkMid = Math.floor(bkCols * 0.5), bkQ2 = Math.floor(bkCols * 0.67);
  pieces.push(new ClothPiece({
    id: `${prefix}_back`, geometry: bkGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bkStruct, bendPairs: bkBend,
    thickness: 0.009, drag: 0.024, friction: 0.60, density: fabricSpec.density * 0.85, selfCollide: false,
    fasteners: [
      {
        id: idL, hiddenRing: true, side: 'left', anchor: lHipA,
        members: [
          { idx: 0, offset: [0, 0, 0] },
          { idx: bkQ1, offset: [bkPos[bkQ1 * 3] - lHipA[0], bkPos[bkQ1 * 3 + 1] - lHipA[1], bkPos[bkQ1 * 3 + 2] - lHipA[2]] },
          { idx: bkMid, offset: [bkPos[bkMid * 3] - lHipA[0], bkPos[bkMid * 3 + 1] - lHipA[1], bkPos[bkMid * 3 + 2] - lHipA[2]] },
        ],
      },
      {
        id: idR, hiddenRing: true, side: 'right', anchor: rHipA,
        members: [
          { idx: bkCols - 1, offset: [0, 0, 0] },
          { idx: bkQ2, offset: [bkPos[bkQ2 * 3] - rHipA[0], bkPos[bkQ2 * 3 + 1] - rHipA[1], bkPos[bkQ2 * 3 + 2] - rHipA[2]] },
        ],
      },
    ],
  }));
}

/** 11. NEW Lingerie Library: Plunging High-Cut One-Piece Lace Teddy / Bodysuit */
function buildLaceTeddy(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const topY = collider.shoulderY - 0.022;
  const botY = collider.hipY - 0.104;
  const neckSideX = 0.056;

  // Front plunging V-neck hourglass cutout bodysuit panel (tapers smoothly from bust -> narrow waist -> high-cut pelvic arch!)
  const fCols = 24, fRows = 26, fPos = [], fUV = [];
  for (let r = 0; r < fRows; r++) {
    const v = r / (fRows - 1);
    const y = topY - v * (topY - botY);
    // Hourglass width profile: twin bust coverage -> sculpted waist cutout -> hip curve -> tapered V-crotch
    let halfSpan;
    if (v < 0.34) {
      halfSpan = Math.PI * (0.28 + Math.sin((v / 0.34) * Math.PI * 0.85) * 0.13);
    } else if (v < 0.62) {
      const mv = (v - 0.34) / 0.28;
      halfSpan = Math.PI * (0.35 - Math.sin(mv * Math.PI) * 0.13);
    } else {
      const lv = (v - 0.62) / 0.38;
      halfSpan = Math.PI * (0.44 * Math.pow(1.0 - lv, 0.82) + 0.10);
    }
    for (let c = 0; c < fCols; c++) {
      const u = c / (fCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      // Deep sensual plunge V neckline right down the sternum
      const plunge = (1.0 - Math.min(1.0, v / 0.42)) * Math.exp(-(((u - 0.5) / 0.18) ** 2)) * 0.135;
      const py = Math.max(botY, y - plunge);
      const pt = torsoSurfacePoint(collider, py, ang, 0.015 + 0.004 * Math.sin(v * Math.PI));
      collider.pushPointOutside(pt, 0.014);
      fPos.push(pt.x, pt.y, pt.z);
      fUV.push(u * 1.1, 1.0 - v);
    }
  }
  const fGeom = buildGridGeometry(fPos, fUV, fCols, fRows, false);
  const { structural: fStruct, bend: fBend } = buildGridConstraints(fPos, fCols, fRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.10 : 1.0));

  const srIdx = Math.round(fCols * 0.20), slIdx = Math.round(fCols * 0.80);
  const hipRow = 17;
  const hRIdx = hipRow * fCols, hLIdx = hipRow * fCols + fCols - 1;
  const srA = [fPos[srIdx * 3], fPos[srIdx * 3 + 1] + 0.005, fPos[srIdx * 3 + 2] + 0.005];
  const slA = [fPos[slIdx * 3], fPos[slIdx * 3 + 1] + 0.005, fPos[slIdx * 3 + 2] + 0.005];
  const hRA = [fPos[hRIdx * 3], fPos[hRIdx * 3 + 1], fPos[hRIdx * 3 + 2]];
  const hLA = [fPos[hLIdx * 3], fPos[hLIdx * 3 + 1], fPos[hLIdx * 3 + 2]];

  const teddyFront = new ClothPiece({
    id: 'teddy_front', geometry: fGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: fStruct, bendPairs: fBend,
    thickness: 0.0082, drag: 0.025, friction: 0.56, density: fabricSpec.density * 0.84, selfCollide: false,
    fasteners: [
      {
        id: 'teddy_neck_r', label: '左挂脖细带', side: 'right', anchor: srA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [{ idx: srIdx, offset: [0, -0.005, -0.005] }, { idx: 0, offset: [fPos[0] - srA[0], fPos[1] - srA[1], fPos[2] - srA[2]] }],
        bowAnchor: srA, bowIdx: srIdx, bowScale: 0.66,
      },
      {
        id: 'teddy_neck_l', label: '右挂脖细带', side: 'left', anchor: slA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [{ idx: slIdx, offset: [0, -0.005, -0.005] }, { idx: fCols - 1, offset: [fPos[(fCols - 1) * 3] - slA[0], fPos[(fCols - 1) * 3 + 1] - slA[1], fPos[(fCols - 1) * 3 + 2] - slA[2]] }],
        bowAnchor: slA, bowIdx: slIdx, bowScale: 0.66,
      },
      {
        id: 'teddy_hip_r', label: '左侧高叉系结', side: 'right', anchor: hRA,
        members: [{ idx: hRIdx, offset: [0, 0, 0] }, { idx: hRIdx + fCols, offset: [fPos[(hRIdx + fCols) * 3] - hRA[0], fPos[(hRIdx + fCols) * 3 + 1] - hRA[1], fPos[(hRIdx + fCols) * 3 + 2] - hRA[2]] }],
        bowAnchor: hRA, bowIdx: hRIdx, bowScale: 0.82,
      },
      {
        id: 'teddy_hip_l', label: '右侧高叉系结', side: 'left', anchor: hLA,
        members: [{ idx: hLIdx, offset: [0, 0, 0] }, { idx: hLIdx + fCols, offset: [fPos[(hLIdx + fCols) * 3] - hLA[0], fPos[(hLIdx + fCols) * 3 + 1] - hLA[1], fPos[(hLIdx + fCols) * 3 + 2] - hLA[2]] }],
        bowAnchor: hLA, bowIdx: hLIdx, bowScale: 0.82,
      },
    ],
  });
  pieces.push(teddyFront);
  ribbons.push(new RibbonTail({ parentCloth: teddyFront, anchorIdx: srIdx, fastenerId: 'teddy_neck_r', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.26, -0.84, 0.45], ringDrift: [-1.4, 0.0, 2.0] }));
  ribbons.push(new RibbonTail({ parentCloth: teddyFront, anchorIdx: slIdx, fastenerId: 'teddy_neck_l', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.26, -0.84, 0.45], ringDrift: [1.4, 0.0, 2.0] }));
  ribbons.push(new RibbonTail({ parentCloth: teddyFront, anchorIdx: hRIdx, fastenerId: 'teddy_hip_r', segments: 9, segLen: 0.0165, width: 0.0068, color: 0x15161b, initialDir: [-0.36, -0.88, 0.28], ringDrift: [-3.0, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: teddyFront, anchorIdx: hLIdx, fastenerId: 'teddy_hip_l', segments: 9, segLen: 0.0165, width: 0.0068, color: 0x15161b, initialDir: [0.36, -0.88, 0.28], ringDrift: [3.0, 0.0, 2.2] }));

  // Low open-back cheeky teddy rear panel anchored cleanly to hip ties (ZERO hammock sag)
  const bkCols = 18, bkRows = 14, bkPos = [], bkUV = [];
  const bkTopY = collider.hipY + 0.070;
  for (let r = 0; r < bkRows; r++) {
    const v = r / (bkRows - 1);
    const halfSpan = Math.PI * (0.46 * Math.pow(1.0 - v, 0.84) + 0.11);
    for (let c = 0; c < bkCols; c++) {
      const u = c / (bkCols - 1);
      const ang = Math.PI + (u - 0.5) * 2.0 * halfSpan;
      const y = bkTopY - v * (bkTopY - botY);
      const pt = torsoSurfacePoint(collider, Math.max(botY, y), ang, 0.018 + 0.003 * v);
      collider.pushPointOutside(pt, 0.014);
      bkPos.push(pt.x, pt.y, pt.z);
      bkUV.push(u * 0.9, 1.0 - v);
    }
  }
  const bkGeom = buildGridGeometry(bkPos, bkUV, bkCols, bkRows, false);
  const { structural: bkStruct, bend: bkBend } = buildGridConstraints(bkPos, bkCols, bkRows, false, (c, r, dir) => (r <= 2 && dir === 'h' ? 0.05 : 1.0));
  const q1 = Math.floor(bkCols * 0.33), mid = Math.floor(bkCols * 0.5), q2 = Math.floor(bkCols * 0.67);
  pieces.push(new ClothPiece({
    id: 'teddy_back', geometry: bkGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bkStruct, bendPairs: bkBend,
    thickness: 0.009, drag: 0.024, friction: 0.60, density: fabricSpec.density * 0.84, selfCollide: false,
    fasteners: [
      { id: 'teddy_hip_l', hiddenRing: true, side: 'left', anchor: hLA, members: [{ idx: 0, offset: [0, 0, 0] }, { idx: q1, offset: [bkPos[q1 * 3] - hLA[0], bkPos[q1 * 3 + 1] - hLA[1], bkPos[q1 * 3 + 2] - hLA[2]] }, { idx: mid, offset: [bkPos[mid * 3] - hLA[0], bkPos[mid * 3 + 1] - hLA[1], bkPos[mid * 3 + 2] - hLA[2]] }] },
      { id: 'teddy_hip_r', hiddenRing: true, side: 'right', anchor: hRA, members: [{ idx: bkCols - 1, offset: [0, 0, 0] }, { idx: q2, offset: [bkPos[q2 * 3] - hRA[0], bkPos[q2 * 3 + 1] - hRA[1], bkPos[q2 * 3 + 2] - hRA[2]] }] },
    ],
  }));

  return { id: 'lace_teddy', label: '镂空连体泰迪衣', pieces, ribbons };
}

/** 12. NEW Lingerie Library: Iconic 3-Piece Lace Bralette + Waist Garter Belt with 4 Physics Suspenders + Tie Brief */
function buildGarterSet(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const neckSideX = 0.056;
  const neckStrapY = collider.neckY + 0.028;
  const napeY = collider.neckY + 0.024;

  // --- Sculpted Lace Bralette Top (plunging sweetheart bralette band, snug ribcage contour) ---
  const bCols = 26, bRows = 11, bPos = [], bUV = [];
  const braTopY = collider.shoulderY - 0.044;
  const braLen = 0.136;
  for (let r = 0; r < bRows; r++) {
    const v = r / (bRows - 1);
    const halfSpan = Math.PI * (0.37 + 0.07 * v);
    for (let c = 0; c < bCols; c++) {
      const u = c / (bCols - 1);
      const ang = (u - 0.5) * 2.0 * halfSpan;
      const peakL = Math.exp(-(((u - 0.27) / 0.16) ** 2));
      const peakR = Math.exp(-(((u - 0.73) / 0.16) ** 2));
      const sideDrop = Math.pow(Math.abs(u - 0.5) * 2.0, 2.0) * 0.058;
      const heart = 0.036 * (peakL + peakR) - 0.052 * Math.exp(-(((u - 0.5) / 0.12) ** 2)) - sideDrop;
      const y = (braTopY + heart) - v * (braLen + 0.012 * (peakL + peakR) - sideDrop * 0.65);
      const pt = torsoSurfacePoint(collider, y, ang, 0.014 + 0.004 * Math.cos((u - 0.5) * Math.PI));
      collider.pushPointOutside(pt, 0.014);
      bPos.push(pt.x, pt.y, pt.z);
      bUV.push(u * 1.25, 1.0 - v);
    }
  }
  const bGeom = buildGridGeometry(bPos, bUV, bCols, bRows, false);
  const { structural: bStruct, bend: bBend } = buildGridConstraints(bPos, bCols, bRows, false, (c, r, dir) => ((r <= 1 || r >= bRows - 2) && dir === 'h' ? 0.10 : 1.0));
  const srIdx = Math.round(bCols * 0.27), slIdx = Math.round(bCols * 0.73);
  const srA = [bPos[srIdx * 3], bPos[srIdx * 3 + 1] + 0.005, bPos[srIdx * 3 + 2] + 0.005];
  const slA = [bPos[slIdx * 3], bPos[slIdx * 3 + 1] + 0.005, bPos[slIdx * 3 + 2] + 0.005];

  const bralette = new ClothPiece({
    id: 'garter_bra', geometry: bGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: bStruct, bendPairs: bBend,
    thickness: 0.008, drag: 0.025, friction: 0.55, density: fabricSpec.density * 0.82, selfCollide: false,
    fasteners: [
      {
        id: 'garter_bra_r', label: '左肩带系结', side: 'right', anchor: srA,
        strapTarget: [-neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073],
        members: [{ idx: srIdx, offset: [0, -0.005, -0.005] }, { idx: 0, offset: [bPos[0] - srA[0], bPos[1] - srA[1], bPos[2] - srA[2]] }, { idx: (bRows - 1) * bCols, offset: [bPos[(bRows - 1) * bCols * 3] - srA[0], bPos[(bRows - 1) * bCols * 3 + 1] - srA[1], bPos[(bRows - 1) * bCols * 3 + 2] - srA[2]] }],
        bowAnchor: srA, bowIdx: srIdx, bowScale: 0.66,
      },
      {
        id: 'garter_bra_l', label: '右肩带系结', side: 'left', anchor: slA,
        strapTarget: [neckSideX, neckStrapY, -0.020], strapNape: [0.0, napeY, -0.073],
        members: [{ idx: slIdx, offset: [0, -0.005, -0.005] }, { idx: bCols - 1, offset: [bPos[(bCols - 1) * 3] - slA[0], bPos[(bCols - 1) * 3 + 1] - slA[1], bPos[(bCols - 1) * 3 + 2] - slA[2]] }, { idx: bRows * bCols - 1, offset: [bPos[(bRows * bCols - 1) * 3] - slA[0], bPos[(bRows * bCols - 1) * 3 + 1] - slA[1], bPos[(bRows * bCols - 1) * 3 + 2] - slA[2]] }],
        bowAnchor: slA, bowIdx: slIdx, bowScale: 0.66,
      },
    ],
  });
  pieces.push(bralette);
  ribbons.push(new RibbonTail({ parentCloth: bralette, anchorIdx: srIdx, fastenerId: 'garter_bra_r', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.26, -0.82, 0.48], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: bralette, anchorIdx: slIdx, fastenerId: 'garter_bra_l', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.26, -0.82, 0.48], ringDrift: [1.4, 0.0, 2.2] }));

  // --- Fitted Lace Waist Garter Belt + 4 Real Physics Dangling Suspender Straps! ---
  const gCols = 32, gRows = 8, gPos = [], gUV = [];
  const garterTopY = collider.waistY + 0.010;
  const garterH = 0.076;
  for (let r = 0; r < gRows; r++) {
    const v = r / (gRows - 1);
    for (let c = 0; c < gCols; c++) {
      const u = c / (gCols - 1);
      const ang = (u - 0.5) * Math.PI * 1.92; // nearly full waist wrap opening gently at back clasp
      const frontPoint = Math.exp(-(((u - 0.5) / 0.16) ** 2)) * 0.032; // classic pointed lace front garter tab
      const y = garterTopY - v * (garterH + frontPoint);
      const pt = torsoSurfacePoint(collider, y, ang, 0.018);
      collider.pushPointOutside(pt, 0.015);
      gPos.push(pt.x, pt.y, pt.z);
      gUV.push(u * 2.0, 1.0 - v);
    }
  }
  const gGeom = buildGridGeometry(gPos, gUV, gCols, gRows, false);
  const { structural: gStruct, bend: gBend } = buildGridConstraints(gPos, gCols, gRows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.06 : 1.0));
  const gMidIdx = Math.floor(gCols * 0.5);
  const gA = [gPos[gMidIdx * 3], gPos[gMidIdx * 3 + 1], gPos[gMidIdx * 3 + 2]];
  const gMembers = [];
  for (const frac of [0.02, 0.25, 0.5, 0.75, 0.98]) {
    const idx = Math.min(gCols - 1, Math.round(frac * (gCols - 1)));
    gMembers.push({ idx, offset: [gPos[idx * 3] - gA[0], gPos[idx * 3 + 1] - gA[1], gPos[idx * 3 + 2] - gA[2]] });
  }
  const garterBelt = new ClothPiece({
    id: 'garter_belt', geometry: gGeom, material: fabricSpec.makeMaterial(),
    structuralPairs: gStruct, bendPairs: gBend,
    thickness: 0.0085, drag: 0.022, friction: 0.58, density: fabricSpec.density * 0.90, selfCollide: false,
    fasteners: [
      { id: 'garter_clasp', label: '吊袜带腰扣', side: 'center', anchor: gA, members: gMembers, bowAnchor: gA, bowIdx: gMidIdx, bowScale: 0.80 },
    ],
  });
  pieces.push(garterBelt);
  ribbons.push(new RibbonTail({ parentCloth: garterBelt, anchorIdx: gMidIdx, fastenerId: 'garter_clasp', segments: 7, segLen: 0.014, width: 0.0062, color: 0x15161b, initialDir: [0.0, -0.92, 0.36], ringDrift: [0.0, 0.0, 2.4] }));

  // 4 signature flowing suspender garter ribbons cascading down front & rear thighs!
  const botRow = (gRows - 1) * gCols;
  const suspSpecs = [
    { frac: 0.38, dir: [-0.08, -0.96, 0.26] }, // front-left thigh suspender
    { frac: 0.62, dir: [0.08, -0.96, 0.26] },  // front-right thigh suspender
    { frac: 0.14, dir: [-0.08, -0.96, -0.26] }, // rear-left thigh suspender
    { frac: 0.86, dir: [0.08, -0.96, -0.26] },  // rear-right thigh suspender
  ];
  for (const sp of suspSpecs) {
    const aIdx = botRow + Math.round(sp.frac * (gCols - 1));
    ribbons.push(new RibbonTail({ parentCloth: garterBelt, anchorIdx: aIdx, segments: 16, segLen: 0.023, width: 0.0105, color: 0x14161b, initialDir: sp.dir }));
  }

  // Matching cheeky tie-side brief underneath the garter belt
  appendTieBrief(pieces, ribbons, collider, fabricSpec, 'garter', { leftLabel: '左侧底裤结', rightLabel: '右侧底裤结', highOffset: 0.044 });

  return { id: 'garter_set', label: '吊袜带蕾丝三件套', pieces, ribbons };
}

/** 13. NEW Boudoir Sleepwear: Belted Silk Kimono Wrap Robe (untie center sash -> lapels sweep dramatically open!) */
function buildKimonoRobe(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const shY = collider.shoulderY - 0.004;
  const robeLen = 0.78;
  const hipCutY = collider.hipY - 0.115;

  const buildLapel = (sideSign, id) => {
    const cols = 22, rows = 24, pos = [], uv = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // Graceful diagonal kimono crossover V-front meeting at waist sash!
      const crossFront = v < 0.36 ? (0.14 - (v / 0.36) * 0.22) : (-0.08 + ((v - 0.36) / 0.64) * 0.16);
      const startAng = sideSign * crossFront;
      const endAng = sideSign * Math.PI * 1.015;
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const ang = startAng + u * (endAng - startAng);
        const armDrop = Math.exp(-(((u - 0.50) / 0.20) ** 2)) * 0.072;
        const y = (shY - armDrop) - v * (robeLen - armDrop * 0.72);
        const clear = 0.019 + Math.pow(v, 1.35) * 0.068 + (sideSign > 0 ? 0.004 : 0.0);
        let pt = y >= hipCutY
          ? torsoSurfacePoint(collider, y, ang, clear)
          : new THREE.Vector3(
              Math.sin(ang) * (0.195 + (hipCutY - y) * 0.26),
              y,
              Math.cos(ang) * (0.135 + (hipCutY - y) * 0.22) + (Math.cos(ang) >= 0 ? 0.014 : -0.014),
            );
        collider.pushPointOutside(pt, 0.017);
        pos.push(pt.x, pt.y, pt.z);
        uv.push(u * 1.3, 1.0 - v);
      }
    }
    const geom = buildGridGeometry(pos, uv, cols, rows, false);
    const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.12 : 1.0));
    const shIdx = Math.round(cols * 0.24);
    const backShIdx = Math.round(cols * 0.78);
    const sashRow = 9;
    const sashIdx = sashRow * cols;
    const sashSideIdx = sashRow * cols + Math.round(cols * 0.42);
    return {
      geom, structural, bend, pos, cols, rows, shIdx, backShIdx, sashIdx, sashSideIdx,
      shA: [pos[shIdx * 3], pos[shIdx * 3 + 1] + 0.004, pos[shIdx * 3 + 2]],
      backShA: [pos[backShIdx * 3], pos[backShIdx * 3 + 1], pos[backShIdx * 3 + 2]],
      sashA: [pos[sashIdx * 3], pos[sashIdx * 3 + 1], pos[sashIdx * 3 + 2]],
      sashSideA: [pos[sashSideIdx * 3], pos[sashSideIdx * 3 + 1], pos[sashSideIdx * 3 + 2]],
    };
  };

  const rHalf = buildLapel(-1, 'robe_r');
  const lHalf = buildLapel(1, 'robe_l');
  const sashCenter = [0.0, (rHalf.sashA[1] + lHalf.sashA[1]) * 0.5, Math.max(rHalf.sashA[2], lHalf.sashA[2]) + 0.012];

  const pR = new ClothPiece({
    id: 'robe_r', geometry: rHalf.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: rHalf.structural, bendPairs: rHalf.bend,
    thickness: 0.009, drag: 0.030, friction: 0.44, density: fabricSpec.density * 0.88, selfCollide: true,
    fasteners: [
      {
        id: 'robe_sh_r', label: '左肩衣领扣', side: 'right', anchor: rHalf.shA,
        members: [
          { idx: rHalf.shIdx, offset: [0, -0.004, 0] },
          { idx: rHalf.backShIdx, offset: [rHalf.backShA[0] - rHalf.shA[0], rHalf.backShA[1] - rHalf.shA[1], rHalf.backShA[2] - rHalf.shA[2]] },
          { idx: rHalf.cols - 1, offset: [rHalf.pos[(rHalf.cols - 1) * 3] - rHalf.shA[0], rHalf.pos[(rHalf.cols - 1) * 3 + 1] - rHalf.shA[1], rHalf.pos[(rHalf.cols - 1) * 3 + 2] - rHalf.shA[2]] },
        ],
        bowAnchor: rHalf.shA, bowIdx: rHalf.shIdx, bowScale: 0.68,
      },
      {
        id: 'robe_sash', label: '浴袍腰带结', side: 'center', anchor: sashCenter,
        members: [
          { idx: rHalf.sashIdx, offset: [rHalf.sashA[0] - sashCenter[0], rHalf.sashA[1] - sashCenter[1], rHalf.sashA[2] - sashCenter[2]] },
          { idx: rHalf.sashSideIdx, offset: [rHalf.sashSideA[0] - sashCenter[0], rHalf.sashSideA[1] - sashCenter[1], rHalf.sashSideA[2] - sashCenter[2]] },
        ],
        bowAnchor: sashCenter, bowIdx: -1, bowScale: 0.96,
      },
    ],
  });
  const pL = new ClothPiece({
    id: 'robe_l', geometry: lHalf.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: lHalf.structural, bendPairs: lHalf.bend,
    thickness: 0.009, drag: 0.030, friction: 0.44, density: fabricSpec.density * 0.88, selfCollide: true,
    fasteners: [
      {
        id: 'robe_sh_l', label: '右肩衣领扣', side: 'left', anchor: lHalf.shA,
        members: [
          { idx: lHalf.shIdx, offset: [0, -0.004, 0] },
          { idx: lHalf.backShIdx, offset: [lHalf.backShA[0] - lHalf.shA[0], lHalf.backShA[1] - lHalf.shA[1], lHalf.backShA[2] - lHalf.shA[2]] },
          { idx: lHalf.cols - 1, offset: [lHalf.pos[(lHalf.cols - 1) * 3] - lHalf.shA[0], lHalf.pos[(lHalf.cols - 1) * 3 + 1] - lHalf.shA[1], lHalf.pos[(lHalf.cols - 1) * 3 + 2] - lHalf.shA[2]] },
        ],
        bowAnchor: lHalf.shA, bowIdx: lHalf.shIdx, bowScale: 0.68,
      },
      {
        id: 'robe_sash', hiddenRing: true, side: 'center', anchor: sashCenter,
        members: [
          { idx: lHalf.sashIdx, offset: [lHalf.sashA[0] - sashCenter[0], lHalf.sashA[1] - sashCenter[1], lHalf.sashA[2] - sashCenter[2]] },
          { idx: lHalf.sashSideIdx, offset: [lHalf.sashSideA[0] - sashCenter[0], lHalf.sashSideA[1] - sashCenter[1], lHalf.sashSideA[2] - sashCenter[2]] },
        ],
      },
    ],
  });
  pieces.push(pR, pL);
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: rHalf.shIdx, fastenerId: 'robe_sh_r', segments: 6, segLen: 0.013, width: 0.0058, color: 0x15161b, initialDir: [-0.28, -0.82, 0.46], ringDrift: [-1.8, 0.0, 2.0] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: lHalf.shIdx, fastenerId: 'robe_sh_l', segments: 6, segLen: 0.013, width: 0.0058, color: 0x15161b, initialDir: [0.28, -0.82, 0.46], ringDrift: [1.8, 0.0, 2.0] }));
  // Wide satin kimono sash belt tails cascading down front!
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: rHalf.sashIdx, fastenerId: 'robe_sash', segments: 14, segLen: 0.020, width: 0.018, color: 0x171920, initialDir: [-0.16, -0.92, 0.34], ringDrift: [0.0, 0.0, 2.8] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: lHalf.sashIdx, segments: 13, segLen: 0.019, width: 0.016, color: 0x20232d, initialDir: [0.18, -0.92, 0.34] }));

  return { id: 'kimono_robe', label: '系带丝绸浴袍', pieces, ribbons };
}

/** 14. NEW Boudoir Sleepwear: Bias-Cut Side-Slit Satin Chemise Slip */
function buildSatinChemise(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const topY = collider.shoulderY - 0.036;
  const skirtLen = 0.72;
  const hipCutY = collider.hipY - 0.115;
  const neckSideX = 0.056;

  // Bias-cut tubular wrap chemise opening cleanly along an asymmetric right-thigh high slit!
  const cols = 38, rows = 26, pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    // Wraps 338° around torso, parting dynamically along right thigh (angle ~ -0.52*PI) into a daring thigh slit!
    const slitGap = v > 0.44 ? ((v - 0.44) / 0.56) * 0.42 : 0.04;
    const totalSpan = Math.PI * 2.0 - slitGap;
    const startAng = -Math.PI * 0.46 + slitGap * 0.5;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const ang = startAng + u * totalSpan;
      // Draped cowl front neckline + clean armhole scoop (ZERO armpit flare!) + plunging open back
      const frontCos = Math.cos(ang);
      const sideSin = Math.abs(Math.sin(ang));
      const cowlDip = Math.max(0, frontCos) * 0.046;
      const armScoop = Math.pow(sideSin, 1.3) * 0.088;
      const backScoop = Math.max(0, -frontCos) * 0.175;
      const topDrop = cowlDip + armScoop + backScoop;
      const y = (topY - topDrop) - v * (skirtLen - topDrop * 0.76);
      const clear = 0.016 + Math.pow(v, 1.55) * 0.052;
      let pt = y >= hipCutY
        ? torsoSurfacePoint(collider, y, ang, clear)
        : new THREE.Vector3(
            Math.sin(ang) * (0.182 + (hipCutY - y) * 0.22),
            y,
            Math.cos(ang) * (0.128 + (hipCutY - y) * 0.19),
          );
      collider.pushPointOutside(pt, 0.015);
      pos.push(pt.x, pt.y, pt.z);
      uv.push(u * 1.8, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.08 : 1.0));

  // Locate front-right strap peak, front-left strap peak, rear anchors, and thigh-slit clasp!
  const srIdx = Math.round(cols * 0.09);
  const slIdx = Math.round(cols * 0.33);
  const bkRIdx = Math.round(cols * 0.85);
  const bkLIdx = Math.round(cols * 0.62);
  const slitRow = 12;
  const slitAIdx = slitRow * cols;
  const slitBIdx = slitRow * cols + cols - 1;

  const srA = [pos[srIdx * 3], pos[srIdx * 3 + 1] + 0.006, pos[srIdx * 3 + 2] + 0.005];
  const slA = [pos[slIdx * 3], pos[slIdx * 3 + 1] + 0.006, pos[slIdx * 3 + 2] + 0.005];
  const slitA = [
    (pos[slitAIdx * 3] + pos[slitBIdx * 3]) * 0.5,
    (pos[slitAIdx * 3 + 1] + pos[slitBIdx * 3 + 1]) * 0.5,
    (pos[slitAIdx * 3 + 2] + pos[slitBIdx * 3 + 2]) * 0.5,
  ];

  const chemise = new ClothPiece({
    id: 'satin_chemise', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend,
    thickness: 0.0082, drag: 0.025, friction: 0.44, density: fabricSpec.density * 0.82, selfCollide: true,
    fasteners: [
      {
        id: 'chemise_sr', label: '左吊带肩扣', side: 'right', anchor: srA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: srIdx, offset: [0, -0.006, -0.005] },
          { idx: bkRIdx, offset: [pos[bkRIdx * 3] - srA[0], pos[bkRIdx * 3 + 1] - srA[1], pos[bkRIdx * 3 + 2] - srA[2]] },
        ],
        bowAnchor: srA, bowIdx: srIdx, bowScale: 0.66,
      },
      {
        id: 'chemise_sl', label: '右吊带肩扣', side: 'left', anchor: slA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: slIdx, offset: [0, -0.006, -0.005] },
          { idx: bkLIdx, offset: [pos[bkLIdx * 3] - slA[0], pos[bkLIdx * 3 + 1] - slA[1], pos[bkLIdx * 3 + 2] - slA[2]] },
        ],
        bowAnchor: slA, bowIdx: slIdx, bowScale: 0.66,
      },
      {
        id: 'chemise_slit', label: '高开衩系结', side: 'right', anchor: slitA,
        members: [
          { idx: slitAIdx, offset: [pos[slitAIdx * 3] - slitA[0], pos[slitAIdx * 3 + 1] - slitA[1], pos[slitAIdx * 3 + 2] - slitA[2]] },
          { idx: slitBIdx, offset: [pos[slitBIdx * 3] - slitA[0], pos[slitBIdx * 3 + 1] - slitA[1], pos[slitBIdx * 3 + 2] - slitA[2]] },
        ],
        bowAnchor: slitA, bowIdx: slitAIdx, bowScale: 0.88,
      },
    ],
  });
  pieces.push(chemise);
  ribbons.push(new RibbonTail({ parentCloth: chemise, anchorIdx: srIdx, fastenerId: 'chemise_sr', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.26, -0.82, 0.46], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: chemise, anchorIdx: slIdx, fastenerId: 'chemise_sl', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.26, -0.82, 0.46], ringDrift: [1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: chemise, anchorIdx: slitAIdx, fastenerId: 'chemise_slit', segments: 11, segLen: 0.018, width: 0.0074, color: 0x15161b, initialDir: [-0.34, -0.88, 0.28], ringDrift: [-3.2, 0.0, 2.2] }));

  return { id: 'satin_chemise', label: '侧开衩真丝吊带裙', pieces, ribbons };
}

/** 15. NEW Lingerie Library: Structured Hourglass Boned Corset Bodice + Matching Cheeky Tie Brief */
function buildUnderbustCorset(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const neckSideX = 0.056;

  // Structured hourglass corset wrapping 340° from sculpted sweetheart bustline down to pointed Victorian hip tabs!
  const cols = 36, rows = 20, pos = [], uv = [];
  const topBaseY = collider.shoulderY - 0.044;
  const bodyLen = 0.345;
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      // Wraps seamlessly 360° so front busk clasp kisses closed with ZERO center slit gap!
      const ang = (u - 0.5) * Math.PI * 2.00 + Math.PI;
      const frontDist = Math.min(u, 1.0 - u); // 0 at center front clasp, 0.5 at center back
      const sideSin = Math.abs(Math.sin(ang));
      const peak = Math.exp(-(((frontDist - 0.12) / 0.075) ** 2)) * 0.030;
      const plunge = Math.exp(-((frontDist / 0.05) ** 2)) * 0.032;
      const armDrop = Math.pow(sideSin, 1.15) * 0.095;
      const backDrop = Math.exp(-(((u - 0.5) / 0.24) ** 2)) * 0.082;
      const hipPoint = Math.exp(-((frontDist / 0.14) ** 2)) * 0.044;
      const topAdj = peak - plunge - armDrop - backDrop;
      const y = (topBaseY + topAdj) - v * (bodyLen + hipPoint + topAdj * 0.65);
      const pt = torsoSurfacePoint(collider, y, ang, 0.015 + 0.002 * Math.sin(v * Math.PI));
      collider.pushPointOutside(pt, 0.015);
      pos.push(pt.x, pt.y, pt.z);
      uv.push(u * 1.6, 1.0 - v);
    }
  }
  const geom = buildGridGeometry(pos, uv, cols, rows, false);
  // Stiff corset boning structure along top/bottom rims & vertical stays
  const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => {
    if ((r <= 1 || r >= rows - 2) && dir === 'h') return 0.06;
    if (dir === 'v' && c % 4 === 0) return 0.12;
    return 0.65;
  });

  const buskTopR = 0, buskTopL = cols - 1;
  const buskMidRow = Math.floor(rows * 0.5);
  const buskMidR = buskMidRow * cols, buskMidL = buskMidRow * cols + cols - 1;
  const buskBotR = (rows - 1) * cols, buskBotL = rows * cols - 1;
  const srIdx = Math.round(cols * 0.87), slIdx = Math.round(cols * 0.13);
  const bkMidIdx = Math.round(cols * 0.5);

  const buskA = [
    (pos[buskMidR * 3] + pos[buskMidL * 3]) * 0.5,
    (pos[buskMidR * 3 + 1] + pos[buskMidL * 3 + 1]) * 0.5,
    Math.max(pos[buskMidR * 3 + 2], pos[buskMidL * 3 + 2]) + 0.008,
  ];
  const srA = [pos[srIdx * 3], pos[srIdx * 3 + 1] + 0.006, pos[srIdx * 3 + 2] + 0.005];
  const slA = [pos[slIdx * 3], pos[slIdx * 3 + 1] + 0.006, pos[slIdx * 3 + 2] + 0.005];

  const corset = new ClothPiece({
    id: 'boned_corset', geometry: geom, material: fabricSpec.makeMaterial(),
    structuralPairs: structural, bendPairs: bend,
    thickness: 0.009, drag: 0.022, friction: 0.60, density: fabricSpec.density * 0.96, selfCollide: false,
    fasteners: [
      {
        id: 'corset_front', label: '前胸暗扣系带', side: 'center', anchor: buskA,
        members: [buskTopR, buskTopL, buskMidR, buskMidL, buskBotR, buskBotL].map((idx) => ({
          idx, offset: [pos[idx * 3] - buskA[0], pos[idx * 3 + 1] - buskA[1], pos[idx * 3 + 2] - buskA[2]],
        })),
        bowAnchor: buskA, bowIdx: -1, bowScale: 0.88,
      },
      {
        id: 'bcorset_sr', label: '左马甲肩带', side: 'right', anchor: srA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: srIdx, offset: [0, -0.006, -0.005] },
          { idx: bkMidIdx, offset: [pos[bkMidIdx * 3] - srA[0], pos[bkMidIdx * 3 + 1] - srA[1], pos[bkMidIdx * 3 + 2] - srA[2]] },
        ],
        bowAnchor: srA, bowIdx: srIdx, bowScale: 0.66,
      },
      {
        id: 'bcorset_sl', label: '右马甲肩带', side: 'left', anchor: slA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: slIdx, offset: [0, -0.006, -0.005] },
        ],
        bowAnchor: slA, bowIdx: slIdx, bowScale: 0.66,
      },
    ],
  });
  pieces.push(corset);
  ribbons.push(new RibbonTail({ parentCloth: corset, anchorIdx: buskMidR, fastenerId: 'corset_front', segments: 9, segLen: 0.0155, width: 0.0072, color: 0x15161b, initialDir: [0.0, -0.92, 0.36], ringDrift: [0.0, 0.0, 2.6] }));
  ribbons.push(new RibbonTail({ parentCloth: corset, anchorIdx: srIdx, fastenerId: 'bcorset_sr', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.26, -0.82, 0.46], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: corset, anchorIdx: slIdx, fastenerId: 'bcorset_sl', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.26, -0.82, 0.46], ringDrift: [1.4, 0.0, 2.2] }));

  appendTieBrief(pieces, ribbons, collider, fabricSpec, 'bcorset', { leftLabel: '左侧底裤结', rightLabel: '右侧底裤结', highOffset: 0.036 });

  return { id: 'underbust_corset', label: '束腰马甲套装', pieces, ribbons };
}

/** 16. NEW Boudoir Sleepwear: Floor-Skimming Sheer Open-Front Negligee Gown (billows magically in Vortex Wind!) */
function buildSheerNegligee(collider, fabricSpec) {
  const pieces = [];
  const ribbons = [];
  const strapApexY = collider.shoulderY - 0.024;
  const gownLen = 1.24;
  const hipCutY = collider.hipY - 0.115;
  const neckSideX = 0.056;

  const buildWing = (sideSign, id) => {
    const cols = 20, rows = 28, pos = [], uv = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // Kisses together at the delicate sternum ribbon bow, then parts gracefully all the way down to the ankles!
      const startAng = sideSign * (v < 0.13 ? 0.018 : (0.018 + Math.pow((v - 0.13) / 0.87, 1.05) * 0.28));
      const endAng = sideSign * (Math.PI * (0.74 + v * 0.24));
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const ang = startAng + u * (endAng - startAng);
        const peak = Math.exp(-(((u - 0.24) / 0.17) ** 2));
        const frontPlunge = Math.exp(-((u / 0.18) ** 2)) * 0.092;
        const backScoop = Math.pow(Math.max(0, (u - 0.26) / 0.74), 1.15) * 0.205;
        const topY = strapApexY + 0.008 * peak - frontPlunge - backScoop;
        const ruffle = Math.sin(u * Math.PI * 10.0) * 0.016 * Math.pow(v, 1.5);
        const y = Math.max(0.06, topY - v * (gownLen - frontPlunge * 0.55 - backScoop * 0.65));
        const flare = 0.018 + Math.pow(v, 1.35) * 0.145 + ruffle;
        let pt = y >= hipCutY
          ? torsoSurfacePoint(collider, y, ang, flare)
          : new THREE.Vector3(
              Math.sin(ang) * (0.195 + (hipCutY - y) * 0.28 + ruffle),
              y,
              Math.cos(ang) * (0.135 + (hipCutY - y) * 0.23 + ruffle * 0.7) + 0.010,
            );
        collider.pushPointOutside(pt, 0.016);
        pos.push(pt.x, pt.y, pt.z);
        uv.push(u * 1.2, 1.0 - v);
      }
    }
    const geom = buildGridGeometry(pos, uv, cols, rows, false);
    const { structural, bend } = buildGridConstraints(pos, cols, rows, false, (c, r, dir) => (r <= 1 && dir === 'h' ? 0.14 : 1.0));
    const strapIdx = Math.round(cols * 0.26);
    const bowIdx = 3 * cols;
    const backIdx = cols - 1;
    return {
      geom, structural, bend, pos, cols, rows, strapIdx, bowIdx, backIdx,
      strapA: [pos[strapIdx * 3], pos[strapIdx * 3 + 1] + 0.006, pos[strapIdx * 3 + 2] + 0.005],
      bowA: [pos[bowIdx * 3], pos[bowIdx * 3 + 1], pos[bowIdx * 3 + 2]],
      backA: [pos[backIdx * 3], pos[backIdx * 3 + 1], pos[backIdx * 3 + 2]],
    };
  };

  const wR = buildWing(-1, 'neg_r');
  const wL = buildWing(1, 'neg_l');
  const bowA = [0.0, (wR.bowA[1] + wL.bowA[1]) * 0.5 + 0.004, Math.max(wR.bowA[2], wL.bowA[2]) + 0.010];

  const pR = new ClothPiece({
    id: 'neg_r', geometry: wR.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: wR.structural, bendPairs: wR.bend,
    thickness: 0.0085, drag: 0.032, friction: 0.42, density: fabricSpec.density * 0.72, selfCollide: true,
    fasteners: [
      {
        id: 'neg_neck_r', label: '左长袍细带', side: 'right', anchor: wR.strapA,
        strapTarget: [-neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: wR.strapIdx, offset: [0, -0.006, -0.005] },
          { idx: wR.backIdx, offset: [wR.backA[0] - wR.strapA[0], wR.backA[1] - wR.strapA[1], wR.backA[2] - wR.strapA[2]] },
        ],
        bowAnchor: wR.strapA, bowIdx: wR.strapIdx, bowScale: 0.66,
      },
      {
        id: 'neg_bow', label: '长睡袍胸结', side: 'center', anchor: bowA,
        members: [
          { idx: wR.bowIdx, offset: [wR.bowA[0] - bowA[0], wR.bowA[1] - bowA[1], wR.bowA[2] - bowA[2]] },
          { idx: 0, offset: [wR.pos[0] - bowA[0], wR.pos[1] - bowA[1], wR.pos[2] - bowA[2]] },
        ],
        bowAnchor: bowA, bowIdx: -1, bowScale: 0.90,
      },
    ],
  });
  const pL = new ClothPiece({
    id: 'neg_l', geometry: wL.geom, material: fabricSpec.makeMaterial(),
    structuralPairs: wL.structural, bendPairs: wL.bend,
    thickness: 0.0085, drag: 0.032, friction: 0.42, density: fabricSpec.density * 0.72, selfCollide: true,
    fasteners: [
      {
        id: 'neg_neck_l', label: '右长袍细带', side: 'left', anchor: wL.strapA,
        strapTarget: [neckSideX, collider.neckY + 0.028, -0.020], strapNape: [0.0, collider.neckY + 0.024, -0.073],
        members: [
          { idx: wL.strapIdx, offset: [0, -0.006, -0.005] },
          { idx: wL.backIdx, offset: [wL.backA[0] - wL.strapA[0], wL.backA[1] - wL.strapA[1], wL.backA[2] - wL.strapA[2]] },
        ],
        bowAnchor: wL.strapA, bowIdx: wL.strapIdx, bowScale: 0.66,
      },
      {
        id: 'neg_bow', hiddenRing: true, side: 'center', anchor: bowA,
        members: [
          { idx: wL.bowIdx, offset: [wL.bowA[0] - bowA[0], wL.bowA[1] - bowA[1], wL.bowA[2] - bowA[2]] },
          { idx: 0, offset: [wL.pos[0] - bowA[0], wL.pos[1] - bowA[1], wL.pos[2] - bowA[2]] },
        ],
      },
    ],
  });
  pieces.push(pR, pL);
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: wR.strapIdx, fastenerId: 'neg_neck_r', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [-0.26, -0.82, 0.46], ringDrift: [-1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: wL.strapIdx, fastenerId: 'neg_neck_l', segments: 6, segLen: 0.012, width: 0.0052, color: 0x15161b, initialDir: [0.26, -0.82, 0.46], ringDrift: [1.4, 0.0, 2.2] }));
  ribbons.push(new RibbonTail({ parentCloth: pR, anchorIdx: wR.bowIdx, fastenerId: 'neg_bow', segments: 12, segLen: 0.018, width: 0.0076, color: 0x15161b, initialDir: [-0.14, -0.92, 0.36], ringDrift: [0.0, 0.0, 2.8] }));
  ribbons.push(new RibbonTail({ parentCloth: pL, anchorIdx: wL.bowIdx, segments: 11, segLen: 0.0165, width: 0.0056, color: 0x22252e, initialDir: [0.14, -0.92, 0.36] }));

  return { id: 'sheer_negligee', label: '透纱露背长睡袍', pieces, ribbons };
}

export const GARMENT_CATEGORIES = [
  { id: 'all', labelKey: 'catAll' },
  { id: 'lingerie', labelKey: 'catLingerie' },
  { id: 'sleepwear', labelKey: 'catSleepwear' },
  { id: 'couture', labelKey: 'catCouture' },
];

export const GARMENT_PRESETS = [
  { id: 'lace_bikini',      label: '系带蕾丝比基尼', category: 'lingerie',  defaultFabric: 'black_lace',     pairFabrics: ['black_lace', 'crimson_lace', 'rose_lace', 'obsidian_satin'], build: buildLaceBikini },
  { id: 'lace_teddy',       label: '镂空连体泰迪衣', category: 'lingerie',  defaultFabric: 'crimson_lace',   pairFabrics: ['crimson_lace', 'black_lace', 'rose_lace', 'sheer_mesh'], build: buildLaceTeddy },
  { id: 'garter_set',       label: '吊袜带蕾丝三件套', category: 'lingerie', defaultFabric: 'rose_lace',     pairFabrics: ['rose_lace', 'crimson_lace', 'black_lace', 'obsidian_satin'], build: buildGarterSet },
  { id: 'underbust_corset', label: '束腰马甲套装',   category: 'lingerie',  defaultFabric: 'obsidian_satin', pairFabrics: ['obsidian_satin', 'burgundy_velvet', 'black_lace', 'crimson_lace'], build: buildUnderbustCorset },
  { id: 'cutout_corset',    label: '抹胸百褶超短裙', category: 'lingerie',  defaultFabric: 'burgundy_velvet', pairFabrics: ['burgundy_velvet', 'obsidian_satin', 'crimson_lace', 'black_lace'], build: buildCutoutCorset },
  { id: 'lace_ensemble',    label: '蕾丝裹裙+披肩',  category: 'lingerie',  defaultFabric: 'black_lace',     pairFabrics: ['black_lace', 'crimson_lace', 'rose_lace', 'sheer_mesh'], build: buildLaceEnsemble },
  { id: 'slip_babydoll',    label: '深V系带蕾丝睡裙', category: 'sleepwear', defaultFabric: 'sheer_mesh',    pairFabrics: ['sheer_mesh', 'rose_lace', 'black_lace', 'mist_organza'], build: buildSlipBabydoll },
  { id: 'kimono_robe',      label: '系带丝绸浴袍',   category: 'sleepwear', defaultFabric: 'champagne_silk', pairFabrics: ['champagne_silk', 'ivory_satin', 'obsidian_satin', 'burgundy_velvet'], build: buildKimonoRobe },
  { id: 'satin_chemise',    label: '侧开衩真丝吊带裙', category: 'sleepwear', defaultFabric: 'ivory_satin',  pairFabrics: ['ivory_satin', 'champagne_silk', 'obsidian_satin', 'rose_lace'], build: buildSatinChemise },
  { id: 'sheer_negligee',   label: '透纱露背长睡袍', category: 'sleepwear', defaultFabric: 'rose_lace',      pairFabrics: ['rose_lace', 'sheer_mesh', 'mist_organza', 'champagne_silk'], build: buildSheerNegligee },
  { id: 'cheongsam_slit',   label: '高开衩挂脖旗袍', category: 'couture',   defaultFabric: 'crimson_lace',   pairFabrics: ['crimson_lace', 'obsidian_satin', 'burgundy_velvet', 'black_lace'], build: buildCheongsamSlit },
  { id: 'pleated_sarong',   label: '百褶高开衩裹裙', category: 'couture',   defaultFabric: 'champagne_silk', pairFabrics: ['champagne_silk', 'ivory_satin', 'black_lace', 'mist_organza'], build: buildPleatedSarong },
  { id: 'halter_dress',     label: '系带露背连衣裙', category: 'couture',   defaultFabric: 'ivory_satin',    pairFabrics: ['ivory_satin', 'obsidian_satin', 'crimson_lace', 'champagne_silk'], build: buildHalterDress },
  { id: 'studio_apron',     label: '系带工作室围裙', category: 'couture',   defaultFabric: 'indigo_denim',   pairFabrics: ['indigo_denim', 'obsidian_satin', 'black_lace', 'ivory_satin'], build: buildStudioApron },
  { id: 'shoulder_cape',    label: '双肩搭扣斗篷',   category: 'couture',   defaultFabric: 'burgundy_velvet', pairFabrics: ['burgundy_velvet', 'obsidian_satin', 'black_lace', 'mist_organza'], build: buildShoulderCape },
  { id: 'silk_scarf',       label: '飘逸挂脖丝巾',   category: 'couture',   defaultFabric: 'mist_organza',   pairFabrics: ['mist_organza', 'champagne_silk', 'sheer_mesh', 'rose_lace'], build: buildSilkScarf },
];

export function pickRandomLook(excludeGarmentId = null, category = 'all') {
  let pool = category && category !== 'all'
    ? GARMENT_PRESETS.filter((g) => g.category === category)
    : GARMENT_PRESETS;
  if (excludeGarmentId && pool.length > 1) {
    pool = pool.filter((g) => g.id !== excludeGarmentId);
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)] || GARMENT_PRESETS[0];
  const fabrics = chosen.pairFabrics && chosen.pairFabrics.length ? chosen.pairFabrics : [chosen.defaultFabric || 'black_lace'];
  const fabricId = fabrics[Math.floor(Math.random() * fabrics.length)];
  return { garmentId: chosen.id, fabricId };
}
