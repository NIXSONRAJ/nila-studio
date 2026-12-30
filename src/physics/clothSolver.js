import * as THREE from 'three/webgpu';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _curPos = new THREE.Vector3();
const _curQuat = new THREE.Quaternion();
const _restW = new THREE.Vector3();
const _restQInv = new THREE.Quaternion();
const _rel = new THREE.Vector3();

/**
 * Real-time XPBD / Position-Based Dynamics Cloth Mesh with:
 *  - Structural stretch, shear, and bending distance constraints
 *  - Bone-anchored waist / shoulder pinning (following live pose + body scale/morphs)
 *  - Rapier capsule collision + floor collision + skin friction
 *  - Wind aerodynamics & follow-through inertia
 *  - Interactive pointer touch-grab & fabric tension heatmap computation
 */
export class ClothSimulationMesh {
  constructor({
    id,
    name,
    geometry,
    material,
    anchorInfos, // [{ vertexIndex, boneName, localOffset, pinned }]
    animTargets = [], // [{ vertexIndex, boneName, boneName2?, blend?, weight }]
    stretchCompliance = 0.0004,
    bendCompliance = 0.018,
    damping = 0.965,
    mass = 1.0,
    collisionMargin = 0.011,
    seamPairs = [],
    extraConstraints = [],
  }) {
    this.id = id;
    this.name = name;
    this.geometry = geometry;
    this.material = material;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = `cloth_${id}`;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;

    const posAttr = geometry.getAttribute('position');
    this.vertCount = posAttr.count;
    this.pos = new Float32Array(posAttr.array);
    this.prevPos = new Float32Array(posAttr.array);
    this.restPos = new Float32Array(posAttr.array);
    this.invMass = new Float32Array(this.vertCount);
    this.invMass.fill(1.0 / Math.max(0.1, mass));

    this.anchorInfos = anchorInfos || [];
    this.anchorMap = new Map();
    for (const a of this.anchorInfos) {
      this.anchorMap.set(a.vertexIndex, a);
      if (a.pinned) {
        this.invMass[a.vertexIndex] = 0.0;
      }
    }

    this.animTargets = animTargets || [];
    this.animTargetPos = new Float32Array(this.vertCount * 3);
    this.animWeights = new Float32Array(this.vertCount);
    for (const t of this.animTargets) {
      if (t.vertexIndex >= 0 && t.vertexIndex < this.vertCount) {
        this.animWeights[t.vertexIndex] = Math.max(this.animWeights[t.vertexIndex], t.weight ?? 0.14);
      }
    }
    this._boneCache = new Map();

    this.stretchCompliance = stretchCompliance;
    this.bendCompliance = bendCompliance;
    this.damping = damping;
    this.collisionMargin = collisionMargin;
    this.seamPairs = seamPairs || [];
    this.extraConstraints = extraConstraints || [];

    this.stretchConstraints = []; // [i0, i1, restLen]
    this.bendConstraints = []; // [i0, i1, restLen]
    this._buildConstraints();

    // Strain vertex color buffer for heatmap toggle
    this.strainColors = new Float32Array(this.vertCount * 3);
    this.strainColors.fill(1.0);
    geometry.setAttribute('color', new THREE.BufferAttribute(this.strainColors, 3));
    this.showStrainHeatmap = false;
    this.meanStrain = 0.08;

    // Interactive pointer grab state
    this.grabbedIndex = -1;
    this.grabTarget = new THREE.Vector3();
    this.grabRadius = 0.095;
    this.grabWeights = [];
  }

  _weldSeams() {
    for (let k = 0; k < this.seamPairs.length; k++) {
      const [a, b] = this.seamPairs[k];
      if (this.invMass[a] === 0 && this.invMass[b] === 0) continue;
      const a3 = a * 3, b3 = b * 3;
      const mx = (this.pos[a3] + this.pos[b3]) * 0.5;
      const my = (this.pos[a3 + 1] + this.pos[b3 + 1]) * 0.5;
      const mz = (this.pos[a3 + 2] + this.pos[b3 + 2]) * 0.5;
      this.pos[a3] = mx; this.pos[a3 + 1] = my; this.pos[a3 + 2] = mz;
      this.pos[b3] = mx; this.pos[b3 + 1] = my; this.pos[b3 + 2] = mz;
    }
  }

