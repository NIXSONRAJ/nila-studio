import { NILA_MASTER_SPEC_DEFAULTS } from "./muscleBiomechanics.js";

export const NILA_MASTER_SPEC_PROMPT =
  "Build Nila 165 cm 63 kg 38-24-40 soft hourglass: narrow ribcage, softly toned abdomen, wide rounded pelvis, 38D/DD teardrop pendulum with 6 cm dusky rose-brown areolas, ~20 deg button nipples, under-bust crescent fold, full glutes with gravity under-butt folds and touching upper thighs, occipital protrusion, Kerala humid black waves and baby hairs, porcelain pores, silvery stretch marks, right-hip +2.5 mm asymmetry, and 7 canonical moles.";

export const ANTHROPOMETRIC_BOUNDS = {
  measurements: {
    waist: [-0.20, 1.00],
    hips: [-0.20, 1.00],
    thighs: [-0.20, 1.00],
    glutes: [-0.20, 1.00],
    bust: [-0.25, 1.00],
    shoulders: [-0.30, 0.80],
    tone: [0.00, 1.25],
    heightScale: [0.92, 1.08],
  },
  anat: {
    bustFoldDepth: [0.0, 1.60],
    gluteFoldDepth: [0.0, 1.60],
    stretchMarks: [0.0, 1.80],
    vellusBodyHair: [0.0, 1.80],
  },
  detail: {
    asymmetryGain: [0.0, 1.50],
    humidityFrizz: [0.0, 1.50],
    poreDepth: [0.20, 2.00],
    moleWeight: [0.0, 1.50],
  },
  optics: {
    muscleGain: [0.0, 2.0],
    skinStretchGain: [0.0, 2.0],
    creaseGain: [0.0, 2.0],
    veinGain: [0.0, 2.0],
    flushGain: [0.0, 2.0],
    sss: [0.05, 0.95],
    pores: [0.20, 2.20],
    peach: [0.0, 0.80],
    oil: [0.0, 0.65],
  },
  physics: {
    softness: [0.25, 1.85],
    damping: [0.25, 1.65],
    touchRadius: [0.06, 0.22],
    strainGain: [0.40, 2.60],
  },
  whrMin: 0.52,
  whrMax: 0.86,
};

export function computeAnthropometricMetrics(m = {}) {
  const waist = Number.isFinite(m.waist) ? m.waist : NILA_MASTER_SPEC_DEFAULTS.measurements.waist;
  const hips = Number.isFinite(m.hips) ? m.hips : NILA_MASTER_SPEC_DEFAULTS.measurements.hips;
  const thighs = Number.isFinite(m.thighs) ? m.thighs : NILA_MASTER_SPEC_DEFAULTS.measurements.thighs;
  const glutes = Number.isFinite(m.glutes) ? m.glutes : NILA_MASTER_SPEC_DEFAULTS.measurements.glutes;
  const bust = Number.isFinite(m.bust) ? m.bust : NILA_MASTER_SPEC_DEFAULTS.measurements.bust;
  const tone = Number.isFinite(m.tone) ? m.tone : NILA_MASTER_SPEC_DEFAULTS.measurements.tone;
  const heightScale = Number.isFinite(m.heightScale) ? m.heightScale : 1.0;

  const heightCm = Math.round(165 * heightScale);
  const waistCm = 62.6 - waist * 5.714;
  const hipsCm = 96.8 + hips * 10.0 + glutes * 4.286;
  const bustCm = 92.9 + bust * 10.0;
  const thighCm = 57.6 + thighs * 8.0;
  const whr = hipsCm > 1 ? waistCm / hipsCm : 0.60;
  const weightKg = Math.max(
    46.0,
    Math.min(
      84.0,
      63.0 * Math.pow(heightScale, 2.2) +
        (bust - 0.36) * 2.8 +
        (hips - 0.30) * 4.8 +
        (thighs - 0.36) * 4.2 +
        (glutes - 0.42) * 3.8 +
        (0.28 - waist) * 2.6 +
        (tone - 0.22) * 1.8
    )
  );

  return {
    heightCm,
    weightKg,
    waistCm,
    hipsCm,
    bustCm,
    thighCm,
    waistIn: waistCm / 2.54,
    hipsIn: hipsCm / 2.54,
    bustIn: bustCm / 2.54,
    thighIn: thighCm / 2.54,
    whr,
  };
}

export function computeExpectedWHR(waist, hips, glutes = NILA_MASTER_SPEC_DEFAULTS.measurements.glutes) {
  return computeAnthropometricMetrics({ waist, hips, glutes }).whr;
}

