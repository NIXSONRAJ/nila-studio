import {
  Color3,
  Mesh,
  MorphTarget,
  MorphTargetManager,
  PBRMaterial,
  RawTexture,
  Texture,
  Vector3,
  VertexBuffer,
  VertexData,
} from "@babylonjs/core";
import { NilaSkinBiomechPlugin } from "./nilaSkinMaterial.js";

export const SKINFIT_SWATCHES = {
  charcoal: { label: "Onyx Charcoal", albedoTint: new Color3(1.0, 1.0, 1.0), sheen: new Color3(0.24, 0.22, 0.28) },
  espresso: { label: "Deep Espresso", albedoTint: new Color3(1.42, 0.96, 0.84), sheen: new Color3(0.32, 0.22, 0.19) },
  crimson: { label: "Crimson Clay", albedoTint: new Color3(1.92, 0.62, 0.72), sheen: new Color3(0.45, 0.18, 0.22) },
  cobalt: { label: "Midnight Cobalt", albedoTint: new Color3(0.65, 0.92, 1.68), sheen: new Color3(0.18, 0.26, 0.48) },
  sage: { label: "Forest Moss", albedoTint: new Color3(0.75, 1.28, 0.92), sheen: new Color3(0.20, 0.34, 0.26) },
};

/**
 * Generates crisp woven twill/knit PBR textures (baseColor + normal) for boutique garments.
 */
