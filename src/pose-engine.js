import * as THREE from 'three';

/**
 * ClothLab 3D — Real-Time 20-Bone Skeletal Pose Studio & Minimalist Prop Engine
 *
 * Drives smooth SLERP pose transitions on the rigged porcelain SkinnedMesh, keeps
 * 36-sector torso SDF slices, 24-sector anatomical leg SDF slices, limb capsules,
 * fastener rings, and XPBD garments/hosiery 1:1 synchronized at 60-75 FPS.
 */

export const POSE_PRESETS = [
  {
    id: 'stand',
    labelKey: 'poseStand',
    shortKey: 'poseStandShort',
    prop: 'none',
    hipsOffset: [0, 0, 0],
    camera: { pos: [0.0, 1.08, 3.22], target: [0.0, 0.94, 0.0] },
    bones: {},
  },
  {
    id: 'sit',
    labelKey: 'poseSit',
    shortKey: 'poseSitShort',
    prop: 'cube',
    hipsOffset: [0, -0.372, -0.02],
    camera: { pos: [1.05, 0.96, 2.38], target: [0.0, 0.72, 0.08] },
    bones: {
      hips:         [4, 0, 0],
      spine1:       [-2, 0, 0],
      spine2:       [-2, 0, 0],
      chest:        [2, 0, 0],
      neck:         [2, 0, 0],
      head:         [3, -6, 2],
      'clavicle.L': [0, 0, -2],
      'upperarm.L': [-14, -12, 5],
      'lowerarm.L': [-46, 26, -24],
      'hand.L':     [14, 0, 0],
      'clavicle.R': [0, 0, 2],
      'upperarm.R': [-14, 12, -5],
      'lowerarm.R': [-46, -26, 24],
      'hand.R':     [14, 0, 0],
      'thigh.L':    [-88, 5, 4],
      'calf.L':     [84, 0, -2],
      'foot.L':     [8, 0, 0],
      'thigh.R':    [-86, -5, -4],
      'calf.R':     [82, 0, 2],
      'foot.R':     [8, 0, 0],
    },
  },
  {
    id: 'cross_leg',
    labelKey: 'poseCrossLeg',
    shortKey: 'poseCrossLegShort',
    prop: 'cube',
    hipsOffset: [0, -0.370, -0.02],
    camera: { pos: [1.22, 0.94, 2.26], target: [0.02, 0.68, 0.14] },
    bones: {
      hips:         [4, -4, 0],
      spine1:       [2, -5, 0],
      spine2:       [-2, -4, 0],
      chest:        [2, -3, 0],
      neck:         [2, 5, 0],
      head:         [4, 8, -3],
      'clavicle.L': [0, 0, -2],
      'upperarm.L': [4, 0, 12],
      'lowerarm.L': [-18, 8, -8],
      'hand.L':     [-14, 0, 0],
      'clavicle.R': [0, 0, 2],
      'upperarm.R': [-18, 16, -4],
      'lowerarm.R': [-50, -32, 26],
      'hand.R':     [12, 0, 0],
      'thigh.L':    [-86, 4, 2],
      'calf.L':     [82, 0, -2],
      'foot.L':     [10, 0, 0],
      'thigh.R':    [-105, -10, 17],
      'calf.R':     [94, -6, -8],
      'foot.R':     [26, 0, 0],
    },
  },
  {
    id: 'recline',
    labelKey: 'poseRecline',
    shortKey: 'poseReclineShort',
    prop: 'mat',
    hipsOffset: [0, -0.635, -0.08],
    camera: { pos: [2.02, 0.94, 1.72], target: [0.0, 0.44, 0.08] },
    bones: {
      hips:         [-52, 0, 0],
      spine1:       [8, 0, 0],
      spine2:       [10, 0, 0],
      chest:        [10, 0, 0],
      neck:         [14, 0, 0],
      head:         [12, -8, 4],
      'clavicle.L': [0, 0, -4],
      'upperarm.L': [46, 0, 16],
      'lowerarm.L': [-10, 0, -6],
      'hand.L':     [-36, 0, 0],
      'clavicle.R': [0, 0, 4],
      'upperarm.R': [46, 0, -16],
      'lowerarm.R': [-10, 0, 6],
      'hand.R':     [-36, 0, 0],
      'thigh.L':    [-42, 4, 6],
      'calf.L':     [16, 0, 0],
      'foot.L':     [22, 0, 0],
      'thigh.R':    [-68, -6, -6],
      'calf.R':     [76, 0, 0],
      'foot.R':     [20, 0, 0],
    },
  },
  {
    id: 'prone',
    labelKey: 'poseProne',
    shortKey: 'poseProneShort',
    prop: 'mat',
    hipsOffset: [0, -0.718, 0.06],
    camera: { pos: [1.62, 0.84, 1.82], target: [0.0, 0.36, 0.04] },
    bones: {
      hips:         [86, 0, 0],
      spine1:       [-14, 0, 0],
      spine2:       [-18, 0, 0],
      chest:        [-18, 0, 0],
      neck:         [-14, 0, 0],
      head:         [-12, 8, -3],
      'clavicle.L': [0, 0, -6],
      'upperarm.L': [-64, -10, 12],
      'lowerarm.L': [-74, 16, -14],
      'hand.L':     [14, 0, 0],
      'clavicle.R': [0, 0, 6],
      'upperarm.R': [-64, 10, -12],
      'lowerarm.R': [-74, -16, 14],
      'hand.R':     [14, 0, 0],
      'thigh.L':    [-2, 0, 5],
      'calf.L':     [66, 0, 0],
      'foot.L':     [30, 0, 0],
      'thigh.R':    [-4, 0, -6],
      'calf.R':     [44, 0, 0],
      'foot.R':     [26, 0, 0],
    },
  },
  {
    id: 'arch',
    labelKey: 'poseArch',
    shortKey: 'poseArchShort',
    prop: 'mat',
    hipsOffset: [0, -0.355, -0.18],
    camera: { pos: [2.18, 0.96, 1.88], target: [0.0, 0.48, 0.02] },
    bones: {
      hips:         [66, 0, 0],
      spine1:       [-14, 0, 0],
      spine2:       [-16, 0, 0],
      chest:        [-8, 0, 0],
      neck:         [-16, 0, 0],
      head:         [-14, -8, 3],
      'clavicle.L': [0, 0, -4],
      'upperarm.L': [-34, 0, 8],
      'lowerarm.L': [-12, 0, -4],
      'hand.L':     [-42, 0, 0],
      'clavicle.R': [0, 0, 4],
      'upperarm.R': [-34, 0, -8],
      'lowerarm.R': [-12, 0, 4],
      'hand.R':     [-42, 0, 0],
      'thigh.L':    [-72, 0, 5],
      'calf.L':     [96, 0, 0],
      'foot.L':     [46, 0, 0],
      'thigh.R':    [-72, 0, -5],
      'calf.R':     [96, 0, 0],
      'foot.R':     [46, 0, 0],
    },
  },
];