export function validateAndClampBiomechSpec(spec, baseline) {
  const errors = [];
  const warnings = [];
  const out = {
    measurements: { ...baseline.measurements },
    anat: { ...(baseline.anat || NILA_MASTER_SPEC_DEFAULTS.anat) },
    detail: { ...(baseline.detail || NILA_MASTER_SPEC_DEFAULTS.detail) },
    optics: { ...baseline.optics },
    physics: { ...baseline.physics },
    state: { ...baseline.state },
    jointOverrides: Array.isArray(spec?.jointOverrides) ? [...spec.jointOverrides] : [...baseline.jointOverrides],
  };

  if (!spec || typeof spec !== "object") {
    errors.push("AI spec payload missing or non-object");
    return {
      valid: false,
      clampedSpec: baseline,
      errors,
      warnings,
      whr: computeExpectedWHR(baseline.measurements.waist, baseline.measurements.hips, baseline.measurements.glutes),
    };
  }

  const checkGroup = (grpName, boundsMap, srcObj, dstObj) => {
    if (!srcObj || typeof srcObj !== "object") return;
    for (const [k, rawVal] of Object.entries(srcObj)) {
      if (!(k in boundsMap)) continue;
      const val = Number(rawVal);
      if (!Number.isFinite(val)) {
        errors.push(`Non-finite value for ${grpName}.${k}`);
        continue;
      }
      const [lo, hi] = boundsMap[k];
      if (val < lo - 0.15 || val > hi + 0.15) {
        errors.push(`${grpName}.${k}=${val.toFixed(2)} violates anatomical limit [${lo}, ${hi}]`);
      } else if (val < lo || val > hi) {
        warnings.push(`${grpName}.${k} clamped to [${lo}, ${hi}]`);
      }
      dstObj[k] = Math.max(lo, Math.min(hi, val));
    }
  };

  checkGroup("measurements", ANTHROPOMETRIC_BOUNDS.measurements, spec.measurements, out.measurements);
  checkGroup("anat", ANTHROPOMETRIC_BOUNDS.anat, spec.anat, out.anat);
  checkGroup("detail", ANTHROPOMETRIC_BOUNDS.detail, spec.detail, out.detail);
  checkGroup("optics", ANTHROPOMETRIC_BOUNDS.optics, spec.optics, out.optics);
  checkGroup("physics", ANTHROPOMETRIC_BOUNDS.physics, spec.physics, out.physics);

  if (spec.optics && typeof spec.optics === "object") {
    if (Number.isFinite(Number(spec.optics.skinRoughness))) {
      out.optics.skinRoughness = Math.max(0.35, Math.min(0.95, Number(spec.optics.skinRoughness)));
    }
    if (Number.isFinite(Number(spec.optics.skinCoat))) {
      out.optics.skinCoat = Math.max(0.0, Math.min(0.65, Number(spec.optics.skinCoat)));
    }
  }

  if (spec.vfx && typeof spec.vfx === "object") {
    out.vfx = { ...(baseline.vfx || {}) };
    const clampNum = (val, lo, hi, fallback) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
    };
    if ("exposure" in spec.vfx) out.vfx.exposure = clampNum(spec.vfx.exposure, 0.72, 1.75, out.vfx.exposure ?? 1.18);
    if ("contrast" in spec.vfx) out.vfx.contrast = clampNum(spec.vfx.contrast, 0.80, 1.60, out.vfx.contrast ?? 1.18);
    if ("rimIntensity" in spec.vfx) out.vfx.rimIntensity = clampNum(spec.vfx.rimIntensity, 0.4, 4.5, out.vfx.rimIntensity ?? 2.45);
    if ("keyIntensity" in spec.vfx) out.vfx.keyIntensity = clampNum(spec.vfx.keyIntensity, 0.8, 4.5, out.vfx.keyIntensity ?? 2.65);
    if ("hairGloss" in spec.vfx) out.vfx.hairGloss = clampNum(spec.vfx.hairGloss, 0.25, 1.60, out.vfx.hairGloss ?? 0.86);
    if ("eyeWetness" in spec.vfx) out.vfx.eyeWetness = clampNum(spec.vfx.eyeWetness, 0.20, 1.0, out.vfx.eyeWetness ?? 0.92);
    if ("particlesEnabled" in spec.vfx) out.vfx.particlesEnabled = Boolean(spec.vfx.particlesEnabled);
    if (typeof spec.vfx.lightingPreset === "string" && ["gta6", "golden_hour", "editorial", "rain_neon"].includes(spec.vfx.lightingPreset)) {
      out.vfx.lightingPreset = spec.vfx.lightingPreset;
    }
  } else if (baseline.vfx) {
    out.vfx = { ...baseline.vfx };
  }

  if (spec.state && typeof spec.state === "object") {
    const validPoses = ["editorial", "walk", "run", "jump", "squat", "kneel", "bend", "stretch180", "armsUp", "armsOut"];
    const validExps = ["shy", "confident", "happy", "tongue", "neutral"];
    const validLooks = ["skinfit", "bralette_shorts", "bra_leggings", "crop_skirt", "silk_trousers", "overshirt", "none", "bare"];
    const validSwatches = ["charcoal", "espresso", "crimson", "cobalt", "sage"];
    const validPrints = ["ribbed", "lace", "mesh", "holo"];
    const validCams = ["front", "side", "back", "face", "hips"];
    if (typeof spec.state.pose === "string" && validPoses.includes(spec.state.pose)) out.state.pose = spec.state.pose;
    if (typeof spec.state.expression === "string" && validExps.includes(spec.state.expression)) out.state.expression = spec.state.expression;
    if (typeof spec.state.garmentType === "string" && validLooks.includes(spec.state.garmentType)) {
      out.state.garmentType = spec.state.garmentType === "bare" ? "none" : spec.state.garmentType;
    }
    if (typeof spec.state.swatch === "string" && validSwatches.includes(spec.state.swatch)) out.state.swatch = spec.state.swatch;
    if (typeof spec.state.printMode === "string" && validPrints.includes(spec.state.printMode)) out.state.printMode = spec.state.printMode;
    if (typeof spec.state.cameraView === "string" && validCams.includes(spec.state.cameraView)) out.state.cameraView = spec.state.cameraView;
  }

  const whr = computeExpectedWHR(out.measurements.waist, out.measurements.hips, out.measurements.glutes);
  if (whr < ANTHROPOMETRIC_BOUNDS.whrMin || whr > ANTHROPOMETRIC_BOUNDS.whrMax) {
    errors.push(`Computed WHR ${whr.toFixed(2)} outside biological range [${ANTHROPOMETRIC_BOUNDS.whrMin}, ${ANTHROPOMETRIC_BOUNDS.whrMax}]`);
  }

  return {
    valid: errors.length === 0,
    clampedSpec: out,
    errors,
    warnings,
    whr,
  };
}

