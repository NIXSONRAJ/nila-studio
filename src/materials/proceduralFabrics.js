import * as THREE from 'three/webgpu';

const textureCache = new Map();

function makeCanvas(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function buildWeaveMaps(type) {
  if (textureCache.has(type)) return textureCache.get(type);

  const size = 256;
  const normCanvas = makeCanvas(size);
  const nCtx = normCanvas.getContext('2d');
  const roughCanvas = makeCanvas(size);
  const rCtx = roughCanvas.getContext('2d');
  const colCanvas = makeCanvas(size);
  const cCtx = colCanvas.getContext('2d');
  const alphaCanvas = makeCanvas(size);
  const aCtx = alphaCanvas.getContext('2d');

  const nData = nCtx.createImageData(size, size);
  const rData = rCtx.createImageData(size, size);
  const cData = cCtx.createImageData(size, size);
  const aData = aCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let h = 0.5;
      let rough = 0.72;
      let shade = 1.0;
      let alpha = 255;

      // Deterministic pseudo-random yarn fuzz
      const fuzz = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = fuzz - Math.floor(fuzz);

      if (type === 'ribKnit') {
        const rib = Math.sin((x / size) * Math.PI * 36);
        const course = Math.sin((y / size) * Math.PI * 64 + Math.abs(rib) * 0.8);
        h = 0.5 + 0.34 * rib + 0.14 * course + 0.04 * (noise - 0.5);
        rough = 0.78 - 0.14 * rib;
        shade = 0.94 + 0.08 * rib + 0.03 * (noise - 0.5);
      } else if (type === 'silkSatin') {
        const warp = Math.sin((x / size) * Math.PI * 96);
        const weft = Math.sin((y / size) * Math.PI * 48 + (x % 8) * 0.4);
        h = 0.5 + 0.14 * warp + 0.06 * weft;
        rough = 0.24 + 0.08 * (1 - Math.abs(warp));
        shade = 0.97 + 0.04 * warp;
      } else if (type === 'linen') {
        const slubX = 0.85 + 0.25 * Math.sin(x * 0.17);
        const slubY = 0.85 + 0.25 * Math.sin(y * 0.13);
        const wx = Math.sin((x / size) * Math.PI * 38) * slubX;
        const wy = Math.sin((y / size) * Math.PI * 38) * slubY;
        const cell = (((x >> 2) + (y >> 2)) & 1) ? wx : wy;
        h = 0.5 + 0.30 * cell + 0.08 * (noise - 0.5);
        rough = 0.84 + 0.08 * (noise - 0.5);
        shade = 0.92 + 0.11 * cell + 0.05 * (noise - 0.5);
      } else if (type === 'elastane') {
        const wx = Math.sin((x / size) * Math.PI * 72);
        const wy = Math.sin((y / size) * Math.PI * 72);
        h = 0.5 + 0.14 * (wx + wy) + 0.03 * (noise - 0.5);
        rough = 0.56 + 0.08 * Math.abs(wx * wy);
        shade = 0.94 + 0.05 * wx * wy;
      } else if (type === 'twillDenim') {
        const diag = Math.sin(((x + y) / size) * Math.PI * 44);
        const weft = Math.sin(((x - y) / size) * Math.PI * 44);
        h = 0.5 + 0.28 * diag + 0.10 * weft + 0.05 * (noise - 0.5);
        rough = 0.80 - 0.10 * diag;
        shade = 0.90 + 0.12 * diag + 0.05 * (noise - 0.5);
      } else if (type === 'laceMesh') {
        const gx = (x % 32) / 32 - 0.5;
        const gy = (y % 32) / 32 - 0.5;
        const r = Math.hypot(gx, gy);
        const ring = Math.exp(-Math.pow((r - 0.34) / 0.10, 2));
        const cross = Math.exp(-Math.pow(Math.min(Math.abs(gx), Math.abs(gy)) / 0.08, 2));
        const fiber = Math.max(ring, cross * 0.78);
        h = 0.35 + 0.50 * fiber + 0.04 * (noise - 0.5);
        rough = 0.68 - 0.10 * fiber;
        shade = 0.86 + 0.16 * fiber;
        alpha = Math.max(96, Math.min(255, Math.round(Math.pow(fiber, 0.62) * 255)));
      } else {
        // poplin / crisp woven cotton
        const tx = Math.floor(x / 4);
        const ty = Math.floor(y / 4);
        const over = (tx + ty) % 2 === 0;
        const wx = Math.sin((x / size) * Math.PI * 64);
        const wy = Math.sin((y / size) * Math.PI * 64);
        h = 0.5 + 0.24 * (over ? wx : wy) + 0.04 * (noise - 0.5);
        rough = 0.74 + 0.06 * (noise - 0.5);
        shade = 0.94 + 0.07 * (over ? wx : wy);
      }

      height[i] = h;
      const rByte = Math.max(20, Math.min(250, Math.round(rough * 255)));
      const cByte = Math.max(150, Math.min(255, Math.round(shade * 242)));

      const p = i * 4;
      rData.data[p] = rByte;
      rData.data[p + 1] = rByte;
      rData.data[p + 2] = rByte;
      rData.data[p + 3] = 255;

      cData.data[p] = cByte;
      cData.data[p + 1] = cByte;
      cData.data[p + 2] = cByte;
      cData.data[p + 3] = alpha;

      aData.data[p] = alpha;
      aData.data[p + 1] = alpha;
      aData.data[p + 2] = alpha;
      aData.data[p + 3] = 255;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * 3.2;
      const dy = (height[yp * size + x] - height[ym * size + x]) * 3.2;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const p = (y * size + x) * 4;
      nData.data[p] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nData.data[p + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nData.data[p + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nData.data[p + 3] = 255;
    }
  }

  nCtx.putImageData(nData, 0, 0);
  rCtx.putImageData(rData, 0, 0);
  cCtx.putImageData(cData, 0, 0);
  aCtx.putImageData(aData, 0, 0);

  const setupTex = (canvas, isColor = false, repeat = 10) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const repeat = type === 'laceMesh' ? 7 : type === 'ribKnit' ? 12 : 14;
  const maps = {
    map: setupTex(colCanvas, true, repeat),
    normalMap: setupTex(normCanvas, false, repeat),
    roughnessMap: setupTex(roughCanvas, false, repeat),
    alphaMap: type === 'laceMesh' ? setupTex(alphaCanvas, false, repeat) : null,
  };
  textureCache.set(type, maps);
  return maps;
}

export function createFabricMaterial({
  weave = 'poplin',
  color = '#2b2826',
  sheen = 0.55,
  sheenColor = '#ffffff',
  roughness = 0.78,
  anisotropy = 0,
  transparent = false,
  opacity = 1.0,
}) {
  const maps = buildWeaveMaps(weave);
  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color(color),
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(weave === 'silkSatin' ? 0.35 : 0.85, weave === 'silkSatin' ? 0.35 : 0.85),
    roughnessMap: maps.roughnessMap,
    roughness,
    metalness: 0.0,
    sheen,
    sheenRoughness: weave === 'silkSatin' ? 0.32 : 0.75,
    sheenColor: new THREE.Color(sheenColor),
    anisotropy,
    side: THREE.DoubleSide,
    transparent: transparent || Boolean(maps.alphaMap),
    opacity,
    alphaTest: maps.alphaMap ? 0.12 : 0,
  });

  if (maps.alphaMap) {
    mat.alphaMap = maps.alphaMap;
  }

  return mat;
}
