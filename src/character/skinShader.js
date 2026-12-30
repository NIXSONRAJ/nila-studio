import * as THREE from 'three/webgpu';
import {
  color,
  dot,
  float,
  max,
  normalize,
  normalWorld,
  positionViewDirection,
  pow,
  smoothstep,
  uniform,
} from 'three/tsl';
import { attachSoftBodyPositionNode, createSoftBodyUniforms } from '../physics/softBodyField.js';

export function upgradeCharacterMaterials(root, options = {}) {
  const uniforms = {
    sssStrength: uniform(options.sssStrength ?? 0.24),
    poreStrength: uniform(options.poreStrength ?? 0.45),
    peachFuzz: uniform(options.peachFuzz ?? 0.24),
    sweatSheen: uniform(options.sweatSheen ?? 0.16),
    keyLightDir: uniform(new THREE.Vector3(0.45, 0.72, 0.55).normalize()),
  };
  const softBodyUniforms = options.softBodyUniforms || createSoftBodyUniforms();

  let skinMat = null;
  const eyeMats = [];
  let longHairMat = null;
  let updoHairMat = null;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const oldMat = obj.material;
    if (!oldMat) return;
    const mName = (oldMat.name || '').toLowerCase();

    if (mName.includes('character surface')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        normalScale: new THREE.Vector2(uniforms.poreStrength.value, uniforms.poreStrength.value),
        roughnessMap: oldMat.metallicRoughnessMap || oldMat.roughnessMap || null,
        roughness: 1.0,
        metalness: 0.0,
        specularIntensity: 0.72,
        sheen: uniforms.peachFuzz.value,
        sheenRoughness: 0.68,
        sheenColor: new THREE.Color('#ffeedd'),
        clearcoat: uniforms.sweatSheen.value,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.58,
        ior: 1.42,
      });

      // Terminator-only subsurface blood scattering + gentle Fresnel rim glow
      // (keeps deep shadows under jaw, eyelids, nostrils, collarbones naturally modeled!)
      const N = normalize(normalWorld);
      const L = normalize(uniforms.keyLightDir);
      const V = normalize(positionViewDirection);
      const ndl = dot(N, L);
      const terminator = smoothstep(float(-0.36), float(0.22), ndl).mul(
        float(1.0).sub(smoothstep(float(0.08), float(0.70), ndl))
      );
      const grazing = pow(max(float(0.0), float(1.0).sub(max(float(0.0), dot(N, V)))), 3.4);
      const sssTint = color('#c94a2b');
      const sssMix = terminator.mul(0.32).add(grazing.mul(0.28));
      mat.emissiveNode = sssTint.mul(sssMix).mul(uniforms.sssStrength);

      attachSoftBodyPositionNode(mat, softBodyUniforms);

      obj.material = mat;
      skinMat = mat;
    } else if (mName.includes('cornea') || mName.includes('iris')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        roughness: 0.09,
        metalness: 0.0,
        clearcoat: 0.94,
        clearcoatRoughness: 0.03,
        envMapIntensity: 0.52,
        ior: 1.376,
        specularIntensity: 0.95,
      });
      obj.material = mat;
      eyeMats.push(mat);
    } else if (mName.includes('nila long waves')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: new THREE.Color('#ffffff'),
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.72,
        metalness: 0.0,
        specularIntensity: 0.12,
        sheen: 0.08,
        sheenRoughness: 0.62,
        sheenColor: new THREE.Color('#221611'),
        clearcoat: 0.0,
        envMapIntensity: 0.08,
        transparent: true,
        alphaTest: 0.18,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      obj.material = mat;
      longHairMat = mat;
    } else if (mName.includes('fitted cards')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: new THREE.Color('#0e0c0f'),
        map: oldMat.map || null,
        roughness: 0.70,
        metalness: 0.0,
        specularIntensity: 0.14,
        sheen: 0.08,
        sheenRoughness: 0.62,
        sheenColor: new THREE.Color('#221611'),
        envMapIntensity: 0.08,
        vertexColors: Boolean(obj.geometry.getAttribute('color')),
        transparent: true,
        alphaTest: 0.14,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      obj.material = mat;
      updoHairMat = mat;
    } else if (mName.includes('eyebrows') || mName.includes('lashes')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: new THREE.Color('#161211'),
        roughness: mName.includes('lashes') ? 0.34 : 0.62,
        metalness: 0.0,
        vertexColors: Boolean(obj.geometry.getAttribute('color')),
        transparent: true,
        alphaTest: mName.includes('lashes') ? 0.02 : 0.06,
        opacity: oldMat.opacity ?? 0.94,
        side: THREE.DoubleSide,
      });
      obj.material = mat;
    } else if (mName.includes('enamel') || mName.includes('gums')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        roughnessMap: oldMat.metallicRoughnessMap || oldMat.roughnessMap || null,
        roughness: 0.36,
        clearcoat: 0.45,
        clearcoatRoughness: 0.16,
        vertexColors: Boolean(obj.geometry.getAttribute('color')),
        side: THREE.DoubleSide,
      });
      obj.material = mat;
    }
  });

  function updateSkinParams({ sssStrength, poreStrength, peachFuzz, sweatSheen }) {
    if (sssStrength !== undefined) uniforms.sssStrength.value = sssStrength;
    if (poreStrength !== undefined && skinMat) {
      uniforms.poreStrength.value = poreStrength;
      skinMat.normalScale.set(poreStrength, poreStrength);
    }
    if (peachFuzz !== undefined && skinMat) {
      uniforms.peachFuzz.value = peachFuzz;
      skinMat.sheen = peachFuzz;
    }
    if (sweatSheen !== undefined && skinMat) {
      uniforms.sweatSheen.value = sweatSheen;
      skinMat.clearcoat = sweatSheen;
    }
  }

  return {
    uniforms,
    softBodyUniforms,
    skinMat,
    eyeMats,
    longHairMat,
    updoHairMat,
    updateSkinParams,
  };
}
