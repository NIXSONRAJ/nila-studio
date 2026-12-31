import { NILA_MASTER_SPEC_DEFAULTS } from "./muscleBiomechanics.js";
import { computeAnthropometricMetrics } from "./puterSculptAgent.js";

/**
 * Evaluates current 3D studio state across 7 GTA-6 caliber photorealism pillars (0-100%).
 */
export function evaluateRealismScore(studio, sculptAgent) {
  if (!studio || !studio.biomech) {
    return {
      total: 0,
      pillars: {},
      weakest: "dermalOptics",
      summary: "Waiting for Babylon Studio",
    };
  }

  const snap = sculptAgent?.captureSnapshot?.() || {};
  const m = snap.measurements || studio.biomech.measurements || NILA_MASTER_SPEC_DEFAULTS.measurements;
  const anat = snap.anat || studio.biomech.anat || NILA_MASTER_SPEC_DEFAULTS.anat;
  const detail = snap.detail || studio.biomech.detail || NILA_MASTER_SPEC_DEFAULTS.detail;
  const optics = snap.optics || {};
  const phys = snap.physics || {};
  const vfx = snap.vfx || studio.getGraphicsProfile?.() || {};

  const bell = (val, target, tol) => {
    const d = (Number(val ?? target) - target) / Math.max(1e-4, tol);
    return Math.exp(-0.5 * d * d);
  };

  // 1. Dermal Photophysics & Epidermal Pores (target roughness ~0.71, sss ~0.58, pores ~1.36, clearCoat ~0.07)
  const dermalRaw =
    0.26 * bell(optics.sss ?? 0.58, 0.58, 0.22) +
    0.24 * bell(optics.pores ?? 1.36, 1.36, 0.42) +
    0.18 * bell(optics.skinRoughness ?? vfx.skinRoughness ?? 0.71, 0.71, 0.16) +
    0.16 * bell(optics.skinCoat ?? vfx.skinCoat ?? 0.07, 0.07, 0.12) +
    0.16 * bell(optics.peach ?? 0.26, 0.26, 0.16);
  const dermalOptics = Math.round(Math.min(100, dermalRaw * 100));

  // 2. Ocular System (Crisp heterochromia clearCoat ~0.26, cornea roughness ~0.13, articulated lashes visible)
  const matInfo = studio.matInfo;
  const eyeMesh = matInfo?.byName?.get("Right eye") || matInfo?.byName?.get("Left eye");
  const eyeMat = eyeMesh?.material;
  const lashesMesh = matInfo?.byName?.get("Articulated lashes");
  const eyeCoat = eyeMat?.clearCoat?.intensity ?? (vfx.eyeWetness ?? 0.25);
  const eyeRough = eyeMat?.roughness ?? 0.14;
  const lashesOn = lashesMesh ? (lashesMesh.isVisible !== false ? 1 : 0.35) : 0.85;
  const ocularOptics = Math.round(
    Math.min(
      100,
      (0.40 * bell(eyeCoat, 0.26, 0.14) + 0.35 * bell(eyeRough, 0.13, 0.06) + 0.25 * lashesOn) * 100
    )
  );

  // 3. Trichology & Kerala Jet-Black Kajiya-Kay Waves (melanin deep black + anisotropy/specular + humid halo)
  const hairScore =
    0.42 * bell(detail.humidityFrizz ?? 0.48, 0.48, 0.32) +
    0.34 * bell(vfx.hairGloss ?? 0.88, 0.88, 0.28) +
    0.24 * (studio.biomech.behavioralLife?.hairPendulum ? 1 : 0.4);
  const trichologyHair = Math.round(Math.min(100, hairScore * 100));

  // 4. NatuPy FEM Soft Tissue & Anatomical Micro-Relief
  const femScore =
    0.28 * bell(phys.softness ?? 1.05, 1.06, 0.28) +
    0.24 * bell(anat.bustFoldDepth ?? 1.05, 1.08, 0.34) +
    0.24 * bell(anat.gluteFoldDepth ?? 1.05, 1.08, 0.34) +
    0.24 * bell(anat.stretchMarks ?? 0.95, 0.95, 0.45);
  const softTissueFem = Math.round(Math.min(100, femScore * 100));

  // 5. Cinematic Studio Lighting, ACES & Atmospheric VFX
  const vfxScore =
    0.30 * bell(vfx.exposure ?? 1.18, 1.18, 0.24) +
    0.28 * bell(vfx.contrast ?? 1.18, 1.18, 0.22) +
    0.22 * bell(vfx.rimIntensity ?? 2.45, 2.45, 0.85) +
    0.20 * (vfx.particlesEnabled !== false ? 1 : 0.55);
  const cinematicVfx = Math.round(Math.min(100, vfxScore * 100));

  // 6. Autonomic Behavioral Life & Speech Readiness
  const life = studio.biomech.behavioralLife || {};
  const lifeCount = ["saccades", "doubleBlink", "breathing", "weightShift", "hairPendulum"].filter((k) => life[k]).length;
  const behavioralLife = Math.round(((life.enabled ? 0.5 : 0.1) + (lifeCount / 5) * 0.5) * 100);

  // 7. Anthropometric Fidelity (38-24-40 WHR ~0.60-0.68, 165cm, 63kg, biological asymmetry & moles)
  const met = computeAnthropometricMetrics(m);
  const anatScore =
    0.45 * bell(met.whr, 0.62, 0.08) +
    0.30 * bell(detail.asymmetryGain ?? 1.0, 1.0, 0.35) +
    0.25 * bell(detail.moleWeight ?? 1.0, 1.0, 0.40);
  const anatomicalRatio = Math.round(Math.min(100, anatScore * 100));

  const pillars = {
    dermalOptics,
    ocularOptics,
    trichologyHair,
    softTissueFem,
    cinematicVfx,
    behavioralLife,
    anatomicalRatio,
  };

  let weakest = "dermalOptics";
  let minVal = 999;
  for (const [k, v] of Object.entries(pillars)) {
    if (v < minVal) {
      minVal = v;
      weakest = k;
    }
  }

  const total = Math.round(
    dermalOptics * 0.22 +
      ocularOptics * 0.15 +
      trichologyHair * 0.15 +
      softTissueFem * 0.16 +
      cinematicVfx * 0.14 +
      behavioralLife * 0.09 +
      anatomicalRatio * 0.09
  );

  return {
    total: Math.max(0, Math.min(100, total)),
    pillars,
    weakest,
    summary: `Total ${total}% · Weakest: ${weakest} (${minVal}%)`,
  };
}

