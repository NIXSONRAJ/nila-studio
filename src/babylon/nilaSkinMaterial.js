import {
  Color3,
  MaterialPluginBase,
  RawTexture,
  ShaderLanguage,
  Texture,
  Vector2,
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
  tex.uScale = 24;
  tex.vScale = 24;
  return tex;
}

const GLSL_VERT_HELPERS = /* glsl */ `
varying vec3 vNilaLocal;
varying vec3 vNilaStrain;
varying vec2 vNilaTissue;

float nilaSq(float x) {
  return x * x;
}

float nilaTissueCompliance(vec3 restP) {
  float absX = abs(restP.x);
  float y = restP.y;
  float z = restP.z;

  float bust = exp(-0.5 * nilaSq((absX - 0.085) / 0.056)) * exp(-0.5 * nilaSq((y - 1.195) / 0.058)) * mix(0.25, 1.0, smoothstep(0.02, 0.09, z)) * 0.96;
  float glutes = exp(-0.5 * nilaSq((absX - 0.088) / 0.075)) * exp(-0.5 * nilaSq((y - 0.835) / 0.078)) * mix(0.30, 1.0, smoothstep(0.02, -0.06, z)) * 0.98;
  float hips = exp(-0.5 * nilaSq((absX - 0.165) / 0.055)) * exp(-0.5 * nilaSq((y - 0.865) / 0.070)) * 0.86;
  float thighs = exp(-0.5 * nilaSq((y - 0.665) / 0.115)) * mix(0.20, 1.0, 1.0 - smoothstep(0.16, 0.22, absX)) * 0.90;
  float belly = exp(-0.5 * nilaSq((y - 0.995) / 0.075)) * (1.0 - smoothstep(0.11, 0.16, absX)) * mix(0.45, 0.78, smoothstep(-0.02, 0.06, z));
  float triceps = exp(-0.5 * nilaSq((absX - 0.22) / 0.075)) * exp(-0.5 * nilaSq((y - 1.22) / 0.085)) * 0.66;
  float calves = exp(-0.5 * nilaSq((y - 0.32) / 0.085)) * mix(0.20, 0.60, smoothstep(0.03, -0.03, z));
  float cheeks = exp(-0.5 * nilaSq((absX - 0.042) / 0.028)) * exp(-0.5 * nilaSq((y - 1.515) / 0.035)) * mix(0.20, 0.68, smoothstep(0.02, 0.06, z));

  float softTissue = max(max(max(bust, glutes), max(hips, thighs)), max(max(belly, triceps), max(calves, cheeks)));
  softTissue = max(softTissue, 0.26);

  float forehead = exp(-0.5 * nilaSq((y - 1.585) / 0.042)) * exp(-0.5 * nilaSq(absX / 0.055)) * 0.80;
  float clavicle = exp(-0.5 * nilaSq((y - 1.355) / 0.025)) * mix(0.20, 0.78, 1.0 - smoothstep(0.10, 0.15, absX));
  float patella = exp(-0.5 * nilaSq((y - 0.468) / 0.035)) * mix(0.20, 0.82, smoothstep(0.00, 0.04, z));
  float shin = exp(-0.5 * nilaSq((y - 0.28) / 0.12)) * mix(0.15, 0.85, smoothstep(0.01, 0.045, z));
  float boneStiff = max(max(forehead, clavicle), max(patella, shin));

  return clamp(softTissue * (1.0 - boneStiff * 0.68), 0.12, 0.98);
}

void evalWaveSlotGLSL(
  vec4 wPos, vec4 wDisp, vec3 worldP, vec3 restN, float comp,
  inout vec3 totalDisp, inout float signedStrain, inout float touchHeat
) {
  if (wPos.w <= 0.001) return;
  float r = max(0.035, wPos.w);
  float d = length(worldP - wPos.xyz);
  if (d >= r) return;

  float fall = smoothstep(r, 0.0, d);
  float indentK = exp(-nilaSq(d / (r * 0.42)));
  float rimK = exp(-nilaSq((d - r * 0.62) / (r * 0.28))) * 0.36;

  // Center indent + Poisson surrounding collar bulge
  vec3 normDisp = restN * ((indentK - rimK * 0.72) * wDisp.w * comp);
  // Direct 3D pull/drag deformation (localized — never crosses torso centerline unless radius overlaps)
  vec3 dragDisp = wDisp.xyz * (pow(max(1e-5, fall), 1.25) * (0.42 + 0.78 * comp));

  totalDisp += normDisp + dragDisp;
  float dragLen = length(wDisp.xyz);
  float wavePull = (dragLen * 18.0 * pow(max(1e-5, fall), 0.95)) - (indentK * abs(wDisp.w) * 46.0) + (rimK * abs(wDisp.w) * 58.0);
  signedStrain += wavePull * comp;
  touchHeat = max(touchHeat, (fall * (dragLen * 22.0 + abs(wDisp.w) * 55.0)) * comp);
}
`;

const SHARED_GLSL_VERT_BODY = /* glsl */ `
  vec3 restP = positionUpdated;
  #ifdef NORMAL
  vec3 restN = normalize(vNormalW + vec3(0.0, 0.0005, 0.0));
  #else
  vec3 restN = vec3(0.0, 0.0, 1.0);
  #endif
  float comp = clamp(nilaTissueCompliance(restP) + uNilaViz.w, 0.10, 1.0);
  float absX = abs(restP.x);

  vec3 touchDisp = vec3(0.0);
  float waveStrain = 0.0;
  float touchHeat = 0.0;
  evalWaveSlotGLSL(uNilaWavePos0, uNilaWaveDisp0, worldPos.xyz, restN, comp, touchDisp, waveStrain, touchHeat);
  evalWaveSlotGLSL(uNilaWavePos1, uNilaWaveDisp1, worldPos.xyz, restN, comp, touchDisp, waveStrain, touchHeat);
  evalWaveSlotGLSL(uNilaWavePos2, uNilaWaveDisp2, worldPos.xyz, restN, comp, touchDisp, waveStrain, touchHeat);
  evalWaveSlotGLSL(uNilaWavePos3, uNilaWaveDisp3, worldPos.xyz, restN, comp, touchDisp, waveStrain, touchHeat);

  // Independent Left / Right / Full-body Havok spring-node inertia
  float isL = smoothstep(-0.008, 0.014, restP.x);
  float isR = smoothstep(0.008, -0.014, restP.x);
  float bustEnv = exp(-0.5 * nilaSq((absX - 0.088) / 0.056)) * exp(-0.5 * nilaSq((restP.y - 1.195) / 0.058)) * smoothstep(0.04, 0.13, restP.z);
  float bustL = bustEnv * isL;
  float bustR = bustEnv * isR;

  float gluteEnv = exp(-0.5 * nilaSq((absX - 0.086) / 0.072)) * exp(-0.5 * nilaSq((restP.y - 0.832) / 0.078)) * smoothstep(-0.02, -0.12, restP.z);
  float gluteL = gluteEnv * isL;
  float gluteR = gluteEnv * isR;

  float thighMask = exp(-0.5 * nilaSq((absX - 0.105) / 0.068)) * smoothstep(0.50, 0.68, restP.y) * (1.0 - smoothstep(0.77, 0.88, restP.y));
  float hipMask = exp(-0.5 * nilaSq((absX - 0.165) / 0.055)) * exp(-0.5 * nilaSq((restP.y - 0.865) / 0.068));
  float bellyMask = exp(-0.5 * nilaSq((restP.y - 0.995) / 0.072)) * (1.0 - smoothstep(0.11, 0.15, absX)) * smoothstep(0.02, 0.10, restP.z);
  float tricepMask = smoothstep(0.20, 0.28, absX) * exp(-0.5 * nilaSq((restP.y - 1.21) / 0.082));
  float cheekMask = exp(-0.5 * nilaSq((absX - 0.042) / 0.026)) * exp(-0.5 * nilaSq((restP.y - 1.515) / 0.032)) * smoothstep(0.03, 0.08, restP.z);

  vec3 havokDisp = vec3(
    uNilaDynLower.z * sign(restP.x + 1e-4) * thighMask * 0.008 + uNilaDynLimb.x * hipMask * isL - uNilaDynLimb.y * hipMask * isR,
    uNilaDynUpper.x * bustL + uNilaDynUpper.z * bustR + uNilaDynLower.x * gluteL + uNilaDynLower.y * gluteR + uNilaDynLower.w * bellyMask + uNilaDynLimb.z * tricepMask + uNilaDynLimb.w * cheekMask,
    uNilaDynUpper.y * bustL + uNilaDynUpper.w * bustR - (uNilaDynLower.x * gluteL + uNilaDynLower.y * gluteR) * 0.45
  );

  if (uNilaOptics.x >= 1.5) {
    float hairEnv = smoothstep(1.50, 0.98, restP.y) * 0.65;
    float breeze = sin(uNilaHair.w * 2.2 + restP.y * 5.0 + restP.x * 10.0) * 0.004 * hairEnv;
    float frizzEnv = uNilaDetail.y * 0.0055 * smoothstep(1.58, 1.15, restP.y);
    float frizzX = sin(restP.y * 28.0 + restP.x * 65.0 + uNilaHair.w * 0.45) * frizzEnv;
    float frizzZ = cos(restP.y * 23.0 - restP.x * 52.0) * frizzEnv * 0.85;
    worldPos.x += (uNilaHair.x * hairEnv + breeze + frizzX);
    worldPos.y += uNilaHair.y * hairEnv;
    worldPos.z += (uNilaHair.z * hairEnv + cos(uNilaHair.w * 1.7 + restP.y * 4.2) * 0.003 * hairEnv + frizzZ);
    touchDisp = vec3(0.0);
    havokDisp = vec3(0.0);
  }
  worldPos.xyz += touchDisp + havokDisp;
  vPositionW = worldPos.xyz;
  vNilaLocal = restP;

  // Joint flexion compression & skin stretch proxy per region
  float kneeL = smoothstep(0.0, 0.20, restP.x) * exp(-0.5 * nilaSq((restP.y - 0.468) / 0.048));
  float kneeR = smoothstep(0.0, -0.20, restP.x) * exp(-0.5 * nilaSq((restP.y - 0.468) / 0.048));
  float elbow = smoothstep(0.22, 0.32, absX) * exp(-0.5 * nilaSq((restP.y - 1.142) / 0.052));
  float neckMask = exp(-0.5 * nilaSq((restP.y - 1.435) / 0.036)) * step(absX, 0.075);

  float bendMag = kneeL * uNilaZones.x + kneeR * uNilaZones.y + elbow * uNilaFlex.z + neckMask * uNilaZones.z;
  float frontCreaseMask = smoothstep(-0.04, 0.04, restP.z) * (elbow + neckMask) + smoothstep(0.04, -0.05, restP.z) * (kneeL + kneeR);
  float patellaStretch = (kneeL * uNilaZones.x + kneeR * uNilaZones.y) * smoothstep(-0.01, 0.06, restP.z);

  float crease = clamp(bendMag * frontCreaseMask + max(0.0, -waveStrain) * 0.85, 0.0, 1.4);
  float jointStretch = clamp(patellaStretch + bustEnv * uNilaFlex.w * 0.65 + gluteEnv * uNilaFlex.w * 0.85 + thighMask * uNilaFlex.w * 0.55 + max(0.0, waveStrain), 0.0, 1.6);
  float signedStrain = clamp((waveStrain + patellaStretch * 0.38 - crease * 0.34 + length(havokDisp) * 14.0) * uNilaViz.y, -1.5, 1.5);

  vNilaStrain = vec3(signedStrain, clamp(touchHeat, 0.0, 2.0), jointStretch);
  vNilaTissue = vec2(comp, crease);
`;

