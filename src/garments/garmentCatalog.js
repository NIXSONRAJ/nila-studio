import * as THREE from 'three/webgpu';
import { createFabricMaterial } from '../materials/proceduralFabrics.js';
import { ClothSimulationMesh } from '../physics/clothSolver.js';
import { attachSoftBodyPositionNode } from '../physics/softBodyField.js';

export const GARMENT_ITEMS = [
  // 1. Foundation & Undergarments
  {
    id: 'sports_bra',
    category: 'undergarments',
    slot: 'bra',
    name: 'Aero Compression Sports Bra',
    subtitle: 'High-support lift · Ribbed underband',
    weave: 'elastane',
    defaultColor: '#232225',
    defaultStretch: 28,
    defaultWeight: 62,
    type: 'skinned',
    physics: { sportsBraLift: 0.92, normalBraDrop: 0.0, chestSupport: 0.86 },
  },
  {
    id: 'lace_bralette',
    category: 'undergarments',
    slot: 'bra',
    name: 'Atelier Unpadded Lace Bralette',
    subtitle: 'Natural teardrop drape · Soft bounce',
    weave: 'laceMesh',
    defaultColor: '#4c1821',
    defaultStretch: 62,
    defaultWeight: 26,
    type: 'skinned',
    physics: { sportsBraLift: 0.0, normalBraDrop: 0.72, chestSupport: 0.14 },
  },
  {
    id: 'boyshort',
    category: 'undergarments',
    slot: 'brief',
    name: 'Seamless Contour Brief',
    subtitle: 'Foundation layer · Soft waist elastic',
    weave: 'elastane',
    defaultColor: '#2b292c',
    defaultStretch: 52,
    defaultWeight: 32,
    type: 'skinned',
    physics: { waistbandIndent: 0.35 },
  },

  // 2. Bottoms & Activewear
  {
    id: 'leggings',
    category: 'bottoms',
    slot: 'bottom',
    name: 'Sculpt High-Waist Leggings',
    subtitle: 'Glute lift · 4-way elastane compression',
    weave: 'elastane',
    defaultColor: '#1f232b',
    defaultStretch: 68,
    defaultWeight: 54,
    type: 'skinned',
    physics: { leggingsLift: 0.88, shortsFold: 0.0, waistbandIndent: 0.72, gluteSupport: 0.84 },
  },
  {
    id: 'shorts',
    category: 'bottoms',
    slot: 'bottom',
    name: 'Studio Micro Lounge Shorts',
    subtitle: 'Under-glute fold · Natural motion jiggle',
    weave: 'ribKnit',
    defaultColor: '#3b424c',
    defaultStretch: 56,
    defaultWeight: 42,
    type: 'skinned',
    physics: { leggingsLift: 0.0, shortsFold: 0.85, waistbandIndent: 0.65, gluteSupport: 0.18 },
  },
  {
    id: 'pleated_skirt',
    category: 'bottoms',
    slot: 'bottom',
    name: 'Knife-Pleated Editorial Skirt',
    subtitle: 'Live XPBD cloth · Touch & wind pleats',
    weave: 'twillDenim',
    defaultColor: '#2e2b29',
    defaultStretch: 22,
    defaultWeight: 66,
    type: 'cloth',
    physics: { waistbandIndent: 0.55, gluteSupport: 0.12 },
  },
  {
    id: 'linen_trousers',
    category: 'bottoms',
    slot: 'bottom',
    name: 'Wide-Leg Tailored Linen Trousers',
    subtitle: 'Live XPBD cloth · Fluid drape & knee folds',
    weave: 'linen',
    defaultColor: '#c7baa8',
    defaultStretch: 16,
    defaultWeight: 58,
    type: 'cloth',
    physics: { waistbandIndent: 0.48, gluteSupport: 0.10 },
  },

  // 3. Tops & Knitwear
  {
    id: 'crop_tee',
    category: 'tops',
    slot: 'top',
    name: 'Ribbed Sculpt Cropped Tee',
    subtitle: 'Waist-pinch contour · Short sleeve knit',
    weave: 'ribKnit',
    defaultColor: '#efe9df',
    defaultStretch: 58,
    defaultWeight: 46,
    type: 'skinned',
    physics: {},
  },
  {
    id: 'silk_halter',
    category: 'tops',
    slot: 'top',
    name: 'Bias-Cut Silk Halter Tank',
    subtitle: 'Live XPBD cloth · Anisotropic satin drape',
    weave: 'silkSatin',
    defaultColor: '#8d3e2f',
    defaultStretch: 25,
    defaultWeight: 32,
    type: 'cloth',
    physics: {},
  },

  // 4. Tailored Outerwear
  {
    id: 'overshirt',
    category: 'outerwear',
    slot: 'outer',
    name: 'Editorial Poplin Overshirt',
    subtitle: 'Live XPBD cloth · Open-front layered drape',
    weave: 'poplin',
    defaultColor: '#6d6558',
    defaultStretch: 14,
    defaultWeight: 62,
    type: 'cloth',
    physics: {},
  },
];