function createWovenTextures(scene, baseRgb, warpDensity = 54, weftDensity = 54) {
  const size = 256;
  const bc = new Uint8Array(size * size * 4);
  const nm = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      const warp = Math.sin(u * Math.PI * 2 * warpDensity);
      const weft = Math.sin(v * Math.PI * 2 * weftDensity + ((x + y) % 2) * 0.8);
      const weave = 0.52 * warp + 0.48 * weft;
      const shade = 1.0 + weave * 0.09;

      bc[idx + 0] = Math.min(255, Math.max(0, Math.round(baseRgb[0] * shade)));
      bc[idx + 1] = Math.min(255, Math.max(0, Math.round(baseRgb[1] * shade)));
      bc[idx + 2] = Math.min(255, Math.max(0, Math.round(baseRgb[2] * shade)));
      bc[idx + 3] = 255;

      const dx = Math.cos(u * Math.PI * 2 * warpDensity) * 34;
      const dy = Math.cos(v * Math.PI * 2 * weftDensity) * 34;
      nm[idx + 0] = Math.min(235, Math.max(20, Math.round(128 - dx)));
      nm[idx + 1] = Math.min(235, Math.max(20, Math.round(128 - dy)));
      nm[idx + 2] = 248;
      nm[idx + 3] = 255;
    }
  }

  const albedoTex = RawTexture.CreateRGBATexture(bc, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  albedoTex.wrapU = Texture.WRAP_ADDRESSMODE;
  albedoTex.wrapV = Texture.WRAP_ADDRESSMODE;
  albedoTex.uScale = 6;
  albedoTex.vScale = 6;

  const normalTex = RawTexture.CreateRGBATexture(nm, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  normalTex.wrapU = Texture.WRAP_ADDRESSMODE;
  normalTex.wrapV = Texture.WRAP_ADDRESSMODE;
  normalTex.uScale = 6;
  normalTex.vScale = 6;

  return { albedoTex, normalTex };
}

function smoothstep01(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Slices a contour-smooth skinned garment mesh directly along sdfFn(x,y,z) <= 0,
 * preserving bone weights, cloning body/muscle morph targets, smoothing boundary loops,
 * and precomputing NeDO-style directional neck-gap metadata (2.36mm sides vs 16.17mm middle).
 */
function buildSkinnedGarmentFromBody(scene, bodyMesh, biomech, uniformState, name, sdfFn, offsetFn, matOpts) {
  const pos = bodyMesh.getVerticesData(VertexBuffer.PositionKind);
  const norm = bodyMesh.getVerticesData(VertexBuffer.NormalKind);
  const jIdx = bodyMesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const jW = bodyMesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
  const rawIdx = bodyMesh.getIndices();
  if (!pos || !norm || !jIdx || !jW || !rawIdx) return null;

  const vCount = pos.length / 3;
  const sdf = new Float32Array(vCount);
  for (let i = 0; i < vCount; i++) {
    sdf[i] = sdfFn(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], i);
  }

  const origToNew = new Int32Array(vCount).fill(-1);
  const edgeToNew = new Map();
  const outPos = [];
  const outNorm = [];
  const outUv = [];
  const outJIdx = [];
  const outJW = [];
  const outSdf = [];
  const outIndices = [];
  const isEdgeVert = [];
  // Track origin blend (vA, vB, t) so morph targets interpolate identically across sliced boundaries!
  const vOrigins = [];

  const pushVert = (px, py, pz, nx, ny, nz, sVal, origTuple, isBnd) => {
    const idx = outSdf.length;
    const off = offsetFn(px, py, pz);
    const dx = typeof off === "number" ? nx * off : off[0];
    const dy = typeof off === "number" ? ny * off : off[1];
    const dz = typeof off === "number" ? nz * off : off[2];
    outPos.push(px + dx, py + dy, pz + dz);
    outNorm.push(nx, ny, nz);
    const ang = Math.atan2(px, pz) / (Math.PI * 2) + 0.5;
    outUv.push(ang * 5.0, (py - 0.1) * 4.5);
    outSdf.push(sVal);
    isEdgeVert.push(isBnd ? 1 : 0);
    vOrigins.push(origTuple);
    return idx;
  };

  const getOrig = (vi) => {
    if (origToNew[vi] !== -1) return origToNew[vi];
    const idx = pushVert(
      pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2],
      norm[vi * 3], norm[vi * 3 + 1], norm[vi * 3 + 2],
      sdf[vi], [vi, vi, 0.0], false
    );
    outJIdx.push(jIdx[vi * 4], jIdx[vi * 4 + 1], jIdx[vi * 4 + 2], jIdx[vi * 4 + 3]);
    outJW.push(jW[vi * 4], jW[vi * 4 + 1], jW[vi * 4 + 2], jW[vi * 4 + 3]);
    origToNew[vi] = idx;
    return idx;
  };

  const getEdge = (va, vb) => {
    const k = va < vb ? `${va}_${vb}` : `${vb}_${va}`;
    if (edgeToNew.has(k)) return edgeToNew.get(k);
    const sa = sdf[va];
    const sb = sdf[vb];
    const den = sa - sb;
    const t = Math.abs(den) < 1e-8 ? 0.5 : Math.max(0, Math.min(1, sa / den));
    const px = pos[va * 3] * (1 - t) + pos[vb * 3] * t;
    const py = pos[va * 3 + 1] * (1 - t) + pos[vb * 3 + 1] * t;
    const pz = pos[va * 3 + 2] * (1 - t) + pos[vb * 3 + 2] * t;
    let nx = norm[va * 3] * (1 - t) + norm[vb * 3] * t;
    let ny = norm[va * 3 + 1] * (1 - t) + norm[vb * 3 + 1] * t;
    let nz = norm[va * 3 + 2] * (1 - t) + norm[vb * 3 + 2] * t;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;
    const idx = pushVert(px, py, pz, nx, ny, nz, 0.0, [va, vb, t], true);
    const pickV = t < 0.5 ? va : vb;
    outJIdx.push(jIdx[pickV * 4], jIdx[pickV * 4 + 1], jIdx[pickV * 4 + 2], jIdx[pickV * 4 + 3]);
    outJW.push(jW[pickV * 4], jW[pickV * 4 + 1], jW[pickV * 4 + 2], jW[pickV * 4 + 3]);
    edgeToNew.set(k, idx);
    return idx;
  };

  for (let t = 0; t < rawIdx.length; t += 3) {
    let a = rawIdx[t];
    let b = rawIdx[t + 1];
    let c = rawIdx[t + 2];
    const inA = sdf[a] <= 0;
    const inB = sdf[b] <= 0;
    const inC = sdf[c] <= 0;
    const cnt = (inA ? 1 : 0) + (inB ? 1 : 0) + (inC ? 1 : 0);
    if (cnt === 0) continue;
    if (cnt === 3) {
      outIndices.push(getOrig(a), getOrig(b), getOrig(c));
    } else if (cnt === 1) {
      if (inB) [a, b, c] = [b, c, a];
      else if (inC) [a, b, c] = [c, a, b];
      outIndices.push(getOrig(a), getEdge(a, b), getEdge(a, c));
    } else {
      if (!inA) [a, b, c] = [b, c, a];
      else if (!inB) [a, b, c] = [c, a, b];
      const v0 = getOrig(a);
      const v1 = getOrig(b);
      const e02 = getEdge(a, c);
      const e12 = getEdge(b, c);
      outIndices.push(v0, v1, e12, v0, e12, e02);
    }
  }

  if (outIndices.length === 0) return null;

  const outCount = outSdf.length;
  // 2-pass Taubin-style boundary-only smoothing removes jagged zero-crossing sliver steps
  const bndAdj = Array.from({ length: outCount }, () => []);
  for (let t = 0; t < outIndices.length; t += 3) {
    const tri = [outIndices[t], outIndices[t + 1], outIndices[t + 2]];
    for (let e = 0; e < 3; e++) {
      const u = tri[e];
      const w = tri[(e + 1) % 3];
      if (isEdgeVert[u] && isEdgeVert[w]) {
        bndAdj[u].push(w);
        bndAdj[w].push(u);
      }
    }
  }
  const posF32 = new Float32Array(outPos);
  for (let pass = 0; pass < 2; pass++) {
    const snap = posF32.slice();
    for (let i = 0; i < outCount; i++) {
      const nb = bndAdj[i];
      if (!isEdgeVert[i] || nb.length < 2) continue;
      let ax = 0, ay = 0, az = 0;
      for (let j = 0; j < nb.length; j++) {
        ax += snap[nb[j] * 3];
        ay += snap[nb[j] * 3 + 1];
        az += snap[nb[j] * 3 + 2];
      }
      ax /= nb.length; ay /= nb.length; az /= nb.length;
      posF32[i * 3] = snap[i * 3] * 0.55 + ax * 0.45;
      posF32[i * 3 + 1] = snap[i * 3 + 1] * 0.55 + ay * 0.45;
      posF32[i * 3 + 2] = snap[i * 3 + 2] * 0.55 + az * 0.45;
    }
  }

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = posF32;
  vd.normals = outNorm;
  vd.uvs = outUv;
  vd.indices = outIndices;
  vd.matricesIndices = outJIdx;
  vd.matricesWeights = outJW;
  vd.applyToMesh(mesh, Boolean(matOpts.nedoNeckGap));

  mesh.skeleton = bodyMesh.skeleton;
  mesh.parent = bodyMesh.parent;

  // Store NeDO directional neck/sternum gap weights for real-time forward-lean separation (2.36mm sides vs 16.17mm mid)
  if (matOpts.nedoNeckGap) {
    const neckIndices = [];
    const neckMidW = [];
    const neckSideW = [];
    for (let i = 0; i < outCount; i++) {
      const px = posF32[i * 3];
      const py = posF32[i * 3 + 1];
      const pz = posF32[i * 3 + 2];
      if (py >= 1.15 && py <= 1.42 && pz > 0.03) {
        const edgeProx = smoothstep01(-0.045, 0.0, outSdf[i]);
        const vProfile = smoothstep01(1.16, 1.24, py) * (1.0 - smoothstep01(1.34, 1.41, py));
        const midMask = Math.exp(-0.5 * (px / 0.042) ** 2) * (0.28 + 0.72 * edgeProx) * vProfile;
        const sideMask = smoothstep01(0.052, 0.095, Math.abs(px)) * vProfile;
        if (midMask > 0.02 || sideMask > 0.02) {
          neckIndices.push(i);
          neckMidW.push(midMask);
          neckSideW.push(sideMask);
        }
      }
    }
    mesh._nedoMeta = {
      basePos: posF32.slice(),
      baseNorm: new Float32Array(outNorm),
      indices: new Int32Array(neckIndices),
      midW: new Float32Array(neckMidW),
      sideW: new Float32Array(neckSideW),
      gapCur: 0.0085,
      gapVel: 0.0,
    };
  }

  // Clone matching body_* and phys_* morph targets so overlays follow muscle & fit adjustments
  const srcMtm = bodyMesh.morphTargetManager;
  if (srcMtm) {
    const gMtm = new MorphTargetManager(scene);
    gMtm.optimizeInfluencers = true;
    mesh.morphTargetManager = gMtm;
    for (let mi = 0; mi < srcMtm.numTargets; mi++) {
      const st = srcMtm.getTarget(mi);
      if (!st?.name || (!st.name.startsWith("body_") && !st.name.startsWith("phys_"))) continue;
      const srcPos = st.getPositions();
      if (!srcPos) continue;
      const cloned = new Float32Array(outCount * 3);
      for (let k = 0; k < outCount; k++) {
        const [va, vb, blend] = vOrigins[k];
        const dx = (srcPos[va * 3 + 0] - pos[va * 3 + 0]) * (1 - blend) + (srcPos[vb * 3 + 0] - pos[vb * 3 + 0]) * blend;
        const dy = (srcPos[va * 3 + 1] - pos[va * 3 + 1]) * (1 - blend) + (srcPos[vb * 3 + 1] - pos[vb * 3 + 1]) * blend;
        const dz = (srcPos[va * 3 + 2] - pos[va * 3 + 2]) * (1 - blend) + (srcPos[vb * 3 + 2] - pos[vb * 3 + 2]) * blend;
        cloned[k * 3 + 0] = posF32[k * 3 + 0] + dx;
        cloned[k * 3 + 1] = posF32[k * 3 + 1] + dy;
        cloned[k * 3 + 2] = posF32[k * 3 + 2] + dz;
      }
      const mt = new MorphTarget(st.name, st.influence, scene, gMtm);
      mt.setPositions(cloned);
      gMtm.addTarget(mt);
      if (biomech) {
        if (!biomech.morphsByName.has(st.name)) biomech.morphsByName.set(st.name, []);
        biomech.morphsByName.get(st.name).push(mt);
      }
    }
    try {
      gMtm.numMaxInfluencers = Math.min(32, gMtm.numTargets);
    } catch {
      // Ignore engine target cap
    }
  }

  const { albedoTex, normalTex } = createWovenTextures(scene, matOpts.rgb, matOpts.warp || 54, matOpts.weft || 54);
  const mat = new PBRMaterial(`${name}Mat`, scene);
  mat.albedoTexture = albedoTex;
  mat.bumpTexture = normalTex;
  mat.bumpTexture.level = matOpts.bump || 0.72;
  mat.roughness = matOpts.roughness ?? 0.68;
  mat.metallic = 0.0;
  mat.backFaceCulling = false;
  mat.sheen.isEnabled = true;
  mat.sheen.intensity = matOpts.sheenIntensity ?? 0.35;
  mat.sheen.color = matOpts.sheenColor || new Color3(0.4, 0.4, 0.45);
  mat.sheen.roughness = 0.62;
  if (uniformState && matOpts.followTouch) {
    new NilaSkinBiomechPlugin(mat, uniformState, true);
  }
  mesh.material = mat;
  mesh.receiveShadows = true;
  mesh.isPickable = true;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.refreshBoundingInfo(true);
  mesh.setEnabled(false);
  return mesh;
}