const WGSL_VERT_HELPERS = /* wgsl */ `
varying vNilaLocal: vec3f;
varying vNilaStrain: vec3f;
varying vNilaTissue: vec2f;

fn nilaSqW(x: f32) -> f32 {
  return x * x;
}

struct NilaWaveOut {
  disp: vec3f,
  strain: f32,
  heat: f32,
};

fn nilaTissueCompliance(restP: vec3f) -> f32 {
  let absX: f32 = abs(restP.x);
  let y: f32 = restP.y;
  let z: f32 = restP.z;

  let bust: f32 = exp(-0.5 * nilaSqW((absX - 0.085) / 0.056)) * exp(-0.5 * nilaSqW((y - 1.195) / 0.058)) * mix(0.25, 1.0, smoothstep(0.02, 0.09, z)) * 0.96;
  let glutes: f32 = exp(-0.5 * nilaSqW((absX - 0.088) / 0.075)) * exp(-0.5 * nilaSqW((y - 0.835) / 0.078)) * mix(0.30, 1.0, smoothstep(0.02, -0.06, z)) * 0.98;
  let hips: f32 = exp(-0.5 * nilaSqW((absX - 0.165) / 0.055)) * exp(-0.5 * nilaSqW((y - 0.865) / 0.070)) * 0.86;
  let thighs: f32 = exp(-0.5 * nilaSqW((y - 0.665) / 0.115)) * mix(0.20, 1.0, 1.0 - smoothstep(0.16, 0.22, absX)) * 0.90;
  let belly: f32 = exp(-0.5 * nilaSqW((y - 0.995) / 0.075)) * (1.0 - smoothstep(0.11, 0.16, absX)) * mix(0.45, 0.78, smoothstep(-0.02, 0.06, z));
  let triceps: f32 = exp(-0.5 * nilaSqW((absX - 0.22) / 0.075)) * exp(-0.5 * nilaSqW((y - 1.22) / 0.085)) * 0.66;
  let calves: f32 = exp(-0.5 * nilaSqW((y - 0.32) / 0.085)) * mix(0.20, 0.60, smoothstep(0.03, -0.03, z));
  let cheeks: f32 = exp(-0.5 * nilaSqW((absX - 0.042) / 0.028)) * exp(-0.5 * nilaSqW((y - 1.515) / 0.035)) * mix(0.20, 0.68, smoothstep(0.02, 0.06, z));

  var softTissue: f32 = max(max(max(bust, glutes), max(hips, thighs)), max(max(belly, triceps), max(calves, cheeks)));
  softTissue = max(softTissue, 0.26);

  let forehead: f32 = exp(-0.5 * nilaSqW((y - 1.585) / 0.042)) * exp(-0.5 * nilaSqW(absX / 0.055)) * 0.80;
  let clavicle: f32 = exp(-0.5 * nilaSqW((y - 1.355) / 0.025)) * mix(0.20, 0.78, 1.0 - smoothstep(0.10, 0.15, absX));
  let patella: f32 = exp(-0.5 * nilaSqW((y - 0.468) / 0.035)) * mix(0.20, 0.82, smoothstep(0.00, 0.04, z));
  let shin: f32 = exp(-0.5 * nilaSqW((y - 0.28) / 0.12)) * mix(0.15, 0.85, smoothstep(0.01, 0.045, z));
  let boneStiff: f32 = max(max(forehead, clavicle), max(patella, shin));

  return clamp(softTissue * (1.0 - boneStiff * 0.68), 0.12, 0.98);
}

fn evalWaveSlotWGSL(wPos: vec4f, wDisp: vec4f, worldP: vec3f, restN: vec3f, comp: f32) -> NilaWaveOut {
  var res: NilaWaveOut = NilaWaveOut(vec3f(0.0, 0.0, 0.0), 0.0, 0.0);
  if (wPos.w <= 0.001) {
    return res;
  }
  let r: f32 = max(0.035, wPos.w);
  let d: f32 = length(worldP - wPos.xyz);
  if (d >= r) {
    return res;
  }

  let fall: f32 = smoothstep(r, 0.0, d);
  let indentK: f32 = exp(-nilaSqW(d / (r * 0.42)));
  let rimK: f32 = exp(-nilaSqW((d - r * 0.62) / (r * 0.28))) * 0.36;

  let normDisp: vec3f = restN * ((indentK - rimK * 0.72) * wDisp.w * comp);
  let dragDisp: vec3f = wDisp.xyz * (pow(max(1e-5, fall), 1.25) * (0.42 + 0.78 * comp));
  res.disp = normDisp + dragDisp;
  let dragLen: f32 = length(wDisp.xyz);
  res.strain = ((dragLen * 18.0 * pow(max(1e-5, fall), 0.95)) - (indentK * abs(wDisp.w) * 46.0) + (rimK * abs(wDisp.w) * 58.0)) * comp;
  res.heat = (fall * (dragLen * 22.0 + abs(wDisp.w) * 55.0)) * comp;
  return res;
}
`;

