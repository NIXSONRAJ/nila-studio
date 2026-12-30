import {
  Color3,
  MaterialPluginBase,
  RawTexture,
  ShaderLanguage,
  Texture,
  Vector4,
} from "@babylonjs/core";

/**
 * Generates a high-frequency 512x512 epidermal pore & skin micro-relief texture
 * (RG = micro-normal XY, B = micro-roughness variation, A = pore cavity) for Babylon DetailMap.
 */
export function createSkinDetailTexture(scene) {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Precompute gentle cellular Voronoi-like pore heightfield
  const field = new Float32Array(size * size);
  for (let i = 0; i < field.length; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const s1 = Math.sin(x * 0.42 + y * 0.27) * Math.cos(y * 0.47 - x * 0.22);
    const s2 = Math.sin(x * 0.91 - y * 0.85) * 0.45;
    const pore = Math.pow(Math.max(0, s1 * 0.65 + s2 * 0.35), 2.4);
    const jitter = (rand() - 0.5) * 0.22;
    field[i] = Math.max(-1, Math.min(1, 0.28 - pore * 1.15 + jitter));
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = (y * size + x) * 4;
      const gx = field[y * size + xp] - field[y * size + xm];
      const gy = field[yp * size + x] - field[ym * size + x];
      const h = field[y * size + x];
      // Babylon DetailMap layout: R=diffuse cavity, G=normalY, B=roughness, A=normalX
      data[idx + 0] = Math.max(105, Math.min(155, Math.round(128 + h * 16)));
      data[idx + 1] = Math.max(20, Math.min(235, Math.round(128 - gy * 54)));
      data[idx + 2] = Math.max(96, Math.min(168, Math.round(128 - h * 24)));
      data[idx + 3] = Math.max(20, Math.min(235, Math.round(128 - gx * 54)));
    }
  }

  const tex = RawTexture.CreateRGBATexture(
    data,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  tex.name = "NilaMicroPoreDetail";
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = 22;
  tex.vScale = 22;
  return tex;
}

const SHARED_GLSL_VERT_BODY = /* glsl */ `
  vec3 restP = positionUpdated;
  float lenTouch = length(worldPos.xyz - uNilaTouchPos.xyz);
  float rTouch = max(0.025, uNilaTouchDir.w);
  float tFall = smoothstep(rTouch, 0.0, lenTouch);
  float touchPress = uNilaTouchPos.w;

  // Volume-conserving soft tissue indent + annular rim bulge
  float indentKernel = exp(-pow(lenTouch / (rTouch * 0.42), 2.0));
  float rimKernel = exp(-pow((lenTouch - rTouch * 0.62) / (rTouch * 0.30), 2.0)) * 0.34;
  float softZoneWeight = 0.55
    + 0.45 * smoothstep(1.10, 1.24, restP.y) * smoothstep(0.04, 0.14, restP.z)
    + 0.55 * smoothstep(0.72, 0.89, restP.y) * (1.0 - smoothstep(0.92, 1.02, restP.y)) * smoothstep(-0.02, -0.14, restP.z);
  softZoneWeight = clamp(softZoneWeight * uNilaOptics.w, 0.25, 1.85);

  vec3 pushN = length(uNilaTouchDir.xyz) > 0.01 ? normalize(uNilaTouchDir.xyz) : normalize(vNormalW + vec3(0.0, 0.001, 0.0));
  vec3 touchDisp = pushN * (touchPress * indentKernel * softZoneWeight - touchPress * rimKernel * 0.68 * softZoneWeight);
  touchDisp += uNilaTouchVel.xyz * (tFall * uNilaTouchVel.w * 0.72);

  // Havok soft-body spring inertia mapped anatomically onto bust, glutes, and upper thighs
  float absX = abs(restP.x);
  float bustMask = exp(-0.5 * pow((absX - 0.088) / 0.056, 2.0))
    * exp(-0.5 * pow((restP.y - 1.195) / 0.058, 2.0))
    * smoothstep(0.05, 0.14, restP.z);
  float gluteMask = exp(-0.5 * pow((absX - 0.086) / 0.072, 2.0))
    * exp(-0.5 * pow((restP.y - 0.832) / 0.078, 2.0))
    * smoothstep(-0.03, -0.13, restP.z);
  float thighMask = exp(-0.5 * pow((absX - 0.105) / 0.068, 2.0))
    * smoothstep(0.54, 0.70, restP.y) * (1.0 - smoothstep(0.77, 0.88, restP.y));

  vec3 softInertia = vec3(
    uNilaDynamics.w * sign(restP.x + 1e-4) * thighMask * 0.006,
    uNilaDynamics.y * bustMask + uNilaDynamics.z * (gluteMask * 1.15 + thighMask * 0.72),
    uNilaDynamics.x * bustMask - uNilaDynamics.z * gluteMask * 0.45
  );

  worldPos.xyz += touchDisp + softInertia;
  vPositionW = worldPos.xyz;
  vNilaLocal = restP;

  // Joint flexion compression & skin stretch proxy per region
  float kneeL = smoothstep(0.0, 0.20, restP.x) * exp(-0.5 * pow((restP.y - 0.468) / 0.048, 2.0));
  float kneeR = smoothstep(0.0, -0.20, restP.x) * exp(-0.5 * pow((restP.y - 0.468) / 0.048, 2.0));
  float elbow = smoothstep(0.22, 0.32, absX) * exp(-0.5 * pow((restP.y - 1.142) / 0.052, 2.0));
  float neckMask = exp(-0.5 * pow((restP.y - 1.435) / 0.036, 2.0)) * step(absX, 0.075);

  float bendMag = kneeL * uNilaZones.x + kneeR * uNilaZones.y + elbow * uNilaFlex.z + neckMask * uNilaZones.z;
  float frontCreaseMask = smoothstep(-0.04, 0.04, restP.z) * (elbow + neckMask) + smoothstep(0.04, -0.05, restP.z) * (kneeL + kneeR);
  float patellaStretch = (kneeL * uNilaZones.x + kneeR * uNilaZones.y) * smoothstep(-0.01, 0.06, restP.z);

  vNilaCrease = clamp(bendMag * frontCreaseMask + indentKernel * abs(touchPress) * 32.0, 0.0, 1.35);
  vNilaStretch = clamp(patellaStretch + bustMask * uNilaFlex.w * 0.65 + gluteMask * uNilaFlex.w * 0.85 + thighMask * uNilaFlex.w * 0.55 + tFall * abs(touchPress) * 40.0, 0.0, 1.5);
`;

