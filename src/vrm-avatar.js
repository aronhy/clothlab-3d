import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

/**
 * ClothLab 3D VRM Avatar & Anime Head-Swap Controller (@pixiv/three-vrm 3.6.1).
 * Supports BOTH:
 *  - Built-in official pixiv sample VRM 1.0 (lazy-loaded only when user selects VRM mode)
 *  - Any user-dropped local .vrm file (VRM 0.x or 1.0 from VRoid Studio / BOOTH / Hub)
 *
 * Modes:
 *  - 'vrm_head': Hides VRM body/outfit meshes (with clipping fallback for merged single-mesh VRMs),
 *                aligns VRM neck/head right onto the sculpted mannequin neck, preserving real-time
 *                spring-bone hair physics, auto-blink, mouse-tracking eyes, and expressions!
 *  - 'vrm_full': Full standing VRM avatar on the stage ring with relaxed arms, breathing, gaze & hair physics.
 */

export const VRM_EXPRESSIONS = ['neutral', 'happy', 'angry', 'relaxed', 'surprised', 'sad', 'blink'];

const SAMPLE_VRM_URL = './assets/vrm/sample_vrm1.vrm?v=26';

function createVRMLoader() {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  return loader;
}

export class VrmAvatarController {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.loader = createVRMLoader();
    this.group = new THREE.Group();
    this.group.name = 'VrmAvatarRoot';
    this.group.visible = false;
    this.scene.add(this.group);

    this.lookTarget = new THREE.Object3D();
    this.lookTarget.position.set(0, 1.65, 2.0);
    this.scene.add(this.lookTarget);