// Minimalist gallery studio props (exact match between visual mesh and XPBD box colliders!)
const PROP_SPECS = {
  cube: {
    box: { minX: -0.33, maxX: 0.33, minY: 0.0, maxY: 0.470, minZ: -0.31, maxZ: 0.21 },
  },
  mat: {
    box: { minX: -0.46, maxX: 0.46, minY: 0.0, maxY: 0.140, minZ: -0.92, maxZ: 0.96 },
  },
};

function createPropGroup() {
  const group = new THREE.Group();
  group.name = 'StudioPoseProps';

  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: 0x252c36,
    roughness: 0.44,
    metalness: 0.08,
    clearcoat: 0.14,
    clearcoatRoughness: 0.38,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4554,
    roughness: 0.36,
    metalness: 0.16,
  });

  // 1. Brushed-slate Gallery Cube Plinth (for Seated & Cross-Legged)
  const cb = PROP_SPECS.cube.box;
  const cw = cb.maxX - cb.minX, ch = cb.maxY - cb.minY, cd = cb.maxZ - cb.minZ;
  const cubeGroup = new THREE.Group();
  const cubeBody = new THREE.Mesh(new THREE.BoxGeometry(cw, ch - 0.018, cd), plinthMat);
  cubeBody.position.set(0, (ch - 0.018) * 0.5, (cb.minZ + cb.maxZ) * 0.5);
  cubeBody.castShadow = true;
  cubeBody.receiveShadow = true;
  const cubeCap = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.014, 0.018, cd + 0.014), trimMat);
  cubeCap.position.set(0, ch - 0.009, (cb.minZ + cb.maxZ) * 0.5);
  cubeCap.castShadow = true;
  cubeCap.receiveShadow = true;
  cubeGroup.add(cubeBody, cubeCap);
  cubeGroup.visible = false;
  group.add(cubeGroup);

  // 2. Atelier Studio Lounge Mat / Low Plinth (for Reclining / Prone / Kneel-Arch)
  const mb = PROP_SPECS.mat.box;
  const mw = mb.maxX - mb.minX, mh = mb.maxY - mb.minY, md = mb.maxZ - mb.minZ;
  const matGroup = new THREE.Group();
  const matBase = new THREE.Mesh(new THREE.BoxGeometry(mw, mh - 0.022, md), plinthMat);
  matBase.position.set(0, (mh - 0.022) * 0.5, (mb.minZ + mb.maxZ) * 0.5);
  matBase.castShadow = true;
  matBase.receiveShadow = true;
  const matTop = new THREE.Mesh(new THREE.BoxGeometry(mw - 0.02, 0.022, md - 0.02), trimMat);
  matTop.position.set(0, mh - 0.011, (mb.minZ + mb.maxZ) * 0.5);
  matTop.castShadow = true;
  matTop.receiveShadow = true;
  matGroup.add(matBase, matTop);
  matGroup.visible = false;
  group.add(matGroup);

  return { group, cubeGroup, matGroup };
}

