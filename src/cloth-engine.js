import * as THREE from 'three';

/**
 * Exact mesh-measured mannequin SDF collider loaded from colliders_*.json:
 *  - 36-sector angular radial torso slices sampled directly from exported porcelain vertices (±1-2mm fit!)
 *  - Tapered capsules for head, legs, feet, arms
 *  - Studio floor plane with higher resting friction
 */
/**
 * Extract 36 exact 24-sector anatomical radial leg slices (left & right) directly from
 * the loaded mannequin GLB mesh so stockings hug thighs, knees, calves, and slender ankles
 * to ±1.5mm with zero clipping and zero circular capsule gap.
 */
export function extractLegSlicesFromRoot(root, sliceCount = 36, sectorCount = 24) {
  const yMin = 0.072;
  const yMax = 0.858;
  const rawL = [];
  const rawR = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y < yMin - 0.02 || y > yMax + 0.02) continue;
      if (Math.abs(x) > 0.23) continue; // exclude hanging arms/hands
      if (x > 0.002) rawL.push(x, y, z);
      else if (x < -0.002) rawR.push(x, y, z);
    }
  });

  const buildSide = (pts) => {
    const slices = [];
    const halfBand = 0.016;
    const nPts = pts.length / 3;
    for (let s = 0; s < sliceCount; s++) {
      const y0 = yMin + (s / (sliceCount - 1)) * (yMax - yMin);
      let sx = 0, sz = 0, cnt = 0;
      const band = [];
      for (let i = 0; i < nPts; i++) {
        const py = pts[i * 3 + 1];
        if (Math.abs(py - y0) <= halfBand) {
          const px = pts[i * 3], pz = pts[i * 3 + 2];
          sx += px; sz += pz; cnt++;
          band.push(px, pz);
        }
      }
      if (cnt < 6) continue;
      const cx = sx / cnt, cz = sz / cnt;
      const buckets = Array.from({ length: sectorCount }, () => []);
      for (let i = 0; i < band.length; i += 2) {
        const dx = band[i] - cx, dz = band[i + 1] - cz;
        let ang = Math.atan2(dx, dz);
        if (ang < 0) ang += Math.PI * 2;
        const sec = Math.floor((ang / (Math.PI * 2)) * sectorCount) % sectorCount;
        buckets[sec].push(Math.hypot(dx, dz));
      }
      const radii = new Array(sectorCount).fill(-1);
      for (let k = 0; k < sectorCount; k++) {
        const b = buckets[k];
        if (b.length > 0) {
          b.sort((a, c) => a - c);
          radii[k] = b[Math.min(b.length - 1, Math.floor(b.length * 0.96))];
        }
      }
      // Fill any sparse sector by interpolating nearest populated neighbors
      for (let k = 0; k < sectorCount; k++) {
        if (radii[k] >= 0) continue;
        let l = 1, r = 1;
        while (l < sectorCount && radii[(k - l + sectorCount) % sectorCount] < 0) l++;
        while (r < sectorCount && radii[(k + r) % sectorCount] < 0) r++;
        const rvL = radii[(k - l + sectorCount) % sectorCount];
        const rvR = radii[(k + r) % sectorCount];
        if (rvL >= 0 && rvR >= 0) radii[k] = (rvL * r + rvR * l) / (l + r);
        else radii[k] = Math.max(0.018, rvL >= 0 ? rvL : rvR);
      }
      // Gentle circular smoothing so cloth slides silky-smooth across kneecap & shin
      const smooth = new Array(sectorCount);
      for (let k = 0; k < sectorCount; k++) {
        const prev = radii[(k - 1 + sectorCount) % sectorCount];
        const next = radii[(k + 1) % sectorCount];
        smooth[k] = prev * 0.22 + radii[k] * 0.56 + next * 0.22;
      }
      const rx = Math.max(...smooth);
      slices.push({ y: y0, cx, cz, rx, rzFront: rx, rzBack: rx, radii: smooth });
    }
    return slices;
  };

  return { legSlicesL: buildSide(rawL), legSlicesR: buildSide(rawR) };
}

export class MannequinCollider {
  constructor(data) {
    this.gender = data.gender || 'female';
    this.height = data.height ?? 1.80;
    this.waistY = data.waistY ?? 1.125;
    this.hipY = data.hipY ?? 0.968;
    this.chestY = data.chestY ?? 1.320;
    this.shoulderY = data.shoulderY ?? 1.438;
    this.neckY = data.neckY ?? 1.512;
    this.floorY = data.floorY ?? 0.0;
    this.isPosed = false;
    this.boxes = [];
    this.torsoSlices = (data.torsoSlices || []).slice().sort((a, b) => a.y - b.y);
    this.legSlicesL = (data.legSlicesL || []).slice().sort((a, b) => a.y - b.y);
    this.legSlicesR = (data.legSlicesR || []).slice().sort((a, b) => a.y - b.y);
    this.restTorsoSlices = this.torsoSlices;
    this.restLegSlicesL = this.legSlicesL;
    this.restLegSlicesR = this.legSlicesR;
    this.capsules = (data.capsules || []).map((c) => {
      const ax = c.a[0], ay = c.a[1], az = c.a[2];
      const bx = c.b[0], by = c.b[1], bz = c.b[2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const lenSq = abx * abx + aby * aby + abz * abz;
      return {
        name: c.name, ax, ay, az, bx, by, bz, abx, aby, abz,
        invLenSq: lenSq > 1e-10 ? 1.0 / lenSq : 0.0,
        ra: c.ra, rb: c.rb,
      };
    });
    this.restCapsules = this.capsules.map((c) => ({ ...c }));
    this._squishes = null;
    this._evalSquish = null;
    this._sqTmp = { x: 0, y: 0, z: 0 };
  }

  setActiveSquishes(squishes, evalFn) {
    this._squishes = squishes;
    this._evalSquish = evalFn;
  }

  sampleSliceList(slices, y, margin = 0.028) {
    const n = slices.length;
    if (n === 0 || y < slices[0].y - margin || y > slices[n - 1].y + margin) return null;
    if (y <= slices[0].y) return slices[0];
    if (y >= slices[n - 1].y) return slices[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (slices[mid].y <= y) lo = mid; else hi = mid;
    }
    const s0 = slices[lo], s1 = slices[hi];
    const t = (y - s0.y) / Math.max(1e-6, s1.y - s0.y);
    const out = {
      y,
      cx: (s0.cx ?? 0) + ((s1.cx ?? 0) - (s0.cx ?? 0)) * t,
      cz: (s0.cz ?? 0) + ((s1.cz ?? 0) - (s0.cz ?? 0)) * t,
      rx: s0.rx + (s1.rx - s0.rx) * t,
      rzFront: s0.rzFront + (s1.rzFront - s0.rzFront) * t,
      rzBack: s0.rzBack + (s1.rzBack - s0.rzBack) * t,
      radii: null,
    };
    if (s0.radii && s1.radii && s0.radii.length === s1.radii.length) {
      const k = s0.radii.length;
      const arr = new Array(k);
      for (let i = 0; i < k; i++) arr[i] = s0.radii[i] + (s1.radii[i] - s0.radii[i]) * t;
      out.radii = arr;
    }
    return out;
  }

  sampleTorsoSlice(y) {
    return this.sampleSliceList(this.torsoSlices, y, 0.028);
  }

  sampleLegSlice(side, y) {
    const slices = side === 'L' ? this.legSlicesL : this.legSlicesR;
    return this.sampleSliceList(slices, y, 0.022);
  }

  legSurfacePoint(side, y, angleRad, clearance = 0.0028) {
    const slice = this.sampleLegSlice(side, y);
    if (!slice) {
      const sx = side === 'L' ? 0.11 : -0.11;
      return new THREE.Vector3(sx + Math.sin(angleRad) * (0.055 + clearance), y, Math.cos(angleRad) * (0.055 + clearance));
    }
    const r = this.sampleTorsoRadiusAt(slice, angleRad) + clearance;
    return new THREE.Vector3((slice.cx ?? 0) + Math.sin(angleRad) * r, y, (slice.cz ?? 0) + Math.cos(angleRad) * r);
  }

  sampleTorsoRadiusAt(slice, angleRad) {
    if (slice.radii && slice.radii.length > 0) {
      const k = slice.radii.length;
      let a = angleRad % (Math.PI * 2);
      if (a < 0) a += Math.PI * 2;
      const f = (a / (Math.PI * 2)) * k;
      const i0 = Math.floor(f) % k;
      const i1 = (i0 + 1) % k;
      const t = f - Math.floor(f);
      return slice.radii[i0] + (slice.radii[i1] - slice.radii[i0]) * t;
    }
    const ca = Math.cos(angleRad), sa = Math.sin(angleRad);
    const rz = ca >= 0 ? slice.rzFront : slice.rzBack;
    return 1.0 / Math.max(1e-5, Math.hypot(sa / Math.max(0.01, slice.rx), ca / Math.max(0.01, rz)));
  }

  _resolveOrientedSlices(slices, px, py, pz, thickness, out) {
    const n = slices.length;
    if (n < 2) return false;
    // Fast segment search along the 3D posed centerline polyline
    let bestSeg = -1, bestT = 0, bestD2 = Infinity;
    let bestCx = 0, bestCy = 0, bestCz = 0;
    for (let i = 0; i < n - 1; i++) {
      const s0 = slices[i], s1 = slices[i + 1];
      const abx = s1.cx - s0.cx, aby = s1.cy - s0.cy, abz = s1.cz - s0.cz;
      const lenSq = abx * abx + aby * aby + abz * abz;
      const apx = px - s0.cx, apy = py - s0.cy, apz = pz - s0.cz;
      let t = lenSq > 1e-10 ? (apx * abx + apy * aby + apz * abz) / lenSq : 0.0;
      if (i === 0 && t < -0.45) continue;
      if (i === n - 2 && t > 1.45) continue;
      if (t < 0.0) t = 0.0; else if (t > 1.0) t = 1.0;
      const cx = s0.cx + abx * t, cy = s0.cy + aby * t, cz = s0.cz + abz * t;
      const dx = px - cx, dy = py - cy, dz = pz - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2; bestSeg = i; bestT = t;
        bestCx = cx; bestCy = cy; bestCz = cz;
      }
    }
    if (bestSeg < 0) return false;
    const s0 = slices[bestSeg], s1 = slices[bestSeg + 1];
    const maxR = Math.max(s0.rx, s1.rx, s0.rzFront || 0, s1.rzFront || 0) + thickness + 0.04;
    if (bestD2 > maxR * maxR) return false;

    // Reject particles cleanly beyond open slice ends along the end slice's bone up-axis
    const dx = px - bestCx, dy = py - bestCy, dz = pz - bestCz;
    let axX0 = s0.xx + (s1.xx - s0.xx) * bestT;
    let axX1 = s0.xy + (s1.xy - s0.xy) * bestT;
    let axX2 = s0.xz + (s1.xz - s0.xz) * bestT;
    const xLen = Math.hypot(axX0, axX1, axX2) || 1.0;
    axX0 /= xLen; axX1 /= xLen; axX2 /= xLen;

    let axZ0 = s0.zx + (s1.zx - s0.zx) * bestT;
    let axZ1 = s0.zy + (s1.zy - s0.zy) * bestT;
    let axZ2 = s0.zz + (s1.zz - s0.zz) * bestT;
    // Orthogonalize Z against X
    const xdz = axX0 * axZ0 + axX1 * axZ1 + axX2 * axZ2;
    axZ0 -= axX0 * xdz; axZ1 -= axX1 * xdz; axZ2 -= axX2 * xdz;
    const zLen = Math.hypot(axZ0, axZ1, axZ2) || 1.0;
    axZ0 /= zLen; axZ1 /= zLen; axZ2 /= zLen;

    // Local Y axis (along slice normal) check to avoid catching far-away particles outside slice span
    const axY0 = axZ1 * axX2 - axZ2 * axX1;
    const axY1 = axZ2 * axX0 - axZ0 * axX2;
    const axY2 = axZ0 * axX1 - axZ1 * axX0;
    const ly = dx * axY0 + dy * axY1 + dz * axY2;
    if ((bestSeg === 0 && bestT <= 0.001 && ly < -0.022) || (bestSeg === n - 2 && bestT >= 0.999 && ly > 0.022)) {
      return false;
    }

    const lx = dx * axX0 + dy * axX1 + dz * axX2;
    const lz = dx * axZ0 + dy * axZ1 + dz * axZ2;
    const d = Math.hypot(lx, lz);
    const ang = Math.atan2(lx, lz);

    let rBase;
    if (s0.radii && s1.radii && s0.radii.length === s1.radii.length) {
      const r0 = this.sampleTorsoRadiusAt(s0, ang);
      const r1 = this.sampleTorsoRadiusAt(s1, ang);
      rBase = r0 + (r1 - r0) * bestT;
    } else {
      rBase = s0.rx + (s1.rx - s0.rx) * bestT;
    }
    const surfaceR = rBase + thickness;
    if (d >= surfaceR) return false;

    let nx, ny, nz;
    if (d < 1e-5) {
      nx = axZ0; ny = axZ1; nz = axZ2;
    } else {
      const inv = 1.0 / d;
      const ux = lx * inv, uz = lz * inv;
      nx = axX0 * ux + axZ0 * uz;
      ny = axX1 * ux + axZ1 * uz;
      nz = axX2 * ux + axZ2 * uz;
    }
    const push = surfaceR - d;
    out.px = px + nx * push;
    out.py = py + ny * push;
    out.pz = pz + nz * push;
    out.nx = nx; out.ny = ny; out.nz = nz;
    return true;
  }

