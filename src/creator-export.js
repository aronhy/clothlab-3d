/**
 * ClothLab 3D — Creator & AI Reference Multi-Pass Exporter
 *
 * Synchronously captures 1:1 pixel-aligned reference passes from the exact same frozen
 * cloth physics simulation frame:
 *   1. Studio RGB PNG      (clean gallery render with lighting & studio backdrop)
 *   2. Transparent PNG     (true 32-bit RGBA cutout preserving sheer lace/organza alpha)
 *   3. ControlNet Depth    (auto-normalized tight view-space depth: near=white, far=black)
 *   4. ControlNet Normal   (view-space RGB normal map with deformed mannequin & DoubleSide cloth)
 *   5. Wireframe Topology  (hidden-line-removed silhouette + crisp cyan cloth / slate body wireframe)
 *
 * Mannequin GPU vertex deformation (GLSL_DEFORM_FUNC + bodyUniforms) is applied identically
 * across ALL passes so custom height/weight/bust/waist/hips/shoulders/legs align sub-pixel 1:1.
 */

import * as THREE from 'three';
import { GLSL_DEFORM_FUNC, evalBodyDeformCPU, attachBodyDeformShader } from './character-creator.js?v=62';
import { buildZipBlob } from './zip-writer.js?v=59';

const DUMMY_WHITE_TEX = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
})();

function dataUrlToUint8Array(dataUrl) {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = filename;
  a.href = url;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function triggerDataUrlDownload(dataUrl, filename) {
  const a = document.createElement('a');
  a.download = filename;
  a.href = dataUrl;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function createMannequinDepthMaterial(bodyUniforms, depthRangeUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      ${GLSL_DEFORM_FUNC}
      varying float vViewDepth;
      void main() {
        #include <skinbase_vertex>
        vec3 transformed = clDeformPos(position);
        #include <skinning_vertex>
        vec4 mvPos = modelViewMatrix * vec4(transformed, 1.0);
        vViewDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDepthNear;
      uniform float uDepthFar;
      varying float vViewDepth;
      void main() {
        float t = 1.0 - clamp((vViewDepth - uDepthNear) / max(0.001, uDepthFar - uDepthNear), 0.0, 1.0);
        // Keep farthest silhouette cleanly separated from #000 background for ControlNet Depth
        float g = mix(0.14, 0.98, t);
        gl_FragColor = vec4(g, g, g, 1.0);
      }
    `,
    toneMapped: false,
  });
  // Assign AFTER construction so ShaderMaterial does not clone away live bodyUniforms / depthRangeUniforms refs
  mat.uniforms = { ...bodyUniforms, ...depthRangeUniforms };
  return mat;
}

function createMannequinNormalMaterial(bodyUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      ${GLSL_DEFORM_FUNC}
      varying vec3 vViewNormal;
      void main() {
        #include <skinbase_vertex>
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
        #include <skinnormal_vertex>
        vec3 transformed = dp0;
        #include <skinning_vertex>
        vViewNormal = normalize(normalMatrix * objectNormal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vViewNormal;
      void main() {
        vec3 n = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
        gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
      }
    `,
    toneMapped: false,
  });
  mat.uniforms = { ...bodyUniforms };
  return mat;
}

function createClothDepthMaterial(origMat, depthRangeUniforms) {
  const alphaMap = origMat?.alphaMap || null;
  const repeat = alphaMap?.repeat || { x: 1, y: 1 };
  const offset = alphaMap?.offset || { x: 0, y: 0 };
  const cutoff = (origMat?.alphaTest && origMat.alphaTest > 0) ? origMat.alphaTest : 0.12;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying float vViewDepth;
      varying vec2 vUv;
      uniform vec2 uUvRepeat;
      uniform vec2 uUvOffset;
      void main() {
        vUv = uv * uUvRepeat + uUvOffset;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDepthNear;
      uniform float uDepthFar;
      uniform float uHasAlphaMap;
      uniform sampler2D uAlphaMap;
      uniform float uAlphaCutoff;
      varying float vViewDepth;
      varying vec2 vUv;
      void main() {
        if (uHasAlphaMap > 0.5) {
          float a = texture2D(uAlphaMap, vUv).g;
          if (a < uAlphaCutoff) discard;
        }
        float t = 1.0 - clamp((vViewDepth - uDepthNear) / max(0.001, uDepthFar - uDepthNear), 0.0, 1.0);
        float g = mix(0.14, 0.98, t);
        gl_FragColor = vec4(g, g, g, 1.0);
      }
    `,
    toneMapped: false,
  });
  mat.uniforms = {
    ...depthRangeUniforms,
    uHasAlphaMap: { value: alphaMap ? 1.0 : 0.0 },
    uAlphaMap: { value: alphaMap || DUMMY_WHITE_TEX },
    uUvRepeat: { value: new THREE.Vector2(repeat.x, repeat.y) },
    uUvOffset: { value: new THREE.Vector2(offset.x, offset.y) },
    uAlphaCutoff: { value: cutoff },
  };
  return mat;
}

function createClothNormalMaterial(origMat) {
  const alphaMap = origMat?.alphaMap || null;
  const repeat = alphaMap?.repeat || { x: 1, y: 1 };
  const offset = alphaMap?.offset || { x: 0, y: 0 };
  const cutoff = (origMat?.alphaTest && origMat.alphaTest > 0) ? origMat.alphaTest : 0.12;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vViewNormal;
      varying vec2 vUv;
      uniform vec2 uUvRepeat;
      uniform vec2 uUvOffset;
      void main() {
        vUv = uv * uUvRepeat + uUvOffset;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uHasAlphaMap;
      uniform sampler2D uAlphaMap;
      uniform float uAlphaCutoff;
      varying vec3 vViewNormal;
      varying vec2 vUv;
      void main() {
        if (uHasAlphaMap > 0.5) {
          float a = texture2D(uAlphaMap, vUv).g;
          if (a < uAlphaCutoff) discard;
        }
        vec3 n = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
        gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
      }
    `,
    toneMapped: false,
  });
  mat.uniforms = {
    uHasAlphaMap: { value: alphaMap ? 1.0 : 0.0 },
    uAlphaMap: { value: alphaMap || DUMMY_WHITE_TEX },
    uUvRepeat: { value: new THREE.Vector2(repeat.x, repeat.y) },
    uUvOffset: { value: new THREE.Vector2(offset.x, offset.y) },
    uAlphaCutoff: { value: cutoff },
  };
  return mat;
}