const _eul = new THREE.Euler(0, 0, 0, 'XYZ');
const _qDelta = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _vTmp = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _mTmp = new THREE.Matrix4();
const _mRot = new THREE.Matrix3();

/** Canonical bone key immune to Three.js GLTFLoader PropertyBinding dot-stripping (e.g. 'thigh.L' -> 'thighl'). */
function canonBone(name) {
  return name ? String(name).replace(/[.\-_\s]/g, '').toLowerCase() : '';
}

/**
 * Determine smooth 1-to-2 bone skinning weights for any rest-space point (x, y, z)
 * so garments, hosiery, torso slices, leg slices, and fastener rings follow the 20-bone rig!
 */
export function inferRestPointBoneWeights(x, y, z, hScale = 1.0, exactLegSide = null) {
  const yn = y / Math.max(0.5, hScale);
  const xn = x / Math.max(0.5, hScale);

  if (exactLegSide) {
    const suf = exactLegSide === 'L' ? '.L' : '.R';
    if (yn >= 0.58) return [[`thigh${suf}`, 1.0]];
    if (yn <= 0.43) return [[`calf${suf}`, 1.0]];
    const t = (yn - 0.43) / (0.58 - 0.43);
    const s = t * t * (3 - 2 * t);
    return [[`thigh${suf}`, s], [`calf${suf}`, 1.0 - s]];
  }

  // Arms (strictly outside torso)
  if (Math.abs(xn) > 0.215 && yn > 0.75 && yn < 1.48) {
    const suf = xn > 0 ? '.L' : '.R';
    if (yn > 1.18) return [[`upperarm${suf}`, 1.0]];
    if (yn > 0.96) return [[`lowerarm${suf}`, 1.0]];
    return [[`hand${suf}`, 1.0]];
  }

  // Legs below crotch
  if (yn < 0.855) {
    const suf = xn >= 0 ? '.L' : '.R';
    if (yn < 0.085) return [[`foot${suf}`, 1.0]];
    if (yn < 0.46) return [[`calf${suf}`, 1.0]];
    if (yn < 0.56) {
      const t = (yn - 0.46) / 0.10;
      const s = t * t * (3 - 2 * t);
      return [[`thigh${suf}`, s], [`calf${suf}`, 1.0 - s]];
    }
    if (yn < 0.82) return [[`thigh${suf}`, 1.0]];
    // Smooth hip-to-thigh blend near pelvic crease
    const t = (yn - 0.82) / 0.035;
    const s = t * t * (3 - 2 * t);
    return [['hips', s], [`thigh${suf}`, 1.0 - s]];
  }

  // Torso / Spine / Head
  if (yn >= 1.56) return [['head', 1.0]];
  if (yn >= 1.47) {
    const t = Math.min(1, (yn - 1.47) / 0.09);
    return [['neck', t], ['chest', 1.0 - t]];
  }
  if (yn >= 1.30) return [['chest', 1.0]];
  if (yn >= 1.17) {
    const t = (yn - 1.17) / 0.13;
    const s = t * t * (3 - 2 * t);
    return [['chest', s], ['spine2', 1.0 - s]];
  }
  if (yn >= 1.05) {
    const t = (yn - 1.05) / 0.12;
    const s = t * t * (3 - 2 * t);
    return [['spine2', s], ['spine1', 1.0 - s]];
  }
  if (yn >= 0.95) {
    const t = (yn - 0.95) / 0.10;
    const s = t * t * (3 - 2 * t);
    return [['spine1', s], ['hips', 1.0 - s]];
  }
  return [['hips', 1.0]];
}