export function parsePromptDeterministically(promptText, base) {
  const q = (promptText || "").toLowerCase().trim();
  const next = {
    measurements: { ...base.measurements },
    anat: { ...(base.anat || NILA_MASTER_SPEC_DEFAULTS.anat) },
    detail: { ...(base.detail || NILA_MASTER_SPEC_DEFAULTS.detail) },
    optics: { ...base.optics },
    physics: { ...base.physics },
    state: { ...base.state },
    jointOverrides: [],
    note: "Biomechanical Photophysics Refinement",
  };

  if (q.includes("invalid") || q.includes("rollback") || q.includes("corrupt") || q.includes("nan")) {
    next.measurements.waist = 4.2;
    next.measurements.hips = -2.5;
    next.note = "Boundary violation test";
    return next;
  }

  const isMasterSpec =
    q.includes("38-24-40") ||
    q.includes("38–24–40") ||
    q.includes("165") ||
    q.includes("63 kg") ||
    q.includes("zahiris") ||
    q.includes("master") ||
    q.includes("hyper") ||
    q.includes("kerala") ||
    q.includes("anglo") ||
    q.includes("dravidian") ||
    q.includes("nila") ||
    q.includes("gynoid");

  if (isMasterSpec) {
    next.measurements = { ...NILA_MASTER_SPEC_DEFAULTS.measurements };
    next.anat = { ...NILA_MASTER_SPEC_DEFAULTS.anat };
    next.detail = { ...NILA_MASTER_SPEC_DEFAULTS.detail };
    next.optics = {
      ...next.optics,
      ...NILA_MASTER_SPEC_DEFAULTS.optics,
      sss: 0.48,
      pores: 1.12,
      peach: 0.22,
      oil: 0.0,
    };
    next.physics = {
      ...next.physics,
      softness: 1.08,
      damping: 0.84,
    };
    next.note = "Nila 38-24-40 (165 cm / 63 kg) Master Anatomical Build";
  }

  if (q.includes("nip") || q.includes("areola") || q.includes("pendulum") || q.includes("38d") || q.includes("under-bust") || q.includes("bust fold")) {
    next.measurements.bust = Math.max(next.measurements.bust, 0.42);
    next.anat.bustFoldDepth = 1.24;
    if (!isMasterSpec) next.note = "38D/DD Pendulum, 6cm Areola & Under-Bust Fold";
  }

  if (q.includes("butt") || q.includes("glute fold") || q.includes("under-butt") || q.includes("glutes")) {
    next.measurements.glutes = Math.max(next.measurements.glutes, 0.48);
    next.anat.gluteFoldDepth = 1.24;
  }

  if (q.includes("stretch mark") || q.includes("striae")) {
    next.anat.stretchMarks = q.includes("no stretch") || q.includes("zero stretch") ? 0.0 : 1.32;
  }

  if (q.includes("pore") || q.includes("micro-relief")) {
    next.detail.poreDepth = 1.36;
    next.optics.pores = 1.28;
  }

  if (q.includes("vellus") || q.includes("peach fuzz") || q.includes("body hair") || q.includes("hairs") || q.includes("baby hair")) {
    next.anat.vellusBodyHair = 1.28;
    next.optics.peach = 0.28;
  }

  if (q.includes("humid") || q.includes("frizz") || q.includes("wave") || q.includes("hairs")) {
    next.detail.humidityFrizz = q.includes("dry") || q.includes("sleek") ? 0.14 : 0.94;
  }

  if (q.includes("asym") || q.includes("right hip") || q.includes("2–3 mm") || q.includes("2-3 mm") || q.includes("2.5 mm") || q.includes("symmetr")) {
    next.detail.asymmetryGain = q.includes("symmetr") && !q.includes("asymmetr") ? 0.0 : 1.18;
  }

  if (q.includes("mole") || q.includes("beauty mark")) {
    next.detail.moleWeight = 1.22;
  }

  if (q.includes("athletic") || q.includes("dancer") || (q.includes("toned") && !q.includes("softly toned"))) {
    next.measurements.waist = Math.min(0.68, next.measurements.waist + 0.14);
    next.measurements.tone = 0.86;
    next.measurements.thighs = 0.44;
    next.measurements.glutes = 0.50;
    next.optics.muscleGain = 1.36;
    next.optics.veinGain = 0.96;
    next.physics.softness = 0.92;
    next.physics.damping = 0.95;
    next.note = "Athletic Toned Muscle & Clavicle Line";
  }

  if (q.includes("curvy") || q.includes("slim-thick") || q.includes("plush") || q.includes("voluptuous")) {
    next.measurements.waist = Math.max(next.measurements.waist, 0.36);
    next.measurements.hips = Math.max(next.measurements.hips, 0.48);
    next.measurements.thighs = Math.max(next.measurements.thighs, 0.48);
    next.measurements.glutes = Math.max(next.measurements.glutes, 0.56);
    next.measurements.bust = Math.max(next.measurements.bust, 0.44);
    next.physics.softness = 1.24;
    next.physics.damping = 0.76;
    next.note = "Slim-Thick Gynoid Hourglass + Soft Tissue Compliance";
  }

  if (q.includes("runway") || q.includes("walk") || q.includes("motion")) {
    next.state.pose = "walk";
    next.state.expression = "confident";
  } else if (q.includes("bend") || q.includes("nedo")) {
    next.state.pose = "bend";
  }

  if (q.includes("bare") || q.includes("nude") || q.includes("anatomical preview")) {
    next.state.garmentType = "none";
  } else if (q.includes("lounge") || q.includes("bralette")) {
    next.state.garmentType = "bralette_shorts";
  } else if (q.includes("skinfit") || q.includes("sports bra")) {
    next.state.garmentType = "skinfit";
  }

  if (q.includes("dewy") || q.includes("sweat") || q.includes("oil")) {
    next.optics.oil = 0.32;
  } else if (q.includes("matte") || q.includes("velvet") || q.includes("porcelain")) {
    next.optics.oil = 0.0;
    next.optics.sss = 0.50;
    next.optics.pores = Math.max(next.optics.pores, 1.15);
  }

  return next;
}