/**
 * Real-time spring-damper woven cloth skirt simulator with Havok skeleton capsule collision.
 */
class ClothSkirtSim {
  constructor(scene, hipsTn, biomech, options = {}) {
    this.scene = scene;
    this.hipsTn = hipsTn;
    this.biomech = biomech;
    this.rings = options.rings || 14;
    this.segs = options.segs || 40;
    this.length = options.length || 0.35;
    this.topRadiusX = options.topRadiusX || 0.138;
    this.topRadiusZ = options.topRadiusZ || 0.118;
    this.flare = options.flare || 1.56;
    this.pleatAmp = options.pleatAmp || 0.0085;
    this.pleats = options.pleats || 18;

    const count = this.rings * this.segs;
    this.curr = new Float32Array(count * 3);
    this.prev = new Float32Array(count * 3);
    this.restLocal = new Float32Array(count * 3);
    this.pinned = new Uint8Array(count);
    this.uvs = new Float32Array(count * 2);
    const indices = [];

    for (let r = 0; r < this.rings; r++) {
      const v = r / (this.rings - 1);
      // Smooth hourglass waist-to-hip contour (v=0..0.40) transitioning into pleated A-line flare
      const hipCurve = smoothstep01(0.0, 0.42, v);
      const skirtFlare = Math.max(0, v - 0.16) / 0.84;
      const rxBase = this.topRadiusX + 0.062 * hipCurve + 0.022 * skirtFlare;
      const rzBase = this.topRadiusZ + 0.048 * hipCurve + 0.024 * skirtFlare;
      for (let s = 0; s < this.segs; s++) {
        const u = s / this.segs;
        const a = u * Math.PI * 2;
        const pleat = Math.sin(a * this.pleats) * this.pleatAmp * Math.pow(skirtFlare, 0.85);
        const rx = rxBase + pleat;
        const rz = rzBase + pleat;
        const lx = Math.sin(a) * rx;
        const lz = Math.cos(a) * rz + 0.016 - 0.004 * v;
        const ly = 0.094 - v * this.length;
        const idx = r * this.segs + s;
        this.restLocal[idx * 3 + 0] = lx;
        this.restLocal[idx * 3 + 1] = ly;
        this.restLocal[idx * 3 + 2] = lz;
        if (r <= 1) this.pinned[idx] = 1;
        this.uvs[idx * 2 + 0] = u * 2.0;
        this.uvs[idx * 2 + 1] = v;

        if (r < this.rings - 1) {
          const sNext = (s + 1) % this.segs;
          const i0 = r * this.segs + s;
          const i1 = r * this.segs + sNext;
          const i2 = (r + 1) * this.segs + s;
          const i3 = (r + 1) * this.segs + sNext;
          indices.push(i0, i2, i1, i1, i2, i3);
        }
      }
    }

    this.mesh = new Mesh("PleatedSkirtMesh", scene);
    const vd = new VertexData();
    vd.positions = this.curr;
    vd.indices = indices;
    vd.uvs = this.uvs;
    vd.normals = new Float32Array(count * 3);
    vd.applyToMesh(this.mesh, true);

    const { albedoTex, normalTex } = createWovenTextures(scene, [154, 46, 62], 56, 48);
    const mat = new PBRMaterial("PleatedSkirtMat", scene);
    mat.albedoTexture = albedoTex;
    mat.bumpTexture = normalTex;
    mat.bumpTexture.level = 0.78;
    mat.roughness = 0.68;
    mat.metallic = 0.0;
    mat.backFaceCulling = false;
    mat.sheen.isEnabled = true;
    mat.sheen.intensity = 0.38;
    mat.sheen.color = new Color3(0.68, 0.28, 0.34);
    mat.sheen.roughness = 0.65;
    if (options.uniformState) {
      new NilaSkinBiomechPlugin(mat, options.uniformState, true);
    }
    this.mesh.material = mat;
    this.mesh.receiveShadows = true;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.grabIdx = -1;
    this.grabTarget = new Vector3();

    this.reset();
  }