export class PoseEngine {
  constructor(scene) {
    this.scene = scene;
    this.skinnedMesh = null;
    this.skeleton = null;
    this.bonesByName = new Map();
    this.boneIndexByName = new Map();
    this.restLocalQuat = new Map();
    this.restWorldQuat = new Map();
    this.restWorldQuatInv = new Map();
    this.restHipsPos = new THREE.Vector3();

    this.skinMatrices = new Map();     // boneName -> Matrix4 (bone.matrixWorld * boneInverse)
    this.prevSkinMatrices = new Map(); // previous frame skinMatrices for smooth delta advection

    this.currentPoseId = 'stand';
    this.targetPoseId = 'stand';
    this.transitionT = 1.0;
    this.transitionDur = 0.95;

    this.fromQuats = new Map();
    this.toQuats = new Map();
    this.fromHipsPos = new THREE.Vector3();
    this.toHipsPos = new THREE.Vector3();

    this.props = createPropGroup();
    scene.add(this.props.group);
    this.activeBoxes = [];
    this.avatarHeight = 1.0;
    this.avatarLegs = 1.0;
  }

  bindMannequin(mannequinRoot) {
    this.skinnedMesh = null;
    this.skeleton = null;
    this.bonesByName.clear();
    this.boneIndexByName.clear();
    this.restLocalQuat.clear();
    this.restWorldQuat.clear();
    this.restWorldQuatInv.clear();
    this.skinMatrices.clear();
    this.prevSkinMatrices.clear();

    mannequinRoot.updateMatrixWorld(true);
    mannequinRoot.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton && !this.skinnedMesh) {
        this.skinnedMesh = o;
        this.skeleton = o.skeleton;
      }
    });
    if (!this.skinnedMesh || !this.skeleton) return false;

    this.skeleton.bones.forEach((b, idx) => {
      const key = canonBone(b.name);
      this.bonesByName.set(key, b);
      this.boneIndexByName.set(key, idx);
      this.restLocalQuat.set(key, b.quaternion.clone());
      const wq = new THREE.Quaternion();
      b.getWorldQuaternion(wq);
      this.restWorldQuat.set(key, wq);
      this.restWorldQuatInv.set(key, wq.clone().invert());
      this.skinMatrices.set(key, new THREE.Matrix4());
      this.prevSkinMatrices.set(key, new THREE.Matrix4());
    });

    const hips = this.bonesByName.get('hips');
    if (hips) this.restHipsPos.copy(hips.position);
    this.refreshSkinMatrices(true);
    return true;
  }

  getSkinMatrix(boneName) {
    return this.skinMatrices.get(canonBone(boneName)) || null;
  }

  get isReady() {
    return Boolean(this.skinnedMesh && this.skeleton);
  }

  get isPosed() {
    return this.currentPoseId !== 'stand' || this.targetPoseId !== 'stand' || this.transitionT < 0.999;
  }

  get isTransitioning() {
    return this.transitionT < 0.999;
  }

  /** Convert an intuitive glTF anatomical world-axis Euler [rx, ry, rz] deg into the bone's local Quaternion. */
  _computeTargetLocalQuat(boneName, eulerDeg) {
    const key = canonBone(boneName);
    const restLoc = this.restLocalQuat.get(key);
    if (!restLoc) return new THREE.Quaternion();
    if (!eulerDeg || (eulerDeg[0] === 0 && eulerDeg[1] === 0 && eulerDeg[2] === 0)) {
      return restLoc.clone();
    }
    const rW = this.restWorldQuat.get(key);
    const rWInv = this.restWorldQuatInv.get(key);
    _eul.set(
      THREE.MathUtils.degToRad(eulerDeg[0]),
      THREE.MathUtils.degToRad(eulerDeg[1]),
      THREE.MathUtils.degToRad(eulerDeg[2]),
      'XYZ',
    );
    _qDelta.setFromEuler(_eul);
    // local = restLocal * (restWorld^-1 * deltaWorld * restWorld)
    return restLoc.clone().multiply(rWInv.clone().multiply(_qDelta).multiply(rW)).normalize();
  }

  setAvatarScale(avatar) {
    this.avatarHeight = avatar?.height || 1.0;
    this.avatarLegs = avatar?.legs || 1.0;
    if (this.isReady && this.targetPoseId !== 'stand' && this.transitionT >= 0.999) {
      // Re-ground hips cleanly when height/legs slider changes while seated/reclining
      const preset = POSE_PRESETS.find((p) => p.id === this.targetPoseId);
      const hips = this.bonesByName.get('hips');
      if (preset && hips) {
        const legFactor = this.avatarHeight * (0.62 + 0.38 * this.avatarLegs);
        hips.position.set(
          this.restHipsPos.x + preset.hipsOffset[0] * this.avatarHeight,
          this.restHipsPos.y + preset.hipsOffset[1] * legFactor,
          this.restHipsPos.z + preset.hipsOffset[2] * this.avatarHeight,
        );
        this.refreshSkinMatrices(false);
      }
    }
  }

  setPose(poseId, instant = false) {
    const preset = POSE_PRESETS.find((p) => p.id === poseId) || POSE_PRESETS[0];
    this.targetPoseId = preset.id;

    // Update studio prop visibility & box colliders immediately so cloth lands cleanly on plinth/mat
    const showCube = preset.prop === 'cube';
    const showMat = preset.prop === 'mat';
    this.props.cubeGroup.visible = showCube;
    this.props.matGroup.visible = showMat;
    this.activeBoxes = showCube ? [PROP_SPECS.cube.box] : (showMat ? [PROP_SPECS.mat.box] : []);

    if (!this.isReady) {
      this.currentPoseId = preset.id;
      return preset;
    }

    const hips = this.bonesByName.get('hips');
    this.fromHipsPos.copy(hips ? hips.position : this.restHipsPos);
    const legFactor = this.avatarHeight * (0.62 + 0.38 * this.avatarLegs);
    this.toHipsPos.set(
      this.restHipsPos.x + preset.hipsOffset[0] * this.avatarHeight,
      this.restHipsPos.y + preset.hipsOffset[1] * legFactor,
      this.restHipsPos.z + preset.hipsOffset[2] * this.avatarHeight,
    );

    const presetBonesCanon = new Map();
    for (const [k, v] of Object.entries(preset.bones || {})) presetBonesCanon.set(canonBone(k), v);

    this.fromQuats.clear();
    this.toQuats.clear();
    for (const [bkey, bone] of this.bonesByName.entries()) {
      this.fromQuats.set(bkey, bone.quaternion.clone());
      this.toQuats.set(bkey, this._computeTargetLocalQuat(bkey, presetBonesCanon.get(bkey)));
    }

    if (instant) {
      this.transitionT = 1.0;
      this.currentPoseId = preset.id;
      this._applyPoseBlend(1.0);
      this.refreshSkinMatrices(true);
    } else {
      this.transitionT = 0.0;
    }
    return preset;
  }

  _applyPoseBlend(k) {
    const hips = this.bonesByName.get('hips');
    if (hips) hips.position.lerpVectors(this.fromHipsPos, this.toHipsPos, k);
    for (const [bname, bone] of this.bonesByName.entries()) {
      const qa = this.fromQuats.get(bname);
      const qb = this.toQuats.get(bname);
      if (qa && qb) bone.quaternion.slerpQuaternions(qa, qb, k);
    }
  }

  refreshSkinMatrices(syncPrev = false) {
    if (!this.isReady) return;
    this.skinnedMesh.updateMatrixWorld(true);
    this.skeleton.update();
    const bones = this.skeleton.bones;
    const invs = this.skeleton.boneInverses;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      const key = canonBone(b.name);
      const cur = this.skinMatrices.get(key);
      const prev = this.prevSkinMatrices.get(key);
      if (!syncPrev && cur && prev) prev.copy(cur);
      if (cur) {
        cur.multiplyMatrices(b.matrixWorld, invs[i]);
        if (syncPrev && prev) prev.copy(cur);
      }
    }
  }

  /** Advance SLERP transition each frame; returns true while pose is actively moving. */
  tick(dt) {
    if (!this.isReady) return false;
    if (this.transitionT >= 1.0) return false;
    this.transitionT = Math.min(1.0, this.transitionT + dt / this.transitionDur);
    // Silky cubic smoothstep ease
    const t = this.transitionT;
    const k = t * t * (3.0 - 2.0 * t);
    this._applyPoseBlend(k);
    this.refreshSkinMatrices(false);
    if (this.transitionT >= 1.0) {
      this.currentPoseId = this.targetPoseId;
    }
    return true;
  }

  /** Transform a deformed rest-space point using weighted live skin matrices. */
  transformPoint(x, y, z, weights, out = new THREE.Vector3(), usePrev = false) {
    let ox = 0, oy = 0, oz = 0;
    const map = usePrev ? this.prevSkinMatrices : this.skinMatrices;
    for (let i = 0; i < weights.length; i++) {
      const [bname, w] = weights[i];
      const m = map.get(canonBone(bname));
      if (!m) { ox += x * w; oy += y * w; oz += z * w; continue; }
      const e = m.elements;
      ox += (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      oy += (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      oz += (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    }
    return out.set(ox, oy, oz);
  }

  /** Transform a direction vector (offset) by the rotation part of the primary bone matrix. */
  transformDir(dx, dy, dz, boneName, out = new THREE.Vector3()) {
    const m = this.skinMatrices.get(canonBone(boneName));
    if (!m) return out.set(dx, dy, dz);
    const e = m.elements;
    return out.set(
      e[0] * dx + e[4] * dy + e[8] * dz,
      e[1] * dx + e[5] * dy + e[9] * dz,
      e[2] * dx + e[6] * dy + e[10] * dz,
    );
  }

  /**
   * Synchronize MannequinCollider's oriented torsoSlices, legSlicesL/R, limb capsules,
   * and studio prop boxes 1:1 with the current skeletal pose!
   */
  syncCollider(collider) {
    if (!collider) return;
    collider.boxes = this.activeBoxes;
    const posed = this.isPosed && this.isReady;
    collider.isPosed = posed;

    if (!posed) {
      collider.torsoSlices = collider.restTorsoSlices;
      collider.legSlicesL = collider.restLegSlicesL;
      collider.legSlicesR = collider.restLegSlicesR;
      collider.capsules = collider.restCapsules.map((c) => ({ ...c }));
      return;
    }

    const hScale = this.avatarHeight;
    const transformSliceList = (restList, exactLegSide = null) => (restList || []).map((s) => {
      const rx = s.cx ?? 0, ry = s.y, rz = s.cz ?? 0;
      const wts = inferRestPointBoneWeights(rx, ry, rz, hScale, exactLegSide);
      const c = this.transformPoint(rx, ry, rz, wts, _vTmp);
      const px = this.transformPoint(rx + 0.1, ry, rz, wts, _vTmp2).sub(c).normalize();
      const pz = this.transformPoint(rx, ry, rz + 0.1, wts, new THREE.Vector3()).sub(c).normalize();
      return {
        y: s.y,
        cx: c.x, cy: c.y, cz: c.z,
        xx: px.x, xy: px.y, xz: px.z,
        zx: pz.x, zy: pz.y, zz: pz.z,
        rx: s.rx, rzFront: s.rzFront, rzBack: s.rzBack,
        radii: s.radii,
      };
    });

    collider.torsoSlices = transformSliceList(collider.restTorsoSlices, null);
    collider.legSlicesL = transformSliceList(collider.restLegSlicesL, 'L');
    collider.legSlicesR = transformSliceList(collider.restLegSlicesR, 'R');

    const mapCapBone = (name, y) => {
      if (!name) return 'hips';
      if (name === 'head') return 'head';
      if (name.startsWith('foot_L')) return 'foot.L';
      if (name.startsWith('foot_R')) return 'foot.R';
      if (name.startsWith('leg_L_')) {
        const idx = parseInt(name.split('_')[2], 10);
        return idx <= 4 ? 'thigh.L' : 'calf.L';
      }
      if (name.startsWith('leg_R_')) {
        const idx = parseInt(name.split('_')[2], 10);
        return idx <= 4 ? 'thigh.R' : 'calf.R';
      }
      if (name.startsWith('arm_L_')) {
        const idx = parseInt(name.split('_')[2], 10);
        return idx <= 1 ? 'upperarm.L' : (idx <= 3 ? 'lowerarm.L' : 'hand.L');
      }
      if (name.startsWith('arm_R_')) {
        const idx = parseInt(name.split('_')[2], 10);
        return idx <= 1 ? 'upperarm.R' : (idx <= 3 ? 'lowerarm.R' : 'hand.R');
      }
      return 'hips';
    };

    collider.capsules = (collider.restCapsules || []).map((c) => {
      const bA = mapCapBone(c.name, c.ay);
      const bB = mapCapBone(c.name, c.by);
      const pa = this.transformPoint(c.ax, c.ay, c.az, [[bA, 1.0]], _vTmp).clone();
      const pb = this.transformPoint(c.bx, c.by, c.bz, [[bB, 1.0]], _vTmp2).clone();
      const abx = pb.x - pa.x, aby = pb.y - pa.y, abz = pb.z - pa.z;
      const lenSq = abx * abx + aby * aby + abz * abz;
      return {
        name: c.name,
        ax: pa.x, ay: pa.y, az: pa.z,
        bx: pb.x, by: pb.y, bz: pb.z,
        abx, aby, abz,
        invLenSq: lenSq > 1e-10 ? 1.0 / lenSq : 0.0,
        ra: c.ra, rb: c.rb,
      };
    });
  }

  /**
   * Cache bone weights on a freshly built ClothPiece (fasteners + vertices) so it tracks
   * any pose seamlessly without modifying garments.js or hosiery.js!
   */
  bindClothPiece(piece) {
    if (!piece) return;
    const hScale = this.avatarHeight;
    const legSide = piece.exactLegSide || null;

    // Bind fastener anchors & member offsets
    for (const f of piece.fasteners) {
      const ra = f.restAnchor || f.anchor;
      f._poseWeights = inferRestPointBoneWeights(ra[0], ra[1], ra[2], hScale, legSide);
      f._posePrimaryBone = f._poseWeights[0][0];
    }

    // Bind per-vertex weights (compact arrays for smooth rest-to-pose init & live advection!)
    const vWeights = new Array(piece.count);
    const rest = piece.restPos;
    for (let i = 0; i < piece.count; i++) {
      const i3 = i * 3;
      vWeights[i] = inferRestPointBoneWeights(rest[i3], rest[i3 + 1], rest[i3 + 2], hScale, legSide);
    }
    piece._poseVertWeights = vWeights;
  }

  /** Update all fastener anchor positions, member offsets, and fixedIndices (ankles/waistband) for current pose. */
  syncClothAnchors(piece) {
    if (!piece || !this.isReady) return;
    if (!piece._poseVertWeights) this.bindClothPiece(piece);

    for (const f of piece.fasteners) {
      const ra = f.restAnchor || f.anchor;
      if (!this.isPosed) {
        f.anchorVec.set(ra[0], ra[1], ra[2]);
        const ro = f.restRingOffset || [0, -0.09, 0.025];
        f.ringBaseVec.set(ra[0] + ro[0], ra[1] + ro[1], ra[2] + ro[2]);
        for (const m of f.members) if (m.restOffset) m.offset.copy(m.restOffset);
      } else {
        this.transformPoint(ra[0], ra[1], ra[2], f._poseWeights, f.anchorVec);
        const ro = f.restRingOffset || [0, -0.09, 0.025];
        this.transformDir(ro[0], ro[1], ro[2], f._posePrimaryBone, _vTmp);
        f.ringBaseVec.copy(f.anchorVec).add(_vTmp);
        for (const m of f.members) {
          if (m.restOffset) {
            this.transformDir(m.restOffset.x, m.restOffset.y, m.restOffset.z, f._posePrimaryBone, m.offset);
          }
        }
      }
    }

    // Fixed vertices (e.g., hosiery ankles & tights upper thigh): follow exact bone!
    if (piece.fixedIndices && piece.fixedIndices.length) {
      const rest = piece.restPos;
      for (let k = 0; k < piece.fixedIndices.length; k++) {
        const vi = piece.fixedIndices[k];
        const i3 = vi * 3;
        if (!this.isPosed) {
          piece.pos[i3] = rest[i3];
          piece.pos[i3 + 1] = rest[i3 + 1];
          piece.pos[i3 + 2] = rest[i3 + 2];
          piece.prevPos[i3] = rest[i3];
          piece.prevPos[i3 + 1] = rest[i3 + 1];
          piece.prevPos[i3 + 2] = rest[i3 + 2];
        } else {
          this.transformPoint(rest[i3], rest[i3 + 1], rest[i3 + 2], piece._poseVertWeights[vi], _vTmp);
          piece.pos[i3] = _vTmp.x;
          piece.pos[i3 + 1] = _vTmp.y;
          piece.pos[i3 + 2] = _vTmp.z;
          piece.prevPos[i3] = _vTmp.x;
          piece.prevPos[i3 + 1] = _vTmp.y;
          piece.prevPos[i3 + 2] = _vTmp.z;
        }
      }
    }
  }

  /**
   * Run a rest-space garment/hosiery builder safely while already posed, then restore the posed
   * collider immediately afterward.
   */
  withRestCollider(collider, fn) {
    if (!collider || !this.isPosed) return fn();
    const prevPosed = collider.isPosed;
    const prevTorso = collider.torsoSlices;
    const prevLegL = collider.legSlicesL;
    const prevLegR = collider.legSlicesR;
    const prevCaps = collider.capsules;
    const prevBoxes = collider.boxes;

    collider.isPosed = false;
    collider.torsoSlices = collider.restTorsoSlices;
    collider.legSlicesL = collider.restLegSlicesL;
    collider.legSlicesR = collider.restLegSlicesR;
    collider.capsules = collider.restCapsules;
    collider.boxes = [];
    let result;
    try {
      result = fn();
    } finally {
      collider.isPosed = prevPosed;
      collider.torsoSlices = prevTorso;
      collider.legSlicesL = prevLegL;
      collider.legSlicesR = prevLegR;
      collider.capsules = prevCaps;
      collider.boxes = prevBoxes;
    }
    return result;
  }

  /**
   * Transform an entire freshly-loaded or reset ClothPiece directly from rest space into current pose,
   * then push cleanly outside the posed collider so garments & stockings start tangle-free in ANY pose!
   */
  snapClothToCurrentPose(piece, collider) {
    if (!piece || !this.isReady) return;
    if (!piece._poseVertWeights) this.bindClothPiece(piece);
    this.syncClothAnchors(piece);
    if (!this.isPosed) return;

    const rest = piece.restPos;
    const pos = piece.pos;
    const prev = piece.prevPos;
    const clearance = piece.isHosiery ? 0.0028 : Math.max(0.011, piece.thickness * 1.35);

    for (let i = 0; i < piece.count; i++) {
      const i3 = i * 3;
      this.transformPoint(rest[i3], rest[i3 + 1], rest[i3 + 2], piece._poseVertWeights[i], _vTmp);
      pos[i3] = _vTmp.x; pos[i3 + 1] = _vTmp.y; pos[i3 + 2] = _vTmp.z;
      prev[i3] = _vTmp.x; prev[i3 + 1] = _vTmp.y; prev[i3 + 2] = _vTmp.z;
      if (collider && piece.invMass[i] > 0) {
        for (let it = 0; it < 3; it++) {
          collider.resolveParticle(pos, prev, i3, clearance, 0.0, null, piece.exactLegSide);
        }
        prev[i3] = pos[i3]; prev[i3 + 1] = pos[i3 + 1]; prev[i3 + 2] = pos[i3 + 2];
      }
    }
    piece.syncGeometry();
  }

  /**
   * Smooth frame-to-frame bone advection during an animated pose transition:
   *  - Intact hosiery hugs bending legs smoothly with zero tunneling
   *  - Outer garments gently carry torso/hip/thigh zones along the moving skeleton while skirts & capes flow freely!
   */
  advectClothDuringTransition(piece, collider) {
    if (!piece || !this.isReady) return;
    if (!piece._poseVertWeights) this.bindClothPiece(piece);
    this.syncClothAnchors(piece);

    const hosieryIntact = piece.isHosiery && piece.cutCount === 0 && (piece.fasteners.length === 0 || piece.fasteners.every((f) => f.active));
    const rest = piece.restPos;
    const pos = piece.pos;
    const prev = piece.prevPos;

    if (hosieryIntact) {
      const clearH = 0.0042;
      for (let i = 0; i < piece.count; i++) {
        const i3 = i * 3;
        this.transformPoint(rest[i3], rest[i3 + 1], rest[i3 + 2], piece._poseVertWeights[i], _vTmp);
        pos[i3] = _vTmp.x; pos[i3 + 1] = _vTmp.y; pos[i3 + 2] = _vTmp.z;
        prev[i3] = _vTmp.x; prev[i3 + 1] = _vTmp.y; prev[i3 + 2] = _vTmp.z;
        if (collider && piece.invMass[i] > 0) {
          for (let it = 0; it < 2; it++) {
            collider.resolveParticle(pos, prev, i3, clearH, 0.0, null, piece.exactLegSide);
          }
          prev[i3] = pos[i3]; prev[i3 + 1] = pos[i3 + 1]; prev[i3 + 2] = pos[i3 + 2];
        }
      }
      return;
    }

    // For outer garments (or cut/unfastened hosiery): apply smooth frame-delta of each vertex's bound bone
    // scaled by anatomical cling so skirts never tunnel through fast-lifting hips/thighs while hems keep real inertia!
    for (let i = 0; i < piece.count; i++) {
      if (piece.invMass[i] <= 0) continue;
      const i3 = i * 3;
      const wts = piece._poseVertWeights[i];
      const rx = rest[i3], ry = rest[i3 + 1], rz = rest[i3 + 2];
      this.transformPoint(rx, ry, rz, wts, _vTmp, true);  // prev frame target
      this.transformPoint(rx, ry, rz, wts, _vTmp2, false); // cur frame target
      const dx = _vTmp2.x - _vTmp.x;
      const dy = _vTmp2.y - _vTmp.y;
      const dz = _vTmp2.z - _vTmp.z;
      const blend = piece.isHosiery ? 0.65 : 0.72;
      pos[i3] += dx * blend;
      pos[i3 + 1] += dy * blend;
      pos[i3 + 2] += dz * blend;
      prev[i3] += dx * blend * 0.85;
      prev[i3 + 1] += dy * blend * 0.85;
      prev[i3 + 2] += dz * blend * 0.85;
    }
  }
}
