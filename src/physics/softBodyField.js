import * as THREE from 'three/webgpu';
import {
  dot,
  exp,
  float,
  max,
  positionLocal,
  smoothstep,
  uniform,
} from 'three/tsl';

/**
 * Creates shared TSL GPU uniforms for localized filament-style soft-body touch
 * deformation plus 3-axis anatomical bust, glute, and thigh spring inertia.
 */
export function createSoftBodyUniforms() {
  return {
    touchOrigin: uniform(new THREE.Vector3(0, 1.2, 0.14)),
    touchDisp: uniform(new THREE.Vector3(0, 0, 0)),
    touchNormal: uniform(new THREE.Vector3(0, 0, 1)),
    touchRadius: uniform(0.115),
    chestCenter: uniform(new THREE.Vector3(0, 1.21, 0.12)),
    chestInertia: uniform(new THREE.Vector3(0, 0, 0)),
    gluteCenter: uniform(new THREE.Vector3(0, 0.84, -0.10)),
    gluteInertia: uniform(new THREE.Vector3(0, 0, 0)),
    thighCenter: uniform(new THREE.Vector3(0, 0.65, 0.0)),
    thighInertia: uniform(new THREE.Vector3(0, 0, 0)),
  };
}

/**
 * Attaches real-time post-skinning soft-tissue deformation to skin and conforming
 * garment NodeMaterials so skin and tight fabric move in exact lockstep.
 */
export function attachSoftBodyPositionNode(material, u) {
  if (!material || !u) return material;

  // 1. Localized pointer touch push/pull + volume-preserving peripheral flesh cushion
  const diffT = positionLocal.sub(u.touchOrigin);
  const d2T = dot(diffT, diffT);
  const r2T = max(float(0.0005), u.touchRadius.mul(u.touchRadius));
  const wTouch = exp(d2T.negate().div(r2T));

  const inward = max(float(0.0), dot(u.touchDisp, u.touchNormal).negate());
  const ringWeight = max(float(0.0), exp(d2T.negate().div(r2T.mul(3.1))).sub(wTouch));
  const touchBulge = u.touchNormal.mul(ringWeight.mul(inward).mul(0.62));
  const totalTouch = u.touchDisp.mul(wTouch).add(touchBulge);

  // 2. Bust 3-axis inertia lag (amplitude scaled dynamically by bra support)
  const dC = positionLocal.sub(u.chestCenter);
  const chestFront = smoothstep(float(-0.045), float(0.045), dC.z);
  const wC = exp(dot(dC, dC).negate().div(float(0.145 * 0.145))).mul(chestFront);
  const totalChest = u.chestInertia.mul(wC);

  // 3. Glute 3-axis inertia lag (amplitude modulated by leggings vs shorts)
  const dG = positionLocal.sub(u.gluteCenter);
  const gluteBack = smoothstep(float(0.045), float(-0.045), dG.z);
  const wG = exp(dot(dG, dG).negate().div(float(0.195 * 0.195))).mul(gluteBack);
  const totalGlute = u.gluteInertia.mul(wG);

  // 4. Thigh soft-tissue jiggle (modulated by leg compression & impact)
  const dL = positionLocal.sub(u.thighCenter);
  const wL = exp(dot(dL, dL).negate().div(float(0.21 * 0.21)));
  const totalThigh = u.thighInertia.mul(wL);

  material.positionNode = positionLocal
    .add(totalTouch)
    .add(totalChest)
    .add(totalGlute)
    .add(totalThigh);

  return material;
}