  resolveParticle(pos, prevPos, i3, thickness, friction, outHits, exactLegSide = null) {
    let px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
    let hit = false, hitFloor = false;
    let lnx = 0, lny = 0, lnz = 0;

    // Transform particle into undeformed body space when near any active soft-body squish zone
    // so cloth genuinely sinks into indentations & rides volume-preserving rim bulges with zero clipping!
    let sqOx = 0, sqOy = 0, sqOz = 0;
    const sqList = this._squishes;
    const evalSq = this._evalSquish;
    if (sqList && evalSq && !this.isPosed) {
      const tmp = this._sqTmp;
      for (let q = 0; q < sqList.length; q++) {
        if (evalSq(px, py, pz, sqList[q], tmp)) {
          sqOx += tmp.x; sqOy += tmp.y; sqOz += tmp.z;
        }
      }
      if (sqOx !== 0 || sqOy !== 0 || sqOz !== 0) {
        px -= sqOx; py -= sqOy; pz -= sqOz;
      }
    }

    const useExactLeg = exactLegSide && ((exactLegSide === 'L' && this.legSlicesL.length > 0) || (exactLegSide === 'R' && this.legSlicesR.length > 0));
    const oTmp = this._orientTmp || (this._orientTmp = { px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0 });

    if (useExactLeg) {
      if (this.isPosed) {
        const lSlices = exactLegSide === 'L' ? this.legSlicesL : this.legSlicesR;
        if (this._resolveOrientedSlices(lSlices, px, py, pz, thickness, oTmp)) {
          px = oTmp.px; py = oTmp.py; pz = oTmp.pz;
          lnx = oTmp.nx; lny = oTmp.ny; lnz = oTmp.nz;
          hit = true;
        }
      } else {
        // Fast vertical-Y exact 24-sector anatomical leg SDF (rest standing pose)
        const lSlice = this.sampleLegSlice(exactLegSide, py);
        if (lSlice) {
          const cx = lSlice.cx ?? 0, cz = lSlice.cz ?? 0;
          const dx = px - cx, dz = pz - cz;
          const d = Math.hypot(dx, dz);
          const ang = Math.atan2(dx, dz);
          const surfaceR = this.sampleTorsoRadiusAt(lSlice, ang) + thickness;
          if (d < surfaceR) {
            if (d < 1e-5) {
              pz = cz + surfaceR; lnx = 0; lny = 0; lnz = 1;
            } else {
              const inv = 1.0 / d;
              lnx = dx * inv; lny = 0; lnz = dz * inv;
              px = cx + lnx * surfaceR; pz = cz + lnz * surfaceR;
            }
            hit = true;
          }
        }
      }
      // Foot capsules + opposite leg capsules (prevents cross-leg stocking penetration!)
      const caps = this.capsules;
      const footPrefix = exactLegSide === 'L' ? 'foot_L' : 'foot_R';
      const oppLegPrefix = exactLegSide === 'L' ? 'leg_R' : 'leg_L';
      for (let c = 0; c < caps.length; c++) {
        const cap = caps[c];
        if (!cap.name) continue;
        const ok = cap.name.startsWith(footPrefix) || (this.isPosed && cap.name.startsWith(oppLegPrefix));
        if (!ok) continue;
        const apx = px - cap.ax, apy = py - cap.ay, apz = pz - cap.az;
        let t = (apx * cap.abx + apy * cap.aby + apz * cap.abz) * cap.invLenSq;
        if (t < 0.0) t = 0.0; else if (t > 1.0) t = 1.0;
        const cx = cap.ax + cap.abx * t, cy = cap.ay + cap.aby * t, cz = cap.az + cap.abz * t;
        const r = cap.ra + (cap.rb - cap.ra) * t + thickness;
        const dx = px - cx, dy = py - cy, dz = pz - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r * r) {
          const dist = Math.sqrt(d2);
          let nx, ny, nz;
          if (dist > 1e-6) { const inv = 1.0 / dist; nx = dx * inv; ny = dy * inv; nz = dz * inv; }
          else { nx = 0; ny = 1; nz = 0; }
          const push = r - dist;
          px += nx * push; py += ny * push; pz += nz * push;
          lnx = nx; lny = ny; lnz = nz;
          hit = true;
        }
      }
    } else {
      // 1. Exact 36-sector mesh-measured torso SDF (oriented 3D when posed, fast Y-slice when standing)
      if (this.isPosed) {
        if (this._resolveOrientedSlices(this.torsoSlices, px, py, pz, thickness, oTmp)) {
          px = oTmp.px; py = oTmp.py; pz = oTmp.pz;
          lnx = oTmp.nx; lny = oTmp.ny; lnz = oTmp.nz;
          hit = true;
        }
      } else {
        const slice = this.sampleTorsoSlice(py);
        if (slice) {
          const cx = slice.cx ?? 0, cz = slice.cz ?? 0;
          const dx = px - cx, dz = pz - cz;
          const d = Math.hypot(dx, dz);
          const ang = Math.atan2(dx, dz);
          const surfaceR = this.sampleTorsoRadiusAt(slice, ang) + thickness;
          if (d < surfaceR) {
            if (d < 1e-5) {
              pz = cz + surfaceR; lnx = 0; lny = 0; lnz = 1;
            } else {
              const inv = 1.0 / d;
              lnx = dx * inv; lny = 0; lnz = dz * inv;
              if (py < this.torsoSlices[0].y + 0.006) {
                const below = (this.torsoSlices[0].y + 0.002) - py;
                const pushR = surfaceR - d;
                if (below > 0.0 && below < pushR) {
                  py = this.torsoSlices[0].y - 0.002; lnx = 0; lny = -1; lnz = 0;
                } else {
                  px = cx + lnx * surfaceR; pz = cz + lnz * surfaceR;
                }
              } else {
                px = cx + lnx * surfaceR; pz = cz + lnz * surfaceR;
              }
            }
            hit = true;
          }
        }
      }

      // 2. Tapered capsules (legs, knees, calves, ankles, feet, arms, head)
      const caps = this.capsules;
      for (let c = 0; c < caps.length; c++) {
        const cap = caps[c];
        const apx = px - cap.ax, apy = py - cap.ay, apz = pz - cap.az;
        let t = (apx * cap.abx + apy * cap.aby + apz * cap.abz) * cap.invLenSq;
        if (t < 0.0) t = 0.0; else if (t > 1.0) t = 1.0;
        const cx = cap.ax + cap.abx * t, cy = cap.ay + cap.aby * t, cz = cap.az + cap.abz * t;
        const r = cap.ra + (cap.rb - cap.ra) * t + thickness;
        const dx = px - cx, dy = py - cy, dz = pz - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r * r) {
          const dist = Math.sqrt(d2);
          let nx, ny, nz;
          if (dist > 1e-6) { const inv = 1.0 / dist; nx = dx * inv; ny = dy * inv; nz = dz * inv; }
          else { nx = 0; ny = 0; nz = 1; }
          const push = r - dist;
          px += nx * push; py += ny * push; pz += nz * push;
          lnx = nx; lny = ny; lnz = nz;
          hit = true;
        }
      }
    }

    // Restore into deformed world space before studio prop & floor check
    if (sqOx !== 0 || sqOy !== 0 || sqOz !== 0) {
      px += sqOx; py += sqOy; pz += sqOz;
    }

    // 2b. Minimalist studio prop boxes (Gallery Cube Plinth / Atelier Lounge Mat)
    const boxes = this.boxes;
    if (boxes && boxes.length > 0 && !exactLegSide) {
      for (let b = 0; b < boxes.length; b++) {
        const bx = boxes[b];
        const minX = bx.minX - thickness, maxX = bx.maxX + thickness;
        const minY = bx.minY - thickness, maxY = bx.maxY + thickness;
        const minZ = bx.minZ - thickness, maxZ = bx.maxZ + thickness;
        if (px > minX && px < maxX && py > minY && py < maxY && pz > minZ && pz < maxZ) {
          const dTop = maxY - py;
          const dLeft = px - minX;
          const dRight = maxX - px;
          const dFront = maxZ - pz;
          const dBack = pz - minZ;
          // Prefer lifting onto top surface unless clearly closer to a vertical side wall
          let minD = dTop;
          let side = 0;
          if (dFront < minD * 0.85) { minD = dFront; side = 1; }
          if (dBack < minD * 0.85) { minD = dBack; side = 2; }
          if (dLeft < minD * 0.85) { minD = dLeft; side = 3; }
          if (dRight < minD * 0.85) { minD = dRight; side = 4; }
          if (side === 0) { py = maxY; lnx = 0; lny = 1; lnz = 0; hitFloor = true; }
          else if (side === 1) { pz = maxZ; lnx = 0; lny = 0; lnz = 1; }
          else if (side === 2) { pz = minZ; lnx = 0; lny = 0; lnz = -1; }
          else if (side === 3) { px = minX; lnx = -1; lny = 0; lnz = 0; }
          else { px = maxX; lnx = 1; lny = 0; lnz = 0; }
          hit = true;
        }
      }
    }

    // 3. Studio floor plane with higher resting friction
    const floorLim = this.floorY + thickness;
    if (py < floorLim) {
      py = floorLim; hit = true; hitFloor = true;
      lnx = 0; lny = 1; lnz = 0;
    }

    if (hit) {
      pos[i3] = px; pos[i3 + 1] = py; pos[i3 + 2] = pz;
      const vx = px - prevPos[i3], vy = py - prevPos[i3 + 1], vz = pz - prevPos[i3 + 2];
      const vn = vx * lnx + vy * lny + vz * lnz;
      const tx = vx - vn * lnx, ty = vy - vn * lny, tz = vz - vn * lnz;
      // Realistic soft cling on thighs/hips so untied garment drapes obliquely before slipping down!
      const fric = hitFloor ? Math.min(0.94, friction * 1.45 + 0.30) : Math.min(0.86, friction);
      const damp = 1.0 - fric;
      prevPos[i3] = px - (tx * damp + (vn < 0 ? 0 : vn * lnx * 0.22));
      prevPos[i3 + 1] = py - (ty * damp + (vn < 0 ? 0 : vn * lny * 0.22));
      prevPos[i3 + 2] = pz - (tz * damp + (vn < 0 ? 0 : vn * lnz * 0.22));
      if (outHits) { outHits.count++; outHits.speed += Math.hypot(tx, ty, tz); }
    }
  }

  pushPointOutside(p, clearance = 0.011) {
    const tmp = new Float32Array([p.x, p.y, p.z]);
    const prev = new Float32Array([p.x, p.y, p.z]);
    for (let it = 0; it < 4; it++) this.resolveParticle(tmp, prev, 0, clearance, 0.0, null);
    p.set(tmp[0], tmp[1], tmp[2]);
    return p;
  }

  buildDebugGroup() {
    const group = new THREE.Group();
    group.name = 'ColliderDebug';
    const mat = new THREE.MeshBasicMaterial({ color: 0x4ef2d2, wireframe: true, transparent: true, opacity: 0.24, depthWrite: false });
    const lineMat = new THREE.LineBasicMaterial({ color: 0x56d8ff, transparent: true, opacity: 0.58 });
    const up = new THREE.Vector3(0, 1, 0);
    for (const c of this.capsules) {
      const a = new THREE.Vector3(c.ax, c.ay, c.az), b = new THREE.Vector3(c.bx, c.by, c.bz);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(c.rb, c.ra, Math.max(0.001, len), 10, 1, false), mat);
      mesh.position.addVectors(a, b).multiplyScalar(0.5);
      if (len > 1e-5) mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      group.add(mesh);
    }
    for (let i = 0; i < this.torsoSlices.length; i += 2) {
      const s = this.torsoSlices[i];
      const pts = [];
      const segs = s.radii ? s.radii.length : 28;
      for (let j = 0; j <= segs; j++) {
        const ang = (j / segs) * Math.PI * 2;
        const r = this.sampleTorsoRadiusAt(s, ang);
        pts.push(new THREE.Vector3((s.cx ?? 0) + Math.sin(ang) * r, s.y, (s.cz ?? 0) + Math.cos(ang) * r));
      }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }
    return group;
  }
}