const SHARED_WGSL_VERT_BODY = /* wgsl */ `
  let restP: vec3f = positionUpdated;
  let lenTouch: f32 = length(worldPos.xyz - uniforms.uNilaTouchPos.xyz);
  let rTouch: f32 = max(0.025, uniforms.uNilaTouchDir.w);
  let tFall: f32 = smoothstep(rTouch, 0.0, lenTouch);
  let touchPress: f32 = uniforms.uNilaTouchPos.w;

  let indentKernel: f32 = exp(-pow(lenTouch / (rTouch * 0.42), 2.0));
  let rimKernel: f32 = exp(-pow((lenTouch - rTouch * 0.62) / (rTouch * 0.30), 2.0)) * 0.34;
  var softZoneWeight: f32 = 0.55
    + 0.45 * smoothstep(1.10, 1.24, restP.y) * smoothstep(0.04, 0.14, restP.z)
    + 0.55 * smoothstep(0.72, 0.89, restP.y) * (1.0 - smoothstep(0.92, 1.02, restP.y)) * smoothstep(-0.02, -0.14, restP.z);
  softZoneWeight = clamp(softZoneWeight * uniforms.uNilaOptics.w, 0.25, 1.85);

  var pushN: vec3f = vertexOutputs.vNormalW + vec3f(0.0, 0.001, 0.0);
  if (length(uniforms.uNilaTouchDir.xyz) > 0.01) {
    pushN = uniforms.uNilaTouchDir.xyz;
  }
  pushN = normalize(pushN);
  var touchDisp: vec3f = pushN * (touchPress * indentKernel * softZoneWeight - touchPress * rimKernel * 0.68 * softZoneWeight);
  touchDisp = touchDisp + uniforms.uNilaTouchVel.xyz * (tFall * uniforms.uNilaTouchVel.w * 0.72);

  let absX: f32 = abs(restP.x);
  let bustMask: f32 = exp(-0.5 * pow((absX - 0.088) / 0.056, 2.0))
    * exp(-0.5 * pow((restP.y - 1.195) / 0.058, 2.0))
    * smoothstep(0.05, 0.14, restP.z);
  let gluteMask: f32 = exp(-0.5 * pow((absX - 0.086) / 0.072, 2.0))
    * exp(-0.5 * pow((restP.y - 0.832) / 0.078, 2.0))
    * smoothstep(-0.03, -0.13, restP.z);
  let thighMask: f32 = exp(-0.5 * pow((absX - 0.105) / 0.068, 2.0))
    * smoothstep(0.54, 0.70, restP.y) * (1.0 - smoothstep(0.77, 0.88, restP.y));

  let sgnX: f32 = select(-1.0, 1.0, restP.x >= 0.0);
  let softInertia: vec3f = vec3f(
    uniforms.uNilaDynamics.w * sgnX * thighMask * 0.006,
    uniforms.uNilaDynamics.y * bustMask + uniforms.uNilaDynamics.z * (gluteMask * 1.15 + thighMask * 0.72),
    uniforms.uNilaDynamics.x * bustMask - uniforms.uNilaDynamics.z * gluteMask * 0.45
  );

  worldPos = vec4f(worldPos.xyz + touchDisp + softInertia, worldPos.w);
  vertexOutputs.vPositionW = worldPos.xyz;
  vertexOutputs.vNilaLocal = restP;

  let kneeL: f32 = smoothstep(0.0, 0.20, restP.x) * exp(-0.5 * pow((restP.y - 0.468) / 0.048, 2.0));
  let kneeR: f32 = smoothstep(0.0, -0.20, restP.x) * exp(-0.5 * pow((restP.y - 0.468) / 0.048, 2.0));
  let elbow: f32 = smoothstep(0.22, 0.32, absX) * exp(-0.5 * pow((restP.y - 1.142) / 0.052, 2.0));
  let neckMask: f32 = exp(-0.5 * pow((restP.y - 1.435) / 0.036, 2.0)) * step(absX, 0.075);

  let bendMag: f32 = kneeL * uniforms.uNilaZones.x + kneeR * uniforms.uNilaZones.y + elbow * uniforms.uNilaFlex.z + neckMask * uniforms.uNilaZones.z;
  let frontCreaseMask: f32 = smoothstep(-0.04, 0.04, restP.z) * (elbow + neckMask) + smoothstep(0.04, -0.05, restP.z) * (kneeL + kneeR);
  let patellaStretch: f32 = (kneeL * uniforms.uNilaZones.x + kneeR * uniforms.uNilaZones.y) * smoothstep(-0.01, 0.06, restP.z);

  vertexOutputs.vNilaCrease = clamp(bendMag * frontCreaseMask + indentKernel * abs(touchPress) * 32.0, 0.0, 1.35);
  vertexOutputs.vNilaStretch = clamp(patellaStretch + bustMask * uniforms.uNilaFlex.w * 0.65 + gluteMask * uniforms.uNilaFlex.w * 0.85 + thighMask * uniforms.uNilaFlex.w * 0.55 + tFall * abs(touchPress) * 40.0, 0.0, 1.5);
`;