const SHARED_WGSL_VERT_BODY = /* wgsl */ `
  let restP: vec3f = positionUpdated;
  #ifdef NORMAL
  let restN: vec3f = normalize(vertexOutputs.vNormalW + vec3f(0.0, 0.0005, 0.0));
  #else
  let restN: vec3f = vec3f(0.0, 0.0, 1.0);
  #endif
  let comp: f32 = clamp(nilaTissueCompliance(restP) + uniforms.uNilaViz.w, 0.10, 1.0);
  let absX: f32 = abs(restP.x);

  let w0: NilaWaveOut = evalWaveSlotWGSL(uniforms.uNilaWavePos0, uniforms.uNilaWaveDisp0, worldPos.xyz, restN, comp);
  let w1: NilaWaveOut = evalWaveSlotWGSL(uniforms.uNilaWavePos1, uniforms.uNilaWaveDisp1, worldPos.xyz, restN, comp);
  let w2: NilaWaveOut = evalWaveSlotWGSL(uniforms.uNilaWavePos2, uniforms.uNilaWaveDisp2, worldPos.xyz, restN, comp);
  let w3: NilaWaveOut = evalWaveSlotWGSL(uniforms.uNilaWavePos3, uniforms.uNilaWaveDisp3, worldPos.xyz, restN, comp);
  var touchDisp: vec3f = w0.disp + w1.disp + w2.disp + w3.disp;
  let waveStrain: f32 = w0.strain + w1.strain + w2.strain + w3.strain;
  let touchHeat: f32 = max(max(w0.heat, w1.heat), max(w2.heat, w3.heat));

  let isL: f32 = smoothstep(-0.008, 0.014, restP.x);
  let isR: f32 = smoothstep(0.008, -0.014, restP.x);
  let bustEnv: f32 = exp(-0.5 * nilaSqW((absX - 0.088) / 0.056)) * exp(-0.5 * nilaSqW((restP.y - 1.195) / 0.058)) * smoothstep(0.04, 0.13, restP.z);
  let bustL: f32 = bustEnv * isL;
  let bustR: f32 = bustEnv * isR;

  let gluteEnv: f32 = exp(-0.5 * nilaSqW((absX - 0.086) / 0.072)) * exp(-0.5 * nilaSqW((restP.y - 0.832) / 0.078)) * smoothstep(-0.02, -0.12, restP.z);
  let gluteL: f32 = gluteEnv * isL;
  let gluteR: f32 = gluteEnv * isR;

  let thighMask: f32 = exp(-0.5 * nilaSqW((absX - 0.105) / 0.068)) * smoothstep(0.50, 0.68, restP.y) * (1.0 - smoothstep(0.77, 0.88, restP.y));
  let hipMask: f32 = exp(-0.5 * nilaSqW((absX - 0.165) / 0.055)) * exp(-0.5 * nilaSqW((restP.y - 0.865) / 0.068));
  let bellyMask: f32 = exp(-0.5 * nilaSqW((restP.y - 0.995) / 0.072)) * (1.0 - smoothstep(0.11, 0.15, absX)) * smoothstep(0.02, 0.10, restP.z);
  let tricepMask: f32 = smoothstep(0.20, 0.28, absX) * exp(-0.5 * nilaSqW((restP.y - 1.21) / 0.082));
  let cheekMask: f32 = exp(-0.5 * nilaSqW((absX - 0.042) / 0.026)) * exp(-0.5 * nilaSqW((restP.y - 1.515) / 0.032)) * smoothstep(0.03, 0.08, restP.z);

  let sgnX: f32 = select(-1.0, 1.0, restP.x >= 0.0);
  var havokDisp: vec3f = vec3f(
    uniforms.uNilaDynLower.z * sgnX * thighMask * 0.008 + uniforms.uNilaDynLimb.x * hipMask * isL - uniforms.uNilaDynLimb.y * hipMask * isR,
    uniforms.uNilaDynUpper.x * bustL + uniforms.uNilaDynUpper.z * bustR + uniforms.uNilaDynLower.x * gluteL + uniforms.uNilaDynLower.y * gluteR + uniforms.uNilaDynLower.w * bellyMask + uniforms.uNilaDynLimb.z * tricepMask + uniforms.uNilaDynLimb.w * cheekMask,
    uniforms.uNilaDynUpper.y * bustL + uniforms.uNilaDynUpper.w * bustR - (uniforms.uNilaDynLower.x * gluteL + uniforms.uNilaDynLower.y * gluteR) * 0.45
  );

  var hDisp: vec3f = touchDisp + havokDisp;
  if (uniforms.uNilaOptics.x >= 1.5) {
    let hairEnv: f32 = smoothstep(1.50, 0.98, restP.y) * 0.65;
    let breeze: f32 = sin(uniforms.uNilaHair.w * 2.2 + restP.y * 5.0 + restP.x * 10.0) * 0.004 * hairEnv;
    let frizzEnv: f32 = uniforms.uNilaDetail.y * 0.0055 * smoothstep(1.58, 1.15, restP.y);
    let frizzX: f32 = sin(restP.y * 28.0 + restP.x * 65.0 + uniforms.uNilaHair.w * 0.45) * frizzEnv;
    let frizzZ: f32 = cos(restP.y * 23.0 - restP.x * 52.0) * frizzEnv * 0.85;
    hDisp = vec3f(
      uniforms.uNilaHair.x * hairEnv + breeze + frizzX,
      uniforms.uNilaHair.y * hairEnv,
      uniforms.uNilaHair.z * hairEnv + cos(uniforms.uNilaHair.w * 1.7 + restP.y * 4.2) * 0.003 * hairEnv + frizzZ
    );
    touchDisp = vec3f(0.0, 0.0, 0.0);
    havokDisp = vec3f(0.0, 0.0, 0.0);
  }
  worldPos = vec4f(worldPos.xyz + hDisp, worldPos.w);
  vertexOutputs.vPositionW = worldPos.xyz;
  vertexOutputs.vNilaLocal = restP;

  let kneeL: f32 = smoothstep(0.0, 0.20, restP.x) * exp(-0.5 * nilaSqW((restP.y - 0.468) / 0.048));
  let kneeR: f32 = smoothstep(0.0, -0.20, restP.x) * exp(-0.5 * nilaSqW((restP.y - 0.468) / 0.048));
  let elbow: f32 = smoothstep(0.22, 0.32, absX) * exp(-0.5 * nilaSqW((restP.y - 1.142) / 0.052));
  let neckMask: f32 = exp(-0.5 * nilaSqW((restP.y - 1.435) / 0.036)) * step(absX, 0.075);

  let bendMag: f32 = kneeL * uniforms.uNilaZones.x + kneeR * uniforms.uNilaZones.y + elbow * uniforms.uNilaFlex.z + neckMask * uniforms.uNilaZones.z;
  let frontCreaseMask: f32 = smoothstep(-0.04, 0.04, restP.z) * (elbow + neckMask) + smoothstep(0.04, -0.05, restP.z) * (kneeL + kneeR);
  let patellaStretch: f32 = (kneeL * uniforms.uNilaZones.x + kneeR * uniforms.uNilaZones.y) * smoothstep(-0.01, 0.06, restP.z);

  let crease: f32 = clamp(bendMag * frontCreaseMask + max(0.0, -waveStrain) * 0.85, 0.0, 1.4);
  let jointStretch: f32 = clamp(patellaStretch + bustEnv * uniforms.uNilaFlex.w * 0.65 + gluteEnv * uniforms.uNilaFlex.w * 0.85 + thighMask * uniforms.uNilaFlex.w * 0.55 + max(0.0, waveStrain), 0.0, 1.6);
  let signedStrain: f32 = clamp((waveStrain + patellaStretch * 0.38 - crease * 0.34 + length(havokDisp) * 14.0) * uniforms.uNilaViz.y, -1.5, 1.5);

  vertexOutputs.vNilaStrain = vec3f(signedStrain, clamp(touchHeat, 0.0, 2.0), jointStretch);
  vertexOutputs.vNilaTissue = vec2f(comp, crease);
`;

const GLSL_FRAG_HELPERS = /* glsl */ `
varying vec3 vNilaLocal;
varying vec3 vNilaStrain;
varying vec2 vNilaTissue;

float nilaSq(float x) {
  return x * x;
}

float nilaHexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

float nilaHexEdge(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float hd = 0.5 - nilaHexDist(gv);
  return smoothstep(0.065, 0.01, hd);
}
`;

const SHARED_GLSL_FRAG_BEFORE_LIGHTS = /* glsl */ `
  if (uNilaOptics.x < 0.5) {
    float absX = abs(vNilaLocal.x);
    float comp = vNilaTissue.x;
    float crease = vNilaTissue.y;
    float stretch = vNilaStrain.z;
    float tHeat = vNilaStrain.y;

    // Live dermal capillary blood flush weighted by adipose perfusion & touch warmth
    float cheekR = exp(-0.5 * nilaSq((absX - 0.042) / 0.018)) * exp(-0.5 * nilaSq((vNilaLocal.y - 1.515) / 0.018)) * smoothstep(0.045, 0.09, vNilaLocal.z);
    float adiposeGlow = smoothstep(0.55, 0.96, comp) * 0.14;
    float exertFlush = clamp((cheekR * 0.55 + stretch * 0.30 + tHeat * 0.42 + adiposeGlow) * uNilaFlex.x, 0.0, 0.42);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.16, 0.82, 0.76), exertFlush);

    // Full-body subcutaneous vein filigree (forearms, chest, thighs, ankle/shin where dermis is translucent)
    float forearmVein = smoothstep(0.24, 0.44, absX) * smoothstep(0.92, 1.24, vNilaLocal.y) * step(0.0, vNilaLocal.z);
    float chestVein = smoothstep(1.22, 1.36, vNilaLocal.y) * step(absX, 0.14) * smoothstep(0.04, 0.11, vNilaLocal.z);
    float thighVein = smoothstep(0.50, 0.80, vNilaLocal.y) * smoothstep(0.03, 0.17, absX) * smoothstep(0.0, 0.10, vNilaLocal.z) * 0.42;
    float thinSkinMask = clamp(1.08 - comp * 0.42, 0.45, 1.0);
    float vWave = sin(vNilaLocal.x * 165.0 + sin(vNilaLocal.y * 92.0) * 1.9);
    float vLine = smoothstep(0.76, 0.99, abs(vWave)) * (forearmVein * 0.55 + chestVein * 0.38 + thighVein) * thinSkinMask * uNilaFlex.y * 0.16;
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.24, 0.31, 0.41), clamp(vLine, 0.0, 0.22));

    // Skin flexion crease folds & stretched tissue hemoglobin response
    float foldWave = sin(vNilaLocal.y * 235.0 + vNilaLocal.x * 95.0) * 0.5 + 0.5;
    float foldShadow = crease * mix(0.03, 0.11, foldWave) * uNilaZones.w;
    surfaceAlbedo *= (1.0 - clamp(foldShadow, 0.0, 0.22));
    surfaceAlbedo *= mix(vec3(1.0), vec3(1.04, 0.99, 0.97), clamp(stretch * 0.45, 0.0, 0.45));

    // Anatomical under-bust & under-glute gravity crescent folds + silvery stretch marks
    float ubC = 1.142 + 0.018 * nilaSq((absX - 0.072) / 0.060);
    float ubF = exp(-0.5 * nilaSq((vNilaLocal.y - ubC) / 0.0075)) * smoothstep(0.022, 0.036, absX) * (1.0 - smoothstep(0.115, 0.148, absX)) * smoothstep(0.068, 0.125, vNilaLocal.z);
    float gfC = 0.764 + 0.020 * nilaSq((absX - 0.092) / 0.075);
    float gfF = exp(-0.5 * nilaSq((vNilaLocal.y - gfC) / 0.009)) * smoothstep(0.016, 0.032, absX) * (1.0 - smoothstep(0.130, 0.168, absX)) * smoothstep(-0.025, -0.088, vNilaLocal.z);
    float foldDelta = clamp((uNilaAnat.x - 1.0) * ubF * 0.22 + (uNilaAnat.y - 1.0) * gfF * 0.26, -0.18, 0.24);
    surfaceAlbedo *= (1.0 - foldDelta);

    float smZone = smoothstep(0.115, 0.165, absX) * (1.0 - smoothstep(0.185, 0.220, absX)) * exp(-0.5 * nilaSq((vNilaLocal.y - 0.795) / 0.085)) * 0.8 + exp(-0.5 * nilaSq((absX - 0.095) / 0.032)) * exp(-0.5 * nilaSq((vNilaLocal.y - 1.168) / 0.022)) * smoothstep(0.085, 0.145, vNilaLocal.z) * 0.5;
    float smRib = max(0.0, sin(vNilaLocal.x * 430.0 + vNilaLocal.y * 95.0) - 0.80) / 0.20;
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.84, 0.77, 0.74), clamp(smZone * smRib * max(0.0, uNilaAnat.z - 0.5) * 0.16, 0.0, 0.18));

    float poreMicro = sin(vNilaLocal.x * 1650.0) * cos(vNilaLocal.y * 1650.0) * 0.008 * clamp(uNilaDetail.z - 0.6, 0.0, 1.0);
    surfaceAlbedo *= (1.0 + poreMicro);

    // Underband & boyshort compression flush marks
    float bandUnder = exp(-0.5 * nilaSq((vNilaLocal.y - 1.132) / 0.008)) * step(absX, 0.16);
    float bandWaist = exp(-0.5 * nilaSq((vNilaLocal.y - 0.980) / 0.009)) * step(absX, 0.17);
    float bandPress = (bandUnder + bandWaist) * uNilaOptics.y;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.08, 0.88, 0.85), clamp(bandPress * 0.35, 0.0, 0.28));

    // Fading rosy pinch / slap mark
    float mDist = length(vPositionW - uNilaMarkPos.xyz);
    float mRad = max(0.025, uNilaMarkPos.w);
    float markW = exp(-nilaSq(mDist / (mRad * 0.52))) * uNilaMarkVal.x;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.24, 0.62, 0.64), clamp(markW * 0.58, 0.0, 0.55));
  } else if (uNilaOptics.x < 1.5) {
    // Elastane textile knit stretch illumination + Lace / Diamond Mesh / Holo modes
    float weaveStretch = clamp(vNilaStrain.z * 0.26 + vNilaStrain.y * 0.16, 0.0, 0.32);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3(1.16, 1.11, 1.14) + vec3(0.016, 0.012, 0.014), weaveStretch);
    #ifdef MAINUV1
    vec2 gUV = vMainUV1 * 14.0;
    #else
    vec2 gUV = vec2((vNilaLocal.x + vNilaLocal.z) * 44.0, vNilaLocal.y * 44.0);
    #endif
    float pMode = uNilaMarkVal.z;
    if (pMode > 0.5 && pMode < 1.5) {
      float fA = abs(fract(gUV.x + gUV.y) - 0.5);
      float fB = abs(fract(gUV.x - gUV.y) - 0.5);
      float net = 1.0 - smoothstep(0.02, 0.11, min(fA, fB));
      float floral = smoothstep(0.32, 0.88, cos(gUV.x * 6.28318) * cos(gUV.y * 6.28318)) * 0.72;
      float lace = max(net, floral);
      surfaceAlbedo = mix(vec3(0.46, 0.34, 0.28), surfaceAlbedo * 1.28 + vec3(0.04, 0.03, 0.04), clamp(lace, 0.18, 1.0));
    } else if (pMode >= 1.5 && pMode < 2.5) {
      float mA = abs(fract((gUV.x + gUV.y) * 1.35) - 0.5);
      float mB = abs(fract((gUV.x - gUV.y) * 1.35) - 0.5);
      float grid = 1.0 - smoothstep(0.03, 0.11, min(mA, mB));
      surfaceAlbedo = mix(vec3(0.44, 0.32, 0.27), surfaceAlbedo * 1.22 + vec3(0.04, 0.04, 0.05), clamp(grid, 0.16, 1.0));
    } else if (pMode >= 2.5) {
      float shift = gUV.x * 0.45 + gUV.y * 0.28 + uNilaOptics.z * 0.6;
      vec3 holo = 0.5 + 0.5 * cos(shift + vec3(0.0, 2.094, 4.188));
      surfaceAlbedo = mix(surfaceAlbedo, holo * 0.48 + vec3(0.06, 0.05, 0.08), 0.44);
    }
  }
`;