export class ClothPiece {
  constructor(opts) {
    this.id = opts.id;
    this.geometry = opts.geometry;
    this.material = opts.material;
    this.thickness = opts.thickness ?? 0.0055;
    this.drag = opts.drag ?? 0.022;
    this.friction = opts.friction ?? 0.48;
    this.density = opts.density ?? 1.0;
    this.selfCollide = opts.selfCollide ?? true;
    this.exactLegSide = opts.exactLegSide ?? null;
    this.gravityScale = opts.gravityScale ?? 1.0;
    this.windScale = opts.windScale ?? 1.0;
    this.tearStrainRatio = opts.tearStrainRatio ?? 1.52;
    this.isHosiery = Boolean(opts.isHosiery);

    const posAttr = this.geometry.getAttribute('position');
    this.count = posAttr.count;
    this.pos = new Float32Array(posAttr.array);
    this.prevPos = new Float32Array(posAttr.array);
    this.restPos = new Float32Array(posAttr.array);
    this.invMass = new Float32Array(this.count);
    this.invMass.fill(1.0 / this.density);
    this.fixedIndices = opts.fixedIndices ? opts.fixedIndices.slice() : [];
    if (this.fixedIndices.length) {
      for (const fi of this.fixedIndices) {
        if (fi >= 0 && fi < this.count) this.invMass[fi] = 0.0;
      }
    }

    const indexAttr = this.geometry.getIndex();
    this.indices = indexAttr ? new Uint32Array(indexAttr.array) : null;
    this.restIndices = indexAttr ? new Uint32Array(indexAttr.array) : null;
    this.triCount = this.indices ? this.indices.length / 3 : this.count / 3;
    this.triAlive = new Uint8Array(this.triCount);
    this.vertTriCount = new Uint16Array(this.count);
    this.cutBoundaryVerts = new Uint8Array(this.count);
    this.edgeTriCounts = new Map();
    this.cutCount = 0;
    this.cutUndoStack = [];

    const sPairs = opts.structuralPairs || [];
    this.distCount = sPairs.length;
    this.distA = new Int32Array(this.distCount);
    this.distB = new Int32Array(this.distCount);
    this.distRest = new Float32Array(this.distCount);
    this.distComp = new Float32Array(this.distCount);
    this.distLambda = new Float32Array(this.distCount);
    this.distActive = new Uint8Array(this.distCount);
    for (let i = 0; i < this.distCount; i++) {
      const [a, b, rest, comp = 1.0] = sPairs[i];
      this.distA[i] = a; this.distB[i] = b; this.distRest[i] = rest; this.distComp[i] = comp;
    }

    const bPairs = opts.bendPairs || [];
    this.bendCount = bPairs.length;
    this.bendA = new Int32Array(this.bendCount);
    this.bendB = new Int32Array(this.bendCount);
    this.bendRest = new Float32Array(this.bendCount);
    this.bendLambda = new Float32Array(this.bendCount);
    this.bendActive = new Uint8Array(this.bendCount);
    for (let i = 0; i < this.bendCount; i++) {
      const [a, b, rest] = bPairs[i];
      this.bendA[i] = a; this.bendB[i] = b; this.bendRest[i] = rest;
    }
    this._rebuildCutTopology(false);

    this.fasteners = (opts.fasteners || []).map((f) => ({
      ...f,
      active: true,
      restAnchor: [...f.anchor],
      restRingOffset: [...(f.ringOffset || [0, -0.09, 0.025])],
      restBowAnchor: f.bowAnchor ? [...f.bowAnchor] : null,
      anchorVec: new THREE.Vector3(...f.anchor),
      ringBaseVec: new THREE.Vector3(f.anchor[0] + (f.ringOffset?.[0] ?? 0), f.anchor[1] + (f.ringOffset?.[1] ?? -0.09), f.anchor[2] + (f.ringOffset?.[2] ?? 0.025)),
      pullVec: new THREE.Vector3(),
      members: f.members.map((m) => {
        const off = m.offset ? new THREE.Vector3(...m.offset) : new THREE.Vector3();
        return { idx: m.idx, offset: off, restOffset: off.clone() };
      }),
    }));

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = `Cloth_${this.id}`;
    this.mesh.castShadow = opts.castShadow ?? true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    if (opts.renderOrder !== undefined) this.mesh.renderOrder = opts.renderOrder;

    this.hashSize = 4096;
    this.cellHead = new Int32Array(this.hashSize);
    this.cellNext = new Int32Array(this.count);
    this.adjSet = Array.from({ length: this.count }, () => new Set());
    for (let i = 0; i < this.distCount; i++) { this.adjSet[this.distA[i]].add(this.distB[i]); this.adjSet[this.distB[i]].add(this.distA[i]); }
    for (let i = 0; i < this.bendCount; i++) { this.adjSet[this.bendA[i]].add(this.bendB[i]); this.adjSet[this.bendB[i]].add(this.bendA[i]); }

    this.grabPatch = null;
    this.geometry.computeVertexNormals();
  }