const SHARED_GLSL_FRAG_BODY = /* glsl */ `
  if (uNilaOptics.x < 0.5) {
    float absX = abs(vNilaLocal.x);
    // Live capillary blood flush (cheeks, ears, nose, exertion quads/bust & touched flesh warmth)
    float cheekR = exp(-0.5 * pow((absX - 0.042) / 0.018, 2.0)) * exp(-0.5 * pow((vNilaLocal.y - 1.515) / 0.018, 2.0)) * smoothstep(0.045, 0.09, vNilaLocal.z);
    float exertFlush = clamp((cheekR * 0.55 + vNilaStretch * 0.30) * uNilaFlex.x, 0.0, 0.38);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.16, 0.82, 0.76), exertFlush);

    // Subcutaneous vein filigree under exertion/stretch on inner wrist, forearm, chest & ankle
    float forearmVein = smoothstep(0.24, 0.44, absX) * smoothstep(0.92, 1.24, vNilaLocal.y) * step(0.0, vNilaLocal.z);
    float chestVein = smoothstep(1.22, 1.36, vNilaLocal.y) * step(absX, 0.14) * smoothstep(0.04, 0.11, vNilaLocal.z);
    float vWave = sin(vNilaLocal.x * 165.0 + sin(vNilaLocal.y * 92.0) * 1.9);
    float vLine = smoothstep(0.76, 0.99, abs(vWave)) * (forearmVein * 0.55 + chestVein * 0.38) * uNilaFlex.y * 0.16;
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.24, 0.31, 0.41), clamp(vLine, 0.0, 0.22));

    // Skin flexion crease folds & stretched skin hemoglobin pull
    float foldWave = sin(vNilaLocal.y * 235.0 + vNilaLocal.x * 95.0) * 0.5 + 0.5;
    float foldShadow = vNilaCrease * mix(0.03, 0.11, foldWave) * uNilaZones.w;
    surfaceAlbedo *= (1.0 - clamp(foldShadow, 0.0, 0.22));
    surfaceAlbedo *= mix(vec3(1.0), vec3(1.04, 0.99, 0.97), clamp(vNilaStretch * 0.45, 0.0, 0.45));

    // Subtle underband/waistband skin compression ring
    float bandUnder = exp(-0.5 * pow((vNilaLocal.y - 1.132) / 0.008, 2.0)) * step(absX, 0.16);
    float bandWaist = exp(-0.5 * pow((vNilaLocal.y - 0.980) / 0.009, 2.0)) * step(absX, 0.17);
    float bandPress = (bandUnder + bandWaist) * uNilaOptics.y;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.08, 0.88, 0.85), clamp(bandPress * 0.35, 0.0, 0.28));
  } else {
    // Elastane stretch response: knit opens & catches slight warm under-skin sheen under tension
    float weaveStretch = clamp(vNilaStretch * 0.24, 0.0, 0.28);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.14, 1.10, 1.12) + vec3(0.014, 0.011, 0.012), weaveStretch);
  }
`;

