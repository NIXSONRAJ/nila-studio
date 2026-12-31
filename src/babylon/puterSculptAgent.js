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

  if (spec.state && typeof spec.state === "object") {
    const validPoses = ["editorial", "walk", "run", "jump", "squat", "kneel", "bend", "stretch180", "armsUp", "armsOut"];
    const validExps = ["shy", "confident", "happy", "tongue", "neutral"];
    const validLooks = ["skinfit", "bralette_shorts", "bra_leggings", "crop_skirt", "silk_trousers", "overshirt", "none", "bare"];
    if (typeof spec.state.pose === "string" && validPoses.includes(spec.state.pose)) out.state.pose = spec.state.pose;
    if (typeof spec.state.expression === "string" && validExps.includes(spec.state.expression)) out.state.expression = spec.state.expression;
    if (typeof spec.state.garmentType === "string" && validLooks.includes(spec.state.garmentType)) {
      out.state.garmentType = spec.state.garmentType === "bare" ? "none" : spec.state.garmentType;
    }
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
        sss: skinMat?.subSurface?.translucencyIntensity ?? 0.48,
        pores: skinMat?.bumpTexture?.level ?? 1.12,
        peach: skinMat?.sheen?.intensity ?? 0.22,
        oil: skinMat?.clearCoat?.intensity ?? 0.0,
      },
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

    Object.assign(biomech.measurements, snap.measurements);
    if (snap.anat && biomech.anat) Object.assign(biomech.anat, snap.anat);
    if (snap.detail && biomech.detail) Object.assign(biomech.detail, snap.detail);

    biomech.muscleGain = snap.optics.muscleGain;
    biomech.skinStretchGain = snap.optics.skinStretchGain;
    biomech.creaseGain = snap.optics.creaseGain;
    biomech.veinGain = snap.optics.veinGain;
    biomech.flushGain = snap.optics.flushGain;

    if (skinMat) {
      if (skinMat.subSurface) skinMat.subSurface.translucencyIntensity = snap.optics.sss;
      if (skinMat.bumpTexture) skinMat.bumpTexture.level = snap.optics.pores;
      if (skinMat.sheen) skinMat.sheen.intensity = snap.optics.peach;
      if (skinMat.clearCoat) skinMat.clearCoat.intensity = snap.optics.oil;
      if (uniformState.markVal) uniformState.markVal.y = snap.optics.oil > 0.05 ? 1.0 : 0.0;
    }

    havok.setSoftness(snap.physics.softness);
    havok.setJiggleDamping(snap.physics.damping);
    havok.setTouchRadius(snap.physics.touchRadius);
    uniformState.setStrainGain(snap.physics.strainGain);

    biomech.pose = snap.state.pose;
    biomech.expression = snap.state.expression;
    if (snap.state.behavioralLife) Object.assign(biomech.behavioralLife, snap.state.behavioralLife);
    if (snap.state.manualJoints) Object.assign(biomech.manualJoints, snap.state.manualJoints);

    biomech.clearJointOverrides();
    if (Array.isArray(snap.jointOverrides)) {
      for (const [bName, vec] of snap.jointOverrides) {
        biomech.setJointEuler(bName, vec[0], vec[1], vec[2]);
      }
    }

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

  _emitChange() {
    this.onChange?.({
      history: this.history.map((c) => ({ id: c.id, label: c.label, timestamp: c.timestamp })),
      lastEngine: this.lastEngine,
      lastStatus: this.lastStatus,
      cloudSignedIn: this.hasCloudPuterSignedIn(),
    });
  }
}