  _edgeKey(a, b) {
    return a < b ? a * 100000 + b : b * 100000 + a;
  }

  _rebuildCutTopology(syncIndexAttr = true) {
    this.triAlive.fill(1);
    this.distActive.fill(1);
    this.bendActive.fill(1);
    this.vertTriCount.fill(0);
    this.cutBoundaryVerts.fill(0);
    this.edgeTriCounts.clear();
    this.cutCount = 0;
    this.cutUndoStack = [];
    if (this.restIndices && this.indices) {
      this.indices.set(this.restIndices);
      if (syncIndexAttr) {
        const indexAttr = this.geometry.getIndex();
        if (indexAttr) {
          indexAttr.array.set(this.restIndices);
          indexAttr.needsUpdate = true;
        }
      }
      const idx = this.indices;
      for (let t = 0; t < this.triCount; t++) {
        const t3 = t * 3;
        const a = idx[t3], b = idx[t3 + 1], c = idx[t3 + 2];
        this.vertTriCount[a]++;
        this.vertTriCount[b]++;
        this.vertTriCount[c]++;
        const k1 = this._edgeKey(a, b), k2 = this._edgeKey(b, c), k3 = this._edgeKey(c, a);
        this.edgeTriCounts.set(k1, (this.edgeTriCounts.get(k1) || 0) + 1);
        this.edgeTriCounts.set(k2, (this.edgeTriCounts.get(k2) || 0) + 1);
        this.edgeTriCounts.set(k3, (this.edgeTriCounts.get(k3) || 0) + 1);
      }
    }
  }

  pushCutSnapshot() {
    this.cutUndoStack.push({
      triAlive: new Uint8Array(this.triAlive),
      distActive: new Uint8Array(this.distActive),
      bendActive: new Uint8Array(this.bendActive),
      cutBoundaryVerts: new Uint8Array(this.cutBoundaryVerts),
      cutCount: this.cutCount,
    });
    if (this.cutUndoStack.length > 18) this.cutUndoStack.shift();
  }

  popCutSnapshot() {
    if (!this.cutUndoStack.length || !this.restIndices || !this.indices) return false;
    const snap = this.cutUndoStack.pop();
    this.triAlive.set(snap.triAlive);
    this.distActive.set(snap.distActive);
    this.bendActive.set(snap.bendActive);
    this.cutBoundaryVerts.set(snap.cutBoundaryVerts);
    this.cutCount = snap.cutCount;

    this.vertTriCount.fill(0);
    this.edgeTriCounts.clear();
    const indexAttr = this.geometry.getIndex();
    const idxArr = indexAttr ? indexAttr.array : null;
    for (let t = 0; t < this.triCount; t++) {
      const t3 = t * 3;
      if (this.triAlive[t]) {
        const a = this.restIndices[t3], b = this.restIndices[t3 + 1], c = this.restIndices[t3 + 2];
        this.indices[t3] = a; this.indices[t3 + 1] = b; this.indices[t3 + 2] = c;
        if (idxArr) { idxArr[t3] = a; idxArr[t3 + 1] = b; idxArr[t3 + 2] = c; }
        this.vertTriCount[a]++; this.vertTriCount[b]++; this.vertTriCount[c]++;
        const k1 = this._edgeKey(a, b), k2 = this._edgeKey(b, c), k3 = this._edgeKey(c, a);
        this.edgeTriCounts.set(k1, (this.edgeTriCounts.get(k1) || 0) + 1);
        this.edgeTriCounts.set(k2, (this.edgeTriCounts.get(k2) || 0) + 1);
        this.edgeTriCounts.set(k3, (this.edgeTriCounts.get(k3) || 0) + 1);
      } else {
        this.indices[t3] = 0; this.indices[t3 + 1] = 0; this.indices[t3 + 2] = 0;
        if (idxArr) { idxArr[t3] = 0; idxArr[t3 + 1] = 0; idxArr[t3 + 2] = 0; }
      }
    }
    if (indexAttr) indexAttr.needsUpdate = true;
    this.syncGeometry();
    return true;
  }

  _killTriangle(t, idxArr, touchedSet) {
    const t3 = t * 3;
    const a = this.indices[t3], b = this.indices[t3 + 1], c = this.indices[t3 + 2];
    this.triAlive[t] = 0;
    this.indices[t3] = 0; this.indices[t3 + 1] = 0; this.indices[t3 + 2] = 0;
    idxArr[t3] = 0; idxArr[t3 + 1] = 0; idxArr[t3 + 2] = 0;
    if (this.vertTriCount[a] > 0) this.vertTriCount[a]--;
    if (this.vertTriCount[b] > 0) this.vertTriCount[b]--;
    if (this.vertTriCount[c] > 0) this.vertTriCount[c]--;
    this.cutBoundaryVerts[a] = 1;
    this.cutBoundaryVerts[b] = 1;
    this.cutBoundaryVerts[c] = 1;
    const k1 = this._edgeKey(a, b), k2 = this._edgeKey(b, c), k3 = this._edgeKey(c, a);
    this.edgeTriCounts.set(k1, Math.max(0, (this.edgeTriCounts.get(k1) || 1) - 1));
    this.edgeTriCounts.set(k2, Math.max(0, (this.edgeTriCounts.get(k2) || 1) - 1));
    this.edgeTriCounts.set(k3, Math.max(0, (this.edgeTriCounts.get(k3) || 1) - 1));
    if (touchedSet) { touchedSet.add(a); touchedSet.add(b); touchedSet.add(c); }
    this.cutCount++;
  }