const SHARED_WGSL_FRAG_BODY = /* wgsl */ `
  if (uniforms.uNilaOptics.x < 0.5) {
    let absX: f32 = abs(fragmentInputs.vNilaLocal.x);
    let cheekR: f32 = exp(-0.5 * pow((absX - 0.042) / 0.018, 2.0)) * exp(-0.5 * pow((fragmentInputs.vNilaLocal.y - 1.515) / 0.018, 2.0)) * smoothstep(0.045, 0.09, fragmentInputs.vNilaLocal.z);
    let exertFlush: f32 = clamp((cheekR * 0.55 + fragmentInputs.vNilaStretch * 0.30) * uniforms.uNilaFlex.x, 0.0, 0.38);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.16, 0.82, 0.76), exertFlush);

    let forearmVein: f32 = smoothstep(0.24, 0.44, absX) * smoothstep(0.92, 1.24, fragmentInputs.vNilaLocal.y) * step(0.0, fragmentInputs.vNilaLocal.z);
    let chestVein: f32 = smoothstep(1.22, 1.36, fragmentInputs.vNilaLocal.y) * step(absX, 0.14) * smoothstep(0.04, 0.11, fragmentInputs.vNilaLocal.z);
    let vWave: f32 = sin(fragmentInputs.vNilaLocal.x * 165.0 + sin(fragmentInputs.vNilaLocal.y * 92.0) * 1.9);
    let vLine: f32 = smoothstep(0.76, 0.99, abs(vWave)) * (forearmVein * 0.55 + chestVein * 0.38) * uniforms.uNilaFlex.y * 0.16;
    surfaceAlbedo = mix(surfaceAlbedo, vec3f(0.24, 0.31, 0.41), clamp(vLine, 0.0, 0.22));

    let foldWave: f32 = sin(fragmentInputs.vNilaLocal.y * 235.0 + fragmentInputs.vNilaLocal.x * 95.0) * 0.5 + 0.5;
    let foldShadow: f32 = fragmentInputs.vNilaCrease * mix(0.03, 0.11, foldWave) * uniforms.uNilaZones.w;
    surfaceAlbedo = surfaceAlbedo * (1.0 - clamp(foldShadow, 0.0, 0.22));
    surfaceAlbedo = surfaceAlbedo * mix(vec3f(1.0), vec3f(1.04, 0.99, 0.97), clamp(fragmentInputs.vNilaStretch * 0.45, 0.0, 0.45));

    let bandUnder: f32 = exp(-0.5 * pow((fragmentInputs.vNilaLocal.y - 1.132) / 0.008, 2.0)) * step(absX, 0.16);
    let bandWaist: f32 = exp(-0.5 * pow((fragmentInputs.vNilaLocal.y - 0.980) / 0.009, 2.0)) * step(absX, 0.17);
    let bandPress: f32 = (bandUnder + bandWaist) * uniforms.uNilaOptics.y;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.08, 0.88, 0.85), clamp(bandPress * 0.35, 0.0, 0.28));
  } else {
    let weaveStretch: f32 = clamp(fragmentInputs.vNilaStretch * 0.24, 0.0, 0.28);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.14, 1.10, 1.12) + vec3f(0.014, 0.011, 0.012), weaveStretch);
  }
`;