export class PuterSculptAgent {
  constructor(studio, { onChange } = {}) {
    this.studio = studio;
    this.onChange = onChange || null;
    this.history = [];
    this.lastEngine = "Local Biomech Rule Engine";
    this.lastStatus = "Verified Baseline Ready";

    this.commitCheckpoint("Baseline Verified Anatomy");
  }

  _getSkinMat() {
    const byName = this.studio.matInfo?.byName;
    if (!byName) return null;
    return (
      byName.get("Fitted body")?.material ||
      [...byName.values()].find((m) => m.material?.name?.toLowerCase().includes("character"))?.material ||
      null
    );
  }

  captureSnapshot() {
    const { biomech, havok, wardrobe, uniformState } = this.studio;
    const skinMat = this._getSkinMat();
    const vfx = this.studio.getGraphicsProfile ? this.studio.getGraphicsProfile() : {};
    return {
      measurements: { ...biomech.measurements },
      anat: { ...(biomech.anat || NILA_MASTER_SPEC_DEFAULTS.anat) },
      detail: { ...(biomech.detail || NILA_MASTER_SPEC_DEFAULTS.detail) },
      optics: {
        muscleGain: biomech.muscleGain,
        skinStretchGain: biomech.skinStretchGain,
        creaseGain: biomech.creaseGain,
        veinGain: biomech.veinGain,
        flushGain: biomech.flushGain,
        sss: skinMat?.subSurface?.translucencyIntensity ?? 0.56,
        pores: skinMat?.bumpTexture?.level ?? 1.20,
        peach: skinMat?.sheen?.intensity ?? 0.26,
        oil: skinMat?.clearCoat?.intensity ?? 0.14,
        skinRoughness: skinMat?.roughness ?? 0.60,
        skinCoat: skinMat?.clearCoat?.intensity ?? 0.14,
      },
      vfx,
      physics: {
        softness: havok.softness ?? 1.0,
        damping: havok.jiggleDamping ?? 0.85,
        touchRadius: havok.touchRadius ?? 0.13,
        strainGain: uniformState.viz?.y ?? 1.25,
      },
      state: {
        pose: biomech.pose,
        expression: biomech.expression,
        garmentType: wardrobe.activeLook,
        printMode: wardrobe.activePrint,
        swatch: wardrobe.activeSwatch,
        behavioralLife: { ...biomech.behavioralLife },
        manualJoints: { ...biomech.manualJoints },
      },
      jointOverrides: [...biomech.jointOverrides.entries()].map(([k, v]) => [k, [...v]]),
    };
  }