export const EDITORIAL_LOOKS = {
  foundation: ['sports_bra', 'shorts'],
  relaxed: ['lace_bralette', 'shorts'],
  athleisure: ['sports_bra', 'leggings'],
  editorial: ['sports_bra', 'boyshort', 'crop_tee', 'pleated_skirt', 'overshirt'],
  evening: ['lace_bralette', 'boyshort', 'silk_halter', 'linen_trousers'],
};

export const SWATCH_PALETTE = [
  { name: 'Espresso Noir', hex: '#232225' },
  { name: 'Alabaster Chalk', hex: '#efe9df' },
  { name: 'Terracotta Silk', hex: '#9b4837' },
  { name: 'Garnet Lace', hex: '#6d3036' },
  { name: 'Sandstone Linen', hex: '#c7baa8' },
  { name: 'Slate Indigo', hex: '#2b394a' },
  { name: 'Olive Sage', hex: '#4f5848' },
  { name: 'Champagne Gold', hex: '#c8b28e' },
];

/**
 * Sample Nila's actual rest-pose body contour radius around height Y across N angular bins.
 */
function sampleBodyContour(posArr, yTarget, nTheta, expand = 0.01, maxX = 0.21) {
  const radii = new Float32Array(nTheta);
  const counts = new Uint16Array(nTheta);
  const band = 0.028;

  for (let i = 0; i < posArr.length; i += 3) {
    const x = posArr[i];
    const y = posArr[i + 1];
    const z = posArr[i + 2];
    if (Math.abs(y - yTarget) > band || Math.abs(x) > maxX) continue;
    let ang = Math.atan2(x, z);
    if (ang < 0) ang += Math.PI * 2;
    const bin = Math.min(nTheta - 1, Math.floor((ang / (Math.PI * 2)) * nTheta));
    const r = Math.hypot(x, z);
    if (r > radii[bin]) radii[bin] = r;
    counts[bin]++;
  }

  // Fill any empty bins via neighbor interpolation
  for (let b = 0; b < nTheta; b++) {
    if (radii[b] < 0.03) {
      const prev = radii[(b - 1 + nTheta) % nTheta];
      const next = radii[(b + 1) % nTheta];
      radii[b] = Math.max(0.08, (prev + next) * 0.5 || 0.14);
    }
    radii[b] += expand;
  }

  // Smooth contour radially so fabric rings are clean & organic
  const smoothed = new Float32Array(nTheta);
  for (let b = 0; b < nTheta; b++) {
    const r0 = radii[(b - 1 + nTheta) % nTheta];
    const r1 = radii[b];
    const r2 = radii[(b + 1) % nTheta];
    smoothed[b] = 0.25 * r0 + 0.5 * r1 + 0.25 * r2;
  }
  return smoothed;
}

/**
 * Extract body-conforming SkinnedMesh garment directly from Fitted body's geometry,
 * preserving exact 52-bone weights and 14 body/soft-tissue morph targets!
 */