  _buildConstraints() {
    const idx = this.geometry.getIndex();
    if (!idx) return;
    const arr = idx.array;
    const edgeSet = new Set();
    const adj = Array.from({ length: this.vertCount }, () => new Set());

    const addEdge = (a, b, list) => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}_${hi}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      const dx = this.restPos[lo * 3] - this.restPos[hi * 3];
      const dy = this.restPos[lo * 3 + 1] - this.restPos[hi * 3 + 1];
      const dz = this.restPos[lo * 3 + 2] - this.restPos[hi * 3 + 2];
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-5) {
        list.push([lo, hi, len]);
        adj[lo].add(hi);
        adj[hi].add(lo);
      }
    };

    for (let t = 0; t < arr.length; t += 3) {
      const a = arr[t], b = arr[t + 1], c = arr[t + 2];
      addEdge(a, b, this.stretchConstraints);
      addEdge(b, c, this.stretchConstraints);
      addEdge(c, a, this.stretchConstraints);
    }

    for (const [a, b, len] of this.extraConstraints) {
      if (a >= 0 && b >= 0 && a < this.vertCount && b < this.vertCount) {
        this.stretchConstraints.push([a, b, len]);
      }
    }

    // 2-hop bending constraints
    const bendSet = new Set();
    for (let i = 0; i < this.vertCount; i++) {
      const n1s = Array.from(adj[i]);
      for (const n1 of n1s) {
        for (const n2 of adj[n1]) {
          if (n2 <= i || adj[i].has(n2)) continue;
          const key = `${i}_${n2}`;
          if (bendSet.has(key)) continue;
          bendSet.add(key);
          const dx = this.restPos[i * 3] - this.restPos[n2 * 3];
          const dy = this.restPos[i * 3 + 1] - this.restPos[n2 * 3 + 1];
          const dz = this.restPos[i * 3 + 2] - this.restPos[n2 * 3 + 2];
          const len = Math.hypot(dx, dy, dz);
          if (len > 1e-5 && len < 0.25) {
            this.bendConstraints.push([i, n2, len]);
          }
        }
      }
    }
  }

  reset(rig, bodyScaleVec, bodyParams) {
    this._syncAnchors(rig, bodyScaleVec, bodyParams, true);
    const hipsName = this.anchorInfos?.[0]?.boneName || 'mixamorigHips';
    for (let i = 0; i < this.vertCount; i++) {
      const anchor = this.anchorMap.get(i);
      if (anchor?.pinned) continue;
      const i3 = i * 3;
      if (this.animWeights[i] > 0) {
        this.pos[i3] = this.animTargetPos[i3];
        this.pos[i3 + 1] = this.animTargetPos[i3 + 1];
        this.pos[i3 + 2] = this.animTargetPos[i3 + 2];
      } else if (rig.getBone(hipsName)) {
        this._transformVertexByBone(i, hipsName, rig, bodyScaleVec, bodyParams, _rel);
        this.pos[i3] = _rel.x;
        this.pos[i3 + 1] = _rel.y;
        this.pos[i3 + 2] = _rel.z;
      } else {
        this.pos[i3] = this.restPos[i3] * bodyScaleVec.x;
        this.pos[i3 + 1] = this.restPos[i3 + 1] * bodyScaleVec.y;
        this.pos[i3 + 2] = this.restPos[i3 + 2] * bodyScaleVec.z;
      }
      this.prevPos[i3] = this.pos[i3];
      this.prevPos[i3 + 1] = this.pos[i3 + 1];
      this.prevPos[i3 + 2] = this.pos[i3 + 2];
    }
    this._commitGeometry();
  }

  startGrab(worldPoint) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.vertCount; i++) {
      if (this.invMass[i] === 0) continue;
      const i3 = i * 3;
      const dx = this.pos[i3] - worldPoint.x;
      const dy = this.pos[i3 + 1] - worldPoint.y;
      const dz = this.pos[i3 + 2] - worldPoint.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best < 0) return false;
    this.grabbedIndex = best;
    this.grabTarget.copy(worldPoint);
    this.grabWeights = [];

    const gx = this.pos[best * 3];
    const gy = this.pos[best * 3 + 1];
    const gz = this.pos[best * 3 + 2];
    const r2 = this.grabRadius * this.grabRadius;
    for (let i = 0; i < this.vertCount; i++) {
      if (this.invMass[i] === 0) continue;
      const i3 = i * 3;
      const d2 = (this.pos[i3] - gx) ** 2 + (this.pos[i3 + 1] - gy) ** 2 + (this.pos[i3 + 2] - gz) ** 2;
      if (d2 < r2) {
        const w = 1.0 - Math.sqrt(d2) / this.grabRadius;
        this.grabWeights.push([i, w * w]);
      }
    }
    return true;
  }

  moveGrab(worldPoint) {
    this.grabTarget.copy(worldPoint);
  }

  endGrab() {
    this.grabbedIndex = -1;
    this.grabWeights = [];
  }

  setStrainHeatmap(enabled) {
    this.showStrainHeatmap = enabled;
    this.material.vertexColors = enabled;
    this.material.needsUpdate = true;
  }

  _getBoneXform(boneName, rig, bodyScaleVec) {
    let cached = this._boneCache.get(boneName);
    if (cached) return cached;
    const bone = rig.getBone(boneName);
    const restW = rig.restWorldPos.get(boneName);
    const restQ = rig.restWorldQuats.get(boneName);
    if (!bone || !restW || !restQ) return null;
    cached = {
      curPos: bone.getWorldPosition(new THREE.Vector3()),
      curQuat: bone.getWorldQuaternion(new THREE.Quaternion()),
      restWScaled: restW.clone().multiplyScalar(bodyScaleVec.y),
      restQInv: restQ.clone().invert(),
    };
    this._boneCache.set(boneName, cached);
    return cached;
  }

  _transformVertexByBone(vi, boneName, rig, bodyScaleVec, bodyParams, out) {
    const i3 = vi * 3;
    const rx = this.restPos[i3];
    const ry = this.restPos[i3 + 1];
    const rz = this.restPos[i3 + 2];

    let radX = 1.0;
    let radZ = 1.0;
    if (ry >= 0.56 && ry < 0.78) {
      const thighW = 1.0 - Math.abs(ry - 0.67) / 0.12;
      radX = 1.0 + bodyParams.thighFullness * 0.06 * Math.max(0, thighW);
      radZ = 1.0 + bodyParams.thighFullness * 0.05 * Math.max(0, thighW);
    } else if (ry > 0.96 && ry < 1.13) {
      radX = 1.0 - bodyParams.waistPinch * 0.12;
      radZ = 1.0 - bodyParams.waistPinch * 0.06;
    } else if (ry >= 0.78 && ry <= 0.96) {
      radX = 1.0 + bodyParams.hipWidth * 0.12;
      radZ = 1.0 + bodyParams.gluteFlow * 0.08;
    } else if (ry >= 1.13) {
      radX = 1.0 + bodyParams.shoulders * 0.08;
      radZ = 1.0 + bodyParams.bustVolume * 0.08;
    }

    _v2.set(rx * radX * bodyScaleVec.x, ry * bodyScaleVec.y, rz * radZ * bodyScaleVec.z);
    const xf = this._getBoneXform(boneName, rig, bodyScaleVec);
    if (xf) {
      out
        .copy(_v2)
        .sub(xf.restWScaled)
        .applyQuaternion(xf.restQInv)
        .applyQuaternion(xf.curQuat)
        .add(xf.curPos);
      return true;
    }
    out.copy(_v2);
    return false;
  }

  _syncAnchors(rig, bodyScaleVec, bodyParams, snapPrev = false) {
    this._boneCache.clear();
    for (const a of this.anchorInfos) {
      if (!a.pinned) continue;
      if (!this._transformVertexByBone(a.vertexIndex, a.boneName, rig, bodyScaleVec, bodyParams, _rel)) continue;
      const i3 = a.vertexIndex * 3;
      this.pos[i3] = _rel.x;
      this.pos[i3 + 1] = _rel.y;
      this.pos[i3 + 2] = _rel.z;
      if (snapPrev) {
        this.prevPos[i3] = _rel.x;
        this.prevPos[i3 + 1] = _rel.y;
        this.prevPos[i3 + 2] = _rel.z;
      }
    }

    for (let k = 0; k < this.animTargets.length; k++) {
      const t = this.animTargets[k];
      const i3 = t.vertexIndex * 3;
      if (!this._transformVertexByBone(t.vertexIndex, t.boneName, rig, bodyScaleVec, bodyParams, _rel)) continue;
      if (t.boneName2 && t.blend > 0) {
        if (this._transformVertexByBone(t.vertexIndex, t.boneName2, rig, bodyScaleVec, bodyParams, _v)) {
          _rel.lerp(_v, t.blend);
        }
      }
      this.animTargetPos[i3] = _rel.x;
      this.animTargetPos[i3 + 1] = _rel.y;
      this.animTargetPos[i3 + 2] = _rel.z;
    }
  }

  step(dt, timeSec, rig, rapierWorld, bodyParams, options = {}) {
    if (!this.mesh.visible) return;
    const clampedDt = Math.min(0.020, Math.max(0.004, dt));
    const substeps = 10;
    const subDt = clampedDt / substeps;
    const hScale = bodyParams.heightCm / 164.3;
    const scaleVec = _scaleVec.set(hScale, hScale, hScale);

    const windEnabled = Boolean(options.windEnabled);
    const stretchability = options.stretchability ?? 0.45; // 0..1
    const stiffnessFactor = options.stiffness ?? 0.50; // 0..1

    const dynStretchComp = this.stretchCompliance * (0.04 + stretchability * 0.35);
    const dynBendComp = this.bendCompliance * (0.65 - stiffnessFactor * 0.48);

    this._syncAnchors(rig, scaleVec, bodyParams, false);

    // Wind force vector
    const windX = windEnabled ? Math.sin(timeSec * 2.1) * 1.4 + 0.7 : 0.0;
    const windZ = windEnabled ? Math.cos(timeSec * 1.7) * 1.0 + 0.4 : 0.0;
    const maxStep = 0.016;
    const effMargin = Math.max(this.collisionMargin, 0.009);
    const animGain = 0.22 + stiffnessFactor * 0.22;

    for (let s = 0; s < substeps; s++) {
      // 1. Predict positions (Verlet + Gravity + Wind + Damping + Soft AnimDrive)
      for (let i = 0; i < this.vertCount; i++) {
        if (this.invMass[i] === 0) continue;
        const i3 = i * 3;
        let vx = (this.pos[i3] - this.prevPos[i3]) * this.damping;
        let vy = (this.pos[i3 + 1] - this.prevPos[i3 + 1]) * this.damping;
        let vz = (this.pos[i3 + 2] - this.prevPos[i3 + 2]) * this.damping;

        const vMag = Math.hypot(vx, vy, vz);
        if (vMag > maxStep) {
          const sc = maxStep / vMag;
          vx *= sc;
          vy *= sc;
          vz *= sc;
        }

        this.prevPos[i3] = this.pos[i3];
        this.prevPos[i3 + 1] = this.pos[i3 + 1];
        this.prevPos[i3 + 2] = this.pos[i3 + 2];

        const flutter = windEnabled ? Math.sin(timeSec * 6.5 + this.pos[i3 + 1] * 8.0 + this.pos[i3] * 6.0) * 0.55 : 0;
        let nx = this.pos[i3] + vx + (windX + flutter) * subDt * subDt;
        let ny = this.pos[i3 + 1] + vy - 9.81 * subDt * subDt;
        let nz = this.pos[i3 + 2] + vz + (windZ + flutter * 0.6) * subDt * subDt;

        const aw = this.animWeights[i];
        if (aw > 0) {
          const pull = Math.min(0.42, aw * animGain);
          nx += (this.animTargetPos[i3] - nx) * pull;
          ny += (this.animTargetPos[i3 + 1] - ny) * pull;
          nz += (this.animTargetPos[i3 + 2] - nz) * pull;
        }

        this.pos[i3] = nx;
        this.pos[i3 + 1] = ny;
        this.pos[i3 + 2] = nz;
      }

      // Apply user touch-grab attraction
      if (this.grabbedIndex >= 0 && this.grabWeights.length > 0) {
        const gIdx3 = this.grabbedIndex * 3;
        const dxG = this.grabTarget.x - this.pos[gIdx3];
        const dyG = this.grabTarget.y - this.pos[gIdx3 + 1];
        const dzG = this.grabTarget.z - this.pos[gIdx3 + 2];
        for (const [vi, w] of this.grabWeights) {
          const v3 = vi * 3;
          this.pos[v3] += dxG * w * 0.42;
          this.pos[v3 + 1] += dyG * w * 0.42;
          this.pos[v3 + 2] += dzG * w * 0.42;
        }
      }

      // 2. XPBD Stretch constraints
      const alphaS = dynStretchComp / (subDt * subDt);
      for (let k = 0; k < this.stretchConstraints.length; k++) {
        const [a, b, restLen] = this.stretchConstraints[k];
        const w1 = this.invMass[a];
        const w2 = this.invMass[b];
        const wSum = w1 + w2;
        if (wSum <= 0) continue;

        const a3 = a * 3, b3 = b * 3;
        const dx = this.pos[b3] - this.pos[a3];
        const dy = this.pos[b3 + 1] - this.pos[a3 + 1];
        const dz = this.pos[b3 + 2] - this.pos[a3 + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) continue;

        const targetLen = restLen * hScale;
        const C = len - targetLen;
        const corr = C / (len * (wSum + alphaS));

        if (w1 > 0) {
          this.pos[a3] += dx * corr * w1;
          this.pos[a3 + 1] += dy * corr * w1;
          this.pos[a3 + 2] += dz * corr * w1;
        }
        if (w2 > 0) {
          this.pos[b3] -= dx * corr * w2;
          this.pos[b3 + 1] -= dy * corr * w2;
          this.pos[b3 + 2] -= dz * corr * w2;
        }
      }

      // 3. XPBD Bending constraints
      const alphaB = dynBendComp / (subDt * subDt);
      for (let k = 0; k < this.bendConstraints.length; k++) {
        const [a, b, restLen] = this.bendConstraints[k];
        const w1 = this.invMass[a];
        const w2 = this.invMass[b];
        const wSum = w1 + w2;
        if (wSum <= 0) continue;

        const a3 = a * 3, b3 = b * 3;
        const dx = this.pos[b3] - this.pos[a3];
        const dy = this.pos[b3 + 1] - this.pos[a3 + 1];
        const dz = this.pos[b3 + 2] - this.pos[a3 + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) continue;

        const targetLen = restLen * hScale;
        const C = len - targetLen;
        const corr = C / (len * (wSum + alphaB));

        if (w1 > 0) {
          this.pos[a3] += dx * corr * w1;
          this.pos[a3 + 1] += dy * corr * w1;
          this.pos[a3 + 2] += dz * corr * w1;
        }
        if (w2 > 0) {
          this.pos[b3] -= dx * corr * w2;
          this.pos[b3 + 1] -= dy * corr * w2;
          this.pos[b3 + 2] -= dz * corr * w2;
        }
      }

      // 4. Body & Rapier capsule collisions with skin friction
      for (let i = 0; i < this.vertCount; i++) {
        if (this.invMass[i] === 0) continue;
        const i3 = i * 3;
        _n.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
        const oldX = _n.x, oldY = _n.y, oldZ = _n.z;
        rapierWorld.resolveParticleCollision(_n, effMargin);
        if (_n.x !== oldX || _n.y !== oldY || _n.z !== oldZ) {
          this.pos[i3] = _n.x;
          this.pos[i3 + 1] = _n.y;
          this.pos[i3 + 2] = _n.z;
          this.prevPos[i3] += (_n.x - oldX) * 0.45 + (this.pos[i3] - this.prevPos[i3]) * 0.16;
          this.prevPos[i3 + 1] += (_n.y - oldY) * 0.45;
          this.prevPos[i3 + 2] += (_n.z - oldZ) * 0.45 + (this.pos[i3 + 2] - this.prevPos[i3 + 2]) * 0.16;
        }
      }
      this._weldSeams();
    }

    // Final non-penetration pass so no frame renders inside bust/glute/thigh colliders
    for (let i = 0; i < this.vertCount; i++) {
      if (this.invMass[i] === 0) continue;
      const i3 = i * 3;
      _n.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
      rapierWorld.resolveParticleCollision(_n, effMargin);
      this.pos[i3] = _n.x;
      this.pos[i3 + 1] = _n.y;
      this.pos[i3 + 2] = _n.z;
    }
    this._weldSeams();

    // 5. Compute live strain for Moment Scale & heatmap
    let strainSum = 0;
    const vStrain = new Float32Array(this.vertCount);
    const vCount = new Uint16Array(this.vertCount);
    for (let k = 0; k < this.stretchConstraints.length; k++) {
      const [a, b, restLen] = this.stretchConstraints[k];
      const a3 = a * 3, b3 = b * 3;
      const len = Math.hypot(this.pos[b3] - this.pos[a3], this.pos[b3 + 1] - this.pos[a3 + 1], this.pos[b3 + 2] - this.pos[a3 + 2]);
      const st = Math.abs(len / (restLen * hScale) - 1.0);
      strainSum += st;
      vStrain[a] += st;
      vStrain[b] += st;
      vCount[a]++;
      vCount[b]++;
    }
    this.meanStrain = this.stretchConstraints.length ? strainSum / this.stretchConstraints.length : 0;

    if (this.showStrainHeatmap) {
      for (let i = 0; i < this.vertCount; i++) {
        const s = vCount[i] ? Math.min(1, (vStrain[i] / vCount[i]) * 8.0) : 0;
        const i3 = i * 3;
        // Cool cream -> warm gold -> crimson tension
        this.strainColors[i3] = 0.25 + 0.75 * Math.min(1, s * 1.6);
        this.strainColors[i3 + 1] = 0.75 - 0.55 * s;
        this.strainColors[i3 + 2] = 0.45 * (1 - s);
      }
      this.geometry.getAttribute('color').needsUpdate = true;
    }

    this._commitGeometry();
  }

  _commitGeometry() {
    const posAttr = this.geometry.getAttribute('position');
    posAttr.array.set(this.pos);
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