const SHARED_GLSL_FRAG_BEFORE_FRAGCOLOR = /* glsl */ `
  if (uNilaViz.x >= 0.5) {
    #ifdef NORMAL
    vec3 nW = normalize(normalW + vec3(0.0, 0.0005, 0.0));
    #else
    vec3 nW = vec3(0.0, 0.0, 1.0);
    #endif
    vec3 vW = normalize(vEyePosition.xyz - vPositionW + vec3(0.0, 0.0, 0.0005));
    float ndl = 0.56 + 0.44 * clamp(dot(nW, normalize(vec3(0.42, 0.72, 0.55))), -0.25, 1.0);
    float rim = pow(max(1e-5, clamp(1.0 - max(dot(nW, vW), 0.0), 0.0, 1.0)), 2.8);
    float strain = vNilaStrain.x;
    float tHeat = vNilaStrain.y;
    float stretch = vNilaStrain.z;
    float comp = vNilaTissue.x;

    if (uNilaViz.x < 1.5) {
      // Mode 1: Booboink-inspired Stress Map with topographic isolines
      vec3 baseCol = vec3(0.28, 0.30, 0.35);
      vec3 tensCol = mix(vec3(0.95, 0.48, 0.12), vec3(1.0, 0.14, 0.28), smoothstep(0.25, 0.95, strain));
      vec3 compCol = mix(vec3(0.10, 0.56, 0.95), vec3(0.22, 0.94, 1.0), smoothstep(0.20, 0.85, -strain));
      vec3 col = strain >= 0.0
        ? mix(baseCol, tensCol, clamp(strain * 1.15, 0.0, 1.0))
        : mix(baseCol, compCol, clamp(-strain * 1.15, 0.0, 1.0));
      float iso = 1.0 - smoothstep(0.0, 0.09, abs(fract(abs(strain) * 8.5 + 0.5) - 0.5));
      col = mix(col, vec3(0.98, 0.99, 1.0), iso * smoothstep(0.04, 0.18, abs(strain)) * 0.65);
      finalColor.rgb = col * ndl + vec3(0.10, 0.14, 0.20) * rim;
    } else if (uNilaViz.x < 2.5) {
      // Mode 2: Whole-Body Tissue & Fat Compliance Field
      vec3 cBone = vec3(0.14, 0.20, 0.44);
      vec3 cMuscle = vec3(0.10, 0.58, 0.56);
      vec3 cCushion = vec3(0.92, 0.64, 0.18);
      vec3 cAdipose = vec3(0.95, 0.24, 0.38);
      vec3 tc = comp < 0.45
        ? mix(cBone, cMuscle, smoothstep(0.12, 0.45, comp))
        : comp < 0.78
          ? mix(cMuscle, cCushion, smoothstep(0.45, 0.78, comp))
          : mix(cCushion, cAdipose, smoothstep(0.78, 0.98, comp));
      float band = 1.0 - smoothstep(0.0, 0.07, abs(fract(comp * 7.0) - 0.5));
      tc = mix(tc, vec3(1.0, 0.96, 0.90), band * 0.28);
      if (uNilaOptics.x >= 0.5) tc = mix(tc, vec3(0.82, 0.86, 0.96), 0.32);
      finalColor.rgb = tc * ndl + vec3(0.16, 0.18, 0.24) * rim;
    } else if (uNilaViz.x < 3.5) {
      // Mode 3: Booboink-inspired Touch Heat + Hex Grid + Cyan Fresnel Rim
      float hex = nilaHexEdge(vec2(vNilaLocal.x + vNilaLocal.z * 0.65, vNilaLocal.y) * 44.0);
      vec3 baseDark = vec3(0.045, 0.055, 0.090) + vec3(0.025, 0.065, 0.095) * (comp * 0.6 + hex * 0.55);
      vec3 fresCyan = vec3(0.12, 0.88, 1.0) * rim * (1.25 + hex * 0.35);
      vec3 hotCol = mix(vec3(0.85, 0.16, 0.72), vec3(1.0, 0.76, 0.18), smoothstep(0.35, 1.15, tHeat));
      vec3 col = mix(baseDark, hotCol, clamp(tHeat * 0.95, 0.0, 1.0)) + fresCyan;
      finalColor.rgb = col;
    } else if (uNilaViz.x < 4.5) {
      // Mode 4: Thermal Perfusion & Adipose Heat
      float perf = clamp(0.18 + comp * 0.44 + uNilaFlex.x * 0.18 + stretch * 0.22 + tHeat * 0.45, 0.0, 1.25);
      vec3 t0 = vec3(0.08, 0.07, 0.28);
      vec3 t1 = vec3(0.54, 0.09, 0.48);
      vec3 t2 = vec3(0.95, 0.34, 0.10);
      vec3 t3 = vec3(1.00, 0.88, 0.45);
      vec3 col = perf < 0.38
        ? mix(t0, t1, smoothstep(0.15, 0.38, perf))
        : perf < 0.75
          ? mix(t1, t2, smoothstep(0.38, 0.75, perf))
          : mix(t2, t3, smoothstep(0.75, 1.15, perf));
      finalColor.rgb = col * (0.72 + 0.28 * ndl) + vec3(0.20, 0.08, 0.22) * rim;
    } else {
      // Mode 5: UV Surface Stretch & Strain Grid (Tawawa diagnostic overlay)
      float safeZ = abs(vNilaLocal.z) < 1e-4 ? (vNilaLocal.z + 1e-4) : vNilaLocal.z;
      float phi = atan(vNilaLocal.x, safeZ) * 2.546479;
      vec2 guv = vec2(phi, vNilaLocal.y * 14.0);
      vec2 gf = fract(guv);
      float cellSum = floor(guv.x) + floor(guv.y);
      float checker = abs(cellSum - 2.0 * floor(cellSum * 0.5));
      float wire = max(step(0.90, gf.x), step(0.90, gf.y));
      float deform = clamp(abs(strain) * 1.65 + stretch * 0.75 + tHeat * 0.90, 0.0, 1.0);
      vec3 restCol = mix(vec3(0.09, 0.28, 0.34), vec3(0.16, 0.54, 0.58), checker);
      vec3 peakCol = mix(vec3(0.96, 0.62, 0.16), vec3(0.98, 0.20, 0.46), clamp(tHeat * 1.15, 0.0, 1.0));
      vec3 col = mix(mix(restCol, peakCol, deform), vec3(0.92, 0.98, 1.0), wire * (0.48 + 0.45 * deform));
      finalColor.rgb = col * ndl + vec3(0.10, 0.18, 0.24) * rim;
    }
  } else if (uNilaOptics.x < 0.5) {
    #ifdef NORMAL
    vec3 nW = normalize(normalW + vec3(0.0, 0.0005, 0.0));
    vec3 vW = normalize(vEyePosition.xyz - vPositionW + vec3(0.0, 0.0, 0.0005));
    float ndv = clamp(dot(nW, vW), 0.0, 1.0);
    vec3 keyDir = normalize(vec3(0.45, 0.65, 0.61));
    float ndlKey = dot(nW, keyDir);
    float scatterBand = exp(-nilaSq(ndlKey / 0.28)) * smoothstep(-0.48, 0.28, ndlKey);
    float warmWrap = smoothstep(-0.52, 0.22, ndlKey) * (1.0 - smoothstep(0.08, 0.55, ndlKey));
    float vellusRim = pow(max(1e-5, 1.0 - ndv), 3.1) * (0.52 + 0.48 * clamp(dot(nW, normalize(vec3(-0.35, 0.55, -0.75))), 0.0, 1.0));
    float vellusGain = clamp(uNilaAnat.w, 0.0, 1.8);
    float compW = 0.45 + 0.55 * vNilaTissue.x;
    finalColor.rgb += finalColor.rgb * (vec3(0.21, 0.052, 0.028) * scatterBand + vec3(0.09, 0.036, 0.015) * warmWrap) * compW;
    finalColor.rgb += vec3(0.042, 0.033, 0.026) * vellusRim * vellusGain;
    #endif
  } else if (uNilaOptics.x >= 1.5) {
    #ifdef NORMAL
    vec3 nW = normalize(normalW + vec3(0.0, 0.0005, 0.0));
    vec3 vW = normalize(vEyePosition.xyz - vPositionW + vec3(0.0, 0.0, 0.0005));
    vec3 keyDir = normalize(vec3(0.45, 0.65, 0.61));
    vec3 hairT = normalize(cross(nW, vec3(0.98, 0.14, 0.12)) + vec3(0.0, 1.0, 0.0) * 0.18);
    vec3 hVec = normalize(vW + keyDir);
    vec3 hShift1 = normalize(hVec + nW * 0.08);
    vec3 hShift2 = normalize(hVec - nW * 0.14);
    float td1 = clamp(dot(hairT, hShift1), -0.99, 0.99);
    float td2 = clamp(dot(hairT, hShift2), -0.99, 0.99);
    float sinTH1 = sqrt(max(1e-4, 1.0 - td1 * td1));
    float sinTH2 = sqrt(max(1e-4, 1.0 - td2 * td2));
    float glossGain = clamp(uNilaOptics.w, 0.25, 1.6);
    float primarySpec = pow(max(1e-5, sinTH1), 28.0) * 0.14 * glossGain;
    float secondarySpec = pow(max(1e-5, sinTH2), 12.0) * 0.065 * glossGain;
    float hairRim = pow(max(1e-5, 1.0 - clamp(dot(nW, vW), 0.0, 1.0)), 3.3);
    float backDot = clamp(dot(nW, normalize(vec3(-0.28, 0.58, -0.76))), 0.0, 1.0);
    float humidityGlow = 0.85 + 0.58 * clamp(uNilaDetail.y, 0.0, 1.5);
    finalColor.rgb += vec3(0.11, 0.11, 0.13) * primarySpec + vec3(0.09, 0.055, 0.036) * secondarySpec;
    finalColor.rgb += vec3(0.038, 0.028, 0.022) * hairRim * (0.35 + 0.65 * backDot) * humidityGlow;
    #endif
  }
`;