  reset() {
    if (!this.hipsTn) return;
    this.hipsTn.computeWorldMatrix(true);
    const anchor = this.hipsTn.absolutePosition;
    const tmp = new Vector3();
    for (let i = 0; i < this.curr.length / 3; i++) {
      tmp.set(this.restLocal[i * 3], this.restLocal[i * 3 + 1], this.restLocal[i * 3 + 2]);
      const wp = anchor.add(tmp);
      this.curr[i * 3] = this.prev[i * 3] = wp.x;
      this.curr[i * 3 + 1] = this.prev[i * 3 + 1] = wp.y;
      this.curr[i * 3 + 2] = this.prev[i * 3 + 2] = wp.z;
    }
    this.grabIdx = -1;
  }

  setVisible(vis) {
    this.mesh.setEnabled(vis);
    this.mesh.isPickable = vis;
    if (vis) this.reset();
    else this.grabIdx = -1;
  }

  startClothGrab(worldPt) {
    if (!this.mesh.isEnabled() || !worldPt) return false;
    let best = -1;
    let bestD2 = 0.04; // within 20cm
    const n = this.curr.length / 3;
    for (let i = 0; i < n; i++) {
      if (this.pinned[i]) continue;
      const dx = this.curr[i * 3] - worldPt.x;
      const dy = this.curr[i * 3 + 1] - worldPt.y;
      const dz = this.curr[i * 3 + 2] - worldPt.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    if (best < 0) return false;
    this.grabIdx = best;
    this.grabTarget.set(this.curr[best * 3], this.curr[best * 3 + 1], this.curr[best * 3 + 2]);
    return true;
  }

  moveClothGrab(dxPx, dyPx, camera) {
    if (this.grabIdx < 0) return;
    const invView = this.scene.getViewMatrix().clone().invert();
    const camRight = Vector3.TransformNormal(Vector3.Right(), invView).normalize();
    const camUp = Vector3.TransformNormal(Vector3.Up(), invView).normalize();
    const scale = (camera?.radius || 2.5) * 0.00072;
    this.grabTarget.addInPlace(camRight.scale(dxPx * scale)).addInPlace(camUp.scale(-dyPx * scale));
  }

  endClothGrab() {
    this.grabIdx = -1;
  }

  step(dt, colliders, windX = 0) {
    if (!this.mesh.isEnabled() || !this.hipsTn) return;
    const safeDt = Math.min(0.025, Math.max(0.002, dt));
    this.hipsTn.computeWorldMatrix(false);

    const wScale = 0.95 + this.biomech.measurements.waist * 0.14;
    const hScale = 0.99 + this.biomech.measurements.hips * 0.16;
    const n = this.curr.length / 3;
    const anchor = this.hipsTn.absolutePosition;
    const rotY = this.biomech.turntableAngle || 0;
    const cR = Math.cos(rotY);
    const sR = Math.sin(rotY);

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const r = (i / this.segs) | 0;
      const ringW = r / (this.rings - 1);
      const radMul = wScale * (1 - ringW) + hScale * ringW;
      const lx = this.restLocal[i3] * radMul;
      const ly = this.restLocal[i3 + 1];
      const lz = this.restLocal[i3 + 2] * radMul;
      const wx = anchor.x + lx * cR + lz * sR;
      const wy = anchor.y + ly;
      const wz = anchor.z - lx * sR + lz * cR;

      if (this.pinned[i]) {
        this.curr[i3] = this.prev[i3] = wx;
        this.curr[i3 + 1] = this.prev[i3 + 1] = wy;
        this.curr[i3 + 2] = this.prev[i3 + 2] = wz;
        continue;
      }

      const vx = (this.curr[i3] - this.prev[i3]) * 0.91;
      const vy = (this.curr[i3 + 1] - this.prev[i3 + 1]) * 0.91;
      const vz = (this.curr[i3 + 2] - this.prev[i3 + 2]) * 0.91;
      this.prev[i3] = this.curr[i3];
      this.prev[i3 + 1] = this.curr[i3 + 1];
      this.prev[i3 + 2] = this.curr[i3 + 2];

      const spring = 38.0 * safeDt * safeDt;
      this.curr[i3] += vx + windX * safeDt * safeDt + (wx - this.curr[i3]) * spring;
      this.curr[i3 + 1] += vy - 2.2 * safeDt * safeDt + (wy - this.curr[i3 + 1]) * (spring * 1.55);
      this.curr[i3 + 2] += vz + (wz - this.curr[i3 + 2]) * spring;
    }

    if (this.grabIdx >= 0) {
      const gx0 = this.curr[this.grabIdx * 3];
      const gy0 = this.curr[this.grabIdx * 3 + 1];
      const gz0 = this.curr[this.grabIdx * 3 + 2];
      const dxGoal = this.grabTarget.x - gx0;
      const dyGoal = this.grabTarget.y - gy0;
      const dzGoal = this.grabTarget.z - gz0;
      for (let i = this.segs * 2; i < n; i++) {
        const d = Math.hypot(this.curr[i * 3] - gx0, this.curr[i * 3 + 1] - gy0, this.curr[i * 3 + 2] - gz0);
        if (d < 0.14) {
          const w = Math.exp(-((d / 0.08) ** 2)) * 0.65;
          this.curr[i * 3] += dxGoal * w;
          this.curr[i * 3 + 1] += dyGoal * w;
          this.curr[i * 3 + 2] += dzGoal * w;
        }
      }
    }

    for (let iter = 0; iter < 3; iter++) {
      for (let r = 0; r < this.rings - 1; r++) {
        const restStep = this.length / (this.rings - 1);
        for (let s = 0; s < this.segs; s++) {
          const iA = (r * this.segs + s) * 3;
          const iB = ((r + 1) * this.segs + s) * 3;
          const dx = this.curr[iB] - this.curr[iA];
          const dy = this.curr[iB + 1] - this.curr[iA + 1];
          const dz = this.curr[iB + 2] - this.curr[iA + 2];
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const diff = (d - restStep) / d;
          if (r <= 1) {
            this.curr[iB] -= dx * diff;
            this.curr[iB + 1] -= dy * diff;
            this.curr[iB + 2] -= dz * diff;
          } else {
            const half = diff * 0.45;
            this.curr[iA] += dx * half;
            this.curr[iA + 1] += dy * half;
            this.curr[iA + 2] += dz * half;
            this.curr[iB] -= dx * half;
            this.curr[iB + 1] -= dy * half;
            this.curr[iB + 2] -= dz * half;
          }
        }
      }

      // Circumferential ring constraint preserves pleats and prevents radial shelf bunching
      for (let r = 2; r < this.rings; r++) {
        for (let s = 0; s < this.segs; s++) {
          const sNext = (s + 1) % this.segs;
          const iA = (r * this.segs + s) * 3;
          const iB = (r * this.segs + sNext) * 3;
          const rdx = (this.restLocal[iB] - this.restLocal[iA]) * hScale;
          const rdy = this.restLocal[iB + 1] - this.restLocal[iA + 1];
          const rdz = (this.restLocal[iB + 2] - this.restLocal[iA + 2]) * hScale;
          const restArc = Math.hypot(rdx, rdy, rdz) || 0.015;
          const dx = this.curr[iB] - this.curr[iA];
          const dy = this.curr[iB + 1] - this.curr[iA + 1];
          const dz = this.curr[iB + 2] - this.curr[iA + 2];
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const half = ((d - restArc) / d) * 0.08;
          this.curr[iA] += dx * half;
          this.curr[iA + 1] += dy * half;
          this.curr[iA + 2] += dz * half;
          this.curr[iB] -= dx * half;
          this.curr[iB + 1] -= dy * half;
          this.curr[iB + 2] -= dz * half;
        }
      }

      if (colliders && colliders.length) {
        for (let i = this.segs * 4; i < n; i++) {
          const i3 = i * 3;
          let px = this.curr[i3];
          let py = this.curr[i3 + 1];
          let pz = this.curr[i3 + 2];

          for (let c = 0; c < colliders.length; c++) {
            const col = colliders[c];
            if (col.name !== "thighL" && col.name !== "thighR") {
              continue;
            }
            const abx = col.pB.x - col.pA.x;
            const aby = col.pB.y - col.pA.y;
            const abz = col.pB.z - col.pA.z;
            const abLen2 = abx * abx + aby * aby + abz * abz || 1e-6;
            const t = Math.max(0, Math.min(1, ((px - col.pA.x) * abx + (py - col.pA.y) * aby + (pz - col.pA.z) * abz) / abLen2));
            const cx = col.pA.x + abx * t;
            const cy = col.pA.y + aby * t;
            const cz = col.pA.z + abz * t;
            const dx = px - cx;
            const dy = py - cy;
            const dz = pz - cz;
            const d2 = dx * dx + dy * dy + dz * dz;
            const minR = col.radius + 0.015;
            if (d2 < minR * minR) {
              const d = Math.sqrt(d2) || 1e-4;
              const push = (minR - d) / d;
              px += dx * push;
              py += dy * push;
              pz += dz * push;
            }
          }

          const rIdx = (i / this.segs) | 0;
          if (rIdx >= 1 && rIdx <= 6) {
            const relX = px - anchor.x;
            const relZ = pz - anchor.z;
            const rxLocal = relX * cR - relZ * sR;
            const rzLocal = relX * sR + relZ * cR;
            const ell = Math.hypot(rxLocal / (0.228 * hScale), (rzLocal + 0.015) / (0.184 * hScale));
            if (ell < 1.0 && ell > 1e-4) {
              const rxOut = (rxLocal / ell) * 1.02;
              const rzOut = ((rzLocal + 0.015) / ell) * 1.02 - 0.015;
              px = anchor.x + rxOut * cR + rzOut * sR;
              pz = anchor.z - rxOut * sR + rzOut * cR;
            }
          }

          this.curr[i3] = px;
          this.curr[i3 + 1] = py;
          this.curr[i3 + 2] = pz;
        }
      }
    }

    const posBuf = this.mesh.getVerticesData(VertexBuffer.PositionKind);
    if (posBuf) {
      this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.curr, true, false);
      this.mesh.createNormals(true);
    }
  }
}