const GTA6_CONVERGENCE_TARGETS = {
  optics: {
    sss: 0.58,
    pores: 1.38,
    peach: 0.28,
    oil: 0.07,
    muscleGain: 1.12,
    skinStretchGain: 1.18,
    veinGain: 0.92,
    creaseGain: 1.12,
    flushGain: 1.02,
    skinRoughness: 0.71,
    skinCoat: 0.07,
  },
  anat: {
    bustFoldDepth: 1.08,
    gluteFoldDepth: 1.08,
    stretchMarks: 0.98,
    vellusBodyHair: 1.15,
  },
  detail: {
    asymmetryGain: 1.0,
    humidityFrizz: 0.48,
    poreDepth: 1.24,
    moleWeight: 1.05,
  },
  physics: {
    softness: 1.08,
    damping: 0.98,
  },
  vfx: {
    exposure: 1.18,
    contrast: 1.18,
    rimIntensity: 2.50,
    keyIntensity: 2.68,
    hairGloss: 0.88,
    eyeWetness: 0.26,
    particlesEnabled: true,
    lightingPreset: "gta6",
  },
};

export function isRateLimitError(err) {
  const msg = String(err?.message || err?.error || err || "").toLowerCase();
  const status = Number(err?.status || err?.code || 0);
  return (
    status === 429 ||
    status === 503 ||
    /429|rate.?limit|quota|exhaust|usage|credit|too many|capacity|retry.?after|limit reached/i.test(msg)
  );
}

export class HyperRealismRefiner {
  constructor(studio, sculptAgent, onUpdate = null) {
    this.studio = studio;
    this.sculptAgent = sculptAgent;
    this.onUpdate = onUpdate;

    this.running = false;
    this.iteration = 0;
    this.status = "idle"; // idle | optimizing | rate_limit_waiting | converged | paused
    this.statusText = "Ready — Click Auto-Enhance to iterate toward GTA-6 photorealism";
    this.rateLimitHits = 0;
    this.retryAttempt = 0;
    this.waitRemainingSec = 0;
    this.lastEngine = "Hybrid Puter AI + Photophysics Refiner";
    this.simulatedRateLimitNext = false;

    this._timer = null;
    this._countdownTimer = null;
  }

  getState() {
    const score = evaluateRealismScore(this.studio, this.sculptAgent);
    return {
      running: this.running,
      iteration: this.iteration,
      status: this.status,
      statusText: this.statusText,
      rateLimitHits: this.rateLimitHits,
      retryAttempt: this.retryAttempt,
      waitRemainingSec: this.waitRemainingSec,
      lastEngine: this.lastEngine,
      score,
    };
  }