const WGSL_FRAG_HELPERS = /* wgsl */ `
varying vNilaLocal: vec3f;
varying vNilaStrain: vec3f;
varying vNilaTissue: vec2f;

fn nilaSqW(x: f32) -> f32 {
  return x * x;
}

fn nilaHexDistW(pIn: vec2f) -> f32 {
  let p = abs(pIn);
  return max(dot(p, normalize(vec2f(1.0, 1.7320508))), p.x);
}

fn nilaHexEdgeW(uv: vec2f) -> f32 {
  let r = vec2f(1.0, 1.7320508);
  let h = r * 0.5;
  let a = uv - floor(uv / r) * r - h;
  let uvh = uv - h;
  let b = uvh - floor(uvh / r) * r - h;
  let gv = select(b, a, dot(a, a) < dot(b, b));
  let hd = 0.5 - nilaHexDistW(gv);
  return smoothstep(0.065, 0.01, hd);
}
`;

const SHARED_WGSL_FRAG_BEFORE_LIGHTS = /* wgsl */ `
  if (uniforms.uNilaOptics.x < 0.5) {
    let absX: f32 = abs(fragmentInputs.vNilaLocal.x);
    let comp: f32 = fragmentInputs.vNilaTissue.x;
    let crease: f32 = fragmentInputs.vNilaTissue.y;
    let stretch: f32 = fragmentInputs.vNilaStrain.z;
    let tHeat: f32 = fragmentInputs.vNilaStrain.y;

    let cheekR: f32 = exp(-0.5 * nilaSqW((absX - 0.042) / 0.018)) * exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - 1.515) / 0.018)) * smoothstep(0.045, 0.09, fragmentInputs.vNilaLocal.z);
    let adiposeGlow: f32 = smoothstep(0.55, 0.96, comp) * 0.14;
    let exertFlush: f32 = clamp((cheekR * 0.55 + stretch * 0.30 + tHeat * 0.42 + adiposeGlow) * uniforms.uNilaFlex.x, 0.0, 0.42);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.16, 0.82, 0.76), exertFlush);

    let forearmVein: f32 = smoothstep(0.24, 0.44, absX) * smoothstep(0.92, 1.24, fragmentInputs.vNilaLocal.y) * step(0.0, fragmentInputs.vNilaLocal.z);
    let chestVein: f32 = smoothstep(1.22, 1.36, fragmentInputs.vNilaLocal.y) * step(absX, 0.14) * smoothstep(0.04, 0.11, fragmentInputs.vNilaLocal.z);
    let thighVein: f32 = smoothstep(0.50, 0.80, fragmentInputs.vNilaLocal.y) * smoothstep(0.03, 0.17, absX) * smoothstep(0.0, 0.10, fragmentInputs.vNilaLocal.z) * 0.42;
    let thinSkinMask: f32 = clamp(1.08 - comp * 0.42, 0.45, 1.0);
    let vWave: f32 = sin(fragmentInputs.vNilaLocal.x * 165.0 + sin(fragmentInputs.vNilaLocal.y * 92.0) * 1.9);
    let vLine: f32 = smoothstep(0.76, 0.99, abs(vWave)) * (forearmVein * 0.55 + chestVein * 0.38 + thighVein) * thinSkinMask * uniforms.uNilaFlex.y * 0.16;
    surfaceAlbedo = mix(surfaceAlbedo, vec3f(0.24, 0.31, 0.41), clamp(vLine, 0.0, 0.22));

    let foldWave: f32 = sin(fragmentInputs.vNilaLocal.y * 235.0 + fragmentInputs.vNilaLocal.x * 95.0) * 0.5 + 0.5;
    let foldShadow: f32 = crease * mix(0.03, 0.11, foldWave) * uniforms.uNilaZones.w;
    surfaceAlbedo = surfaceAlbedo * (1.0 - clamp(foldShadow, 0.0, 0.22));
    surfaceAlbedo = surfaceAlbedo * mix(vec3f(1.0), vec3f(1.04, 0.99, 0.97), clamp(stretch * 0.45, 0.0, 0.45));

    // Anatomical under-bust & under-glute gravity crescent folds + silvery stretch marks
    let ubC: f32 = 1.142 + 0.018 * nilaSqW((absX - 0.072) / 0.060);
    let ubF: f32 = exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - ubC) / 0.0075)) * smoothstep(0.022, 0.036, absX) * (1.0 - smoothstep(0.115, 0.148, absX)) * smoothstep(0.068, 0.125, fragmentInputs.vNilaLocal.z);
    let gfC: f32 = 0.764 + 0.020 * nilaSqW((absX - 0.092) / 0.075);
    let gfF: f32 = exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - gfC) / 0.009)) * smoothstep(0.016, 0.032, absX) * (1.0 - smoothstep(0.130, 0.168, absX)) * smoothstep(-0.025, -0.088, fragmentInputs.vNilaLocal.z);
    let foldDelta: f32 = clamp((uniforms.uNilaAnat.x - 1.0) * ubF * 0.22 + (uniforms.uNilaAnat.y - 1.0) * gfF * 0.26, -0.18, 0.24);
    surfaceAlbedo = surfaceAlbedo * (1.0 - foldDelta);

    let smZone: f32 = smoothstep(0.115, 0.165, absX) * (1.0 - smoothstep(0.185, 0.220, absX)) * exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - 0.795) / 0.085)) * 0.8 + exp(-0.5 * nilaSqW((absX - 0.095) / 0.032)) * exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - 1.168) / 0.022)) * smoothstep(0.085, 0.145, fragmentInputs.vNilaLocal.z) * 0.5;
    let smRib: f32 = max(0.0, sin(fragmentInputs.vNilaLocal.x * 430.0 + fragmentInputs.vNilaLocal.y * 95.0) - 0.80) / 0.20;
    surfaceAlbedo = mix(surfaceAlbedo, vec3f(0.84, 0.77, 0.74), clamp(smZone * smRib * max(0.0, uniforms.uNilaAnat.z - 0.5) * 0.16, 0.0, 0.18));

    let poreMicro: f32 = sin(fragmentInputs.vNilaLocal.x * 1650.0) * cos(fragmentInputs.vNilaLocal.y * 1650.0) * 0.008 * clamp(uniforms.uNilaDetail.z - 0.6, 0.0, 1.0);
    surfaceAlbedo = surfaceAlbedo * (1.0 + poreMicro);

    let bandUnder: f32 = exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - 1.132) / 0.008)) * step(absX, 0.16);
    let bandWaist: f32 = exp(-0.5 * nilaSqW((fragmentInputs.vNilaLocal.y - 0.980) / 0.009)) * step(absX, 0.17);
    let bandPress: f32 = (bandUnder + bandWaist) * uniforms.uNilaOptics.y;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.08, 0.88, 0.85), clamp(bandPress * 0.35, 0.0, 0.28));

    // Fading rosy pinch / slap mark
    let mDist: f32 = length(fragmentInputs.vPositionW - uniforms.uNilaMarkPos.xyz);
    let mRad: f32 = max(0.025, uniforms.uNilaMarkPos.w);
    let markW: f32 = exp(-nilaSqW(mDist / (mRad * 0.52))) * uniforms.uNilaMarkVal.x;
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.24, 0.62, 0.64), clamp(markW * 0.58, 0.0, 0.55));
  } else if (uniforms.uNilaOptics.x < 1.5) {
    let weaveStretch: f32 = clamp(fragmentInputs.vNilaStrain.z * 0.26 + fragmentInputs.vNilaStrain.y * 0.16, 0.0, 0.32);
    surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * vec3f(1.16, 1.11, 1.14) + vec3f(0.016, 0.012, 0.014), weaveStretch);
    #ifdef MAINUV1
    let gUV: vec2f = fragmentInputs.vMainUV1 * 14.0;
    #else
    let gUV: vec2f = vec2f((fragmentInputs.vNilaLocal.x + fragmentInputs.vNilaLocal.z) * 44.0, fragmentInputs.vNilaLocal.y * 44.0);
    #endif
    let pMode: f32 = uniforms.uNilaMarkVal.z;
    if (pMode > 0.5 && pMode < 1.5) {
      let fA = abs(fract(gUV.x + gUV.y) - 0.5);
      let fB = abs(fract(gUV.x - gUV.y) - 0.5);
      let net = 1.0 - smoothstep(0.02, 0.11, min(fA, fB));
      let floral = smoothstep(0.32, 0.88, cos(gUV.x * 6.28318) * cos(gUV.y * 6.28318)) * 0.72;
      let lace = max(net, floral);
      surfaceAlbedo = mix(vec3f(0.46, 0.34, 0.28), surfaceAlbedo * 1.28 + vec3f(0.04, 0.03, 0.04), clamp(lace, 0.18, 1.0));
    } else if (pMode >= 1.5 && pMode < 2.5) {
      let mA = abs(fract((gUV.x + gUV.y) * 1.35) - 0.5);
      let mB = abs(fract((gUV.x - gUV.y) * 1.35) - 0.5);
      let grid = 1.0 - smoothstep(0.03, 0.11, min(mA, mB));
      surfaceAlbedo = mix(vec3f(0.44, 0.32, 0.27), surfaceAlbedo * 1.22 + vec3f(0.04, 0.04, 0.05), clamp(grid, 0.16, 1.0));
    } else if (pMode >= 2.5) {
      let shift: f32 = gUV.x * 0.45 + gUV.y * 0.28 + uniforms.uNilaOptics.z * 0.6;
      let holo: vec3f = 0.5 + 0.5 * cos(shift + vec3f(0.0, 2.094, 4.188));
      surfaceAlbedo = mix(surfaceAlbedo, holo * 0.48 + vec3f(0.06, 0.05, 0.08), 0.44);
    }
  }
`;