export class BabylonWardrobeManager {
  constructor(scene, rootMeshes, bodyMesh, biomech, havokPhysics, uniformState) {
    this.scene = scene;
    this.biomech = biomech;
    this.havok = havokPhysics;
    this.uniformState = uniformState;

    this.braMesh = rootMeshes.find((m) => m.name === "Skinfit_SportsBra") || null;
    this.shortsMesh = rootMeshes.find((m) => m.name === "Skinfit_Boyshorts") || null;
    this.skinfitMat = this.braMesh?.material || this.shortsMesh?.material || null;

    this.leggingsMesh = null;
    this.cropTeeMesh = null;
    this.wideTrousersMesh = null;
    this.silkHalterMesh = null;
    this.overshirtMesh = null;

    this.neckGapTelemetry = { sideMm: 2.36, midMm: 16.17 };

    if (bodyMesh) {
      const pos = bodyMesh.getVerticesData(VertexBuffer.PositionKind);
      const jIdx = bodyMesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
      const jW = bodyMesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
      const armIndices = new Set();
      if (biomech?.skeleton) {
        biomech.skeleton.bones.forEach((b, idx) => {
          if (b.name.includes("Arm") || b.name.includes("Hand")) armIndices.add(idx);
        });
      }
      const armWeightAt = (vi) => {
        if (!jIdx || !jW) return 0;
        let w = 0;
        for (let k = 0; k < 4; k++) {
          if (armIndices.has(jIdx[vi * 4 + k])) w += jW[vi * 4 + k];
        }
        return w;
      };

      this.leggingsMesh = buildSkinnedGarmentFromBody(
        scene,
        bodyMesh,
        biomech,
        uniformState,
        "Boutique_SeamlessLeggings",
        (x, y, _z, vi) => Math.max(0.14 - y, y - 0.992, (armWeightAt(vi) - 0.10) * 0.25, Math.abs(x) - 0.235),
        () => 0.0048,
        { rgb: [38, 42, 54], roughness: 0.58, sheenIntensity: 0.36, sheenColor: new Color3(0.24, 0.27, 0.36), followTouch: true }
      );
      this.cropTeeMesh = buildSkinnedGarmentFromBody(
        scene,
        bodyMesh,
        biomech,
        uniformState,
        "Boutique_CropTee",
        (x, y, z, vi) => {
          const neckCut = z > 0.01 ? 1.305 + 0.095 * smoothstep01(0.045, 0.105, Math.abs(x)) : 1.365 + 0.04 * smoothstep01(0.04, 0.10, Math.abs(x));
          return Math.max(1.105 - y, y - neckCut, (armWeightAt(vi) - 0.18) * 0.25, Math.abs(x) - 0.245);
        },
        () => 0.0056,
        { rgb: [232, 224, 218], roughness: 0.84, sheenIntensity: 0.25, sheenColor: new Color3(0.85, 0.82, 0.80), followTouch: true, nedoNeckGap: true }
      );
      this.wideTrousersMesh = buildSkinnedGarmentFromBody(
        scene,
        bodyMesh,
        biomech,
        uniformState,
        "Boutique_WideTrousers",
        (x, y, _z, vi) => Math.max(0.095 - y, y - 1.010, (armWeightAt(vi) - 0.08) * 0.25, Math.abs(x) - 0.24),
        (_x, y) => 0.0042 + Math.max(0, 0.85 - y) * 0.022,
        { rgb: [204, 186, 162], roughness: 0.72, sheenIntensity: 0.30, sheenColor: new Color3(0.75, 0.68, 0.58), followTouch: true }
      );
      this.silkHalterMesh = buildSkinnedGarmentFromBody(
        scene,
        bodyMesh,
        biomech,
        uniformState,
        "Boutique_SilkHalter",
        (x, y, z, vi) => {
          const halterNeck = 1.248 + 0.155 * smoothstep01(0.022, 0.078, Math.abs(x));
          const topLim = z > -0.02 ? halterNeck : 1.235;
          return Math.max(1.124 - y, y - topLim, (armWeightAt(vi) - 0.12) * 0.25, Math.abs(x) - 0.148);
        },
        () => 0.0042,
        { rgb: [168, 52, 68], roughness: 0.32, sheenIntensity: 0.68, sheenColor: new Color3(0.95, 0.38, 0.48), followTouch: true, nedoNeckGap: true }
      );
      this.overshirtMesh = buildSkinnedGarmentFromBody(
        scene,
        bodyMesh,
        biomech,
        uniformState,
        "Boutique_Overshirt",
        (x, y, z, vi) => {
          const frontPlacketCut = z > 0.068 && y < 1.33 ? 0.052 - Math.abs(x) : -0.05;
          return Math.max(0.965 - y, y - 1.435, frontPlacketCut, (armWeightAt(vi) - 0.35) * 0.15, Math.abs(x) - 0.31);
        },
        () => 0.0076,
        { rgb: [215, 224, 232], roughness: 0.78, sheenIntensity: 0.28, sheenColor: new Color3(0.82, 0.88, 0.94), followTouch: true, nedoNeckGap: true }
      );
      void pos;
    }

    const hipsTn = biomech.tnByName.get("mixamorigHips");
    this.skirtSim = hipsTn ? new ClothSkirtSim(scene, hipsTn, biomech, { uniformState }) : null;
    if (this.skirtSim) this.skirtSim.setVisible(false);

    this.activeLook = "skinfit";
    this.activeSwatch = "charcoal";
    this.activePrint = "ribbed";
    this.swatchColor("charcoal");
    this.setPrintMode("ribbed");
    this.setLook("skinfit");
  }

