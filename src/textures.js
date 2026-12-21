import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Draw an airy, high-craft embroidered Chantilly rose (crisp thread outlines,
 * open translucent petals, inner vein strokes, stippled center) matching crisp
 * sheer lace instead of flat gray blotches.
 */
function drawChantillyRose(ctx, cx, cy, radius, strokeCol, veinCol, fillHint, isMask = false) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle shaded core halo (kept very light so porcelain skin reads crisply through lace)
  const grad = ctx.createRadialGradient(0, 0, radius * 0.08, 0, 0, radius * 0.96);
  grad.addColorStop(0.0, fillHint);
  grad.addColorStop(0.55, isMask ? 'rgba(130,130,130,0.22)' : 'rgba(18,20,25,0.22)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.fill();

  const layers = [
    { count: 7, r: radius * 0.95, w: radius * 0.50, lw: 3.1, rot: 0.15, fillA: 0.24 },
    { count: 6, r: radius * 0.68, w: radius * 0.39, lw: 2.5, rot: 0.68, fillA: 0.30 },
    { count: 5, r: radius * 0.44, w: radius * 0.28, lw: 2.2, rot: 1.25, fillA: 0.38 },
    { count: 4, r: radius * 0.23, w: radius * 0.16, lw: 1.9, rot: 1.92, fillA: 0.48 },
  ];

  for (const L of layers) {
    ctx.save();
    ctx.rotate(L.rot);
    for (let i = 0; i < L.count; i++) {
      ctx.save();
      ctx.rotate((i / L.count) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -L.r * 0.16);
      ctx.bezierCurveTo(-L.w, -L.r * 0.42, -L.w * 0.96, -L.r * 1.02, -L.w * 0.12, -L.r * 0.98);
      ctx.quadraticCurveTo(0, -L.r * 1.07, L.w * 0.12, -L.r * 0.98);
      ctx.bezierCurveTo(L.w * 0.96, -L.r * 1.02, L.w, -L.r * 0.42, 0, -L.r * 0.16);
      ctx.fillStyle = isMask
        ? `rgba(175,175,175,${L.fillA * 0.82})`
        : `rgba(16,18,22,${L.fillA * 0.88})`;
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = L.lw;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Delicate embroidery hatching veins inside each petal
      ctx.strokeStyle = veinCol;
      ctx.lineWidth = 1.05;
      for (const s of [-0.36, 0.0, 0.36]) {
        ctx.beginPath();
        ctx.moveTo(s * L.w * 0.25, -L.r * 0.26);
        ctx.quadraticCurveTo(s * L.w * 0.65, -L.r * 0.56, s * L.w * 0.42, -L.r * 0.84);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Stippled eyelet center ring
  ctx.fillStyle = strokeCol;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.075, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * radius * 0.135, Math.sin(a) * radius * 0.135, radius * 0.022, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEmbroideryLeaf(ctx, x, y, angle, len, width, strokeCol, veinCol, fillCol) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-width, -len * 0.32, -width * 0.85, -len * 0.78, 0, -len);
  ctx.bezierCurveTo(width * 0.85, -len * 0.78, width, -len * 0.32, 0, 0);
  ctx.fillStyle = fillCol;
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.strokeStyle = veinCol;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.08);
  ctx.lineTo(0, -len * 0.88);
  for (let i = 1; i <= 3; i++) {
    const ty = -len * (0.24 + i * 0.18);
    ctx.moveTo(0, ty); ctx.lineTo(-width * 0.48, ty - len * 0.08);
    ctx.moveTo(0, ty); ctx.lineTo(width * 0.48, ty - len * 0.08);
  }
  ctx.stroke();
  ctx.restore();
}

function drawTinyBlossom(ctx, x, y, r, strokeCol, fillCol) {
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.58, r * 0.32, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fillStyle = fillCol;
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = strokeCol;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Airy, ultra-crisp 1024×1024 black Chantilly floral lace with genuine open hex-tulle
 * holes (NO muddy gray wash fill!), slim corded satin binding at top (v=1 -> y=0),
 * delicate vertical couture seam stitch, and scalloped eyelash lace border at bottom.
 */
function buildBlackLaceSet() {
  const S = 1024;
  const colorC = makeCanvas(S, S);
  const alphaC = makeCanvas(S, S);
  const bumpC = makeCanvas(S, S);
  const cc = colorC.getContext('2d');
  const ac = alphaC.getContext('2d');
  const bc = bumpC.getContext('2d');

  cc.fillStyle = '#0d0e12';
  cc.fillRect(0, 0, S, S);
  ac.fillStyle = '#000000';
  ac.fillRect(0, 0, S, S);
  bc.fillStyle = '#0c0c0c';
  bc.fillRect(0, 0, S, S);

  // Fine hexagonal bobbinet tulle with REAL open holes (no opaque gray wash!)
  const drawHexNet = (ctx, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    const step = 14;
    const hStep = step * 0.866;
    ctx.beginPath();
    for (let row = -1; row < S / hStep + 2; row++) {
      const y = row * hStep;
      const offset = (row % 2) * (step * 0.5);
      for (let col = -1; col < S / step + 2; col++) {
        const x = col * step + offset;
        const r = step * 0.54;
        for (let k = 0; k < 6; k++) {
          const a0 = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const a1 = ((k + 1) / 6) * Math.PI * 2 + Math.PI / 6;
          ctx.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
          ctx.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r);
        }
      }
    }
    ctx.stroke();
  };
  drawHexNet(ac, 'rgba(175,175,175,0.62)', 1.25);
  drawHexNet(bc, 'rgba(95,95,95,0.50)', 1.2);
  // Subtle micro point-d'esprit polka knots scattered in tulle
  for (let y = 32; y < S - 64; y += 52) {
    for (let x = ((y / 52) % 2) * 26; x < S; x += 52) {
      ac.fillStyle = 'rgba(205,205,205,0.65)';
      ac.beginPath(); ac.arc(x, y, 2.0, 0, Math.PI * 2); ac.fill();
      bc.fillStyle = 'rgba(155,155,155,0.55)';
      bc.beginPath(); bc.arc(x, y, 2.0, 0, Math.PI * 2); bc.fill();
    }
  }

  // Scrolling botanical vines
  const drawVines = (ctx, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    for (let k = -1; k <= 3; k++) {
      const bx = k * 341;
      ctx.beginPath();
      ctx.moveTo(bx, 68);
      ctx.bezierCurveTo(bx + 130, 230, bx + 15, 420, bx + 185, 550);
      ctx.bezierCurveTo(bx + 320, 650, bx + 215, 815, bx + 341, 905);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx + 165, 195);
      ctx.bezierCurveTo(bx + 55, 315, bx + 295, 405, bx + 230, 625);
      ctx.stroke();
    }
  };
  drawVines(ac, '#efefef', 3.4);
  drawVines(bc, '#d8d8d8', 3.2);
  drawVines(cc, '#12141a', 3.2);

  // Crisp embroidered roses & foliage clusters
  const roses = [
    [168, 255, 96], [516, 215, 114], [858, 265, 96],
    [336, 488, 108], [706, 512, 112], [88, 605, 84], [954, 605, 84],
    [225, 765, 92], [526, 745, 106], [830, 772, 90],
  ];
  for (const [rx, ry, rr] of roses) {
    drawChantillyRose(ac, rx, ry, rr, '#f5f5f5', 'rgba(225,225,225,0.72)', 'rgba(180,180,180,0.42)', true);
    drawChantillyRose(bc, rx, ry, rr, '#f0f0f0', 'rgba(190,190,190,0.65)', 'rgba(130,130,130,0.42)', true);
    drawChantillyRose(cc, rx, ry, rr, '#090a0d', 'rgba(24,26,32,0.75)', 'rgba(18,20,26,0.42)', false);

    drawEmbroideryLeaf(ac, rx - rr * 0.72, ry - rr * 0.14, -0.95, rr * 0.80, rr * 0.22, '#f0f0f0', 'rgba(220,220,220,0.70)', 'rgba(140,140,140,0.28)');
    drawEmbroideryLeaf(ac, rx + rr * 0.72, ry + rr * 0.12, 2.15, rr * 0.78, rr * 0.21, '#f0f0f0', 'rgba(220,220,220,0.70)', 'rgba(140,140,140,0.28)');
    drawEmbroideryLeaf(bc, rx - rr * 0.72, ry - rr * 0.14, -0.95, rr * 0.80, rr * 0.22, '#e2e2e2', 'rgba(175,175,175,0.60)', 'rgba(115,115,115,0.26)');
    drawEmbroideryLeaf(bc, rx + rr * 0.72, ry + rr * 0.12, 2.15, rr * 0.78, rr * 0.21, '#e2e2e2', 'rgba(175,175,175,0.60)', 'rgba(115,115,115,0.26)');
    drawEmbroideryLeaf(cc, rx - rr * 0.72, ry - rr * 0.14, -0.95, rr * 0.80, rr * 0.22, '#0a0b0e', 'rgba(30,33,40,0.68)', 'rgba(18,20,26,0.28)');
    drawEmbroideryLeaf(cc, rx + rr * 0.72, ry + rr * 0.12, 2.15, rr * 0.78, rr * 0.21, '#0a0b0e', 'rgba(30,33,40,0.68)', 'rgba(18,20,26,0.28)');
  }

  // Secondary dainty blossoms filling negative space gracefully
  const buds = [[86, 140, 26], [358, 130, 28], [712, 142, 26], [964, 152, 24], [140, 442, 28], [528, 404, 30], [872, 438, 28], [392, 668, 26], [662, 662, 26], [108, 845, 24], [932, 842, 24]];
  for (const [bx, by, br] of buds) {
    drawTinyBlossom(ac, bx, by, br, '#ececec', 'rgba(170,170,170,0.34)');
    drawTinyBlossom(bc, bx, by, br, '#dcdcdc', 'rgba(120,120,120,0.34)');
    drawTinyBlossom(cc, bx, by, br, '#0a0b0e', 'rgba(18,20,25,0.36)');
  }

  // Slim couture satin corded piping at top waistband / neckline (22px sleek, NOT chunky 46px slab!)
  ac.fillStyle = '#f8f8f8'; ac.fillRect(0, 0, S, 22);
  bc.fillStyle = '#ececec'; bc.fillRect(0, 0, S, 22);
  cc.fillStyle = '#08090c'; cc.fillRect(0, 0, S, 22);
  // Subtle stitched highlight line underneath piping
  ac.fillStyle = 'rgba(235,235,235,0.92)'; ac.fillRect(0, 28, S, 2.5);
  cc.fillStyle = '#20242d'; cc.fillRect(0, 20, S, 2);
  // Faint dashed couture topstitching
  for (let x = 8; x < S; x += 22) {
    cc.fillStyle = '#2c3240'; cc.fillRect(x, 10, 10, 2);
  }

  // Subtle vertical center-line couture seam stitch (tileable at x=0/512)
  for (const sx of [512]) {
    ac.fillStyle = 'rgba(238,238,238,0.88)'; ac.fillRect(sx - 2, 22, 4, S - 92);
    bc.fillStyle = 'rgba(220,220,220,0.88)'; bc.fillRect(sx - 2, 22, 4, S - 92);
    cc.fillStyle = '#0a0b0f'; cc.fillRect(sx - 2, 22, 4, S - 92);
  }

  // Intricate scalloped eyelash-lace hem border
  const scallops = 14;
  const sw = S / scallops;
  const cutBottom = (ctx, fillCol, thinCol) => {
    ctx.save();
    for (let i = 0; i < scallops; i++) {
      const cx = i * sw + sw * 0.5;
      // Inner embroidered cord arch
      ctx.strokeStyle = fillCol;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.arc(cx, S - 64, sw * 0.45, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
      // Fine parallel picot ring
      ctx.strokeStyle = thinCol;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(cx, S - 64, sw * 0.34, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
      // Delicate eyelash fringes radiating past the scallop arch
      ctx.lineWidth = 1.6;
      for (let t = 0; t <= 14; t++) {
        const ang = (0.08 + 0.84 * (t / 14)) * Math.PI;
        const fringeLen = (t % 2 === 0) ? 0.62 : 0.55;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * sw * 0.44, S - 64 + Math.sin(ang) * sw * 0.44);
        ctx.lineTo(cx + Math.cos(ang) * sw * fringeLen, S - 64 + Math.sin(ang) * sw * fringeLen);
        ctx.stroke();
      }
      // Eyelet dot inside each scallop peak
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.arc(cx, S - 64 + sw * 0.24, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  cutBottom(ac, '#f4f4f4', '#dcdcdc');
  cutBottom(bc, '#e8e8e8', '#cfcfcf');
  cutBottom(cc, '#090a0d', '#151820');

  // Trim outside scallop curve cleanly to alpha 0
  const alphaCtxImg = ac.getImageData(0, 0, S, S);
  const d = alphaCtxImg.data;
  for (let y = S - 46; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const scX = ((x % sw) - sw * 0.5) / (sw * 0.5);
      const archY = S - 64 + Math.sqrt(Math.max(0, 1 - scX * scX)) * (sw * 0.62);
      if (y > archY) {
        const p = (y * S + x) * 4;
        d[p] = 0; d[p + 1] = 0; d[p + 2] = 0;
      }
    }
  }
  ac.putImageData(alphaCtxImg, 0, 0);

  const mkTex = (canvas, isColor = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return {
    map: mkTex(colorC, true),
    alphaMap: mkTex(alphaC, false),
    bumpMap: mkTex(bumpC, false),
  };
}

function buildTailoredWeaveCanvas(baseHex, stripeHex, opts = {}) {
  const S = 512;
  const { diag = false, grain = 0.08, topStitch = null, hemShade = null, bump = false } = opts;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bump ? '#808080' : baseHex;
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = bump ? '#a4a4a4' : stripeHex;
  for (let i = 0; i < S; i += 4) {
    ctx.globalAlpha = diag ? 0.16 : 0.09;
    ctx.fillRect(0, i, S, 1);
    ctx.fillRect(i, 0, 1, S);
  }
  if (diag) {
    ctx.strokeStyle = bump ? '#b8b8b8' : stripeHex;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 2;
    for (let i = -S; i < S * 2; i += 7) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + S, S); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1.0;

  if (!bump && hemShade) {
    const topG = ctx.createLinearGradient(0, 0, 0, 26);
    topG.addColorStop(0, hemShade);
    topG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, S, 26);

    const botG = ctx.createLinearGradient(0, S - 30, 0, S);
    botG.addColorStop(0, 'rgba(0,0,0,0)');
    botG.addColorStop(1, hemShade);
    ctx.fillStyle = botG;
    ctx.fillRect(0, S - 30, S, 30);
  }

  if (!bump && topStitch) {
    ctx.fillStyle = topStitch;
    for (let x = 6; x < S; x += 18) {
      ctx.fillRect(x, 12, 9, 2.2);
      ctx.fillRect(x, S - 14, 9, 2.2);
    }
  }

  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let p = 0; p < d.length; p += 4) {
    const n = (Math.sin(p * 0.017) * 43758.5453) % 1;
    const v = (n - 0.5) * 255 * grain;
    d[p] = Math.max(0, Math.min(255, d[p] + v));
    d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + v));
    d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + v));
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (!bump) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