  _pruneDeadConstraints(touched) {
    const dA = this.distA, dB = this.distB, dAct = this.distActive;
    for (let i = 0; i < this.distCount; i++) {
      if (!dAct[i]) continue;
      const a = dA[i], b = dB[i];
      if (this.vertTriCount[a] === 0 || this.vertTriCount[b] === 0) { dAct[i] = 0; continue; }
      const ec = this.edgeTriCounts.get(this._edgeKey(a, b));
      if (ec !== undefined) {
        if (ec <= 0) dAct[i] = 0;
        continue;
      }
      if (touched && touched.has(a) && touched.has(b)) dAct[i] = 0;
    }
    const bA = this.bendA, bB = this.bendB, bAct = this.bendActive;
    for (let i = 0; i < this.bendCount; i++) {
      if (!bAct[i]) continue;
      const a = bA[i], b = bB[i];
      if (this.vertTriCount[a] === 0 || this.vertTriCount[b] === 0) { bAct[i] = 0; continue; }
      if (touched && touched.has(a) && touched.has(b)) bAct[i] = 0;
    }
  }

  cutSegment(p0World, p1World, sx0, sy0, sx1, sy1, camera, viewW, viewH) {
    if (!this.indices) return { cutTris: 0, severedFasteners: [] };
    const indexAttr = this.geometry.getIndex();
    if (!indexAttr) return { cutTris: 0, severedFasteners: [] };
    const idxArr = indexAttr.array;
    const pos = this.pos;

    const p0x = p0World.x, p0y = p0World.y, p0z = p0World.z;
    const p1x = p1World.x, p1y = p1World.y, p1z = p1World.z;
    const segX = p1x - p0x, segY = p1y - p0y, segZ = p1z - p0z;
    const segLenSq = segX * segX + segY * segY + segZ * segZ;

    const distToSeg3D = (px, py, pz) => {
      let t = 0;
      if (segLenSq > 1e-9) {
        t = ((px - p0x) * segX + (py - p0y) * segY + (pz - p0z) * segZ) / segLenSq;
        if (t < 0) t = 0; else if (t > 1) t = 1;
      }
      const dx = px - (p0x + segX * t), dy = py - (p0y + segY * t), dz = pz - (p0z + segZ * t);
      return Math.hypot(dx, dy, dz);
    };

    const segDistSq2D = (px, py, ax, ay, bx, by) => {
      const abx = bx - ax, aby = by - ay;
      const l2 = abx * abx + aby * aby;
      let t = 0;
      if (l2 > 1e-6) {
        t = ((px - ax) * abx + (py - ay) * aby) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
      }
      const dx = px - (ax + abx * t), dy = py - (ay + aby * t);
      return dx * dx + dy * dy;
    };

    const segsCross2D = (ax, ay, bx, by, cx, cy, dx, dy, pad = 2.5) => {
      const rX = bx - ax, rY = by - ay;
      const sX = dx - cx, sY = dy - cy;
      const denom = rX * sY - rY * sX;
      if (Math.abs(denom) > 1e-6) {
        const qpx = cx - ax, qpy = cy - ay;
        const t = (qpx * sY - qpy * sX) / denom;
        const u = (qpx * rY - qpy * rX) / denom;
        if (t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02) return true;
      }
      const p2 = pad * pad;
      return (
        segDistSq2D(ax, ay, cx, cy, dx, dy) <= p2 ||
        segDistSq2D(bx, by, cx, cy, dx, dy) <= p2 ||
        segDistSq2D(cx, cy, ax, ay, bx, by) <= p2 ||
        segDistSq2D(dx, dy, ax, ay, bx, by) <= p2
      );
    };

    const projTmp = this._cutProjTmp || (this._cutProjTmp = new THREE.Vector3());
    const projCache = new Map();
    const projectVert = (vi) => {
      let cached = projCache.get(vi);
      if (cached) return cached;
      const i3 = vi * 3;
      projTmp.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).project(camera);
      cached = [(projTmp.x * 0.5 + 0.5) * viewW, (-projTmp.y * 0.5 + 0.5) * viewH];
      projCache.set(vi, cached);
      return cached;
    };

    let cutTris = 0;
    const touched = new Set();
    const cutDir2X = sx1 - sx0, cutDir2Y = sy1 - sy0;
    const cutDir2Len = Math.hypot(cutDir2X, cutDir2Y) || 1;
    const cutPerp2X = -cutDir2Y / cutDir2Len, cutPerp2Y = cutDir2X / cutDir2Len;

    for (let t = 0; t < this.triCount; t++) {
      if (!this.triAlive[t]) continue;
      const t3 = t * 3;
      const a = this.indices[t3], b = this.indices[t3 + 1], c = this.indices[t3 + 2];
      const a3 = a * 3, b3 = b * 3, c3 = c * 3;
      const cx = (pos[a3] + pos[b3] + pos[c3]) / 3;
      const cy = (pos[a3 + 1] + pos[b3 + 1] + pos[c3 + 1]) / 3;
      const cz = (pos[a3 + 2] + pos[b3 + 2] + pos[c3 + 2]) / 3;
      // Depth guard in 3D space so cutting the front panel never slices through the back panel
      if (distToSeg3D(cx, cy, cz) > 0.056) continue;

      const pa = projectVert(a), pb = projectVert(b), pc = projectVert(c);
      const centSx = (pa[0] + pb[0] + pc[0]) / 3;
      const centSy = (pa[1] + pb[1] + pc[1]) / 3;
      // Razor-thin precision cut predicate: minimal 1-triangle slit directly crossed by shear blade
      const hit =
        segDistSq2D(centSx, centSy, sx0, sy0, sx1, sy1) <= 3.8 * 3.8 ||
        segsCross2D(pa[0], pa[1], pb[0], pb[1], sx0, sy0, sx1, sy1, 0.9) ||
        segsCross2D(pb[0], pb[1], pc[0], pc[1], sx0, sy0, sx1, sy1, 0.9) ||
        segsCross2D(pc[0], pc[1], pa[0], pa[1], sx0, sy0, sx1, sy1, 0.9);

      if (hit) {
        this._killTriangle(t, idxArr, touched);
        cutTris++;
      }
    }