export class CreatorPassExporter {
  constructor(ctx) {
    this.ctx = ctx;
    this.depthRangeUniforms = {
      uDepthNear: { value: 1.0 },
      uDepthFar: { value: 4.0 },
    };

    const { bodyUniforms } = ctx;
    this.mannequinDepthMat = createMannequinDepthMaterial(bodyUniforms, this.depthRangeUniforms);
    this.mannequinNormalMat = createMannequinNormalMaterial(bodyUniforms);

    // Hidden-line-removed wireframe pass materials (deformed mannequin + cloth)
    this.mannequinSilMat = new THREE.MeshBasicMaterial({
      color: 0x141a22,
      polygonOffset: true,
      polygonOffsetFactor: 1.5,
      polygonOffsetUnits: 1.5,
      toneMapped: false,
    });
    attachBodyDeformShader(this.mannequinSilMat, bodyUniforms, true);

    this.mannequinWireMat = new THREE.MeshBasicMaterial({
      color: 0x566c82,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    });
    attachBodyDeformShader(this.mannequinWireMat, bodyUniforms, true);

    this.clothSilMat = new THREE.MeshBasicMaterial({
      color: 0x19232c,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1.2,
      polygonOffsetUnits: 1.2,
      toneMapped: false,
    });
    this.clothWireMat = new THREE.MeshBasicMaterial({
      color: 0x62f5c8,
      side: THREE.DoubleSide,
      wireframe: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
    });
  }

