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
  uniform,
  vec3,
} from 'three/tsl';

export function upgradeCharacterMaterials(root, options = {}) {
  const uniforms = {
    sssStrength: uniform(options.sssStrength ?? 0.16),
    poreStrength: uniform(options.poreStrength ?? 1.25),
    peachFuzz: uniform(options.peachFuzz ?? 0.36),
    sweatSheen: uniform(options.sweatSheen ?? 0.12),
    keyLightDir: uniform(new THREE.Vector3(0.45, 0.72, 0.55).normalize()),
  };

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
        roughness: 0.94,
        metalness: 0.0,
        sheen: uniforms.peachFuzz.value,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color('#fff0dd'),
        clearcoat: uniforms.sweatSheen.value,
        clearcoatRoughness: 0.28,
        envMapIntensity: 0.55,
        ior: 1.4,
      });

      const N = normalize(normalWorld);
      const L = normalize(uniforms.keyLightDir);
      const V = normalize(positionViewDirection);
      const wrapLight = max(float(0.0), dot(N, L).mul(0.55).add(0.45));
      const backScatter = max(float(0.0), dot(N.negate(), L).mul(0.5).add(0.5));
      const fresnel = pow(max(float(0.0), float(1.0).sub(max(float(0.0), dot(N, V)))), 3.0);
      const sssTint = color('#d9522e');
      const sssMix = wrapLight.mul(0.36).add(backScatter.mul(0.34)).add(fresnel.mul(0.55));
      mat.emissiveNode = sssTint.mul(sssMix).mul(uniforms.sssStrength);

      obj.material = mat;
      skinMat = mat;
    } else if (mName.includes('cornea') || mName.includes('iris')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        roughness: 0.12,
        metalness: 0.0,
        clearcoat: 0.90,
        clearcoatRoughness: 0.03,
        envMapIntensity: 0.48,
        ior: 1.376,
        specularIntensity: 0.9,
      });
      obj.material = mat;
      eyeMats.push(mat);
    } else if (mName.includes('nila long waves')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: new THREE.Color('#ffffff'),
        map: oldMat.map || null,
        normalMap: oldMat.normalMap || null,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.56,
        metalness: 0.0,
        specularIntensity: 0.24,
        sheen: 0.22,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color('#2a1a14'),
        clearcoat: 0.06,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.09,
        transparent: true,
        alphaTest: 0.22,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      obj.material = mat;
      longHairMat = mat;
    } else if (mName.includes('fitted cards')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: new THREE.Color('#141216'),
        map: oldMat.map || null,
        roughness: 0.66,
        metalness: 0.0,
        sheen: 0.14,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color('#261a15'),
        envMapIntensity: 0.18,
        vertexColors: Boolean(obj.geometry.getAttribute('color')),
        transparent: true,
        alphaTest: 0.24,
        side: THREE.DoubleSide,
      });
      obj.material = mat;
      updoHairMat = mat;
    } else if (mName.includes('eyebrows') || mName.includes('lashes')) {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        name: oldMat.name,
        color: oldMat.color ? oldMat.color.clone() : new THREE.Color('#0c0a0a'),
        roughness: mName.includes('lashes') ? 0.36 : 0.68,
        metalness: 0.0,
        transparent: true,
        opacity: oldMat.opacity ?? 0.92,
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
    skinMat,
    eyeMats,
    longHairMat,
    updoHairMat,
    updateSkinParams,
  };
}