    const severedFasteners = [];
    if (cutTris > 0) {
      indexAttr.needsUpdate = true;

      // Sever structural constraints ONLY while preserving 100% of edges belonging to living triangles
      // (guarantees zero stretched/spiky triangles can ever detach and drop to the floor!)
      const dA = this.distA, dB = this.distB, dAct = this.distActive;
      for (let i = 0; i < this.distCount; i++) {
        if (!dAct[i]) continue;
        const a = dA[i], b = dB[i];
        if (this.vertTriCount[a] === 0 || this.vertTriCount[b] === 0) { dAct[i] = 0; continue; }
        const ec = this.edgeTriCounts.get(this._edgeKey(a, b));
        if (ec !== undefined) {
          // Real triangle edge: sever IF AND ONLY IF zero living triangles still use this edge
          if (ec <= 0) dAct[i] = 0;
          continue;
        }
        // Non-triangle quad cross-diagonal: safe to sever whenever it bridges or touches the freshly cut strip
        if (touched.has(a) && touched.has(b)) {
          dAct[i] = 0;
          continue;
        }
        const a3 = a * 3, b3 = b * 3;
        const mx = (pos[a3] + pos[b3]) * 0.5, my = (pos[a3 + 1] + pos[b3 + 1]) * 0.5, mz = (pos[a3 + 2] + pos[b3 + 2]) * 0.5;
        if (distToSeg3D(mx, my, mz) <= 0.072) {
          const pa = projectVert(a), pb = projectVert(b);
          if (segsCross2D(pa[0], pa[1], pb[0], pb[1], sx0, sy0, sx1, sy1, 5.5)) {
            dAct[i] = 0;
          }
        }
      }

      // Sever bend constraints spanning across or touching both sides of the freshly sliced slit
      const bA = this.bendA, bB = this.bendB, bAct = this.bendActive;
      for (let i = 0; i < this.bendCount; i++) {
        if (!bAct[i]) continue;
        const a = bA[i], b = bB[i];
        if (this.vertTriCount[a] === 0 || this.vertTriCount[b] === 0) { bAct[i] = 0; continue; }
        const a3 = a * 3, b3 = b * 3;
        const mx = (pos[a3] + pos[b3]) * 0.5, my = (pos[a3 + 1] + pos[b3 + 1]) * 0.5, mz = (pos[a3 + 2] + pos[b3 + 2]) * 0.5;
        if (distToSeg3D(mx, my, mz) <= 0.088) {
          const pa = projectVert(a), pb = projectVert(b);
          if (segsCross2D(pa[0], pa[1], pb[0], pb[1], sx0, sy0, sx1, sy1, 7.0)) {
            bAct[i] = 0;
          }
        }
      }

      // Gentle micro-parting impulse perpendicular to blade stroke so razor slit peels open naturally under gravity
      const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const partDir = camRight.multiplyScalar(cutPerp2X).addScaledVector(camUp, -cutPerp2Y).normalize();
      for (const v of touched) {
        if (this.vertTriCount[v] === 0) continue;
        const pv = projectVert(v);
        const side = ((pv[0] - sx0) * cutPerp2X + (pv[1] - sy0) * cutPerp2Y) >= 0 ? 1 : -1;
        const v3 = v * 3;
        const push = 0.00095 * side;
        this.prevPos[v3] -= partDir.x * push;
        this.prevPos[v3 + 1] -= partDir.y * push - 0.00035;
        this.prevPos[v3 + 2] -= partDir.z * push;
      }

      // Release fasteners whose pinned vertices were completely cut loose from living mesh
      for (const f of this.fasteners) {
        if (!f.active) continue;
        if (f.members.length > 0 && f.members.every((m) => this.vertTriCount[m.idx] === 0)) {
          severedFasteners.push(f.id);
        }
      }
    }
    return { cutTris, severedFasteners };
  }

  /**
   * Real tension-driven secondary tearing at freshly cut notches:
   * Only triggers when a cut-boundary edge exceeds extreme physical strain (>1.52x rest length),
   * such as tugging a notched garment in Grab Cloth mode or hanging a heavy strip by 1-2 threads!
   */
  _stepNotchTearing(outHits) {
    if (this.cutCount <= 0 || !this.indices) return;
    const indexAttr = this.geometry.getIndex();
    if (!indexAttr) return;
    const idxArr = indexAttr.array;
    const pos = this.pos, rest = this.restPos, bnd = this.cutBoundaryVerts;
    const maxTearPerFrame = 3;
    let torn = 0;
    const touched = new Set();
    let ripX = 0, ripY = 0, ripZ = 0;

    for (let t = 0; t < this.triCount && torn < maxTearPerFrame; t++) {
      if (!this.triAlive[t]) continue;
      const t3 = t * 3;
      const a = this.indices[t3], b = this.indices[t3 + 1], c = this.indices[t3 + 2];
      if (!bnd[a] && !bnd[b] && !bnd[c]) continue;
      const a3 = a * 3, b3 = b * 3, c3 = c * 3;

      const checkEdge = (u3, v3) => {
        const rx = rest[u3] - rest[v3], ry = rest[u3 + 1] - rest[v3 + 1], rz = rest[u3 + 2] - rest[v3 + 2];
        const rLen = Math.hypot(rx, ry, rz);
        if (rLen < 1e-4) return false;
        const cx = pos[u3] - pos[v3], cy = pos[u3 + 1] - pos[v3 + 1], cz = pos[u3 + 2] - pos[v3 + 2];
        return Math.hypot(cx, cy, cz) > rLen * this.tearStrainRatio;
      };

      if (checkEdge(a3, b3) || checkEdge(b3, c3) || checkEdge(c3, a3)) {
        ripX += (pos[a3] + pos[b3] + pos[c3]) / 3;
        ripY += (pos[a3 + 1] + pos[b3 + 1] + pos[c3 + 1]) / 3;
        ripZ += (pos[a3 + 2] + pos[b3 + 2] + pos[c3 + 2]) / 3;
        this._killTriangle(t, idxArr, touched);
        torn++;
      }
    }

    if (torn > 0) {
      indexAttr.needsUpdate = true;
      this._pruneDeadConstraints(touched);
      if (outHits) {
        outHits.tornTris = (outHits.tornTris || 0) + torn;
        outHits.ripPoint = [ripX / torn, ripY / torn, ripZ / torn];
      }
    }
  }

  applySquishResponse(center, disp, vel, nrm, radius) {
    if (radius < 0.001) return;
    const pos = this.pos, prev = this.prevPos;
    const maxR = radius * 1.85;
    const maxR2 = maxR * maxR;
    const r2 = radius * radius;
    const cx = center.x, cy = center.y, cz = center.z;
    const vx = vel.x, vy = vel.y, vz = vel.z;
    const velMag = Math.hypot(vx, vy, vz);
    const pressDepth = disp.x * nrm.x + disp.y * nrm.y + disp.z * nrm.z;
    if (Math.abs(pressDepth) < 1e-4 && velMag < 1e-3) return;

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const rx = pos[i3] - cx, ry = pos[i3 + 1] - cy, rz = pos[i3 + 2] - cz;
      const d2 = rx * rx + ry * ry + rz * rz;
      if (d2 > maxR2) continue;
      const w = Math.exp(-d2 / r2);
      // Natural friction coupling: cloth glides & dimples softly into the indented surface and bounces with rebound velocity!
      const velK = 0.0135 * w;
      prev[i3] -= vx * velK;
      prev[i3 + 1] -= vy * velK;
      prev[i3 + 2] -= vz * velK;
      if (pressDepth < -0.0015) {
        // Gentle fingertip adhesion pulls draped cloth right into the pressed indentation
        const sink = pressDepth * 0.24 * w;
        pos[i3] += nrm.x * sink;
        pos[i3 + 1] += nrm.y * sink;
        pos[i3 + 2] += nrm.z * sink;
      }
    }
  }

  reset() {
    this.pos.set(this.restPos);
    this.prevPos.set(this.restPos);
    this.distLambda.fill(0);
    this.bendLambda.fill(0);
    this.grabPatch = null;
    for (const f of this.fasteners) { f.active = true; f.pullVec.set(0, 0, 0); }
    this._rebuildCutTopology(true);
    this.syncGeometry();
  }

  releaseFastener(id, impulseDir = null) {
    const f = this.fasteners.find((item) => item.id === id);
    if (!f || !f.active) return false;
    f.active = false;
    f.pullVec.set(0, 0, 0);
    // Gentle forward-and-down release so the lace peels obliquely across the thigh instead of snapping outward!
    const ix = impulseDir ? impulseDir.x : (f.side === 'right' ? 0.0008 : (f.side === 'left' ? -0.0008 : 0));
    const iy = impulseDir ? impulseDir.y : (this.isHosiery ? -0.0052 : -0.0012);
    const iz = impulseDir ? impulseDir.z : (this.isHosiery ? 0.0004 : 0.0016);
    for (const m of f.members) {
      const i3 = m.idx * 3;
      this.prevPos[i3] = this.pos[i3] - ix;
      this.prevPos[i3 + 1] = this.pos[i3 + 1] - iy;
      this.prevPos[i3 + 2] = this.pos[i3 + 2] - iz;
    }
    return true;
  }

  addFastenerAt(id, label, worldPos, radius = 0.022) {
    const anchor = [worldPos.x, worldPos.y, worldPos.z];
    const members = [];
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const dx = this.pos[i3] - worldPos.x, dy = this.pos[i3 + 1] - worldPos.y, dz = this.pos[i3 + 2] - worldPos.z;
      if (Math.hypot(dx, dy, dz) <= radius && members.length < 4) members.push({ idx: i, offset: new THREE.Vector3(dx, dy, dz) });
    }
    if (!members.length) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < this.count; i++) {
        const d = Math.hypot(this.pos[i * 3] - worldPos.x, this.pos[i * 3 + 1] - worldPos.y, this.pos[i * 3 + 2] - worldPos.z);
        if (d < bd) { bd = d; best = i; }
      }
      members.push({ idx: best, offset: new THREE.Vector3() });
    }
    const side = worldPos.x < -0.04 ? 'right' : (worldPos.x > 0.04 ? 'left' : 'center');
    const ringOff = [side === 'right' ? -0.024 : (side === 'left' ? 0.024 : 0), -0.088, 0.032];
    const f = {
      id, label, side, custom: true, anchor, bowAnchor: anchor, ringOffset: ringOff, active: true,
      anchorVec: new THREE.Vector3(...anchor),
      ringBaseVec: new THREE.Vector3(anchor[0] + ringOff[0], anchor[1] + ringOff[1], anchor[2] + ringOff[2]),
      pullVec: new THREE.Vector3(), members,
    };
    this.fasteners.push(f);
    return f;
  }

  removeFastenerById(id) {
    const idx = this.fasteners.findIndex((f) => f.id === id);
    if (idx === -1) return false;
    this.fasteners.splice(idx, 1);
    return true;
  }

  clearAllFasteners() { this.fasteners = []; }

  setGrabPatch(hitIdx, hitWorldPos, radius = 0.095) {
    const patch = [];
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const dx = this.pos[i3] - hitWorldPos.x, dy = this.pos[i3 + 1] - hitWorldPos.y, dz = this.pos[i3 + 2] - hitWorldPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d <= radius) { const w = Math.cos((d / radius) * Math.PI * 0.5); patch.push({ idx: i, weight: w * w, dx, dy, dz }); }
    }
    if (!patch.length && hitIdx >= 0) patch.push({ idx: hitIdx, weight: 1.0, dx: 0, dy: 0, dz: 0 });
    this.grabPatch = patch;
  }

  moveGrabPatch(targetWorldPos) {
    if (!this.grabPatch) return;
    for (const g of this.grabPatch) {
      const i3 = g.idx * 3;
      const s = 0.45 * g.weight + 0.15;
      this.pos[i3] += (targetWorldPos.x + g.dx - this.pos[i3]) * s;
      this.pos[i3 + 1] += (targetWorldPos.y + g.dy - this.pos[i3 + 1]) * s;
      this.pos[i3 + 2] += (targetWorldPos.z + g.dz - this.pos[i3 + 2]) * s;
    }
  }

  clearGrabPatch() { this.grabPatch = null; }

  step(dt, params, collider, outHits) {
    const substeps = params.substeps ?? 10;
    const h = dt / substeps;
    const h2 = h * h;
    const hosieryIntact = this.isHosiery && this.cutCount === 0 && !this.grabPatch && (this.fasteners.length === 0 || this.fasteners.every((f) => f.active));
    const g = (params.gravity ?? -9.81) * (hosieryIntact ? 0.04 : this.gravityScale);
    const airDamp = Math.pow(Math.max(0.0, 1.0 - (params.airDrag ?? 0.11)), h * 60 / substeps);
    const ws = this.windScale;
    const windX = (params.windX ?? 0) * ws, windY = (params.windY ?? 0) * ws, windZ = (params.windZ ?? 0) * ws;
    const vortex = (params.vortex ?? 0) * ws;
    const swirl = (params.swirl ?? 0) * ws;
    const windStrength = Math.hypot(windX, windY, windZ) + Math.abs(vortex) + Math.abs(swirl);
    const stretchComp = (params.stretchCompliance ?? 0.000018) / h2;
    const bendComp = (params.bendCompliance ?? 0.0022) / h2;

    const pos = this.pos, prev = this.prevPos, invMass = this.invMass, count = this.count;
    const fxArr = this._windForces && this._windForces.length === count * 3 ? this._windForces : (this._windForces = new Float32Array(count * 3));
    fxArr.fill(0);
    if (this.indices && (windStrength > 0.02 || this.drag > 0.0)) {
      const idx = this.indices, alive = this.triAlive, dragScale = this.drag * 12.0;
      for (let t = 0; t < idx.length; t += 3) {
        if (!alive[t / 3]) continue;
        const a = idx[t], b = idx[t + 1], c = idx[t + 2];
        const a3 = a * 3, b3 = b * 3, c3 = c * 3;
        const e1x = pos[b3] - pos[a3], e1y = pos[b3 + 1] - pos[a3 + 1], e1z = pos[b3 + 2] - pos[a3 + 2];
        const e2x = pos[c3] - pos[a3], e2y = pos[c3 + 1] - pos[a3 + 1], e2z = pos[c3 + 2] - pos[a3 + 2];
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        const area2 = Math.hypot(nx, ny, nz);
        if (area2 < 1e-8) continue;
        const unx = nx / area2, uny = ny / area2, unz = nz / area2;
        let lwx = windX, lwy = windY, lwz = windZ;
        if (vortex > 0.01 || Math.abs(swirl) > 0.01) {
          const cx = (pos[a3] + pos[b3] + pos[c3]) / 3;
          const cz = (pos[a3 + 2] + pos[b3 + 2] + pos[c3 + 2]) / 3;
          const r = Math.hypot(cx, cz) + 0.04;
          const tx = -cz / r, tz = cx / r;
          const rx = cx / r, rz = cz / r;
          const tang = vortex * 4.4 + swirl * 2.1;
          lwx += tx * tang + rx * vortex * 1.45;
          lwy += vortex * 5.2;
          lwz += tz * tang + rz * vortex * 1.45;
        }
        const rvx = lwx - (pos[a3] - prev[a3]) / Math.max(1e-5, h);
        const rvy = lwy - (pos[a3 + 1] - prev[a3 + 1]) / Math.max(1e-5, h);
        const rvz = lwz - (pos[a3 + 2] - prev[a3 + 2]) / Math.max(1e-5, h);
        const mag = (rvx * unx + rvy * uny + rvz * unz) * area2 * dragScale * 0.5;
        fxArr[a3] += unx * mag; fxArr[a3 + 1] += uny * mag; fxArr[a3 + 2] += unz * mag;
        fxArr[b3] += unx * mag; fxArr[b3 + 1] += uny * mag; fxArr[b3 + 2] += unz * mag;
        fxArr[c3] += unx * mag; fxArr[c3 + 1] += uny * mag; fxArr[c3 + 2] += unz * mag;
      }
    }

    const dA = this.distA, dB = this.distB, dRest = this.distRest, dComp = this.distComp, dLam = this.distLambda, dAct = this.distActive;
    const bA = this.bendA, bB = this.bendB, bRest = this.bendRest, bLam = this.bendLambda, bAct = this.bendActive;
    const fasteners = this.fasteners, thickness = this.thickness, friction = Math.min(0.92, this.friction * (params.frictionScale ?? 1.0));
    const maxStepVel = 0.028;

    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < count; i++) {
        const w = invMass[i]; if (w <= 0) continue;
        const i3 = i * 3;
        let vx = (pos[i3] - prev[i3]) * airDamp;
        let vy = (pos[i3 + 1] - prev[i3 + 1]) * airDamp;
        let vz = (pos[i3 + 2] - prev[i3 + 2]) * airDamp;
        const sp = Math.hypot(vx, vy, vz);
        if (sp > maxStepVel) { const k = maxStepVel / sp; vx *= k; vy *= k; vz *= k; }
        prev[i3] = pos[i3]; prev[i3 + 1] = pos[i3 + 1]; prev[i3 + 2] = pos[i3 + 2];
        pos[i3] += vx + fxArr[i3] * w * h2;
        pos[i3 + 1] += vy + (g + fxArr[i3 + 1] * w) * h2;
        pos[i3 + 2] += vz + fxArr[i3 + 2] * w * h2;
      }

      for (let k = 0; k < fasteners.length; k++) {
        const f = fasteners[k]; if (!f.active) continue;
        const ax = f.anchorVec.x + f.pullVec.x, ay = f.anchorVec.y + f.pullVec.y, az = f.anchorVec.z + f.pullVec.z;
        for (let m = 0; m < f.members.length; m++) {
          const mem = f.members[m], i3 = mem.idx * 3;
          pos[i3] = ax + mem.offset.x; pos[i3 + 1] = ay + mem.offset.y; pos[i3 + 2] = az + mem.offset.z;
        }
      }

      dLam.fill(0); bLam.fill(0);
      for (let i = 0; i < this.distCount; i++) {
        if (!dAct[i]) continue;
        const a = dA[i], b = dB[i], wa = invMass[a], wb = invMass[b], wSum = wa + wb;
        if (wSum <= 0) continue;
        const a3 = a * 3, b3 = b * 3;
        const dx = pos[a3] - pos[b3], dy = pos[a3 + 1] - pos[b3 + 1], dz = pos[a3 + 2] - pos[b3 + 2];
        const len = Math.hypot(dx, dy, dz); if (len < 1e-7) continue;
        const alpha = stretchComp * dComp[i];
        const dLambda = (-(len - dRest[i]) - alpha * dLam[i]) / (wSum + alpha);
        dLam[i] += dLambda;
        const scale = dLambda / len;
        pos[a3] += dx * scale * wa; pos[a3 + 1] += dy * scale * wa; pos[a3 + 2] += dz * scale * wa;
        pos[b3] -= dx * scale * wb; pos[b3 + 1] -= dy * scale * wb; pos[b3 + 2] -= dz * scale * wb;
      }

      for (let i = 0; i < this.bendCount; i++) {
        if (!bAct[i]) continue;
        const a = bA[i], b = bB[i], wa = invMass[a], wb = invMass[b], wSum = wa + wb;
        if (wSum <= 0) continue;
        const a3 = a * 3, b3 = b * 3;
        const dx = pos[a3] - pos[b3], dy = pos[a3 + 1] - pos[b3 + 1], dz = pos[a3 + 2] - pos[b3 + 2];
        const len = Math.hypot(dx, dy, dz); if (len < 1e-7) continue;
        const dLambda = (-(len - bRest[i]) - bendComp * bLam[i]) / (wSum + bendComp);
        bLam[i] += dLambda;
        const scale = dLambda / len;
        pos[a3] += dx * scale * wa; pos[a3 + 1] += dy * scale * wa; pos[a3 + 2] += dz * scale * wa;
        pos[b3] -= dx * scale * wb; pos[b3 + 1] -= dy * scale * wb; pos[b3 + 2] -= dz * scale * wb;
      }

      if (this.selfCollide && (s & 1) === 1 && count > 40) this._resolveSelfCollisions();
      const legSide = this.exactLegSide;
      for (let i = 0; i < count; i++) collider.resolveParticle(pos, prev, i * 3, thickness, friction, s === 0 ? outHits : null, legSide);

      for (let k = 0; k < fasteners.length; k++) {
        const f = fasteners[k]; if (!f.active) continue;
        const ax = f.anchorVec.x + f.pullVec.x, ay = f.anchorVec.y + f.pullVec.y, az = f.anchorVec.z + f.pullVec.z;
        for (let m = 0; m < f.members.length; m++) {
          const mem = f.members[m], i3 = mem.idx * 3;
          pos[i3] = ax + mem.offset.x; pos[i3 + 1] = ay + mem.offset.y; pos[i3 + 2] = az + mem.offset.z;
        }
      }
    }
    if (this.cutCount > 0) this._stepNotchTearing(outHits);
    this.syncGeometry();
  }

  _resolveSelfCollisions() {
    const pos = this.pos, minDist = this.isHosiery ? Math.max(0.0046, this.thickness * 2.0) : Math.max(0.011, this.thickness * 2.5), minDistSq = minDist * minDist;
    const invCell = 1.0 / (minDist * 1.4), hashSize = this.hashSize, head = this.cellHead, next = this.cellNext;
    head.fill(-1);
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const h = (((Math.floor(pos[i3] * invCell) * 73856093) ^ (Math.floor(pos[i3 + 1] * invCell) * 19349663) ^ (Math.floor(pos[i3 + 2] * invCell) * 83492791)) & (hashSize - 1));
      next[i] = head[h]; head[h] = i;
    }
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3, px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      const cx = Math.floor(px * invCell), cy = Math.floor(py * invCell), cz = Math.floor(pz * invCell), adj = this.adjSet[i];
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        let j = head[((((cx + ox) * 73856093) ^ ((cy + oy) * 19349663) ^ ((cz + oz) * 83492791)) & (hashSize - 1))];
        while (j !== -1) {
          if (j > i && !adj.has(j)) {
            const j3 = j * 3, dx = px - pos[j3], dy = py - pos[j3 + 1], dz = pz - pos[j3 + 2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > 1e-10 && d2 < minDistSq) {
              const d = Math.sqrt(d2), inv = ((minDist - d) * 0.28) / d;
              pos[i3] += dx * inv; pos[i3 + 1] += dy * inv; pos[i3 + 2] += dz * inv;
              pos[j3] -= dx * inv; pos[j3 + 1] -= dy * inv; pos[j3 + 2] -= dz * inv;
            }
          }
          j = next[j];
        }
      }
    }
  }

  syncGeometry() {
    const posAttr = this.geometry.getAttribute('position');
    posAttr.array.set(this.pos);
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

/**
 * Physics-driven dangling ribbon tail with optional interactive pull-ring binding
 * (`fastenerId`) so golden/mint rings literally swing at the end of soft falling silk strings!
 */
export class RibbonTail {
  constructor({ parentCloth, anchorIdx, fastenerId = null, segments = 10, segLen = 0.019, width = 0.0082, color = 0x15161b, initialDir = [0, -1, 0.06], ringDrift = null }) {
    this.parentCloth = parentCloth;
    this.anchorIdx = anchorIdx;
    this.fastenerId = fastenerId;
    this.segments = segments;
    this.segLen = segLen;
    this.width = width;
    this.count = segments + 1;
    this.pos = new Float32Array(this.count * 3);
    this.prevPos = new Float32Array(this.count * 3);
    this.initialDir = new THREE.Vector3(...initialDir).normalize();
    this.ringDrift = ringDrift ? new THREE.Vector3(...ringDrift) : null;
    this.ringAttached = Boolean(fastenerId);
    this.pinnedTipTarget = null; // THREE.Vector3 while user is pulling the ring at the end of this ribbon!

    const verts = new Float32Array(this.count * 2 * 3);
    const indices = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    this.geometry.setIndex(indices);
    this.material = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.reset();
  }

  getTipVector(out = new THREE.Vector3()) {
    const i3 = this.segments * 3;
    return out.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
  }

  reset() {
    const a3 = this.anchorIdx * 3;
    const ax = this.parentCloth.pos[a3], ay = this.parentCloth.pos[a3 + 1], az = this.parentCloth.pos[a3 + 2];
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      this.pos[i3] = ax + this.initialDir.x * this.segLen * i;
      this.pos[i3 + 1] = ay + this.initialDir.y * this.segLen * i;
      this.pos[i3 + 2] = az + this.initialDir.z * this.segLen * i;
    }
    this.prevPos.set(this.pos);
    this.pinnedTipTarget = null;
    this.ringAttached = Boolean(this.fastenerId);
    this.syncGeometry();
  }

  step(dt, params, collider) {
    const substeps = 6, h = dt / substeps, h2 = h * h, g = params.gravity ?? -9.81;
    const windX = params.windX ?? 0, windZ = params.windZ ?? 0;
    const vortex = params.vortex ?? 0, swirl = params.swirl ?? 0;
    const a3 = this.anchorIdx * 3;
    const ax = this.parentCloth.pos[a3], ay = this.parentCloth.pos[a3 + 1], az = this.parentCloth.pos[a3 + 2];

    for (let s = 0; s < substeps; s++) {
      this.pos[0] = ax; this.pos[1] = ay; this.pos[2] = az;
      for (let i = 1; i < this.count; i++) {
        const i3 = i * 3;
        const vx = (this.pos[i3] - this.prevPos[i3]) * 0.96;
        const vy = (this.pos[i3 + 1] - this.prevPos[i3 + 1]) * 0.96;
        const vz = (this.pos[i3 + 2] - this.prevPos[i3 + 2]) * 0.96;
        this.prevPos[i3] = this.pos[i3]; this.prevPos[i3 + 1] = this.pos[i3 + 1]; this.prevPos[i3 + 2] = this.pos[i3 + 2];
        const driftX = (this.ringAttached && this.ringDrift) ? this.ringDrift.x * (i / this.segments) : 0;
        const driftY = (this.ringAttached && this.ringDrift) ? this.ringDrift.y * (i / this.segments) : 0;
        const driftZ = (this.ringAttached && this.ringDrift) ? this.ringDrift.z * (i / this.segments) : 0;
        let swX = 0, swY = 0, swZ = 0;
        if (vortex > 0.01 || Math.abs(swirl) > 0.01) {
          const rx = this.pos[i3], rz = this.pos[i3 + 2];
          const rr = Math.hypot(rx, rz) + 0.05;
          const tang = vortex * 2.2 + swirl * 1.1;
          swX = (-rz / rr) * tang;
          swY = vortex * 1.8;
          swZ = (rx / rr) * tang;
        }
        this.pos[i3] += vx + (windX * 0.25 + driftX + swX) * h2;
        this.pos[i3 + 1] += vy + (g + driftY + swY) * h2;
        this.pos[i3 + 2] += vz + (windZ * 0.25 + driftZ + swZ) * h2;
      }
      if (this.pinnedTipTarget) {
        const t3 = this.segments * 3;
        this.pos[t3] = this.pinnedTipTarget.x;
        this.pos[t3 + 1] = this.pinnedTipTarget.y;
        this.pos[t3 + 2] = this.pinnedTipTarget.z;
      }
      for (let it = 0; it < 4; it++) {
        this.pos[0] = ax; this.pos[1] = ay; this.pos[2] = az;
        if (this.pinnedTipTarget) {
          const t3 = this.segments * 3;
          this.pos[t3] = this.pinnedTipTarget.x;
          this.pos[t3 + 1] = this.pinnedTipTarget.y;
          this.pos[t3 + 2] = this.pinnedTipTarget.z;
        }
        for (let i = 0; i < this.segments; i++) {
          const i0 = i * 3, i1 = (i + 1) * 3;
          const dx = this.pos[i1] - this.pos[i0], dy = this.pos[i1 + 1] - this.pos[i0 + 1], dz = this.pos[i1 + 2] - this.pos[i0 + 2];
          const d = Math.hypot(dx, dy, dz); if (d < 1e-6) continue;
          const diff = (d - this.segLen) / d;
          const tipFixed = this.pinnedTipTarget && i === this.segments - 1;
          if (i === 0) {
            this.pos[i1] -= dx * diff; this.pos[i1 + 1] -= dy * diff; this.pos[i1 + 2] -= dz * diff;
          } else if (tipFixed) {
            this.pos[i0] += dx * diff; this.pos[i0 + 1] += dy * diff; this.pos[i0 + 2] += dz * diff;
          } else {
            this.pos[i0] += dx * diff * 0.5; this.pos[i0 + 1] += dy * diff * 0.5; this.pos[i0 + 2] += dz * diff * 0.5;
            this.pos[i1] -= dx * diff * 0.5; this.pos[i1 + 1] -= dy * diff * 0.5; this.pos[i1 + 2] -= dz * diff * 0.5;
          }
        }
      }
      for (let i = 1; i < this.count; i++) {
        if (this.pinnedTipTarget && i === this.segments) continue;
        const tipClear = (this.ringAttached && i >= this.segments - 2) ? 0.024 : 0.0085;
        collider.resolveParticle(this.pos, this.prevPos, i * 3, tipClear, 0.36, null);
      }
    }
    this.syncGeometry();
  }

  syncGeometry() {
    const arr = this.geometry.getAttribute('position').array;
    const hw = this.width * 0.5;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3, p = this.pos;
      const tx = i < this.segments ? p[(i + 1) * 3] - p[i3] : p[i3] - p[(i - 1) * 3];
      const ty = i < this.segments ? p[(i + 1) * 3 + 1] - p[i3 + 1] : p[i3 + 1] - p[(i - 1) * 3 + 1];
      let sx = ty, sy = -tx, sz = 0;
      let sl = Math.hypot(sx, sy, sz);
      if (sl < 1e-4) { sx = 0; sy = 0; sz = 1; sl = 1; }
      const k = hw / sl; sx *= k; sy *= k; sz *= k;
      const v6 = i * 6;
      arr[v6] = p[i3] - sx; arr[v6 + 1] = p[i3 + 1] - sy; arr[v6 + 2] = p[i3 + 2] - sz;
      arr[v6 + 3] = p[i3] + sx; arr[v6 + 4] = p[i3 + 1] + sy; arr[v6 + 5] = p[i3 + 2] + sz;
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