  /**
   * Compute tight camera view-space Z range [zNear, zFar] across the deformed mannequin
   * and live simulated cloth particles so ControlNet Depth uses full 8-bit dynamic range.
   */
  computeTightDepthRange() {
    const { camera, getMannequinRoot, getActiveGarment, avatar } = this.ctx;
    camera.updateMatrixWorld(true);
    const viewMat = camera.matrixWorldInverse;
    const tmp = new THREE.Vector3();
    const defOut = { x: 0, y: 0, z: 0 };
    let minD = Infinity;
    let maxD = -Infinity;

    const mannequinRoot = getMannequinRoot();
    const poseEngine = this.ctx.poseEngine || null;
    if (mannequinRoot && mannequinRoot.visible) {
      mannequinRoot.updateMatrixWorld(true);
      const collider = this.ctx.getCollider ? this.ctx.getCollider() : null;
      if (poseEngine && poseEngine.isPosed && collider) {
        // Sample posed capsules & slices directly so ControlNet Depth stays tight in sitting/lying poses
        for (const c of (collider.capsules || [])) {
          for (const pt of [[c.ax, c.ay, c.az], [c.bx, c.by, c.bz]]) {
            tmp.set(pt[0], pt[1], pt[2]).applyMatrix4(viewMat);
            const d = -tmp.z;
            if (d > 0.05) { if (d < minD) minD = d; if (d > maxD) maxD = d; }
          }
        }
        for (const s of (collider.torsoSlices || [])) {
          tmp.set(s.cx, s.cy ?? s.y, s.cz).applyMatrix4(viewMat);
          const d = -tmp.z;
          if (d > 0.05) { if (d - 0.14 < minD) minD = d - 0.14; if (d + 0.14 > maxD) maxD = d + 0.14; }
        }
      } else {
        mannequinRoot.traverse((obj) => {
          if (!obj.isMesh || !obj.visible || !obj.geometry) return;
          const pos = obj.geometry.getAttribute('position');
          if (!pos) return;
          const step = Math.max(1, Math.floor(pos.count / 900));
          for (let i = 0; i < pos.count; i += step) {
            evalBodyDeformCPU(pos.getX(i), pos.getY(i), pos.getZ(i), avatar, defOut);
            tmp.set(defOut.x, defOut.y, defOut.z).applyMatrix4(obj.matrixWorld).applyMatrix4(viewMat);
            const d = -tmp.z;
            if (d > 0.05) {
              if (d < minD) minD = d;
              if (d > maxD) maxD = d;
            }
          }
        });
      }
    }

    const activeGarment = getActiveGarment();
    const activeHosiery = this.ctx.getActiveHosiery ? this.ctx.getActiveHosiery() : null;
    const allPieces = [
      ...(activeGarment?.pieces || []),
      ...(activeHosiery?.pieces || []),
    ];
    for (const p of allPieces) {
      const pos = p.pos;
      const step = Math.max(1, Math.floor(p.count / 600));
      for (let i = 0; i < p.count; i += step) {
        const i3 = i * 3;
        tmp.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).applyMatrix4(viewMat);
        const d = -tmp.z;
        if (d > 0.05) {
          if (d < minD) minD = d;
          if (d > maxD) maxD = d;
        }
      }
    }