/**
 * Fine obsidian micro-tulle / sheer mesh with delicate diamond weave, sleek corded
 * satin top trim, and dainty picot bottom edging so porcelain curves glow through.
 */
function buildSheerMeshSet() {
  const S = 512;
  const colorC = makeCanvas(S, S);
  const alphaC = makeCanvas(S, S);
  const cc = colorC.getContext('2d');
  const ac = alphaC.getContext('2d');

  cc.fillStyle = '#0c0d11';
  cc.fillRect(0, 0, S, S);
  ac.fillStyle = '#4a4a4a';
  ac.fillRect(0, 0, S, S);

  // Fine diagonal diamond tulle mesh
  ac.strokeStyle = 'rgba(210,210,210,0.88)';
  ac.lineWidth = 1.25;
  const step = 12;
  ac.beginPath();
  for (let i = -S; i <= S * 2; i += step) {
    ac.moveTo(i, 0); ac.lineTo(i + S, S);
    ac.moveTo(i, 0); ac.lineTo(i - S, S);
  }
  ac.stroke();

  // Subtle satin piping band at top & delicate picot border at bottom
  ac.fillStyle = '#f8f8f8';
  ac.fillRect(0, 0, S, 16);
  ac.fillRect(0, S - 10, S, 10);
  cc.fillStyle = '#07080b';
  cc.fillRect(0, 0, S, 16);
  cc.fillRect(0, S - 10, S, 10);
  cc.fillStyle = '#242934';
  cc.fillRect(0, 14, S, 2);

  const mkTex = (canvas, isColor = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: mkTex(colorC, true), alphaMap: mkTex(alphaC, false) };
}