const SHARED_WGSL_FRAG_BEFORE_FRAGCOLOR = /* wgsl */ `
#ifndef DEPTHPREPASS
  if (uniforms.uNilaViz.x >= 0.5) {
    #ifdef NORMAL
    let nW: vec3f = normalize(normalW + vec3f(0.0, 0.0005, 0.0));
    #else
    let nW: vec3f = vec3f(0.0, 0.0, 1.0);
    #endif
    let vW: vec3f = normalize(scene.vEyePosition.xyz - fragmentInputs.vPositionW + vec3f(0.0, 0.0, 0.0005));
    let ndl: f32 = 0.56 + 0.44 * clamp(dot(nW, normalize(vec3f(0.42, 0.72, 0.55))), -0.25, 1.0);
    let rim: f32 = pow(max(1e-5, clamp(1.0 - max(dot(nW, vW), 0.0), 0.0, 1.0)), 2.8);
    let strain: f32 = fragmentInputs.vNilaStrain.x;
    let tHeat: f32 = fragmentInputs.vNilaStrain.y;
    let stretch: f32 = fragmentInputs.vNilaStrain.z;
    let comp: f32 = fragmentInputs.vNilaTissue.x;

    if (uniforms.uNilaViz.x < 1.5) {
      let baseCol = vec3f(0.28, 0.30, 0.35);
      let tensCol = mix(vec3f(0.95, 0.48, 0.12), vec3f(1.0, 0.14, 0.28), smoothstep(0.25, 0.95, strain));
      let compCol = mix(vec3f(0.10, 0.56, 0.95), vec3f(0.22, 0.94, 1.0), smoothstep(0.20, 0.85, -strain));
      var col = select(
        mix(baseCol, compCol, clamp(-strain * 1.15, 0.0, 1.0)),
        mix(baseCol, tensCol, clamp(strain * 1.15, 0.0, 1.0)),
        strain >= 0.0
      );
      let fVal = abs(strain) * 8.5 + 0.5;
      let iso = 1.0 - smoothstep(0.0, 0.09, abs((fVal - floor(fVal)) - 0.5));
      col = mix(col, vec3f(0.98, 0.99, 1.0), iso * smoothstep(0.04, 0.18, abs(strain)) * 0.65);
      finalColor = vec4f(col * ndl + vec3f(0.10, 0.14, 0.20) * rim, finalColor.a);
    } else if (uniforms.uNilaViz.x < 2.5) {
      let cBone = vec3f(0.14, 0.20, 0.44);
      let cMuscle = vec3f(0.10, 0.58, 0.56);
      let cCushion = vec3f(0.92, 0.64, 0.18);
      let cAdipose = vec3f(0.95, 0.24, 0.38);
      var tc: vec3f = mix(cCushion, cAdipose, smoothstep(0.78, 0.98, comp));
      if (comp < 0.45) {
        tc = mix(cBone, cMuscle, smoothstep(0.12, 0.45, comp));
      } else if (comp < 0.78) {
        tc = mix(cMuscle, cCushion, smoothstep(0.45, 0.78, comp));
      }
      let fBand = comp * 7.0;
      let band = 1.0 - smoothstep(0.0, 0.07, abs((fBand - floor(fBand)) - 0.5));
      tc = mix(tc, vec3f(1.0, 0.96, 0.90), band * 0.28);
      if (uniforms.uNilaOptics.x >= 0.5) {
        tc = mix(tc, vec3f(0.82, 0.86, 0.96), 0.32);
      }
      finalColor = vec4f(tc * ndl + vec3f(0.16, 0.18, 0.24) * rim, finalColor.a);
    } else if (uniforms.uNilaViz.x < 3.5) {
      let hex = nilaHexEdgeW(vec2f(fragmentInputs.vNilaLocal.x + fragmentInputs.vNilaLocal.z * 0.65, fragmentInputs.vNilaLocal.y) * 44.0);
      let baseDark = vec3f(0.045, 0.055, 0.090) + vec3f(0.025, 0.065, 0.095) * (comp * 0.6 + hex * 0.55);
      let fresCyan = vec3f(0.12, 0.88, 1.0) * rim * (1.25 + hex * 0.35);
      let hotCol = mix(vec3f(0.85, 0.16, 0.72), vec3f(1.0, 0.76, 0.18), smoothstep(0.35, 1.15, tHeat));
      let col = mix(baseDark, hotCol, clamp(tHeat * 0.95, 0.0, 1.0)) + fresCyan;
      finalColor = vec4f(col, finalColor.a);
    } else if (uniforms.uNilaViz.x < 4.5) {
      let perf: f32 = clamp(0.18 + comp * 0.44 + uniforms.uNilaFlex.x * 0.18 + stretch * 0.22 + tHeat * 0.45, 0.0, 1.25);
      let t0 = vec3f(0.08, 0.07, 0.28);
      let t1 = vec3f(0.54, 0.09, 0.48);
      let t2 = vec3f(0.95, 0.34, 0.10);
      let t3 = vec3f(1.00, 0.88, 0.45);
      var col: vec3f = mix(t2, t3, smoothstep(0.75, 1.15, perf));
      if (perf < 0.38) {
        col = mix(t0, t1, smoothstep(0.15, 0.38, perf));
      } else if (perf < 0.75) {
        col = mix(t1, t2, smoothstep(0.38, 0.75, perf));
      }
      finalColor = vec4f(col * (0.72 + 0.28 * ndl) + vec3f(0.20, 0.08, 0.22) * rim, finalColor.a);
    } else {
      let safeZ: f32 = fragmentInputs.vNilaLocal.z + select(0.0, 1e-4, abs(fragmentInputs.vNilaLocal.z) < 1e-4);
      let phi: f32 = atan2(fragmentInputs.vNilaLocal.x, safeZ) * 2.546479;
      let guv: vec2f = vec2f(phi, fragmentInputs.vNilaLocal.y * 14.0);
      let gf: vec2f = fract(guv);
      let cellSum: f32 = floor(guv.x) + floor(guv.y);
      let checker: f32 = abs(cellSum - 2.0 * floor(cellSum * 0.5));
      let wire: f32 = max(step(0.90, gf.x), step(0.90, gf.y));
      let deform: f32 = clamp(abs(strain) * 1.65 + stretch * 0.75 + tHeat * 0.90, 0.0, 1.0);
      let restCol: vec3f = mix(vec3f(0.09, 0.28, 0.34), vec3f(0.16, 0.54, 0.58), checker);
      let peakCol: vec3f = mix(vec3f(0.96, 0.62, 0.16), vec3f(0.98, 0.20, 0.46), clamp(tHeat * 1.15, 0.0, 1.0));
      let col: vec3f = mix(mix(restCol, peakCol, deform), vec3f(0.92, 0.98, 1.0), wire * (0.48 + 0.45 * deform));
      finalColor = vec4f(col * ndl + vec3f(0.10, 0.18, 0.24) * rim, finalColor.a);
    }
  } else if (uniforms.uNilaOptics.x < 0.5) {
    #ifdef NORMAL
    let nW: vec3f = normalize(normalW + vec3f(0.0, 0.0005, 0.0));
    let vW: vec3f = normalize(scene.vEyePosition.xyz - fragmentInputs.vPositionW + vec3f(0.0, 0.0, 0.0005));
    let ndv: f32 = clamp(dot(nW, vW), 0.0, 1.0);
    let keyDir: vec3f = normalize(vec3f(0.45, 0.65, 0.61));
    let ndlKey: f32 = dot(nW, keyDir);
    let scatterBand: f32 = exp(-nilaSqW(ndlKey / 0.28)) * smoothstep(-0.48, 0.28, ndlKey);
    let warmWrap: f32 = smoothstep(-0.52, 0.22, ndlKey) * (1.0 - smoothstep(0.08, 0.55, ndlKey));
    let vellusRim: f32 = pow(max(1e-5, 1.0 - ndv), 3.1) * (0.52 + 0.48 * clamp(dot(nW, normalize(vec3f(-0.35, 0.55, -0.75))), 0.0, 1.0));
    let vellusGain: f32 = clamp(uniforms.uNilaAnat.w, 0.0, 1.8);
    let compW: f32 = 0.45 + 0.55 * fragmentInputs.vNilaTissue.x;
    let sRgb: vec3f = finalColor.rgb + finalColor.rgb * (vec3f(0.21, 0.052, 0.028) * scatterBand + vec3f(0.09, 0.036, 0.015) * warmWrap) * compW + vec3f(0.042, 0.033, 0.026) * vellusRim * vellusGain;
    finalColor = vec4f(sRgb, finalColor.a);
    #endif
  } else if (uniforms.uNilaOptics.x >= 1.5) {
    #ifdef NORMAL
    let nW: vec3f = normalize(normalW + vec3f(0.0, 0.0005, 0.0));
    let vW: vec3f = normalize(scene.vEyePosition.xyz - fragmentInputs.vPositionW + vec3f(0.0, 0.0, 0.0005));
    let keyDir: vec3f = normalize(vec3f(0.45, 0.65, 0.61));
    let hairT: vec3f = normalize(cross(nW, vec3f(0.98, 0.14, 0.12)) + vec3f(0.0, 1.0, 0.0) * 0.18);
    let hVec: vec3f = normalize(vW + keyDir);
    let hShift1: vec3f = normalize(hVec + nW * 0.08);
    let hShift2: vec3f = normalize(hVec - nW * 0.14);
    let td1: f32 = clamp(dot(hairT, hShift1), -0.99, 0.99);
    let td2: f32 = clamp(dot(hairT, hShift2), -0.99, 0.99);
    let sinTH1: f32 = sqrt(max(1e-4, 1.0 - td1 * td1));
    let sinTH2: f32 = sqrt(max(1e-4, 1.0 - td2 * td2));
    let glossGain: f32 = clamp(uniforms.uNilaOptics.w, 0.25, 1.6);
    let primarySpec: f32 = pow(max(1e-5, sinTH1), 28.0) * 0.14 * glossGain;
    let secondarySpec: f32 = pow(max(1e-5, sinTH2), 12.0) * 0.065 * glossGain;
    let hairRim: f32 = pow(max(1e-5, 1.0 - clamp(dot(nW, vW), 0.0, 1.0)), 3.3);
    let backDot: f32 = clamp(dot(nW, normalize(vec3f(-0.28, 0.58, -0.76))), 0.0, 1.0);
    let humidityGlow: f32 = 0.85 + 0.58 * clamp(uniforms.uNilaDetail.y, 0.0, 1.5);
    let hCol: vec3f = finalColor.rgb + vec3f(0.11, 0.11, 0.13) * primarySpec + vec3f(0.09, 0.055, 0.036) * secondarySpec + vec3f(0.038, 0.028, 0.022) * hairRim * (0.35 + 0.65 * backDot) * humidityGlow;
    finalColor = vec4f(hCol, finalColor.a);
    #endif
  }
#endif
`;