export class NilaSkinBiomechPlugin extends MaterialPluginBase {
  constructor(material, sharedState, isGarment = false) {
    super(material, "NilaSkinBiomech", 215, { NILA_BIOMECH: true });
    this._state = sharedState;
    this._isGarment = isGarment;
    this._enabled = true;
    this.markAllDefinesAsDirty();
  }

  getClassName() {
    return "NilaSkinBiomechPlugin";
  }

  isCompatible(shaderLanguage) {
    return shaderLanguage === ShaderLanguage.GLSL || shaderLanguage === ShaderLanguage.WGSL;
  }

  prepareDefines(defines) {
    defines.NILA_BIOMECH = this._enabled;
  }

  getUniforms() {
    return {
      ubo: [
        { name: "uNilaTouchPos", size: 4, type: "vec4" },
        { name: "uNilaTouchDir", size: 4, type: "vec4" },
        { name: "uNilaTouchVel", size: 4, type: "vec4" },
        { name: "uNilaDynamics", size: 4, type: "vec4" },
        { name: "uNilaFlex", size: 4, type: "vec4" },
        { name: "uNilaZones", size: 4, type: "vec4" },
        { name: "uNilaOptics", size: 4, type: "vec4" },
      ],
    };
  }

  bindForSubMesh(uniformBuffer) {
    if (!this._enabled) return;
    const s = this._state;
    uniformBuffer.updateVector4("uNilaTouchPos", s.touchPos);
    uniformBuffer.updateVector4("uNilaTouchDir", s.touchDir);
    uniformBuffer.updateVector4("uNilaTouchVel", s.touchVel);
    uniformBuffer.updateVector4("uNilaDynamics", s.dynamics);
    uniformBuffer.updateVector4("uNilaFlex", s.flex);
    uniformBuffer.updateVector4("uNilaZones", s.zones);
    uniformBuffer.updateVector4(
      "uNilaOptics",
      new Vector4(this._isGarment ? 1.0 : 0.0, s.bandCompression, s.time, s.elasticity)
    );
  }

  getCustomCode(shaderType, shaderLanguage = ShaderLanguage.GLSL) {
    const isWGSL = shaderLanguage === ShaderLanguage.WGSL;
    if (shaderType === "vertex") {
      if (isWGSL) {
        return {
          CUSTOM_VERTEX_DEFINITIONS: `
varying vNilaLocal: vec3f;
varying vNilaCrease: f32;
varying vNilaStretch: f32;
`,
          CUSTOM_VERTEX_UPDATE_WORLDPOS: SHARED_WGSL_VERT_BODY,
        };
      }
      return {
        CUSTOM_VERTEX_DEFINITIONS: `
varying vec3 vNilaLocal;
varying float vNilaCrease;
varying float vNilaStretch;
`,
        CUSTOM_VERTEX_UPDATE_WORLDPOS: SHARED_GLSL_VERT_BODY,
      };
    }

    if (shaderType === "fragment") {
      if (isWGSL) {
        return {
          CUSTOM_FRAGMENT_DEFINITIONS: `
varying vNilaLocal: vec3f;
varying vNilaCrease: f32;
varying vNilaStretch: f32;
`,
          CUSTOM_FRAGMENT_BEFORE_LIGHTS: SHARED_WGSL_FRAG_BODY,
        };
      }
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `
varying vec3 vNilaLocal;
varying float vNilaCrease;
varying float vNilaStretch;
`,
        CUSTOM_FRAGMENT_BEFORE_LIGHTS: SHARED_GLSL_FRAG_BODY,
      };
    }

    return null;
  }
}

export function createBiomechUniformState() {
  return {
    touchPos: new Vector4(0, 1.15, 0.25, 0),
    touchDir: new Vector4(0, 0, 1, 0.11),
    touchVel: new Vector4(0, 0, 0, 0),
    dynamics: new Vector4(0, 0, 0, 0),
    flex: new Vector4(0.32, 0.28, 0.22, 0.35),
    zones: new Vector4(0.08, 0.08, 0.12, 1.0),
    bandCompression: 0.72,
    elasticity: 1.0,
    time: 0,
  };
}

/**
 * Configures every skin, eye, teeth, hair, and skin-fit PBR material parameter
 * using Babylon PBRMaterial + SubSurface + DetailMap + Sheen + ClearCoat + NilaSkinBiomechPlugin.
 */