  applySnapshot(snap) {
    const { biomech, havok, wardrobe, uniformState } = this.studio;
    const skinMat = this._getSkinMat();

    if (snap.measurements) Object.assign(biomech.measurements, snap.measurements);
    if (snap.anat && biomech.anat) Object.assign(biomech.anat, snap.anat);
    if (snap.detail && biomech.detail) Object.assign(biomech.detail, snap.detail);

    if (snap.optics) {
      if (Number.isFinite(snap.optics.muscleGain)) biomech.muscleGain = snap.optics.muscleGain;
      if (Number.isFinite(snap.optics.skinStretchGain)) biomech.skinStretchGain = snap.optics.skinStretchGain;
      if (Number.isFinite(snap.optics.creaseGain)) biomech.creaseGain = snap.optics.creaseGain;
      if (Number.isFinite(snap.optics.veinGain)) biomech.veinGain = snap.optics.veinGain;
      if (Number.isFinite(snap.optics.flushGain)) biomech.flushGain = snap.optics.flushGain;

      if (skinMat) {
        if (skinMat.subSurface && Number.isFinite(snap.optics.sss)) skinMat.subSurface.translucencyIntensity = snap.optics.sss;
        if (skinMat.bumpTexture && Number.isFinite(snap.optics.pores)) skinMat.bumpTexture.level = snap.optics.pores;
        if (skinMat.sheen && Number.isFinite(snap.optics.peach)) skinMat.sheen.intensity = snap.optics.peach;
        if (Number.isFinite(snap.optics.skinRoughness)) skinMat.roughness = snap.optics.skinRoughness;
        const coatVal = Number.isFinite(snap.optics.skinCoat) ? snap.optics.skinCoat : snap.optics.oil;
        if (skinMat.clearCoat && Number.isFinite(coatVal)) skinMat.clearCoat.intensity = coatVal;
        if (uniformState.markVal && Number.isFinite(coatVal)) uniformState.markVal.y = coatVal > 0.24 ? 1.0 : 0.0;
      }
    }

    if (snap.vfx && this.studio.applyGraphicsProfile) {
      this.studio.applyGraphicsProfile(snap.vfx);
    }

    if (snap.physics) {
      if (Number.isFinite(snap.physics.softness)) havok.setSoftness(snap.physics.softness);
      if (Number.isFinite(snap.physics.damping)) havok.setJiggleDamping(snap.physics.damping);
      if (Number.isFinite(snap.physics.touchRadius)) havok.setTouchRadius(snap.physics.touchRadius);
      if (Number.isFinite(snap.physics.strainGain)) uniformState.setStrainGain(snap.physics.strainGain);
    }

    if (snap.state) {
      if (snap.state.pose) biomech.pose = snap.state.pose;
      if (snap.state.expression) biomech.expression = snap.state.expression;
      if (snap.state.behavioralLife) Object.assign(biomech.behavioralLife, snap.state.behavioralLife);
      if (snap.state.manualJoints) Object.assign(biomech.manualJoints, snap.state.manualJoints);
      if (snap.state.cameraView) this.studio.setCameraView?.(snap.state.cameraView);

      if (snap.state.garmentType && snap.state.garmentType !== wardrobe.activeLook) {
        wardrobe.setLook(snap.state.garmentType);
      }
      if (snap.state.printMode && snap.state.printMode !== wardrobe.activePrint) {
        wardrobe.setPrintMode(snap.state.printMode);
      }
      if (snap.state.swatch && snap.state.swatch !== wardrobe.activeSwatch) {
        wardrobe.swatchColor(snap.state.swatch);
      }
    }

    biomech.clearJointOverrides();
    if (Array.isArray(snap.jointOverrides)) {
      for (const [bName, vec] of snap.jointOverrides) {
        biomech.setJointEuler(bName, vec[0], vec[1], vec[2]);
      }
    }
  }

  verifyRenderHealth() {
    const { scene, camera, biomech, havok } = this.studio;
    if (!scene || scene.isDisposed) {
      return { ok: false, reason: "Babylon scene disposed" };
    }
    if (!scene.meshes || scene.meshes.length === 0) {
      return { ok: false, reason: "No rendered meshes present" };
    }
    if (!Number.isFinite(camera?.radius) || camera.radius <= 0.1) {
      return { ok: false, reason: "Camera state became non-finite" };
    }
    for (const [grpName, grpObj] of [["Measurement", biomech.measurements], ["Anat", biomech.anat], ["Detail", biomech.detail]]) {
      if (!grpObj) continue;
      for (const [k, v] of Object.entries(grpObj)) {
        if (!Number.isFinite(v)) {
          return { ok: false, reason: `${grpName} '${k}' became NaN` };
        }
      }
    }
    try {
      const phys = havok.step(0.016);
      biomech.update(0.016, performance.now() * 0.001, phys, 0.016);
      this.studio.wardrobe.update(0.016, performance.now() * 0.001);
    } catch (err) {
      return { ok: false, reason: `Simulation exception: ${err?.message || err}` };
    }
    return { ok: true };
  }

  commitCheckpoint(label = "Manual Commit") {
    const health = this.verifyRenderHealth();
    if (!health.ok) {
      this.lastStatus = `Commit blocked (${health.reason})`;
      this._emitChange();
      return { committed: false, reason: health.reason };
    }
    const snap = this.captureSnapshot();
    const commit = {
      id: `v${this.history.length}`,
      label,
      timestamp: new Date().toLocaleTimeString(),
      snapshot: snap,
    };
    this.history.push(commit);
    if (this.history.length > 25) {
      this.history.splice(1, this.history.length - 25);
    }
    this.lastStatus = `Committed ${commit.id}: ${label}`;
    this._emitChange();
    return { committed: true, commit };
  }

  rollbackLast() {
    if (this.history.length <= 1) {
      const base = this.history[0];
      if (base) {
        this.applySnapshot(base.snapshot);
        this.verifyRenderHealth();
        this.lastStatus = `Restored ${base.id}: ${base.label}`;
        this._emitChange();
        return { rolledBack: true, target: base };
      }
      return { rolledBack: false, reason: "No checkpoint history" };
    }
    const popped = this.history.pop();
    const prev = this.history[this.history.length - 1];
    this.applySnapshot(prev.snapshot);
    this.verifyRenderHealth();
    this.lastStatus = `Rolled back ${popped.id} -> ${prev.id} (${prev.label})`;
    this._emitChange();
    return { rolledBack: true, dropped: popped, target: prev };
  }

  hasCloudPuterSignedIn() {
    try {
      return Boolean(window.puter?.ai?.chat && window.puter?.auth?.isSignedIn?.());
    } catch {
      return false;
    }
  }

  async connectPuterCloud() {
    if (!window.puter?.auth?.signIn) {
      return { connected: false, reason: "Puter.js runtime still loading or unavailable offline" };
    }
    try {
      await window.puter.auth.signIn();
      const signed = this.hasCloudPuterSignedIn();
      this.lastStatus = signed ? "Puter.js Cloud AI Connected" : "Puter.js Sign-in Cancelled";
      this._emitChange();
      return { connected: signed };
    } catch (err) {
      return { connected: false, reason: err?.message || String(err) };
    }
  }