function buildSkinnedGarment(item, bodyMesh, regionFn, offsetMeters, boneExcludeSet = new Set(), softBodyUniforms = null) {
  const srcGeo = bodyMesh.geometry;
  const srcPos = srcGeo.getAttribute('position').array;
  const srcNorm = srcGeo.getAttribute('normal').array;
  const srcSkinIdx = srcGeo.getAttribute('skinIndex').array;
  const srcSkinWt = srcGeo.getAttribute('skinWeight').array;
  const srcIdx = srcGeo.getIndex().array;
  const srcMorphs = srcGeo.morphAttributes.position || [];
  const dict = bodyMesh.morphTargetDictionary || {};

  // Build map of bone names -> skeleton index
  const skel = bodyMesh.skeleton;
  const excludedBoneIndices = new Set();
  skel.bones.forEach((b, idx) => {
    if (boneExcludeSet.has(b.name)) excludedBoneIndices.add(idx);
  });

  const vCount = srcPos.length / 3;
  const vertIncluded = new Uint8Array(vCount);
  for (let i = 0; i < vCount; i++) {
    const x = srcPos[i * 3];
    const y = srcPos[i * 3 + 1];
    const z = srcPos[i * 3 + 2];
    if (!regionFn(x, y, z)) continue;

    // Exclude vertices heavily weighted to excluded bones (e.g. arms on sleeveless bra)
    if (excludedBoneIndices.size > 0) {
      let exclW = 0;
      for (let k = 0; k < 4; k++) {
        if (excludedBoneIndices.has(srcSkinIdx[i * 4 + k])) {
          exclW += srcSkinWt[i * 4 + k];
        }
      }
      if (exclW > 0.35) continue;
    }
    vertIncluded[i] = 1;
  }

  const oldToNew = new Int32Array(vCount).fill(-1);
  const newIndices = [];
  let nextIdx = 0;

  for (let t = 0; t < srcIdx.length; t += 3) {
    const a = srcIdx[t], b = srcIdx[t + 1], c = srcIdx[t + 2];
    if (vertIncluded[a] && vertIncluded[b] && vertIncluded[c]) {
      for (const v of [a, b, c]) {
        if (oldToNew[v] === -1) oldToNew[v] = nextIdx++;
        newIndices.push(oldToNew[v]);
      }
    }
  }

  const outCount = nextIdx;
  const outPos = new Float32Array(outCount * 3);
  const outNorm = new Float32Array(outCount * 3);
  const outUv = new Float32Array(outCount * 2);
  const outSkinIdx = new Uint16Array(outCount * 4);
  const outSkinWt = new Float32Array(outCount * 4);

  // Track which morphs we keep (all body_* and phys_* morphs!)
  const keptMorphKeys = Object.keys(dict).filter((k) => k.startsWith('body_') || k.startsWith('phys_'));
  const outMorphs = keptMorphKeys.map(() => new Float32Array(outCount * 3));

  for (let i = 0; i < vCount; i++) {
    const ni = oldToNew[i];
    if (ni === -1) continue;
    const i3 = i * 3;
    const n3 = ni * 3;
    const nx = srcNorm[i3], ny = srcNorm[i3 + 1], nz = srcNorm[i3 + 2];

    const px = srcPos[i3] + nx * offsetMeters;
    const py = srcPos[i3 + 1] + ny * offsetMeters;
    const pz = srcPos[i3 + 2] + nz * offsetMeters;

    outPos[n3] = px;
    outPos[n3 + 1] = py;
    outPos[n3 + 2] = pz;
    outNorm[n3] = nx;
    outNorm[n3 + 1] = ny;
    outNorm[n3 + 2] = nz;

    // Straight garment-grain cylindrical UV projection!
    const angle = Math.atan2(px, pz);
    outUv[ni * 2] = (angle / (Math.PI * 2) + 0.5) * 2.0;
    outUv[ni * 2 + 1] = py * 2.4;

    const i4 = i * 4, n4 = ni * 4;
    for (let k = 0; k < 4; k++) {
      outSkinIdx[n4 + k] = srcSkinIdx[i4 + k];
      outSkinWt[n4 + k] = srcSkinWt[i4 + k];
    }

    for (let m = 0; m < keptMorphKeys.length; m++) {
      const srcM = srcMorphs[dict[keptMorphKeys[m]]];
      if (!srcM) continue;
      outMorphs[m][n3] = srcM.array[i3];
      outMorphs[m][n3 + 1] = srcM.array[i3 + 1];
      outMorphs[m][n3 + 2] = srcM.array[i3 + 2];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(outSkinWt, 4));
  geo.setIndex(newIndices);

  geo.morphAttributes.position = outMorphs.map((arr, m) => {
    const attr = new THREE.BufferAttribute(arr, 3);
    attr.name = keptMorphKeys[m];
    return attr;
  });
  geo.morphTargetsRelative = Boolean(srcGeo.morphTargetsRelative);

  const material = createFabricMaterial({
    weave: item.weave,
    color: item.defaultColor,
    sheen: item.weave === 'silkSatin' ? 0.85 : 0.42,
    roughness: item.weave === 'elastane' ? 0.66 : 0.78,
  });
  if (softBodyUniforms) {
    attachSoftBodyPositionNode(material, softBodyUniforms);
  }

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = `garment_${item.id}`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);
  mesh.morphTargetDictionary = {};
  keptMorphKeys.forEach((k, idx) => {
    mesh.morphTargetDictionary[k] = idx;
  });
  mesh.morphTargetInfluences = new Array(keptMorphKeys.length).fill(0);

  return { mesh, material, keptMorphKeys };
}