export function configureNilaMaterials(scene, meshes, uniformState, enablePrePass = true) {
  const detailTex = createSkinDetailTexture(scene);
  const byName = new Map();
  const attachedPlugins = [];

  for (const mesh of meshes) {
    if (mesh.name) byName.set(mesh.name, mesh);
    const mat = mesh.material;
    if (!mat) continue;

    const mName = (mat.name || "").toLowerCase();
    const meshName = (mesh.name || "").toLowerCase();

    if (mName.includes("character surface") || meshName === "fitted body") {
      mat.metallic = 0.0;
      mat.roughness = 0.96;
      mat.useAmbientOcclusionFromMetallicTextureRed = true;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.ambientTextureStrength = 0.58;
      if (mat.bumpTexture) mat.bumpTexture.level = 1.18;

      // Micro-pore skin cell DetailMap (stays razor sharp under extreme zoom)
      mat.detailMap.isEnabled = true;
      mat.detailMap.texture = detailTex;
      mat.detailMap.diffuseBlendLevel = 0.09;
      mat.detailMap.bumpLevel = 0.44;
      mat.detailMap.roughnessBlendLevel = 0.28;

      // Subsurface scattering + blood-orange vascular translucency
      mat.subSurface.isTranslucencyEnabled = true;
      mat.subSurface.translucencyIntensity = 0.42;
      mat.subSurface.diffusionDistance = new Color3(0.42, 0.14, 0.08);
      mat.subSurface.tintColor = new Color3(0.92, 0.36, 0.24);
      mat.subSurface.useAlbedoToTintTranslucency = true;
      mat.subSurface.minimumThickness = 0.15;
      mat.subSurface.maximumThickness = 1.65;
      if (enablePrePass) {
        const ssCfg = typeof scene.enableSubSurfaceForPrePass === "function" ? scene.enableSubSurfaceForPrePass() : null;
        if (ssCfg) {
          ssCfg.metersPerUnit = 1.0;
          mat.subSurface.isScatteringEnabled = true;
          mat.subSurface.scatteringDiffusionProfile = new Color3(0.42, 0.14, 0.08);
        }
      }

      // Peach-fuzz vellus halo via micro-sheen
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.28;
      mat.sheen.color = new Color3(1.0, 0.90, 0.82);
      mat.sheen.roughness = 0.68;

      // Natural T-zone oil & sweat coat
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.16;
      mat.clearCoat.roughness = 0.34;
      mat.clearCoat.indexOfRefraction = 1.42;

      attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, false));
      mesh.receiveShadows = true;
    } else if (mName.includes("skinfit")) {
      mat.metallic = 0.0;
      mat.roughness = 0.92;
      mat.useAmbientOcclusionFromMetallicTextureRed = true;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.backFaceCulling = false;
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.36;
      mat.sheen.color = new Color3(0.24, 0.22, 0.28);
      mat.sheen.roughness = 0.72;
      attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, true));
      mesh.receiveShadows = true;
    } else if (mName.includes("cornea") || mName.includes("iris")) {
      mat.metallic = 0.0;
      mat.roughness = 0.06;
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 1.0;
      mat.clearCoat.roughness = 0.025;
      mat.clearCoat.indexOfRefraction = 1.376;
    } else if (mName.includes("nila long waves")) {
      mat.albedoColor = new Color3(0.018, 0.016, 0.020);
      mat.metallic = 0.0;
      mat.roughness = 0.78;
      mat.specularIntensity = 0.14;
      mat.environmentIntensity = 0.22;
      mat.backFaceCulling = false;
      mat.transparencyMode = 3; // ALPHATESTANDBLEND
      mat.alphaCutOff = 0.26;
      mat.needDepthPrePass = true;
      mat.anisotropy.isEnabled = false;
      mat.sheen.isEnabled = false;
      mesh.receiveShadows = true;
    } else if (mName.includes("fitted cards") || mName.includes("eyebrows") || mName.includes("lashes")) {
      mat.backFaceCulling = false;
      if (mName.includes("fitted cards")) {
        mat.albedoColor = new Color3(0.018, 0.016, 0.020);
        mat.roughness = 0.80;
        mat.specularIntensity = 0.12;
        mat.environmentIntensity = 0.20;
        mat.transparencyMode = 3;
        mat.alphaCutOff = 0.42;
        mat.needDepthPrePass = true;
        mat.anisotropy.isEnabled = false;
        mat.sheen.isEnabled = false;
      } else {
        mat.anisotropy.isEnabled = true;
        mat.anisotropy.intensity = 0.25;
      }
    } else if (mName.includes("enamel") || mName.includes("gums")) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.45;
      mat.clearCoat.roughness = 0.16;
    }
  }

  return { detailTex, attachedPlugins, byName };
}