    this.vrm = null;
    this.loadedUrlKey = null;
    this.loading = false;
    this.metaName = '';
    this.mode = 'off'; // 'off' | 'vrm_head' | 'vrm_full'
    this.expression = 'neutral';
    this.autoBlink = true;
    this.eyeTrack = true;
    this.headScale = 1.0;
    this.headOffsetY = 0.0;
    this.neckLocalPos = new THREE.Vector3(0, 1.40, 0);
    this.headLocalPos = new THREE.Vector3(0, 1.48, 0);
    this.bodyMeshes = [];
    this.allMeshes = [];
    this.rawMinY = 0;
    this.rawHeadToNeck = 0.08;
    this.blinkTimer = 2.6;
    this.blinkPhase = 0;
    this.elapsed = 0;
    this.neckClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5);
  }

  disposeCurrent() {
    if (!this.vrm) return;
    this.group.remove(this.vrm.scene);
    try {
      VRMUtils.deepDispose(this.vrm.scene);
    } catch {}
    this.vrm = null;
    this.bodyMeshes = [];
    this.allMeshes = [];
    this.loadedUrlKey = null;
  }

  async ensureSampleLoaded() {
    if (this.vrm && this.loadedUrlKey === 'sample') return this.vrm;
    return this.loadFromUrl(SAMPLE_VRM_URL, 'sample', 'VRoid Sample (pixiv)');
  }

  async loadFromFile(file) {
    const name = file.name || 'custom.vrm';
    const blobUrl = URL.createObjectURL(file);
    try {
      const vrm = await this.loadFromUrl(blobUrl, `file:${name}:${Date.now()}`, name.replace(/\.vrm$/i, ''));
      return vrm;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  async loadFromUrl(url, key, fallbackLabel = 'VRM Avatar') {
    if (this.loading) return null;
    this.loading = true;
    try {
      const gltf = await this.loader.loadAsync(url);
      const vrm = gltf.userData.vrm;
      if (!vrm) throw new Error('文件中未找到有效的 VRM 扩展数据（请确认是 .vrm 格式）');

      try { VRMUtils.removeUnnecessaryVertices(gltf.scene); } catch {}
      try { VRMUtils.combineSkeletons(gltf.scene); } catch {}
      try { VRMUtils.rotateVRM0(vrm); } catch {}

      this.disposeCurrent();
      this.vrm = vrm;
      this.loadedUrlKey = key;
      this.metaName = vrm.meta?.name || fallbackLabel;

      vrm.scene.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj.isMesh || obj.isSkinnedMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          this.allMeshes.push(obj);
          const n = `${obj.name || ''} ${obj.parent?.name || ''} ${obj.material?.name || ''}`;
          const isHeadOrHair = /face|hair|eye|brow|lash|mouth|teeth|head|ear|ahoge|bang/i.test(n);
          const isBodyOrWear = /body|torso|cloth|dress|skirt|pant|shirt|top|bottom|shoe|boot|sock|glove|wear|outfit|skin_body|arms|legs/i.test(n);
          // Separate body meshes so we can cleanly hide them in vrm_head mode!
          if (isBodyOrWear && !isHeadOrHair) {
            this.bodyMeshes.push(obj);
          }
        }
      });

      // Reset transform and measure exact neck/head/feet coordinates
      vrm.scene.position.set(0, 0, 0);
      vrm.scene.scale.setScalar(1);
      vrm.scene.updateMatrixWorld(true);
      this.group.add(vrm.scene);

      const box = new THREE.Box3().setFromObject(vrm.scene);
      this.rawMinY = Number.isFinite(box.min.y) ? box.min.y : 0;

      const neckNode = vrm.humanoid?.getNormalizedBoneNode('neck');
      const headNode = vrm.humanoid?.getNormalizedBoneNode('head');
      if (neckNode) neckNode.getWorldPosition(this.neckLocalPos);
      else this.neckLocalPos.set(0, box.max.y - 0.24, 0);

      if (headNode) headNode.getWorldPosition(this.headLocalPos);
      else this.headLocalPos.set(0, box.max.y - 0.16, 0);

      this.rawHeadToNeck = Math.max(0.05, this.headLocalPos.y - this.neckLocalPos.y);

      // Attach mouse gaze target
      if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;

      // Apply relaxed natural standing pose for full-body mode
      this.applyRelaxedPose();
      this.setMode(this.mode, null);
      this.setExpression(this.expression);
      return vrm;
    } finally {
      this.loading = false;
    }
  }

  applyRelaxedPose() {
    if (!this.vrm?.humanoid) return;
    const lu = this.vrm.humanoid.getNormalizedBoneNode('leftUpperArm');
    const ru = this.vrm.humanoid.getNormalizedBoneNode('rightUpperArm');
    const ll = this.vrm.humanoid.getNormalizedBoneNode('leftLowerArm');
    const rl = this.vrm.humanoid.getNormalizedBoneNode('rightLowerArm');
    if (lu) lu.rotation.z = -1.16;
    if (ru) ru.rotation.z = 1.16;
    if (ll) ll.rotation.z = -0.08;
    if (rl) rl.rotation.z = 0.08;
  }

  clearClippingPlanes() {
    for (const obj of this.allMeshes) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.clippingPlanes) m.clippingPlanes = null;
      }
    }
  }

  setMode(mode, mannequinNeckWorld = null) {
    this.mode = mode;
    if (!this.vrm || mode === 'off') {
      this.group.visible = false;
      this.clearClippingPlanes();
      return;
    }

    this.group.visible = true;
    const vrmScene = this.vrm.scene;

    if (mode === 'vrm_full') {
      for (const m of this.bodyMeshes) m.visible = true;
      this.clearClippingPlanes();
      this.renderer.localClippingEnabled = false;
      const s = 1.0 * this.headScale;
      vrmScene.scale.setScalar(s);
      vrmScene.position.set(0, -this.rawMinY * s, 0);
      this.applyRelaxedPose();
      // Reset spring bones so hair doesn't jump wildly after mode switch
      try { this.vrm.springBoneManager?.reset(); } catch {}
      return;
    }

    // mode === 'vrm_head': align VRM neck right onto our deformed mannequin neck socket!
    const hasSeparableBody = this.bodyMeshes.length > 0 && this.bodyMeshes.length < this.allMeshes.length;
    for (const m of this.bodyMeshes) m.visible = !hasSeparableBody;

    const targetNeckY = mannequinNeckWorld ? mannequinNeckWorld.y : 1.520;
    const targetScale = (mannequinNeckWorld ? mannequinNeckWorld.scale : 1.0) * 1.07 * this.headScale;
    vrmScene.scale.setScalar(targetScale);

    // Offset so neckLocalPos lands precisely on (0, targetNeckY + headOffsetY, 0)
    const offsetY = (targetNeckY + this.headOffsetY) - this.neckLocalPos.y * targetScale;
    const offsetX = -this.neckLocalPos.x * targetScale;
    const offsetZ = -this.neckLocalPos.z * targetScale;
    vrmScene.position.set(offsetX, offsetY, offsetZ);

    // Fallback clipping plane if the user dropped a single-merged-mesh VRM without separate Body mesh
    if (!hasSeparableBody) {
      this.renderer.localClippingEnabled = true;
      this.neckClipPlane.constant = -(targetNeckY + this.headOffsetY - 0.015);
      for (const obj of this.allMeshes) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) { m.clippingPlanes = [this.neckClipPlane]; m.needsUpdate = true; }
        }
      }
    } else {
      this.clearClippingPlanes();
      this.renderer.localClippingEnabled = false;
    }

    try { this.vrm.springBoneManager?.reset(); } catch {}
  }

  syncToMannequin(mannequinNeckWorld) {
    if (this.mode !== 'vrm_head' || !this.vrm) return;
    const vrmScene = this.vrm.scene;
    const targetNeckY = mannequinNeckWorld.y;
    const targetScale = mannequinNeckWorld.scale * 1.07 * this.headScale;
    vrmScene.scale.setScalar(targetScale);
    vrmScene.position.set(
      -this.neckLocalPos.x * targetScale,
      (targetNeckY + this.headOffsetY) - this.neckLocalPos.y * targetScale,
      -this.neckLocalPos.z * targetScale,
    );
    if (this.bodyMeshes.length === 0) {
      this.neckClipPlane.constant = -(targetNeckY + this.headOffsetY - 0.015);
    }
  }

  setExpression(exprName) {
    this.expression = exprName;
    if (!this.vrm?.expressionManager) return;
    for (const k of VRM_EXPRESSIONS) {
      if (k !== 'neutral') {
        try { this.vrm.expressionManager.setValue(k, 0.0); } catch {}
      }
    }
    if (exprName && exprName !== 'neutral') {
      try { this.vrm.expressionManager.setValue(exprName, 1.0); } catch {}
    }
  }

  setLookTargetNDC(ndcX, ndcY, camera) {
    if (!this.vrm || !this.eyeTrack) return;
    const wx = Math.max(-1.0, Math.min(1.0, ndcX)) * 0.9;
    const wy = camera.position.y + Math.max(-1.0, Math.min(1.0, ndcY)) * 0.65;
    this.lookTarget.position.set(wx, wy, 2.1);
  }

  update(dt) {
    if (!this.vrm || this.mode === 'off') return;
    this.elapsed += dt;

    // Auto-blink animation (unless user locked 'blink' expression)
    if (this.vrm.expressionManager && this.expression !== 'blink') {
      if (this.autoBlink) {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase += dt * 7.8;
          const b = Math.sin(this.blinkPhase);
          if (this.blinkPhase >= Math.PI) {
            this.blinkPhase = 0;
            this.blinkTimer = 2.4 + Math.random() * 3.0;
            try { this.vrm.expressionManager.setValue('blink', 0.0); } catch {}
          } else {
            try { this.vrm.expressionManager.setValue('blink', Math.max(0, b)); } catch {}
          }
        }
      } else {
        try { this.vrm.expressionManager.setValue('blink', 0.0); } catch {}
      }
    }

    // Subtle natural breathing & idle head poise
    const spine = this.vrm.humanoid?.getNormalizedBoneNode('spine');
    if (spine && this.mode === 'vrm_full') {
      spine.rotation.x = Math.sin(this.elapsed * 1.45) * 0.018;
    }
    const head = this.vrm.humanoid?.getNormalizedBoneNode('head');
    if (head) {
      head.rotation.z = Math.sin(this.elapsed * 0.72) * 0.022;
      head.rotation.y = Math.sin(this.elapsed * 0.45) * 0.028;
    }

    this.vrm.update(dt);
  }
}