  async _queryCloudPuter(promptText, base) {
    if (!this.hasCloudPuterSignedIn()) return null;
    const m = computeAnthropometricMetrics(base.measurements);
    const schemaHint = [
      "Return ONLY raw JSON (no markdown) tuning Nila biomechanics within anatomical bounds:",
      "measurements: { waist[-0.2..1], hips[-0.2..1], thighs[-0.2..1], glutes[-0.2..1], bust[-0.25..1], shoulders[-0.3..0.8], tone[0..1.25], heightScale[0.92..1.08] }",
      "anat: { bustFoldDepth[0..1.6], gluteFoldDepth[0..1.6], stretchMarks[0..1.8], vellusBodyHair[0..1.8] }",
      "detail: { asymmetryGain[0..1.5], humidityFrizz[0..1.5], poreDepth[0.2..2.0], moleWeight[0..1.5] }",
      "optics: { sss[0.05..0.95], pores[0.2..2.2], peach[0..0.8], oil[0..0.65], muscleGain[0..2], skinStretchGain[0..2], veinGain[0..2], flushGain[0..2] }",
      "physics: { softness[0.25..1.85], damping[0.25..1.65] }",
      "state: { pose[editorial|walk|run|jump|squat|kneel|bend|stretch180|armsUp|armsOut], expression[shy|confident|happy|tongue|neutral], garmentType[skinfit|bralette_shorts|bra_leggings|crop_skirt|silk_trousers|overshirt|none] }",
      `Current: ${m.heightCm} cm, ${m.weightKg.toFixed(1)} kg, Bust ${m.bustIn.toFixed(1)}in / Waist ${m.waistIn.toFixed(1)}in / Hips ${m.hipsIn.toFixed(1)}in (WHR=${m.whr.toFixed(2)}).`,
      `Target instruction: ${promptText}`,
    ].join("\n");

    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 7000));
      const resp = await Promise.race([
        window.puter.ai.chat(schemaHint, { model: "gpt-4o-mini" }),
        timeout,
      ]);
      const raw = typeof resp === "string" ? resp : resp?.message?.content || resp?.text || "";
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return null;
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }

  async runAutoSculpt(promptText, opts = { useCloudPuter: true }) {
    const cleanPrompt = (promptText || "").trim() || "Hyper-realistic athletic Nila hourglass";
    const preSnap = this.captureSnapshot();

    let candidateSpec = null;
    let engineUsed = "Puter Biomech Rule Engine";

    if (opts?.useCloudPuter && this.hasCloudPuterSignedIn()) {
      const cloudSpec = await this._queryCloudPuter(cleanPrompt, preSnap);
      if (cloudSpec) {
        candidateSpec = cloudSpec;
        engineUsed = "Puter.js Cloud AI (gpt-4o-mini)";
      }
    }

    if (!candidateSpec) {
      candidateSpec = parsePromptDeterministically(cleanPrompt, preSnap);
    }

    const validation = validateAndClampBiomechSpec(candidateSpec, preSnap);
    if (!validation.valid) {
      this.applySnapshot(preSnap);
      this.verifyRenderHealth();
      this.lastEngine = engineUsed;
      this.lastStatus = `AUTO-ROLLBACK: ${validation.errors[0]}`;
      this._emitChange();
      return {
        status: "rolled_back",
        engine: engineUsed,
        reason: validation.errors.join("; "),
        whr: computeExpectedWHR(preSnap.measurements.waist, preSnap.measurements.hips),
      };
    }

    this.applySnapshot(validation.clampedSpec);
    const health = this.verifyRenderHealth();
    if (!health.ok) {
      this.applySnapshot(preSnap);
      this.verifyRenderHealth();
      this.lastEngine = engineUsed;
      this.lastStatus = `AUTO-ROLLBACK: ${health.reason}`;
      this._emitChange();
      return {
        status: "rolled_back",
        engine: engineUsed,
        reason: health.reason,
        whr: computeExpectedWHR(preSnap.measurements.waist, preSnap.measurements.hips),
      };
    }

    const commitRes = this.commitCheckpoint(candidateSpec.note || cleanPrompt.slice(0, 34));
    this.lastEngine = engineUsed;
    this._emitChange();
    return {
      status: "committed",
      engine: engineUsed,
      commit: commitRes.commit,
      whr: validation.whr,
      warnings: validation.warnings,
    };
  }

  _parseConversationalFallback(userText, memSummary, preSnap) {
    const q = String(userText || "").toLowerCase().trim();
    const spec = parsePromptDeterministically(userText, preSnap);
    spec.vfx = { ...(preSnap.vfx || {}) };
    const actions = [];

    if (/\b(golden hour|sunset|warm light)\b/.test(q)) {
      spec.vfx.lightingPreset = "golden_hour";
      actions.push("Golden Hour sunset light");
    } else if (/\b(neon|rain|night|cyberpunk)\b/.test(q)) {
      spec.vfx.lightingPreset = "rain_neon";
      actions.push("Monsoon Neon atmosphere");
    } else if (/\b(editorial|clean light|neutral)\b/.test(q)) {
      spec.vfx.lightingPreset = "editorial";
      actions.push("Editorial neutral studio");
    } else if (/\b(gta|cinema|hyper.?real|max real)\b/.test(q)) {
      spec.vfx.lightingPreset = "gta6";
      spec.optics.sss = 0.58;
      spec.optics.pores = Math.max(spec.optics.pores || 1.2, 1.38);
      spec.optics.skinRoughness = 0.59;
      spec.optics.skinCoat = 0.15;
      spec.vfx.eyeWetness = 0.94;
      spec.vfx.hairGloss = 0.90;
      actions.push("GTA-6 Cinema realism");
    }

    if (/\b(leggings)\b/.test(q)) {
      spec.state.garmentType = "bra_leggings";
      actions.push("Sports Bra + Leggings");
    } else if (/\b(skirt|crop)\b/.test(q)) {
      spec.state.garmentType = "crop_skirt";
      actions.push("Crop Tee + Pleated Skirt");
    } else if (/\b(trousers|palazzo|silk|halter)\b/.test(q)) {
      spec.state.garmentType = "silk_trousers";
      actions.push("Silk Halter + Trousers");
    } else if (/\b(overshirt|shirt)\b/.test(q)) {
      spec.state.garmentType = "overshirt";
      actions.push("Open Overshirt");
    }

    if (/\b(crimson|red)\b/.test(q)) {
      spec.state.swatch = "crimson";
      actions.push("Crimson dye");
    } else if (/\b(espresso|brown|chocolate)\b/.test(q)) {
      spec.state.swatch = "espresso";
      actions.push("Espresso dye");
    } else if (/\b(cobalt|blue)\b/.test(q)) {
      spec.state.swatch = "cobalt";
      actions.push("Cobalt dye");
    } else if (/\b(sage|green|moss|emerald)\b/.test(q)) {
      spec.state.swatch = "sage";
      actions.push("Moss green dye");
    } else if (/\b(charcoal|black)\b/.test(q)) {
      spec.state.swatch = "charcoal";
      actions.push("Charcoal dye");
    }

    if (/\b(lace)\b/.test(q)) {
      spec.state.printMode = "lace";
      actions.push("Floral Lace");
    } else if (/\b(mesh|diamond|fishnet)\b/.test(q)) {
      spec.state.printMode = "mesh";
      actions.push("Diamond Mesh");
    } else if (/\b(holo|iridescent|glow)\b/.test(q)) {
      spec.state.printMode = "holo";
      actions.push("Iridescent sheen");
    } else if (/\b(ribbed|matte knit)\b/.test(q)) {
      spec.state.printMode = "ribbed";
      actions.push("Ribbed knit");
    }

    if (/\b(jump|bounce|jiggle)\b/.test(q)) {
      spec.state.pose = "jump";
      actions.push("Jump impulse");
    } else if (/\b(squat|quads)\b/.test(q)) {
      spec.state.pose = "squat";
      actions.push("Deep Squat");
    } else if (/\b(run|jog)\b/.test(q)) {
      spec.state.pose = "run";
      actions.push("Athletic Run");
    } else if (/\b(stand|editorial|stop|rest)\b/.test(q)) {
      spec.state.pose = "editorial";
      actions.push("Editorial Stance");
    }

    if (/\b(happy|big smile|laugh)\b/.test(q)) {
      spec.state.expression = "happy";
      actions.push("Warm Smile");
    } else if (/\b(shy|innocent)\b/.test(q)) {
      spec.state.expression = "shy";
      actions.push("Innocent Half-Smile");
    } else if (/\b(tongue|playful)\b/.test(q)) {
      spec.state.expression = "tongue";
      actions.push("Playful expression");
    }

    if (/\b(face|close.?up|eyes|zoom in)\b/.test(q)) {
      spec.state.cameraView = "face";
      actions.push("Face & eyes close-up");
    } else if (/\b(back|glutes|behind|turn around)\b/.test(q)) {
      spec.state.cameraView = "back";
      actions.push("Back view");
    } else if (/\b(side|profile)\b/.test(q)) {
      spec.state.cameraView = "side";
      actions.push("Side profile");
    } else if (/\b(hips|waist|legs)\b/.test(q)) {
      spec.state.cameraView = "hips";
      actions.push("Hips focus");
    } else if (/\b(full body|front|step back)\b/.test(q)) {
      spec.state.cameraView = "front";
      actions.push("Full-body front view");
    }

    if (/\b(bigger bust|fuller chest|more bust)\b/.test(q)) {
      spec.measurements.bust = Math.min(0.9, preSnap.measurements.bust + 0.16);
      actions.push("Fuller bust silhouette");
    }
    if (/\b(smaller waist|slimmer waist|cinch)\b/.test(q)) {
      spec.measurements.waist = Math.min(0.9, preSnap.measurements.waist + 0.16);
      actions.push("Slimmer waist taper");
    }

    const who = memSummary?.userName ? `${memSummary.userName}, ` : "";
    const recentFacts = (memSummary?.facts || []).slice(-3).join("; ");
    const isMemoryQuery = /\b(do you remember|what do you remember|who am i|what do you know|what is my name|what's my name|tell me about me)\b/.test(q);
    let reply = "";
    if (isMemoryQuery) {
      reply = `${who}I remember our bond is ${memSummary?.trustLevel || "Open"} (${memSummary?.rapportPct || 45}%). ${
        recentFacts ? `What I know about you: ${recentFacts}.` : "Tell me your name and favorite look so I remember them next time."
      }`;
    } else if (actions.length > 0) {
      const intro = /\b(my name is|call me)\b/.test(q) && memSummary?.userName
        ? `Lovely to meet you, ${memSummary.userName}! I'll remember you — `
        : "";
      reply = `${intro}Got it${who && !intro ? `, ${memSummary.userName}` : ""}! I updated ${actions.join(", ")}. How does that feel?`;
    } else if (/\b(hi|hello|hey|how are you|good morning|good evening)\b/.test(q)) {
      reply = `Hey ${memSummary?.userName || "there"}! I'm feeling ${memSummary?.mood || "playful and warm"} today. Tell me what look, lighting, or pose you want to try with me.`;
    } else {
      reply = `${who}I tuned my biomechanical physics and surface detail to match what you asked.`;
    }

    return {
      reply,
      mood: spec.state.expression === "confident" ? "confident-editorial" : "playful-warm",
      memoryUpdate: null,
      studioPatch: spec,
      patchSummary: actions.join(", "),
    };
  }

  async chatWithNila(userText, nilaMemory, realismReport = null) {
    const clean = String(userText || "").trim();
    if (!clean) return { reply: "", patchApplied: false };

    nilaMemory?.recordUserTurn?.(clean);
    const memSummary = nilaMemory?.getSummary?.() || {};
    const preSnap = this.captureSnapshot();

    let aiResult = null;
    let engineUsed = "Nila Persona + Biomech Rule Engine";
    let rateLimited = false;

    const chatFn = this.hasCloudPuterSignedIn() ? window.puter?.ai?.chat : null;
    if (chatFn) {
      const ctx = nilaMemory?.buildSystemContext?.(preSnap, realismReport) || "";
      const prompt = [
        ctx,
        "Reply as Nila in 1-2 natural spoken sentences (no emojis, warm Kerala/Anglo-Indian persona). If the user asks to change appearance, body curves, hair frizz, outfit, colors, pose, expression, lighting preset, or camera, include studioPatch.",
        "Return STRICT raw JSON:",
        "{",
        '  "reply": "spoken reply",',
        '  "mood": "playful-warm|shy-affectionate|confident-editorial|attentive-curious",',
        '  "memoryUpdate": { "userName": "", "newFacts": [], "preferenceNote": "" },',
        '  "studioPatch": { "measurements": {}, "anat": {}, "detail": {}, "optics": {}, "physics": {}, "vfx": {}, "state": {} }',
        "}",
        `User says now: ${clean}`,
      ].join("\n");

      try {
        const resp = await Promise.race([
          chatFn(prompt, { model: "gpt-4o-mini" }),
          new Promise((_, rej) => setTimeout(() => rej(new Error("puter timeout")), 8000)),
        ]);
        const raw = typeof resp === "string" ? resp : resp?.message?.content || resp?.text || "";
        const m = raw.match(/\{[\s\S]*\}/);
        if (m) {
          aiResult = JSON.parse(m[0]);
          engineUsed = "Puter Cloud AI (gpt-4o-mini)";
        } else if (raw.trim().length > 2) {
          const det = this._parseConversationalFallback(clean, memSummary, preSnap);
          aiResult = { ...det, reply: raw.trim().slice(0, 320) };
          engineUsed = "Puter Cloud AI + Hybrid Parser";
        }
      } catch (err) {
        const msg = String(err?.message || err || "").toLowerCase();
        if (err?.status === 429 || /429|rate.?limit|quota|exhaust|usage/.test(msg)) {
          rateLimited = true;
        }
      }
    }

    const fallback = this._parseConversationalFallback(clean, memSummary, preSnap);
    if (!aiResult) aiResult = fallback;

    const candidatePatch = aiResult.studioPatch || fallback.studioPatch;
    let patchApplied = false;
    let patchSummary = aiResult.patchSummary || fallback.patchSummary || "";

    if (candidatePatch && typeof candidatePatch === "object") {
      const merged = {
        measurements: { ...preSnap.measurements, ...(candidatePatch.measurements || {}) },
        anat: { ...preSnap.anat, ...(candidatePatch.anat || {}) },
        detail: { ...preSnap.detail, ...(candidatePatch.detail || {}) },
        optics: { ...preSnap.optics, ...(candidatePatch.optics || {}) },
        physics: { ...preSnap.physics, ...(candidatePatch.physics || {}) },
        vfx: { ...(preSnap.vfx || {}), ...(candidatePatch.vfx || {}) },
        state: { ...preSnap.state, ...(candidatePatch.state || {}) },
      };
      const val = validateAndClampBiomechSpec(merged, preSnap);
      if (val.valid) {
        this.applySnapshot(val.clampedSpec);
        const health = this.verifyRenderHealth();
        if (health.ok) {
          patchApplied = true;
          if (patchSummary || JSON.stringify(val.clampedSpec.state) !== JSON.stringify(preSnap.state)) {
            this.commitCheckpoint(`Voice: ${(patchSummary || clean).slice(0, 28)}`);
          }
        } else {
          this.applySnapshot(preSnap);
        }
      }
    }

    const replyText = String(aiResult.reply || fallback.reply || "Ready when you are.");
    nilaMemory?.recordNilaTurn?.(
      replyText,
      { ...(aiResult.memoryUpdate || {}), mood: aiResult.mood || fallback.mood },
      patchSummary
    );
    this.lastEngine = engineUsed;
    this._emitChange();

    return {
      reply: replyText,
      patchApplied,
      patchSummary,
      engineUsed,
      rateLimited,
    };
  }

  _emitChange() {
    this.onChange?.({
      history: this.history.map((c) => ({ id: c.id, label: c.label, timestamp: c.timestamp })),
      lastEngine: this.lastEngine,
      lastStatus: this.lastStatus,
      cloudSignedIn: this.hasCloudPuterSignedIn(),
    });
  }
}