  _emit() {
    this.onUpdate?.(this.getState());
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.status = "optimizing";
    this.statusText = "Starting infinite GTA-6 hyper-realism refinement loop…";
    this._emit();
    this._scheduleNext(150);
  }

  stop(reason = "Paused by user") {
    this.running = false;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
    this.waitRemainingSec = 0;
    this.status = "paused";
    this.statusText = reason;
    this._emit();
  }

  triggerSimulatedRateLimit(waitSec = 3) {
    this.simulatedRateLimitNext = waitSec;
  }

  _scheduleNext(ms) {
    if (!this.running) return;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this.stepOnce().catch(() => {});
    }, ms);
  }

  _waitWithCountdown(seconds, reasonText) {
    if (this._countdownTimer) clearInterval(this._countdownTimer);
    this.status = "rate_limit_waiting";
    this.waitRemainingSec = Math.max(1, Math.round(seconds));
    this.statusText = `${reasonText} · Auto-resuming in ${this.waitRemainingSec}s (Retry #${this.retryAttempt})…`;
    this._emit();

    this._countdownTimer = setInterval(() => {
      if (!this.running) {
        clearInterval(this._countdownTimer);
        this._countdownTimer = null;
        return;
      }
      this.waitRemainingSec = Math.max(0, this.waitRemainingSec - 1);
      if (this.waitRemainingSec <= 0) {
        clearInterval(this._countdownTimer);
        this._countdownTimer = null;
        this.status = "optimizing";
        this.statusText = `Quota window refreshed — resuming optimization (Attempt #${this.retryAttempt})…`;
        this._emit();
        this._scheduleNext(80);
      } else {
        this.statusText = `${reasonText} · Waiting ${this.waitRemainingSec}s for quota refill (Retry #${this.retryAttempt})…`;
        this._emit();
      }
    }, 1000);
  }

  async _queryPuterRefinement(beforeScore) {
    if (this.simulatedRateLimitNext) {
      const wait = typeof this.simulatedRateLimitNext === "number" ? this.simulatedRateLimitNext : 3;
      this.simulatedRateLimitNext = false;
      const e = new Error("429 Rate limit reached: usage quota temporarily exhausted");
      e.status = 429;
      e.retryAfter = wait;
      throw e;
    }

    const isSignedIn = typeof window !== "undefined" && Boolean(window.puter?.auth?.isSignedIn?.());
    const chatFn = isSignedIn ? window.puter?.ai?.chat : null;
    if (!chatFn) return null;

    const snap = this.sculptAgent.captureSnapshot();
    const prompt = [
      "You are the Graphics & Photophysics Director upgrading a live Babylon.js 9 character (Nila) toward GTA-6 cinematic realism.",
      `Current Score: ${beforeScore.total}% | Weakest pillar: ${beforeScore.weakest} (${beforeScore.pillars[beforeScore.weakest]}%).`,
      `Current optics=${JSON.stringify(snap.optics)}, detail=${JSON.stringify(snap.detail)}, anat=${JSON.stringify(snap.anat)}, vfx=${JSON.stringify(snap.vfx || {})}.`,
      "Return ONLY raw JSON (no markdown) with conservative improvements inside valid bounds:",
      "{",
      '  "note": "short reason",',
      '  "optics": { "sss": num, "pores": num, "peach": num, "skinRoughness": num, "skinCoat": num, "veinGain": num, "flushGain": num },',
      '  "detail": { "humidityFrizz": num, "poreDepth": num },',
      '  "anat": { "bustFoldDepth": num, "gluteFoldDepth": num, "stretchMarks": num, "vellusBodyHair": num },',
      '  "vfx": { "exposure": num, "contrast": num, "rimIntensity": num, "keyIntensity": num, "hairGloss": num, "eyeWetness": num }',
      "}",
    ].join("\n");

    const resp = await Promise.race([
      chatFn(prompt, { model: "gpt-4o-mini" }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("puter timeout")), 8000)),
    ]);
    const raw = typeof resp === "string" ? resp : resp?.message?.content || resp?.text || "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]);
  }

  _computeDeterministicStep(snap, blend = 0.42) {
    const lerpObj = (cur = {}, tgt = {}) => {
      const out = { ...cur };
      for (const [k, tv] of Object.entries(tgt)) {
        if (typeof tv === "number") {
          const cv = Number.isFinite(cur[k]) ? cur[k] : tv;
          out[k] = Number((cv + (tv - cv) * blend).toFixed(4));
        } else {
          out[k] = tv;
        }
      }
      return out;
    };
    return {
      note: `Photophysics Pass #${this.iteration + 1}`,
      optics: lerpObj(snap.optics, GTA6_CONVERGENCE_TARGETS.optics),
      anat: lerpObj(snap.anat, GTA6_CONVERGENCE_TARGETS.anat),
      detail: lerpObj(snap.detail, GTA6_CONVERGENCE_TARGETS.detail),
      physics: lerpObj(snap.physics, GTA6_CONVERGENCE_TARGETS.physics),
      vfx: lerpObj(snap.vfx || this.studio.getGraphicsProfile?.() || {}, GTA6_CONVERGENCE_TARGETS.vfx),
    };
  }

  async stepOnce() {
    const preSnap = this.sculptAgent.captureSnapshot();
    const beforeScore = evaluateRealismScore(this.studio, this.sculptAgent);

    let patch = null;
    let usedCloud = false;

    try {
      patch = await this._queryPuterRefinement(beforeScore);
      if (patch) {
        usedCloud = true;
        this.retryAttempt = 0;
        this.lastEngine = "Puter Cloud AI Director + Photophysics";
      }
    } catch (err) {
      if (isRateLimitError(err)) {
        this.rateLimitHits += 1;
        this.retryAttempt += 1;
        // Apply one safe local convergence micro-step so visuals never stall while waiting
        const safeLocal = this._computeDeterministicStep(preSnap, 0.35);
        this.sculptAgent.applySnapshot(safeLocal);
        const health = this.sculptAgent.verifyRenderHealth();
        if (!health.ok) {
          this.sculptAgent.applySnapshot(preSnap);
        } else {
          this.iteration += 1;
        }

        const backoffSec =
          typeof err?.retryAfter === "number"
            ? Math.max(1, err.retryAfter)
            : Math.min(120, Math.round(12 * Math.pow(1.65, Math.min(5, this.retryAttempt - 1))));

        if (this.running) {
          this._waitWithCountdown(backoffSec, "Puter AI limit reached — local realism saved");
        } else {
          this.status = "rate_limit_waiting";
          this.waitRemainingSec = backoffSec;
          this.statusText = `Puter AI limit reached (Attempt #${this.retryAttempt})`;
          this._emit();
        }
        return { ok: false, rateLimited: true, waitSec: backoffSec, score: evaluateRealismScore(this.studio, this.sculptAgent) };
      }
    }

    if (!patch) {
      patch = this._computeDeterministicStep(preSnap, 0.45);
      this.lastEngine = "Local GTA-6 Photophysics Engine (Zero-API Fallback)";
    }

    // Apply patch safely via SculptAgent health guard + auto-rollback
    this.sculptAgent.applySnapshot({
      optics: { ...preSnap.optics, ...(patch.optics || {}) },
      anat: { ...preSnap.anat, ...(patch.anat || {}) },
      detail: { ...preSnap.detail, ...(patch.detail || {}) },
      physics: { ...preSnap.physics, ...(patch.physics || {}) },
      vfx: { ...(preSnap.vfx || {}), ...(patch.vfx || {}) },
    });

    const health = this.sculptAgent.verifyRenderHealth();
    const afterScore = evaluateRealismScore(this.studio, this.sculptAgent);
    if (!health.ok || afterScore.total + 2 < beforeScore.total) {
      this.sculptAgent.applySnapshot(preSnap);
      this.statusText = `Auto-rolled back unstable pass (kept ${beforeScore.total}%)`;
      this._emit();
      if (this.running) this._scheduleNext(2600);
      return { ok: false, rolledBack: true, score: beforeScore };
    }

    this.iteration += 1;
    if (this.iteration % 2 === 1 || afterScore.total > beforeScore.total) {
      this.sculptAgent.commitCheckpoint(patch.note || `Realism ${afterScore.total}%`);
    }

    if (afterScore.total >= 98) {
      this.status = "converged";
      this.statusText = `Maximum GTA-6 Hyper-Realism Reached (${afterScore.total}% · ${usedCloud ? "Puter AI" : "Photophysics"})`;
      this._emit();
      // Keep periodic watch/polishing rather than abandoning infinite mode
      if (this.running) this._scheduleNext(9000);
    } else {
      this.status = "optimizing";
      this.statusText = `Pass #${this.iteration}: ${beforeScore.total}% -> ${afterScore.total}% (${patch.note || afterScore.weakest})`;
      this._emit();
      if (this.running) this._scheduleNext(usedCloud ? 3200 : 1400);
    }

    return { ok: true, usedCloud, beforeScore, afterScore };
  }
}