export class NilaSkinBiomechPlugin extends MaterialPluginBase {
  constructor(material, sharedState, isGarment = false, isHair = false) {
    super(material, "NilaSkinBiomech", 215, { NILA_BIOMECH: true }, true, true, false);
    this._state = sharedState;
    this._isGarment = isGarment;
    this._isHair = isHair;
    this._opticsVec = new Vector4(isHair ? 2.0 : isGarment ? 1.0 : 0.0, 0.72, 0, 1.0);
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
        { name: "uNilaWavePos0", size: 4, type: "vec4" },
        { name: "uNilaWavePos1", size: 4, type: "vec4" },
        { name: "uNilaWavePos2", size: 4, type: "vec4" },
        { name: "uNilaWavePos3", size: 4, type: "vec4" },
        { name: "uNilaWaveDisp0", size: 4, type: "vec4" },
        { name: "uNilaWaveDisp1", size: 4, type: "vec4" },
        { name: "uNilaWaveDisp2", size: 4, type: "vec4" },
        { name: "uNilaWaveDisp3", size: 4, type: "vec4" },
        { name: "uNilaDynUpper", size: 4, type: "vec4" },
        { name: "uNilaDynLower", size: 4, type: "vec4" },
        { name: "uNilaDynLimb", size: 4, type: "vec4" },
        { name: "uNilaFlex", size: 4, type: "vec4" },
        { name: "uNilaZones", size: 4, type: "vec4" },
        { name: "uNilaOptics", size: 4, type: "vec4" },
        { name: "uNilaViz", size: 4, type: "vec4" },
        { name: "uNilaMarkPos", size: 4, type: "vec4" },
        { name: "uNilaMarkVal", size: 4, type: "vec4" },
        { name: "uNilaHair", size: 4, type: "vec4" },
        { name: "uNilaAnat", size: 4, type: "vec4" },
        { name: "uNilaDetail", size: 4, type: "vec4" },
      ],
    };
  }

  bindForSubMesh(uniformBuffer) {
    if (!this._enabled) return;
    const s = this._state;
    uniformBuffer.updateVector4("uNilaWavePos0", s.wavePos[0]);
    uniformBuffer.updateVector4("uNilaWavePos1", s.wavePos[1]);
    uniformBuffer.updateVector4("uNilaWavePos2", s.wavePos[2]);
    uniformBuffer.updateVector4("uNilaWavePos3", s.wavePos[3]);
    uniformBuffer.updateVector4("uNilaWaveDisp0", s.waveDisp[0]);
    uniformBuffer.updateVector4("uNilaWaveDisp1", s.waveDisp[1]);
    uniformBuffer.updateVector4("uNilaWaveDisp2", s.waveDisp[2]);
    uniformBuffer.updateVector4("uNilaWaveDisp3", s.waveDisp[3]);
    uniformBuffer.updateVector4("uNilaDynUpper", s.dynUpper);
    uniformBuffer.updateVector4("uNilaDynLower", s.dynLower);
    uniformBuffer.updateVector4("uNilaDynLimb", s.dynLimb);
    uniformBuffer.updateVector4("uNilaFlex", s.flex);
    uniformBuffer.updateVector4("uNilaZones", s.zones);
    this._opticsVec.set(this._isHair ? 2.0 : this._isGarment ? 1.0 : 0.0, s.optics.y, s.optics.z, s.optics.w);
    uniformBuffer.updateVector4("uNilaOptics", this._opticsVec);
    uniformBuffer.updateVector4("uNilaViz", s.viz);
    uniformBuffer.updateVector4("uNilaMarkPos", s.markPos);
    uniformBuffer.updateVector4("uNilaMarkVal", s.markVal);
    uniformBuffer.updateVector4("uNilaHair", s.hair);
    uniformBuffer.updateVector4("uNilaAnat", s.anat);
    uniformBuffer.updateVector4("uNilaDetail", s.detail);
  }

  getCustomCode(shaderType, shaderLanguage = ShaderLanguage.GLSL) {
    const isWGSL = shaderLanguage === ShaderLanguage.WGSL;
    if (shaderType === "vertex") {
      if (isWGSL) {
        return {
          CUSTOM_VERTEX_DEFINITIONS: WGSL_VERT_HELPERS,
          CUSTOM_VERTEX_UPDATE_WORLDPOS: SHARED_WGSL_VERT_BODY,
        };
      }
      return {
        CUSTOM_VERTEX_DEFINITIONS: GLSL_VERT_HELPERS,
        CUSTOM_VERTEX_UPDATE_WORLDPOS: SHARED_GLSL_VERT_BODY,
      };
    }

    if (shaderType === "fragment") {
      if (isWGSL) {
        return {
          CUSTOM_FRAGMENT_DEFINITIONS: WGSL_FRAG_HELPERS,
          CUSTOM_FRAGMENT_BEFORE_LIGHTS: SHARED_WGSL_FRAG_BEFORE_LIGHTS,
          CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: SHARED_WGSL_FRAG_BEFORE_FRAGCOLOR,
        };
      }
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: GLSL_FRAG_HELPERS,
        CUSTOM_FRAGMENT_BEFORE_LIGHTS: SHARED_GLSL_FRAG_BEFORE_LIGHTS,
        CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: SHARED_GLSL_FRAG_BEFORE_FRAGCOLOR,
      };
    }

    return null;
  }
}