    if (!Number.isFinite(minD) || !Number.isFinite(maxD) || maxD <= minD) {
      minD = 1.4;
      maxD = 3.8;
    }
    const span = Math.max(0.22, maxD - minD);
    const pad = span * 0.05;
    this.depthRangeUniforms.uDepthNear.value = Math.max(0.05, minD - pad);
    this.depthRangeUniforms.uDepthFar.value = maxD + pad;
  }

  /**
   * Collect meshes inside mannequinRoot and garmentGroup.
   */
  collectSubjectMeshes() {
    const mannequinMeshes = [];
    const garmentMeshes = [];
    const mannequinRoot = this.ctx.getMannequinRoot();
    if (mannequinRoot) {
      mannequinRoot.traverse((o) => { if (o.isMesh) mannequinMeshes.push(o); });
    }
    const garmentGroup = this.ctx.garmentGroup;
    if (garmentGroup) {
      garmentGroup.traverse((o) => { if (o.isMesh) garmentMeshes.push(o); });
    }
    const hosieryGroup = this.ctx.hosieryGroup;
    if (hosieryGroup) {
      hosieryGroup.traverse((o) => { if (o.isMesh) garmentMeshes.push(o); });
    }
    return { mannequinMeshes, garmentMeshes };
  }

  /**
   * Capture a single pass synchronously as a PNG Data URL without altering persistent scene state.
   * passType: 'rgb' | 'alpha' | 'depth' | 'normal' | 'wire'
   */
  capturePassDataUrl(passType) {
    const {
      renderer, scene, camera,
      bgMesh, floorMesh, stageDecorGroup,
      windStreamGroup, ringGroup, handPivot, scissorsRoot, getColliderDebugGroup,
    } = this.ctx;

    const colliderDbg = getColliderDebugGroup();
    const propsGroup = this.ctx.poseEngine?.props?.group || null;
    const helpers = [ringGroup, handPivot, scissorsRoot, windStreamGroup, colliderDbg].filter(Boolean);
    const backdrops = [bgMesh, floorMesh, stageDecorGroup].filter(Boolean);
    const extraHide = (passType !== 'rgb' && propsGroup) ? [propsGroup] : [];

    const savedVis = new Map();
    const hideList = passType === 'rgb' ? helpers : [...helpers, ...backdrops, ...extraHide];
    for (const obj of hideList) {
      savedVis.set(obj, obj.visible);
      obj.visible = false;
    }

    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevToneMapping = renderer.toneMapping;
    const prevAutoClear = renderer.autoClear;

    const savedMaterials = new Map();
    const tempDisposables = [];

    let dataUrl = null;
    try {
      if (passType === 'rgb') {
        renderer.render(scene, camera);
        dataUrl = renderer.domElement.toDataURL('image/png');
      } else if (passType === 'alpha') {
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        dataUrl = renderer.domElement.toDataURL('image/png');
      } else if (passType === 'depth' || passType === 'normal') {
        this.computeTightDepthRange();
        const { mannequinMeshes, garmentMeshes } = this.collectSubjectMeshes();
        const isDepth = passType === 'depth';
        for (const m of mannequinMeshes) {
          savedMaterials.set(m, m.material);
          m.material = isDepth ? this.mannequinDepthMat : this.mannequinNormalMat;
        }
        for (const m of garmentMeshes) {
          savedMaterials.set(m, m.material);
          const tempMat = isDepth
            ? createClothDepthMaterial(m.material, this.depthRangeUniforms)
            : createClothNormalMaterial(m.material);
          tempDisposables.push(tempMat);
          m.material = tempMat;
        }
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        dataUrl = renderer.domElement.toDataURL('image/png');
      } else if (passType === 'wire') {
        const { mannequinMeshes, garmentMeshes } = this.collectSubjectMeshes();
        for (const m of mannequinMeshes) savedMaterials.set(m, m.material);
        for (const m of garmentMeshes) savedMaterials.set(m, m.material);

        renderer.toneMapping = THREE.NoToneMapping;
        renderer.autoClear = false;
        renderer.setClearColor(0x0f141c, 1);
        renderer.clear(true, true, true);

        // Pass A: Dark occluded silhouette (clean hidden-line removal)
        for (const m of mannequinMeshes) m.material = this.mannequinSilMat;
        for (const m of garmentMeshes) m.material = this.clothSilMat;
        renderer.render(scene, camera);

        // Pass B: Crisp topology wireframe overlay
        for (const m of mannequinMeshes) m.material = this.mannequinWireMat;
        for (const m of garmentMeshes) m.material = this.clothWireMat;
        renderer.render(scene, camera);

        dataUrl = renderer.domElement.toDataURL('image/png');
      }
    } finally {
      for (const [m, mat] of savedMaterials.entries()) m.material = mat;
      for (const mat of tempDisposables) mat.dispose();
      for (const [obj, vis] of savedVis.entries()) obj.visible = vis;
      renderer.toneMapping = prevToneMapping;
      renderer.autoClear = prevAutoClear;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.render(scene, camera);
    }

    return dataUrl;
  }

  exportSingle(passType, garmentId) {
    const suffixMap = {
      rgb: 'studio_rgb',
      alpha: 'transparent',
      depth: 'depth_controlnet',
      normal: 'normal_controlnet',
      wire: 'wireframe',
    };
    const dataUrl = this.capturePassDataUrl(passType);
    if (!dataUrl) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `ClothLab3D_${garmentId}_${suffixMap[passType] || passType}_${stamp}.png`;
    triggerDataUrlDownload(dataUrl, filename);
    return filename;
  }

  exportMultiPassZip(meta = {}) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const garmentId = meta.garmentId || 'studio';

    // Capture all 5 passes synchronously from the exact same frozen simulation frame!
    const rgbUrl = this.capturePassDataUrl('rgb');
    const alphaUrl = this.capturePassDataUrl('alpha');
    const depthUrl = this.capturePassDataUrl('depth');
    const normalUrl = this.capturePassDataUrl('normal');
    const wireUrl = this.capturePassDataUrl('wire');

    const { renderer, camera } = this.ctx;
    const w = renderer.domElement.width;
    const h = renderer.domElement.height;
    const metaText = [
      'ClothLab 3D — Creator & AI Reference Multi-Pass Pack',
      '====================================================',
      `Exported At   : ${new Date().toISOString()}`,
      `Resolution    : ${w} x ${h} px (1:1 pixel-aligned across all 5 passes)`,
      `Garment       : ${meta.garmentLabel || garmentId} (${garmentId})`,
      `Fabric        : ${meta.fabricLabel || meta.fabricId || '-'}`,
      `Studio Light  : ${meta.lightLabel || meta.lightPreset || '-'}`,
      `Mannequin     : ${meta.skinLabel || '-'} | ${meta.bodySummary || '-'}`,
      `Camera        : FOV ${camera.fov} deg | Pos (${camera.position.x.toFixed(3)}, ${camera.position.y.toFixed(3)}, ${camera.position.z.toFixed(3)})`,
      '',
      'Included Files:',
      '  01_studio_rgb.png        - Full lit studio render (clean UI-free)',
      '  02_transparent.png       - 32-bit RGBA transparent cutout (Photoshop / Procreate / CSP)',
      '  03_depth_controlnet.png  - Normalized Depth Map (Near=White, Far=Black; ControlNet Depth / Flux Depth)',
      '  04_normal_controlnet.png - View-Space RGB Normal Map (ControlNet NormalBae / fold shading reference)',
      '  05_wireframe.png         - Hidden-line-removed garment & mannequin topology reference',
      '',
      'Generated locally in browser via ClothLab 3D (https://aronhy.github.io/clothlab-3d/)',
    ].join('\n');

    const entries = [
      { name: '00_studio_metadata.txt', data: metaText },
    ];
    if (rgbUrl) entries.push({ name: '01_studio_rgb.png', data: dataUrlToUint8Array(rgbUrl) });
    if (alphaUrl) entries.push({ name: '02_transparent.png', data: dataUrlToUint8Array(alphaUrl) });
    if (depthUrl) entries.push({ name: '03_depth_controlnet.png', data: dataUrlToUint8Array(depthUrl) });
    if (normalUrl) entries.push({ name: '04_normal_controlnet.png', data: dataUrlToUint8Array(normalUrl) });
    if (wireUrl) entries.push({ name: '05_wireframe.png', data: dataUrlToUint8Array(wireUrl) });

    const zipBlob = buildZipBlob(entries);
    const filename = `ClothLab3D_AIPack_${garmentId}_${stamp}.zip`;
    triggerBlobDownload(zipBlob, filename);
    return { filename, size: zipBlob.size, count: entries.length };
  }
}
