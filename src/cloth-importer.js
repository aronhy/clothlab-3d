import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ClothPiece } from './cloth-engine.js?v=12';

/**
 * Import user-provided local .obj / .glb / .gltf cloth mesh and convert it into a
 * welded, XPBD-ready ClothPiece with structural edges, opposite-vertex bending
 * constraints, auto-fit to active mannequin, and optional auto top-edge pins.
 */
export async function importCustomGarmentFile(file, collider, fabricSpec, fitOpts = {}) {
  const name = (file.name || 'custom').toLowerCase();
  const buf = await file.arrayBuffer();
  let root = null;

  if (name.endsWith('.obj')) {
    const text = new TextDecoder('utf-8').decode(buf);
    root = new OBJLoader().parse(text);
  } else if (name.endsWith('.glb') || name.endsWith('.gltf')) {
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => {
      loader.parse(buf, '', resolve, reject);
    });
    root = gltf.scene;
  } else {
    throw new Error('仅支持 .obj、.glb、.gltf 格式的 3D 服装网格');
  }

  root.updateMatrixWorld(true);
  const rawVerts = [];
  const rawUVs = [];
  const rawTris = [];
  let baseVert = 0;

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry;
    const pAttr = g.getAttribute('position');
    if (!pAttr) return;
    const uvAttr = g.getAttribute('uv');
    const v = new THREE.Vector3();
    for (let i = 0; i < pAttr.count; i++) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(obj.matrixWorld);
      rawVerts.push(v.x, v.y, v.z);
      if (uvAttr) rawUVs.push(uvAttr.getX(i), uvAttr.getY(i));
      else rawUVs.push(0, 0);
    }
    const idx = g.getIndex();
    if (idx) {
      for (let t = 0; t < idx.count; t += 3) {
        rawTris.push(baseVert + idx.getX(t), baseVert + idx.getX(t + 1), baseVert + idx.getX(t + 2));
      }
    } else {
      for (let t = 0; t < pAttr.count; t += 3) {
        rawTris.push(baseVert + t, baseVert + t + 1, baseVert + t + 2);
      }
    }
    baseVert += pAttr.count;
  });

  if (rawTris.length < 3 || rawVerts.length < 9) {
    throw new Error('模型中未找到有效的三角面网格');
  }

  // Compute bounding box
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < rawVerts.length; i += 3) {
    const x = rawVerts[i], y = rawVerts[i + 1], z = rawVerts[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const sizeX = Math.max(1e-5, maxX - minX);
  const sizeY = Math.max(1e-5, maxY - minY);
  const sizeZ = Math.max(1e-5, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  // Spatial weld duplicate vertices (fixes split UV seams so cloth won't tear apart!)
  const weldEps = Math.max(sizeX, sizeY, sizeZ) * 0.0025;
  const invEps = 1.0 / Math.max(1e-6, weldEps);
  const weldMap = new Map();
  const weldedPos = [];
  const weldedUV = [];
  const remap = new Int32Array(rawVerts.length / 3);
  let hasUV = false;

  for (let i = 0; i < rawVerts.length / 3; i++) {
    const x = rawVerts[i * 3], y = rawVerts[i * 3 + 1], z = rawVerts[i * 3 + 2];
    const u = rawUVs[i * 2], v = rawUVs[i * 2 + 1];
    if (u !== 0 || v !== 0) hasUV = true;
    const kx = Math.round(x * invEps);
    const ky = Math.round(y * invEps);
    const kz = Math.round(z * invEps);
    const key = `${kx}_${ky}_${kz}`;
    let wi = weldMap.get(key);
    if (wi === undefined) {
      wi = weldedPos.length / 3;
      weldMap.set(key, wi);
      weldedPos.push(x, y, z);
      weldedUV.push(u, v);
    }
    remap[i] = wi;
  }

  const weldedVertCount = weldedPos.length / 3;
  if (weldedVertCount > 4500) {
    throw new Error(`网格顶点数过高（${weldedVertCount}），请简化到 4000 顶点以内以保证流畅实时物理`);
  }

  // Transform / auto-fit onto active mannequin
  const mode = fitOpts.fitMode || 'auto_top'; // 'auto_top' | 'auto_waist' | 'auto_cape' | 'keep'
  const userScale = fitOpts.scale ?? 1.0;
  const offsetY = fitOpts.offsetY ?? 0.0;
  const offsetZ = fitOpts.offsetZ ?? 0.0;

  // Classify open panel (flat sheet OR curved single-wall arc/poncho/apron) vs closed wraparound garment
  let midMinZ = Infinity;
  let midMaxZ = -Infinity;
  let midSumZ = 0;
  let midCount = 0;
  let topMidSumZ = 0;
  let topMidCount = 0;
  let edgeSumZ = 0;
  let edgeCount = 0;
  for (let i = 0; i < weldedVertCount; i++) {
    const x = weldedPos[i * 3];
    const y = weldedPos[i * 3 + 1];
    const z = weldedPos[i * 3 + 2];
    const dx = Math.abs(x - cx);
    if (dx <= sizeX * 0.22) {
      if (z < midMinZ) midMinZ = z;
      if (z > midMaxZ) midMaxZ = z;
      midSumZ += z;
      midCount++;
      if (y >= maxY - sizeY * 0.35) {
        topMidSumZ += z;
        topMidCount++;
      }
    } else if (dx >= sizeX * 0.36) {
      edgeSumZ += z;
      edgeCount++;
    }
  }
  const midSpanZ = midCount > 0 ? (midMaxZ - midMinZ) : sizeZ;
  const midAvgZ = midCount > 0 ? (midSumZ / midCount) : cz;
  const topMidZ = topMidCount > 0 ? (topMidSumZ / topMidCount) : midAvgZ;
  const edgeAvgZ = edgeCount > 0 ? (edgeSumZ / edgeCount) : cz;
  const isOpenPanel = (sizeZ < sizeX * 0.26) || (midSpanZ < sizeX * 0.28 && sizeZ < sizeX * 0.58);

  const sampleFrontMaxZ = (yLow, yHigh) => {
    let best = 0.08;
    const angles = [-0.55, -0.30, 0.0, 0.30, 0.55];
    for (let k = 0; k <= 8; k++) {
      const y = yLow + (yHigh - yLow) * (k / 8);
      const slice = collider.sampleTorsoSlice?.(y);
      if (!slice) continue;
      for (const a of angles) {
        const z = (slice.cz ?? 0) + Math.cos(a) * collider.sampleTorsoRadiusAt(slice, a);
        if (z > best) best = z;
      }
    }
    return best;
  };
  const sampleBackMinZ = (yLow, yHigh) => {
    let best = -0.08;
    const angles = [Math.PI - 0.55, Math.PI - 0.30, Math.PI, Math.PI + 0.30, Math.PI + 0.55];
    for (let k = 0; k <= 8; k++) {
      const y = yLow + (yHigh - yLow) * (k / 8);
      const slice = collider.sampleTorsoSlice?.(y);
      if (!slice) continue;
      for (const a of angles) {
        const z = (slice.cz ?? 0) + Math.cos(a) * collider.sampleTorsoRadiusAt(slice, a);
        if (z < best) best = z;
      }
    }
    return best;
  };

  let scale = userScale;
  let tgtTopY = maxY;
  let tgtZShift = 0;
  let zFlip = 1;

  if (mode === 'auto_top') {
    scale = (0.48 / sizeY) * userScale;
    tgtTopY = collider.shoulderY + 0.02 + offsetY;
    if (isOpenPanel) {
      if (midAvgZ - edgeAvgZ < -sizeX * 0.03) zFlip = -1;
      const frontMaxZ = sampleFrontMaxZ(tgtTopY - Math.min(sizeY * scale * 0.85, 0.36), tgtTopY);
      tgtZShift = frontMaxZ + 0.018 - (topMidZ - cz) * scale * zFlip + offsetZ;
    } else {
      tgtZShift = offsetZ;
    }
  } else if (mode === 'auto_waist') {
    scale = (0.36 / sizeY) * userScale;
    tgtTopY = collider.hipY + 0.08 + offsetY;
    if (isOpenPanel) {
      if (midAvgZ - edgeAvgZ < -sizeX * 0.03) zFlip = -1;
      const frontMaxZ = sampleFrontMaxZ(tgtTopY - Math.min(sizeY * scale * 0.85, 0.30), tgtTopY);
      tgtZShift = frontMaxZ + 0.018 - (topMidZ - cz) * scale * zFlip + offsetZ;
    } else {
      tgtZShift = offsetZ;
    }
  } else if (mode === 'auto_cape') {
    scale = (0.96 / sizeY) * userScale;
    tgtTopY = collider.shoulderY + 0.05 + offsetY;
    if (isOpenPanel) {
      if (midAvgZ - edgeAvgZ > sizeX * 0.03) zFlip = -1;
      const backMinZ = sampleBackMinZ(tgtTopY - Math.min(sizeY * scale * 0.70, 0.45), tgtTopY);
      tgtZShift = backMinZ - 0.018 - (topMidZ - cz) * scale * zFlip + offsetZ;
    } else {
      tgtZShift = offsetZ;
    }
  } else {
    tgtTopY = maxY + offsetY;
    tgtZShift = offsetZ;
  }

  const finalPos = new Float32Array(weldedPos.length);
  const p = new THREE.Vector3();
  let newMinY = Infinity, newMaxY = -Infinity;
  for (let i = 0; i < weldedVertCount; i++) {
    const x = (weldedPos[i * 3] - cx) * scale;
    const y = tgtTopY - (maxY - weldedPos[i * 3 + 1]) * scale;
    const z = (weldedPos[i * 3 + 2] - cz) * scale * zFlip + tgtZShift;
    p.set(x, y, z);
    collider.pushPointOutside(p, 0.010);
    finalPos[i * 3] = p.x;
    finalPos[i * 3 + 1] = p.y;
    finalPos[i * 3 + 2] = p.z;
    if (p.y < newMinY) newMinY = p.y;
    if (p.y > newMaxY) newMaxY = p.y;
  }

  // Fallback planar UVs if none supplied
  const finalUV = new Float32Array(weldedVertCount * 2);
  if (hasUV) {
    finalUV.set(weldedUV);
  } else {
    for (let i = 0; i < weldedVertCount; i++) {
      finalUV[i * 2] = (finalPos[i * 3] / Math.max(0.1, sizeX * scale)) + 0.5;
      finalUV[i * 2 + 1] = (finalPos[i * 3 + 1] - newMinY) / Math.max(0.1, newMaxY - newMinY);
    }
  }

  // Deduplicate triangles and build structural + opposite-vertex bending constraints
  const cleanTris = [];
  const edgeMap = new Map(); // "lo_hi" -> [oppA, oppB...]
  const structural = [];
  const distFn = (a, b) => Math.hypot(
    finalPos[a * 3] - finalPos[b * 3],
    finalPos[a * 3 + 1] - finalPos[b * 3 + 1],
    finalPos[a * 3 + 2] - finalPos[b * 3 + 2],
  );

  for (let t = 0; t < rawTris.length; t += 3) {
    const a = remap[rawTris[t]];
    const b = zFlip < 0 ? remap[rawTris[t + 2]] : remap[rawTris[t + 1]];
    const c = zFlip < 0 ? remap[rawTris[t + 1]] : remap[rawTris[t + 2]];
    if (a === b || b === c || a === c) continue;
    cleanTris.push(a, b, c);
    const triEdges = [[a, b, c], [b, c, a], [c, a, b]];
    for (const [u, w, opp] of triEdges) {
      const lo = u < w ? u : w;
      const hi = u < w ? w : u;
      const key = `${lo}_${hi}`;
      let list = edgeMap.get(key);
      if (!list) {
        list = [opp];
        edgeMap.set(key, list);
        structural.push([lo, hi, distFn(lo, hi), 1.0]);
      } else if (list.length < 2) {
        list.push(opp);
      }
    }
  }

  const bend = [];
  for (const list of edgeMap.values()) {
    if (list.length === 2 && list[0] !== list[1]) {
      bend.push([list[0], list[1], distFn(list[0], list[1])]);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(finalPos, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(finalUV, 2));
  geom.setIndex(cleanTris);
  geom.computeVertexNormals();

  // Auto-pin two symmetric upper corners (left & right highest vertices) so imported garment hangs cleanly!
  let bestL = -1, bestR = -1, scoreL = -Infinity, scoreR = -Infinity;
  for (let i = 0; i < weldedVertCount; i++) {
    const x = finalPos[i * 3], y = finalPos[i * 3 + 1];
    if (y < newMaxY - (newMaxY - newMinY) * 0.22) continue;
    const sR = y - x * 0.45; // upper screen-left (-X)
    const sL = y + x * 0.45; // upper screen-right (+X)
    if (x <= 0 && sR > scoreR) { scoreR = sR; bestR = i; }
    if (x >= 0 && sL > scoreL) { scoreL = sL; bestL = i; }
  }

  const fasteners = [];
  if (bestR >= 0) {
    const a = [finalPos[bestR * 3], finalPos[bestR * 3 + 1], finalPos[bestR * 3 + 2]];
    fasteners.push({
      id: 'custom_pin_1',
      label: '自定义系带 1',
      side: 'right',
      anchor: a,
      bowAnchor: a,
      ringOffset: [-0.035, -0.055, 0.04],
      members: [{ idx: bestR, offset: [0, 0, 0] }],
    });
  }
  if (bestL >= 0 && bestL !== bestR) {
    const a = [finalPos[bestL * 3], finalPos[bestL * 3 + 1], finalPos[bestL * 3 + 2]];
    fasteners.push({
      id: 'custom_pin_2',
      label: '自定义系带 2',
      side: 'left',
      anchor: a,
      bowAnchor: a,
      ringOffset: [0.035, -0.055, 0.04],
      members: [{ idx: bestL, offset: [0, 0, 0] }],
    });
  }

  const piece = new ClothPiece({
    id: `custom_${Date.now()}`,
    geometry: geom,
    material: fabricSpec.makeMaterial(),
    structuralPairs: structural,
    bendPairs: bend,
    thickness: 0.005,
    drag: 0.025,
    friction: 0.28,
    density: fabricSpec.density,
    selfCollide: weldedVertCount <= 1800,
    fasteners,
  });

  return {
    id: 'custom_imported',
    label: file.name.replace(/\.(obj|glb|gltf)$/i, ''),
    pieces: [piece],
    ribbons: [],
    meta: { verts: weldedVertCount, tris: cleanTris.length / 3 },
  };
}