  setPrintMode(printKey) {
    const map = { ribbed: 0, lace: 1, mesh: 2, holo: 3 };
    this.activePrint = printKey in map ? printKey : "ribbed";
    if (this.uniformState?.markVal) {
      this.uniformState.markVal.z = map[this.activePrint];
    }
    if (this.skinfitMat?.sheen) {
      this.skinfitMat.sheen.intensity = this.activePrint === "holo" ? 0.68 : this.activePrint === "lace" ? 0.44 : 0.36;
    }
  }

  swatchColor(swatchKey) {
    const sw = SKINFIT_SWATCHES[swatchKey] || SKINFIT_SWATCHES.charcoal;
    this.activeSwatch = swatchKey;
    if (this.skinfitMat) {
      this.skinfitMat.albedoColor = sw.albedoTint.clone();
      if (this.skinfitMat.sheen) {
        this.skinfitMat.sheen.color = sw.sheen.clone();
      }
    }
  }

  setLook(lookId) {
    this.activeLook = lookId;
    this.biomech.garmentType = lookId;
    if (this.havok?.natupy) {
      this.havok.natupy.setCondition(lookId);
    }

    const showBra = lookId === "skinfit" || lookId === "bra_leggings" || lookId === "bralette_shorts" || lookId === "overshirt";
    const showShorts = lookId === "skinfit" || lookId === "bralette_shorts" || lookId === "overshirt";

    if (this.braMesh) this.braMesh.setEnabled(showBra);
    if (this.shortsMesh) this.shortsMesh.setEnabled(showShorts);
    if (this.leggingsMesh) this.leggingsMesh.setEnabled(lookId === "bra_leggings");
    if (this.cropTeeMesh) this.cropTeeMesh.setEnabled(lookId === "crop_skirt");
    if (this.skirtSim) this.skirtSim.setVisible(lookId === "crop_skirt");
    if (this.wideTrousersMesh) this.wideTrousersMesh.setEnabled(lookId === "silk_trousers");
    if (this.silkHalterMesh) this.silkHalterMesh.setEnabled(lookId === "silk_trousers");
    if (this.overshirtMesh) this.overshirtMesh.setEnabled(lookId === "overshirt");

    if (lookId === "bralette_shorts") {
      this.swatchColor("crimson");
    } else if (lookId === "skinfit" || lookId === "overshirt") {
      this.swatchColor(this.activeSwatch || "charcoal");
    }
  }