function buildPleatedSkirtCloth(item, bodyPos) {
  const nTheta = 64;
  const nRows = 15;
  const yTop = 0.995;
  const yBot = 0.685;
  const waistContour = sampleBodyContour(bodyPos, yTop, nTheta, 0.015, 0.165);
  const hipContour = sampleBodyContour(bodyPos, 0.84, nTheta, 0.015, 0.21);

  const positions = [];
  const uvs = [];
  const indices = [];
  const anchors = [];
  const animTargets = [];
  const seamPairs = [];

  for (let r = 0; r < nRows; r++) {
    const v = r / (nRows - 1);
    const y = yTop + (yBot - yTop) * v;
    const rowStart = r * (nTheta + 1);
    seamPairs.push([rowStart, rowStart + nTheta]);
    for (let t = 0; t <= nTheta; t++) {
      // Shift cylindrical UV seam to back (theta = Math.PI)
      const theta = ((t / nTheta) * Math.PI * 2 + Math.PI) % (Math.PI * 2);
      const idxT = Math.min(nTheta - 1, Math.floor((theta / (Math.PI * 2)) * nTheta));
      const baseR = waistContour[idxT] * (1 - v) + hipContour[idxT] * v;
      const flare = Math.pow(v, 1.35) * 0.046;
      const pleat = Math.sin(theta * 20) * 0.011 * Math.pow(v, 0.75);
      const rad = baseR + flare + pleat;
      const x = Math.sin(theta) * rad;
      const z = Math.cos(theta) * rad;
      const vi = rowStart + t;
      positions.push(x, y, z);
      uvs.push(t / nTheta, v);

      if (r === 0) {
        anchors.push({
          vertexIndex: vi,
          boneName: 'mixamorigHips',
          localOffset: new THREE.Vector3(x, y, z),
          pinned: true,
        });
      } else {
        animTargets.push({
          vertexIndex: vi,
          boneName: 'mixamorigHips',
          weight: 0.16 * Math.pow(1 - v, 1.35) + 0.018,
        });
      }
    }
  }

  for (let r = 0; r < nRows - 1; r++) {
    for (let t = 0; t < nTheta; t++) {
      const a = r * (nTheta + 1) + t;
      const b = a + 1;
      const c = a + nTheta + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = createFabricMaterial({
    weave: item.weave,
    color: item.defaultColor,
    sheen: 0.42,
    roughness: 0.78,
  });

  return new ClothSimulationMesh({
    id: item.id,
    name: item.name,
    geometry: geo,
    material,
    anchorInfos: anchors,
    animTargets,
    seamPairs,
    stretchCompliance: 0.0000018,
    bendCompliance: 0.0025,
    damping: 0.945,
    collisionMargin: 0.014,
  });
}

function buildWideTrousersCloth(item, bodyPos) {
  const nTheta = 44;
  const nWaistRows = 7;
  const nLegRows = 20;
  const yTop = 1.005;
  const yCrotch = 0.790;
  const yLegStart = 0.835;
  const yHem = 0.09;

  const positions = [];
  const uvs = [];
  const indices = [];
  const anchors = [];
  const animTargets = [];
  const seamPairs = [];
  const extraConstraints = [];

  for (let r = 0; r < nWaistRows; r++) {
    const v = r / (nWaistRows - 1);
    const y = yTop + (yCrotch - yTop) * v;
    const contour = sampleBodyContour(bodyPos, y, nTheta, 0.013 + v * 0.018, 0.220);
    const rowStart = positions.length / 3;
    seamPairs.push([rowStart, rowStart + nTheta]);
    for (let t = 0; t <= nTheta; t++) {
      const theta = ((t / nTheta) * Math.PI * 2 + Math.PI) % (Math.PI * 2);
      const idxT = Math.min(nTheta - 1, Math.floor((theta / (Math.PI * 2)) * nTheta));
      const x = Math.sin(theta) * contour[idxT];
      const z = Math.cos(theta) * contour[idxT];
      const vi = rowStart + t;
      positions.push(x, y, z);
      uvs.push(t / nTheta, v * 0.35);
      if (r === 0) {
        anchors.push({ vertexIndex: vi, boneName: 'mixamorigHips', localOffset: new THREE.Vector3(x, y, z), pinned: true });
      } else {
        animTargets.push({ vertexIndex: vi, boneName: 'mixamorigHips', weight: 0.26 - v * 0.06 });
      }
    }
  }
  for (let r = 0; r < nWaistRows - 1; r++) {
    for (let t = 0; t < nTheta; t++) {
      const a = r * (nTheta + 1) + t;
      const b = a + 1;
      const c = a + nTheta + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const waistAnchorRow = (nWaistRows - 2) * (nTheta + 1);
  const legSeg = 28;
  for (const side of [1, -1]) {
    const upLegBone = side > 0 ? 'mixamorigLeftUpLeg' : 'mixamorigRightUpLeg';
    const lowLegBone = side > 0 ? 'mixamorigLeftLeg' : 'mixamorigRightLeg';
    const baseV = positions.length / 3;
    const cx = side * 0.106;
    for (let r = 0; r < nLegRows; r++) {
      const v = r / (nLegRows - 1);
      const y = yLegStart + (yHem - yLegStart) * v;
      const cz = 0.016 - 0.022 * v;
      const rx = 0.138 + 0.024 * v;
      const rz = 0.154 + 0.024 * v;
      const rowStart = positions.length / 3;
      seamPairs.push([rowStart, rowStart + legSeg]);
      for (let t = 0; t <= legSeg; t++) {
        const theta = ((t / legSeg) * Math.PI * 2 + Math.PI) % (Math.PI * 2);
        const x = cx + Math.sin(theta) * rx;
        const z = cz + Math.cos(theta) * rz;
        const vi = rowStart + t;
        positions.push(x, y, z);
        uvs.push(t / legSeg, 0.35 + v * 0.65);

        // Stitch top ring of each trouser leg seamlessly inside waist-hip yoke
        if (r === 0 && t < legSeg) {
          let bestIdx = waistAnchorRow;
          let bestD2 = Infinity;
          for (let wt = 0; wt < nTheta; wt++) {
            const wi = waistAnchorRow + wt;
            const dx = positions[wi * 3] - x;
            const dz = positions[wi * 3 + 2] - z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = wi;
            }
          }
          extraConstraints.push([vi, bestIdx, Math.max(0.008, Math.sqrt(bestD2))]);
        }

        // Articulated leg-bone AnimDrive so knee/thigh flexes naturally without skin punch-through
        if (y > 0.72) {
          const blend = Math.min(1, Math.max(0.25, (0.89 - y) / 0.17));
          animTargets.push({ vertexIndex: vi, boneName: 'mixamorigHips', boneName2: upLegBone, blend, weight: 0.30 });
        } else if (y >= 0.54) {
          animTargets.push({ vertexIndex: vi, boneName: upLegBone, weight: 0.32 });
        } else if (y >= 0.38) {
          animTargets.push({ vertexIndex: vi, boneName: upLegBone, boneName2: lowLegBone, blend: (0.54 - y) / 0.16, weight: 0.30 });
        } else {
          const hemT = Math.max(0, (y - yHem) / (0.38 - yHem));
          animTargets.push({ vertexIndex: vi, boneName: lowLegBone, weight: 0.11 + 0.16 * hemT });
        }
      }
    }
    for (let r = 0; r < nLegRows - 1; r++) {
      for (let t = 0; t < legSeg; t++) {
        const a = baseV + r * (legSeg + 1) + t;
        const b = a + 1;
        const c = a + legSeg + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = createFabricMaterial({
    weave: item.weave,
    color: item.defaultColor,
    sheen: 0.35,
    roughness: 0.86,
  });

  return new ClothSimulationMesh({
    id: item.id,
    name: item.name,
    geometry: geo,
    material,
    anchorInfos: anchors,
    animTargets,
    seamPairs,
    extraConstraints,
    stretchCompliance: 0.0000018,
    bendCompliance: 0.0032,
    damping: 0.945,
    collisionMargin: 0.014,
  });
}

function buildSilkHalterCloth(item, bodyPos) {
  const nTheta = 44;
  const nRows = 16;
  const yTop = 1.332;
  const yBot = 1.020;
  const positions = [];
  const uvs = [];
  const indices = [];
  const anchors = [];
  const animTargets = [];
  const seamPairs = [];

  for (let r = 0; r < nRows; r++) {
    const v = r / (nRows - 1);
    const y = yTop + (yBot - yTop) * v;
    const contour = sampleBodyContour(bodyPos, y, nTheta, 0.017 + Math.sin(v * Math.PI) * 0.010, 0.165);
    const rowStart = positions.length / 3;
    seamPairs.push([rowStart, rowStart + nTheta]);
    const bustBell = y > 1.10 && y < 1.32 ? Math.sin(((y - 1.10) / 0.22) * Math.PI) : 0;
    for (let t = 0; t <= nTheta; t++) {
      const theta = ((t / nTheta) * Math.PI * 2 + Math.PI) % (Math.PI * 2);
      const idxT = Math.min(nTheta - 1, Math.floor((theta / (Math.PI * 2)) * nTheta));
      let rad = contour[idxT];
      const frontCos = Math.cos(theta);
      if (frontCos > 0.08 && bustBell > 0) {
        rad += 0.028 * bustBell * Math.pow(frontCos, 0.65);
      }
      const neckTaper = 1.0 - 0.16 * Math.pow(1.0 - v, 2.2) * (0.55 + 0.45 * Math.abs(Math.sin(theta)));
      rad *= neckTaper;
      const armScoop = 0.056 * Math.pow(Math.abs(Math.sin(theta)), 1.35) * (1.0 - v * 0.85);
      const x = Math.sin(theta) * rad;
      const z = frontCos * rad;
      const vi = rowStart + t;
      positions.push(x, y - armScoop, z);
      uvs.push(t / nTheta, v);
      if (r === 0) {
        anchors.push({ vertexIndex: vi, boneName: 'mixamorigSpine2', localOffset: new THREE.Vector3(x, y - armScoop, z), pinned: true });
      } else {
        const frontBias = frontCos > 0.10 ? 0.18 : 0.25;
        if (y >= 1.18) {
          animTargets.push({ vertexIndex: vi, boneName: 'mixamorigSpine2', weight: frontBias });
        } else if (y >= 1.09) {
          animTargets.push({ vertexIndex: vi, boneName: 'mixamorigSpine2', boneName2: 'mixamorigSpine1', blend: (1.18 - y) / 0.09, weight: frontBias * 0.90 });
        } else {
          animTargets.push({ vertexIndex: vi, boneName: 'mixamorigSpine1', boneName2: 'mixamorigHips', blend: Math.min(1, (1.09 - y) / 0.10), weight: 0.15 });
        }
      }
    }
  }
  for (let r = 0; r < nRows - 1; r++) {
    for (let t = 0; t < nTheta; t++) {
      const a = r * (nTheta + 1) + t;
      const b = a + 1;
      const c = a + nTheta + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = createFabricMaterial({
    weave: item.weave,
    color: item.defaultColor,
    sheen: 0.48,
    roughness: 0.86,
    anisotropy: 0.55,
  });

  return new ClothSimulationMesh({
    id: item.id,
    name: item.name,
    geometry: geo,
    material,
    anchorInfos: anchors,
    animTargets,
    seamPairs,
    stretchCompliance: 0.0000022,
    bendCompliance: 0.0045,
    damping: 0.94,
    collisionMargin: 0.011,
  });
}

function buildOvershirtCloth(item, bodyPos) {
  // Open-front editorial boxy poplin overshirt layered cleanly above pleated skirt waistband
  const nU = 36;
  const nV = 15;
  const yTop = 1.392;
  const yBot = 0.975;
  const positions = [];
  const uvs = [];
  const indices = [];
  const anchors = [];
  const animTargets = [];

  for (let r = 0; r < nV; r++) {
    const v = r / (nV - 1);
    const y = yTop + (yBot - yTop) * v;
    const contour = sampleBodyContour(bodyPos, y, 40, 0.017 + v * 0.008, 0.165);
    const bustBell = y > 1.12 && y < 1.33 ? Math.sin(((y - 1.12) / 0.21) * Math.PI) : 0;
    for (let c = 0; c < nU; c++) {
      const u = c / (nU - 1);
      const theta = 0.36 + u * (Math.PI * 2 - 0.72);
      const idxT = Math.min(39, Math.floor((theta / (Math.PI * 2)) * 40));
      let rad = contour[idxT] + 0.005 * v;
      rad *= 1.0 - 0.04 * Math.pow(1.0 - v, 2.0);
      const frontCos = Math.cos(theta);
      if (frontCos > 0.12 && bustBell > 0) {
        rad += 0.022 * bustBell * Math.pow(frontCos, 0.7);
      }
      const shoulderDrop = 0.024 * Math.pow(Math.abs(Math.sin(theta)), 1.35) * (1.0 - v * 0.88);
      const x = Math.min(0.165, Math.max(-0.165, Math.sin(theta) * rad));
      const z = frontCos * rad;
      const vi = positions.length / 3;
      positions.push(x, y - shoulderDrop, z);
      uvs.push(u, v);

      if (r === 0 || (r === 1 && (c < 5 || c > nU - 6))) {
        anchors.push({ vertexIndex: vi, boneName: 'mixamorigSpine2', localOffset: new THREE.Vector3(x, y - shoulderDrop, z), pinned: true });
      } else if (v < 0.52) {
        animTargets.push({ vertexIndex: vi, boneName: 'mixamorigSpine2', weight: 0.16 * (1 - v * 0.5) });
      } else {
        animTargets.push({
          vertexIndex: vi,
          boneName: 'mixamorigSpine2',
          boneName2: 'mixamorigSpine1',
          blend: (v - 0.52) / 0.48,
          weight: 0.08 * (1.2 - v * 0.5),
        });
      }
    }
  }
  for (let r = 0; r < nV - 1; r++) {
    for (let c = 0; c < nU - 1; c++) {
      const a = r * nU + c;
      const b = a + 1;
      const c0 = a + nU;
      const d = c0 + 1;
      indices.push(a, c0, b, b, c0, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = createFabricMaterial({
    weave: item.weave,
    color: item.defaultColor,
    sheen: 0.34,
    roughness: 0.80,
  });

  return new ClothSimulationMesh({
    id: item.id,
    name: item.name,
    geometry: geo,
    material,
    anchorInfos: anchors,
    animTargets,
    stretchCompliance: 0.0000018,
    bendCompliance: 0.0022,
    damping: 0.94,
    collisionMargin: 0.012,
  });
}

export class WardrobeManager {
  constructor(scene, bodyMesh, rig, morphSystem, rapierWorld, softBodyUniforms = null) {
    this.scene = scene;
    this.bodyMesh = bodyMesh;
    this.rig = rig;
    this.morphSystem = morphSystem;
    this.rapierWorld = rapierWorld;
    this.softBodyUniforms = softBodyUniforms;
    this.garments = new Map();
    this.equippedIds = new Set();
    this.activeGarmentId = 'pleated_skirt';
    this.clothObjects = [];
    this.skinnedGarments = [];

    this.skinnedGroup = new THREE.Group();
    this.skinnedGroup.name = 'SkinnedWardrobeGroup';
    (bodyMesh.parent || scene).add(this.skinnedGroup);

    this.clothGroup = new THREE.Group();
    this.clothGroup.name = 'ClothWardrobeGroup';
    this.scene.add(this.clothGroup);

    this.fabricStretch = 45;
    this.fabricWeight = 50;
    this.windEnabled = false;
    this.strainHeatmap = false;

    this._buildAllGarments();
  }

  dispose() {
    this.skinnedGroup.parent?.remove(this.skinnedGroup);
    this.clothGroup.parent?.remove(this.clothGroup);
  }

  _buildAllGarments() {
    const bodyPos = this.bodyMesh.geometry.getAttribute('position').array;
    const armBones = new Set([
      'mixamorigLeftArm', 'mixamorigLeftForeArm', 'mixamorigLeftHand',
      'mixamorigRightArm', 'mixamorigRightForeArm', 'mixamorigRightHand',
    ]);
    const allArmShoulder = new Set([...armBones, 'mixamorigLeftShoulder', 'mixamorigRightShoulder']);

    for (const item of GARMENT_ITEMS) {
      let entry = null;

      if (item.id === 'sports_bra') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y, z) => {
            const absx = Math.abs(x);
            const bandCup = y >= 1.118 && y <= 1.272 && absx < 0.165;
            const strap = y > 1.26 && y <= 1.385 && absx >= 0.056 && absx <= 0.105 && Math.abs(z) < 0.14;
            return bandCup || strap;
          },
          0.0045,
          allArmShoulder,
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'lace_bralette') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y, z) => {
            const absx = Math.abs(x);
            const cup = y >= 1.132 && y <= 1.258 && absx < 0.155 && (z > -0.02 || y <= 1.175);
            const strap = y > 1.245 && y <= 1.38 && absx >= 0.062 && absx <= 0.092;
            return cup || strap;
          },
          0.0042,
          allArmShoulder,
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'boyshort') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y) => y >= 0.755 && y <= 0.965 && Math.abs(x) < 0.21,
          0.0040,
          new Set(),
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'leggings') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y) => y >= 0.13 && y <= 1.035 && Math.abs(x) < 0.225,
          0.0068,
          armBones,
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'shorts') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y) => y >= 0.742 && y <= 0.995 && Math.abs(x) < 0.22,
          0.0068,
          armBones,
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'crop_tee') {
        const res = buildSkinnedGarment(
          item,
          this.bodyMesh,
          (x, y) => y >= 1.06 && y <= 1.39 && Math.abs(x) < 0.245,
          0.0092,
          new Set(),
          this.softBodyUniforms
        );
        entry = { item, kind: 'skinned', mesh: res.mesh, material: res.material, keptMorphKeys: res.keptMorphKeys };
      } else if (item.id === 'pleated_skirt') {
        const sim = buildPleatedSkirtCloth(item, bodyPos);
        entry = { item, kind: 'cloth', sim, mesh: sim.mesh, material: sim.material };
      } else if (item.id === 'linen_trousers') {
        const sim = buildWideTrousersCloth(item, bodyPos);
        entry = { item, kind: 'cloth', sim, mesh: sim.mesh, material: sim.material };
      } else if (item.id === 'silk_halter') {
        const sim = buildSilkHalterCloth(item, bodyPos);
        entry = { item, kind: 'cloth', sim, mesh: sim.mesh, material: sim.material };
      } else if (item.id === 'overshirt') {
        const sim = buildOvershirtCloth(item, bodyPos);
        entry = { item, kind: 'cloth', sim, mesh: sim.mesh, material: sim.material };
      }

      if (entry) {
        entry.mesh.visible = false;
        entry.mesh.frustumCulled = false;
        entry.color = item.defaultColor;
        entry.stretch = item.defaultStretch;
        entry.weight = item.defaultWeight;
        if (entry.kind === 'cloth') {
          this.clothGroup.add(entry.mesh);
          this.clothObjects.push(entry);
        } else {
          this.skinnedGroup.add(entry.mesh);
          this.skinnedGarments.push(entry);
        }
        this.garments.set(item.id, entry);
      }
    }
  }

  applyLook(lookKey) {
    const ids = EDITORIAL_LOOKS[lookKey] || EDITORIAL_LOOKS.editorial;
    for (const [id, entry] of this.garments.entries()) {
      const on = ids.includes(id);
      entry.mesh.visible = on;
      if (on) this.equippedIds.add(id);
      else this.equippedIds.delete(id);
    }
    this.activeGarmentId = ids[ids.length - 1];
    this.resetAllCloth();
    this._syncBodyPhysicsFlags();
  }

  toggleGarment(id) {
    const entry = this.garments.get(id);
    if (!entry) return;
    const willEquip = !this.equippedIds.has(id);

    // Replace conflicting item in the same slot (except allowing underwear beneath bottom)
    if (willEquip && entry.item.slot !== 'brief') {
      for (const [otherId, other] of this.garments.entries()) {
        if (otherId !== id && other.item.slot === entry.item.slot && this.equippedIds.has(otherId)) {
          other.mesh.visible = false;
          this.equippedIds.delete(otherId);
        }
      }
    }

    entry.mesh.visible = willEquip;
    if (willEquip) {
      this.equippedIds.add(id);
      this.activeGarmentId = id;
      if (entry.kind === 'cloth') {
        const h = this.morphSystem.bodyParams.heightCm / 164.3;
        entry.sim.reset(this.rig, new THREE.Vector3(h, h, h), this.morphSystem.bodyParams);
      }
    } else {
      this.equippedIds.delete(id);
    }
    this._syncBodyPhysicsFlags();
  }

  setActiveColor(hex) {
    const entry = this.garments.get(this.activeGarmentId);
    if (!entry) return;
    entry.color = hex;
    entry.material.color.set(hex);
  }

  setStrainHeatmap(enabled) {
    this.strainHeatmap = enabled;
    for (const c of this.clothObjects) {
      c.sim.setStrainHeatmap(enabled);
    }
  }

  resetAllCloth() {
    const h = this.morphSystem.bodyParams.heightCm / 164.3;
    const scaleVec = new THREE.Vector3(h, h, h);
    for (const c of this.clothObjects) {
      c.sim.reset(this.rig, scaleVec, this.morphSystem.bodyParams);
    }
  }

  _syncBodyPhysicsFlags() {
    const gp = this.morphSystem.garmentPhysics;
    gp.sportsBraLift = this.equippedIds.has('sports_bra') ? 0.92 : 0.0;
    gp.normalBraDrop = this.equippedIds.has('lace_bralette') ? 0.72 : 0.0;
    gp.chestSupport = this.equippedIds.has('sports_bra') ? 0.86 : this.equippedIds.has('lace_bralette') ? 0.14 : 0.0;

    gp.leggingsLift = this.equippedIds.has('leggings') ? 0.88 : 0.0;
    gp.shortsFold = this.equippedIds.has('shorts') ? 0.85 : 0.0;
    gp.gluteSupport = this.equippedIds.has('leggings') ? 0.84 : this.equippedIds.has('shorts') ? 0.18 : 0.10;

    const hasWaistband = this.equippedIds.has('leggings') || this.equippedIds.has('shorts') || this.equippedIds.has('pleated_skirt') || this.equippedIds.has('linen_trousers');
    gp.waistbandIndent = this.equippedIds.has('leggings') ? 0.72 : this.equippedIds.has('shorts') ? 0.65 : hasWaistband ? 0.50 : 0.25;
  }

  getActiveClothMeshes() {
    const out = [];
    for (const c of this.clothObjects) {
      if (c.mesh.visible) out.push(c);
    }
    return out;
  }

  getVisibleGarmentMeshes() {
    const out = [];
    for (const entry of this.garments.values()) {
      if (entry.mesh.visible) out.push(entry.mesh);
    }
    return out;
  }

  computeMomentScale(poseName) {
    const bp = this.morphSystem.bodyParams;
    let baseTension = 14;
    if (this.equippedIds.has('leggings') || this.equippedIds.has('sports_bra')) baseTension += 26;
    if (this.equippedIds.has('shorts') || this.equippedIds.has('crop_tee')) baseTension += 14;
    if (bp.hipWidth > 0.3 || bp.thighFullness > 0.3 || bp.bustVolume > 0.3) {
      baseTension += Math.round((bp.hipWidth + bp.thighFullness + bp.bustVolume) * 14);
    }
    if (['squat', 'stretch180', 'run', 'jump'].includes(poseName)) {
      baseTension += poseName === 'stretch180' ? 24 : 15;
    }
    for (const c of this.clothObjects) {
      if (c.mesh.visible) baseTension += Math.round(c.sim.meanStrain * 220);
    }
    const pct = Math.max(8, Math.min(96, baseTension));
    let grade = 'Tailored';
    if (pct > 75) grade = 'High Compression';
    else if (pct > 52) grade = 'Snug Fit';
    else if (pct < 24) grade = 'Relaxed Drape';
    return { pct, grade };
  }

  update(dt, timeSec) {
    // Sync morphTargetInfluences on all body-skinned garments 1:1 with Fitted body!
    const bodyDict = this.bodyMesh.morphTargetDictionary;
    const bodyInf = this.bodyMesh.morphTargetInfluences;
    for (const g of this.skinnedGarments) {
      if (!g.mesh.visible) continue;
      for (let i = 0; i < g.keptMorphKeys.length; i++) {
        const key = g.keptMorphKeys[i];
        const bIdx = bodyDict[key];
        if (bIdx !== undefined) {
          g.mesh.morphTargetInfluences[i] = bodyInf[bIdx];
        }
      }
    }

    // Step live XPBD cloth simulations
    const stretchability = this.fabricStretch / 100;
    const stiffness = this.fabricWeight / 100;
    for (const c of this.clothObjects) {
      if (!c.mesh.visible) continue;
      c.sim.step(dt, timeSec, this.rig, this.rapierWorld, this.morphSystem.bodyParams, {
        windEnabled: this.windEnabled,
        stretchability,
        stiffness,
      });
    }
  }
}