export const NILA_LOOK_MODES = {
  studio: 0,
  stress: 1,
  tissue: 2,
  touch: 3,
  thermal: 4,
  grid: 5,
};

export function createBiomechUniformState() {
  const state = {
    wavePos: [
      new Vector4(0, 1.15, 0.25, 0),
      new Vector4(0, 0.85, -0.25, 0),
      new Vector4(0, 0.70, 0.25, 0),
      new Vector4(0, 1.50, 0.25, 0),
    ],
    waveDisp: [
      new Vector4(0, 0, 0, 0),
      new Vector4(0, 0, 0, 0),
      new Vector4(0, 0, 0, 0),
      new Vector4(0, 0, 0, 0),
    ],
    dynUpper: new Vector4(0, 0, 0, 0),
    dynLower: new Vector4(0, 0, 0, 0),
    dynLimb: new Vector4(0, 0, 0, 0),
    flex: new Vector4(0.32, 0.28, 0.22, 0.35),
    zones: new Vector4(0.08, 0.08, 0.12, 1.0),
    optics: new Vector4(0.0, 0.72, 0.0, 1.0),
    viz: new Vector4(0.0, 1.25, 0.0, 0.0),
    markPos: new Vector4(0.0, 1.15, 0.25, 0.08),
    markVal: new Vector4(0.0, 0.0, 0.0, 0.0),
    hair: new Vector4(0.0, 0.0, 0.0, 0.0),
    anat: new Vector4(1.0, 1.0, 0.95, 0.95),
    detail: new Vector4(1.0, 0.35, 1.0, 1.0),
    bandCompression: 0.72,
    elasticity: 1.0,
    time: 0,
    lookMode: "studio",
    setLookMode(mode) {
      const key = typeof mode === "string" ? mode : "studio";
      state.lookMode = key in NILA_LOOK_MODES ? key : "studio";
      state.viz.x = NILA_LOOK_MODES[state.lookMode];
    },
    setStrainGain(val) {
      state.viz.y = Math.max(0.25, Math.min(3.0, val));
    },
    setBandCompression(val) {
      state.bandCompression = val;
      state.optics.y = val;
    },
  };
  return state;
}

/**
 * Configures every skin, eye, teeth, hair, and skin-fit PBR material parameter
 * using Babylon PBRMaterial + SubSurface + DetailMap + Sheen + ClearCoat + NilaSkinBiomechPlugin.
 */
export function configureNilaMaterials(scene, meshes, uniformState, enablePrePass = true) {
  const detailTex = createSkinDetailTexture(scene);
  const byName = new Map();
  const attachedPlugins = [];
  const skinMaterials = [];
  const eyeMaterials = [];
  const hairMaterials = [];
  const lashMeshes = [];
  if (uniformState) uniformState._skinMaterials = skinMaterials;

  for (const mesh of meshes) {
    if (mesh.name) byName.set(mesh.name, mesh);
    const mat = mesh.material;
    if (!mat) continue;

    const mName = (mat.name || "").toLowerCase();
    const meshName = (mesh.name || "").toLowerCase();

    if (mName.includes("character surface") || meshName === "fitted body") {
      mat.metallic = 0.0;
      mat.roughness = 0.72;
      mat.specularIntensity = 0.44;
      mat.useAmbientOcclusionFromMetallicTextureRed = true;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.ambientTextureStrength = 0.44;
      if (mat.bumpTexture) mat.bumpTexture.level = 1.20;

      mat.detailMap.isEnabled = true;
      mat.detailMap.texture = detailTex;
      mat.detailMap.diffuseBlendLevel = 0.12;
      mat.detailMap.bumpLevel = 0.48;
      mat.detailMap.roughnessBlendLevel = 0.34;

      mat.subSurface.isTranslucencyEnabled = true;
      mat.subSurface.translucencyIntensity = 0.56;
      mat.subSurface.diffusionDistance = new Color3(0.52, 0.18, 0.09);
      mat.subSurface.tintColor = new Color3(0.94, 0.38, 0.25);
      mat.subSurface.useAlbedoToTintTranslucency = true;
      mat.subSurface.minimumThickness = 0.12;
      mat.subSurface.maximumThickness = 1.72;
      if (enablePrePass) {
        try {
          const ssCfg = typeof scene.enableSubSurfaceForPrePass === "function" ? scene.enableSubSurfaceForPrePass() : null;
          if (ssCfg) {
            ssCfg.metersPerUnit = 1.0;
            mat.subSurface.isScatteringEnabled = true;
            mat.subSurface.scatteringDiffusionProfile = new Color3(0.52, 0.18, 0.09);
          }
        } catch (err) {
          console.warn("[NilaSkinMaterial] PrePass subsurface skipped:", err);
        }
      }

      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.26;
      mat.sheen.color = new Color3(1.0, 0.91, 0.83);
      mat.sheen.roughness = 0.58;

      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.06;
      mat.clearCoat.roughness = 0.30;
      mat.clearCoat.indexOfRefraction = 1.42;

      skinMaterials.push(mat);
      if (!mat.pluginManager?.getPlugin("NilaSkinBiomech")) {
        attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, false));
      }
      mesh.receiveShadows = true;
    } else if (mName.includes("skinfit")) {
      mat.metallic = 0.0;
      mat.roughness = 0.86;
      mat.useAmbientOcclusionFromMetallicTextureRed = true;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.backFaceCulling = false;
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.42;
      mat.sheen.color = new Color3(0.24, 0.22, 0.28);
      mat.sheen.roughness = 0.68;
      if (!mat.pluginManager?.getPlugin("NilaSkinBiomech")) {
        attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, true));
      }
      mesh.receiveShadows = true;
    } else if (mName.includes("cornea") || mName.includes("iris")) {
      mat.metallic = 0.0;
      mat.roughness = 0.14;
      mat.specularIntensity = 0.35;
      mat.environmentIntensity = 0.18;
      mat.emissiveColor = new Color3(0.0, 0.0, 0.0);
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.24;
      mat.clearCoat.roughness = 0.07;
      mat.clearCoat.indexOfRefraction = 1.376;
      eyeMaterials.push(mat);
      mesh.receiveShadows = false;
    } else if (mName.includes("nila long waves")) {
      mat.albedoColor = new Color3(0.042, 0.036, 0.040);
      mat.metallic = 0.0;
      mat.roughness = 0.44;
      mat.specularIntensity = 0.38;
      mat.environmentIntensity = 0.30;
      mat.backFaceCulling = false;
      mat.transparencyMode = 3;
      mat.alphaCutOff = 0.14;
      mat.needDepthPrePass = false;
      mat.anisotropy.isEnabled = true;
      mat.anisotropy.intensity = 0.65;
      mat.anisotropy.direction = new Vector2(0, 1);
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.16;
      mat.sheen.color = new Color3(0.18, 0.14, 0.14);
      hairMaterials.push(mat);
      if (!mat.pluginManager?.getPlugin("NilaSkinBiomech")) {
        attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, false, true));
      }
      mesh.receiveShadows = true;
    } else if (mName.includes("fitted cards") || mName.includes("eyebrows") || mName.includes("lashes")) {
      mat.backFaceCulling = false;
      if (mName.includes("fitted cards")) {
        mat.albedoColor = new Color3(0.036, 0.031, 0.035);
        mat.roughness = 0.50;
        mat.specularIntensity = 0.32;
        mat.environmentIntensity = 0.24;
        mat.transparencyMode = 3;
        mat.alphaCutOff = 0.34;
        mat.needDepthPrePass = false;
        mat.anisotropy.isEnabled = true;
        mat.anisotropy.intensity = 0.58;
        mat.anisotropy.direction = new Vector2(0, 1);
        mat.sheen.isEnabled = true;
        mat.sheen.intensity = 0.14;
        mat.sheen.color = new Color3(0.16, 0.12, 0.12);
        hairMaterials.push(mat);
        if (!mat.pluginManager?.getPlugin("NilaSkinBiomech")) {
          attachedPlugins.push(new NilaSkinBiomechPlugin(mat, uniformState, false, true));
        }
      } else if (mName.includes("lashes")) {
        mesh.isVisible = true;
        mat.albedoColor = new Color3(0.014, 0.011, 0.011);
        mat.roughness = 0.42;
        mat.specularIntensity = 0.14;
        mat.transparencyMode = 2;
        mat.alpha = 0.86;
        mat.needDepthPrePass = false;
        mat.backFaceCulling = false;
        mesh.receiveShadows = false;
        lashMeshes.push(mesh);
      } else {
        mat.transparencyMode = 2;
        mat.alpha = 0.82;
        mat.needDepthPrePass = false;
        mat.albedoColor = new Color3(0.015, 0.012, 0.012);
        mat.roughness = 0.38;
        mat.anisotropy.isEnabled = true;
        mat.anisotropy.intensity = 0.34;
      }
    } else if (mName.includes("enamel") || mName.includes("gums")) {
      mat.albedoColor = new Color3(0.86, 0.82, 0.77);
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.36;
      mat.clearCoat.roughness = 0.16;
    }
  }

  return { detailTex, attachedPlugins, byName, skinMaterials, eyeMaterials, hairMaterials, lashMeshes };
}