  _stepNeDoNeckGap(dt, elapsed) {
    const looseTop =
      this.cropTeeMesh?.isEnabled() ? this.cropTeeMesh :
      this.silkHalterMesh?.isEnabled() ? this.silkHalterMesh :
      this.overshirtMesh?.isEnabled() ? this.overshirtMesh :
      null;

    // Estimate forward thorax lean from Spine2 world pitch & gait acceleration
    const sp2 = this.biomech?.tnByName?.get("mixamorigSpine2");
    let torsoLean = 0.25;
    if (sp2) {
      sp2.computeWorldMatrix(false);
      const wm = sp2.getWorldMatrix();
      // Local +Z forward axis Y component tells forward bend pitch toward ground
      const fwdY = wm.m[9];
      torsoLean = Math.max(0, Math.min(1.0, -fwdY * 1.45 + 0.22));
    }

    const bustBounceZ = (this.havok?.telemetry?.bustLZ || 0) * 0.5 + (this.havok?.telemetry?.bustRZ || 0) * 0.5;
    // Calibration inspired by Zack Z / NeDO: 2.36 mm flat at side straps vs ~16.17 mm active slack center bridge
    const sideMm = 2.36 + Math.sin(elapsed * 2.1) * 0.08;
    const baseTargetMm = looseTop ? 10.6 + torsoLean * 5.8 + Math.max(-2.5, Math.min(4.2, bustBounceZ * 260)) : 2.85 + torsoLean * 1.4;
    this.neckGapTelemetry.sideMm = +sideMm.toFixed(2);

    if (!looseTop?._nedoMeta) {
      this.neckGapTelemetry.midMm = +baseTargetMm.toFixed(2);
      return;
    }

    const meta = looseTop._nedoMeta;
    const safeDt = Math.max(0.002, Math.min(0.035, dt));
    const targetGap = baseTargetMm * 0.001;
    const omega = 17.0;
    const zeta = 0.34;
    const acc = (targetGap - meta.gapCur) * (omega * omega) - meta.gapVel * (2 * zeta * omega);
    meta.gapVel += acc * safeDt;
    meta.gapCur = Math.max(0.0022, Math.min(0.022, meta.gapCur + meta.gapVel * safeDt)); // intra-iteration non-penetration >= 2.2mm
    this.neckGapTelemetry.midMm = +(meta.gapCur * 1000).toFixed(2);

    const posBuf = looseTop.getVerticesData(VertexBuffer.PositionKind);
    if (!posBuf) return;
    const sideGapDelta = sideMm * 0.001 - 0.00236;
    const midGapDelta = meta.gapCur - 0.0042;
    for (let k = 0; k < meta.indices.length; k++) {
      const vi = meta.indices[k];
      const mw = meta.midW[k];
      const sw = meta.sideW[k];
      const shift = Math.max(0.0, mw * midGapDelta + sw * sideGapDelta);
      const vi3 = vi * 3;
      posBuf[vi3 + 0] = meta.basePos[vi3 + 0] + meta.baseNorm[vi3 + 0] * shift;
      posBuf[vi3 + 1] = meta.basePos[vi3 + 1] + meta.baseNorm[vi3 + 1] * shift - mw * Math.max(0, midGapDelta) * 0.25;
      posBuf[vi3 + 2] = meta.basePos[vi3 + 2] + Math.max(0, meta.baseNorm[vi3 + 2]) * shift + mw * midGapDelta * 0.45;
    }
    looseTop.updateVerticesData(VertexBuffer.PositionKind, posBuf, false, false);
  }

  update(dt, elapsed) {
    if (this.skirtSim) {
      const windX = Math.sin(elapsed * 2.1) * 1.1;
      this.skirtSim.step(dt, this.havok.getColliderCapsules(), windX);
    }
    this._stepNeDoNeckGap(dt, elapsed);
    if (this.havok?.telemetry) {
      this.havok.telemetry.neckGap = this.neckGapTelemetry;
    }
  }
}