/**
 * Rich ruby-crimson color map matching black Chantilly lace's exact alpha & bump maps.
 */
function buildCrimsonLaceColorTex() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0.0, '#5a0717');
  g.addColorStop(0.18, '#9c1028');
  g.addColorStop(0.82, '#a8132d');
  g.addColorStop(1.0, '#6a081a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // Richer deep ruby satin piping at top edge
  ctx.fillStyle = '#4e0512';
  ctx.fillRect(0, 0, S, 12);
  ctx.fillStyle = '#d13652';
  ctx.fillRect(0, 11, S, 1.5);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

function buildRoseLaceColorTex() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0.0, '#c8607a');
  g.addColorStop(0.22, '#f09bb0');
  g.addColorStop(0.80, '#e6849d');
  g.addColorStop(1.0, '#b9536e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // Delicate dusty-rose satin top piping
  ctx.fillStyle = '#ad4863';
  ctx.fillRect(0, 0, S, 12);
  ctx.fillStyle = '#ffc5d4';
  ctx.fillRect(0, 11, S, 1.5);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

export function createFabricLibrary() {
  const lace = buildBlackLaceSet();
  const crimsonLaceMap = buildCrimsonLaceColorTex();
  const roseLaceMap = buildRoseLaceColorTex();
  const sheerMesh = buildSheerMeshSet();
  const satinTex = buildTailoredWeaveCanvas('#f0ebe2', '#ffffff', { grain: 0.035, topStitch: 'rgba(210,198,178,0.65)', hemShade: 'rgba(182,170,152,0.28)' });
  const satinBump = buildTailoredWeaveCanvas('#808080', '#a8a8a8', { grain: 0.04, bump: true });
  const obsidianTex = buildTailoredWeaveCanvas('#101319', '#2b3240', { grain: 0.03, topStitch: 'rgba(165,180,205,0.42)', hemShade: 'rgba(6,8,12,0.48)' });
  const champagneTex = buildTailoredWeaveCanvas('#dfd0b6', '#fff5e4', { grain: 0.04, topStitch: 'rgba(170,145,105,0.6)', hemShade: 'rgba(135,112,78,0.28)' });
  const velvetTex = buildTailoredWeaveCanvas('#6a1a29', '#a62f46', { grain: 0.14, topStitch: 'rgba(42,8,15,0.55)', hemShade: 'rgba(28,4,10,0.42)' });
  const organzaTex = buildTailoredWeaveCanvas('#2b3644', '#6d829c', { grain: 0.05, topStitch: 'rgba(185,205,228,0.55)', hemShade: 'rgba(18,24,32,0.35)' });
  const denimTex = buildTailoredWeaveCanvas('#334e70', '#7393ba', { diag: true, grain: 0.12, topStitch: 'rgba(222,168,86,0.92)', hemShade: 'rgba(18,28,44,0.40)' });
  const denimBump = buildTailoredWeaveCanvas('#808080', '#b8b8b8', { diag: true, grain: 0.10, bump: true });

  return {
    black_lace: {
      label: '黑色蕾丝',
      bendFactor: 0.68,
      density: 0.86,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        color: 0xffffff, map: lace.map, alphaMap: lace.alphaMap, bumpMap: lace.bumpMap, bumpScale: 0.0045,
        transparent: true, alphaTest: 0.10, opacity: 0.98, roughness: 0.56, metalness: 0.04,
        sheen: 0.32, sheenColor: new THREE.Color(0x525b68), side: THREE.DoubleSide, depthWrite: true,
      }),
    },
    crimson_lace: {
      label: '绯红蕾丝',
      bendFactor: 0.66,
      density: 0.84,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        color: 0xffffff, map: crimsonLaceMap, alphaMap: lace.alphaMap, bumpMap: lace.bumpMap, bumpScale: 0.0048,
        transparent: true, alphaTest: 0.10, opacity: 0.98, roughness: 0.50, metalness: 0.04,
        sheen: 0.48, sheenColor: new THREE.Color(0xf05c76), side: THREE.DoubleSide, depthWrite: true,
      }),
    },
    rose_lace: {
      label: '樱粉蕾丝',
      bendFactor: 0.62,
      density: 0.80,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        color: 0xffffff, map: roseLaceMap, alphaMap: lace.alphaMap, bumpMap: lace.bumpMap, bumpScale: 0.0044,
        transparent: true, alphaTest: 0.10, opacity: 0.96, roughness: 0.48, metalness: 0.02,
        sheen: 0.62, sheenColor: new THREE.Color(0xffd2df), side: THREE.DoubleSide, depthWrite: true,
      }),
    },
    sheer_mesh: {
      label: '透肤黑纱',
      bendFactor: 0.52,
      density: 0.62,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        color: 0xffffff, map: sheerMesh.map, alphaMap: sheerMesh.alphaMap,
        transparent: true, alphaTest: 0.04, opacity: 0.62, roughness: 0.34, metalness: 0.04,
        sheen: 0.50, sheenColor: new THREE.Color(0x8894a8), side: THREE.DoubleSide, depthWrite: false,
      }),
    },
    obsidian_satin: {
      label: '黑曜漆光缎',
      bendFactor: 0.50,
      density: 0.92,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: obsidianTex, bumpMap: satinBump, bumpScale: 0.0014, color: 0x1a1e28,
        roughness: 0.16, metalness: 0.18, clearcoat: 0.78, clearcoatRoughness: 0.14,
        sheen: 0.55, sheenColor: new THREE.Color(0x8fa4c4), side: THREE.DoubleSide,
      }),
    },
    ivory_satin: {
      label: '象牙丝绸',
      bendFactor: 0.44,
      density: 0.78,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: satinTex, bumpMap: satinBump, bumpScale: 0.0012, color: 0xf6f1e9, roughness: 0.22, metalness: 0.08,
        clearcoat: 0.28, clearcoatRoughness: 0.30, sheen: 0.80, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide,
      }),
    },
    champagne_silk: {
      label: '香槟薄纱',
      bendFactor: 0.55,
      density: 0.64,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: champagneTex, color: 0xe8d9be, transparent: true, opacity: 0.82,
        roughness: 0.24, metalness: 0.10, iridescence: 0.45, iridescenceIOR: 1.30,
        sheen: 0.75, sheenColor: new THREE.Color(0xfff4df), side: THREE.DoubleSide, depthWrite: true,
      }),
    },
    burgundy_velvet: {
      label: '酒红丝绒',
      bendFactor: 1.30,
      density: 1.18,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: velvetTex, color: 0x8d2035, roughness: 0.82, metalness: 0.02,
        sheen: 1.0, sheenRoughness: 0.52, sheenColor: new THREE.Color(0xe67086), side: THREE.DoubleSide,
      }),
    },
    mist_organza: {
      label: '烟灰欧根纱',
      bendFactor: 1.85,
      density: 0.60,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: organzaTex, color: 0x5c7084, transparent: true, opacity: 0.56,
        roughness: 0.26, metalness: 0.06, iridescence: 0.68, iridescenceIOR: 1.32, side: THREE.DoubleSide, depthWrite: false,
      }),
    },
    indigo_denim: {
      label: '丹宁牛仔',
      bendFactor: 3.2,
      density: 1.52,
      makeMaterial: () => new THREE.MeshPhysicalMaterial({
        map: denimTex, bumpMap: denimBump, bumpScale: 0.0032, color: 0x4b6c94, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide,
      }),
    },
  };
}
