import { createBabylonNilaStudio } from "./babylon/babylonStudio.js";
import { NILA_MASTER_SPEC_DEFAULTS } from "./babylon/muscleBiomechanics.js";
import { computeAnthropometricMetrics, NILA_MASTER_SPEC_PROMPT, PuterSculptAgent } from "./babylon/puterSculptAgent.js";
import { NilaSoulMemory } from "./babylon/nilaMemory.js";
import { NilaVoiceLipSync } from "./babylon/speechLipSync.js";
import { evaluateRealismScore, HyperRealismRefiner } from "./babylon/hyperRealismEngine.js";

function syncSliderProgress(input) {
  const min = parseFloat(input.min || "0");
  const max = parseFloat(input.max || "1");
  const val = parseFloat(input.value || "0");
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--slider-progress", `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`);
}

function updateMeasurementsUI(m, anat = null) {
  const metrics = computeAnthropometricMetrics(m);
  const setTxt = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  setTxt("m-waist", `${metrics.waistCm.toFixed(1)} cm`);
  setTxt("m-hips", `${metrics.hipsCm.toFixed(1)} cm`);
  setTxt("m-whr", metrics.whr.toFixed(2));
  setTxt("m-bust", `${metrics.bustCm.toFixed(1)} cm`);
  setTxt("m-thigh", `${metrics.thighCm.toFixed(1)} cm`);
  setTxt("m-height", `${metrics.heightCm} cm`);
  setTxt("m-weight", `${metrics.weightKg.toFixed(1)} kg`);
  setTxt("m-inches", `${Math.round(metrics.bustIn)}–${Math.round(metrics.waistIn)}–${Math.round(metrics.hipsIn)}`);
  setTxt("ai-mass-chip", `${metrics.weightKg.toFixed(1)} kg · Folds ${(anat?.bustFoldDepth ?? 1.0).toFixed(2)}x · WHR ${metrics.whr.toFixed(2)}`);
}

async function bootStudio() {
  const canvas = document.getElementById("studio-canvas");
  const loadingOverlay = document.getElementById("loading-overlay");
  const loadingStatus = document.getElementById("loading-status");
  const loadingProgress = document.getElementById("loading-progress");
  const btnSafeWebgl = document.getElementById("btn-safe-webgl");

  if (btnSafeWebgl) {
    btnSafeWebgl.addEventListener("click", () => {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("renderer", "webgl");
        window.location.replace(nextUrl.toString());
      } catch {
        window.location.href = "?renderer=webgl";
      }
    });
  }

  const safeTimer = setTimeout(() => {
    btnSafeWebgl?.classList.add("is-prominent");
  }, 4500);

  const reportBootFailure = (msg) => {
    if (loadingOverlay) loadingOverlay.classList.remove("is-hidden");
    if (loadingStatus && msg) loadingStatus.textContent = msg;
    btnSafeWebgl?.classList.add("is-prominent");
  };
  window.addEventListener("error", (ev) => {
    if (loadingOverlay && !loadingOverlay.classList.contains("is-hidden")) {
      reportBootFailure(`Load Error: ${ev?.message || "Unexpected runtime error"}`);
    }
  });
  window.addEventListener("unhandledrejection", (ev) => {
    if (loadingOverlay && !loadingOverlay.classList.contains("is-hidden")) {
      const msg = ev?.reason?.message || String(ev?.reason || "Async initialization failed");
      reportBootFailure(`Load Error: ${msg}`);
    }
  });

  document.querySelectorAll('input[type="range"]').forEach((el) => {
    syncSliderProgress(el);
    el.addEventListener("input", () => syncSliderProgress(el));
  });

  // Tab switching
  const tabs = document.querySelectorAll('[role="tab"]');
  const panels = document.querySelectorAll('[role="tabpanel"]');
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.setAttribute("aria-selected", t === tab ? "true" : "false"));
      const targetId = tab.getAttribute("aria-controls");
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
    });
  });

  const touchReadout = document.getElementById("touch-readout");
  const telBackend = document.getElementById("telemetry-backend");
  const telPhysics = document.getElementById("telemetry-physics");
  const telMuscle = document.getElementById("telemetry-muscle");
  const telFps = document.getElementById("telemetry-fps");

  let studio = null;
  try {
    studio = await createBabylonNilaStudio(canvas, {
      onProgress: (pct, msg) => {
        if (loadingProgress) loadingProgress.value = pct;
        if (loadingStatus && msg) loadingStatus.textContent = msg;
      },
      onTouch: (ev) => {
        const zoneNameEl = document.getElementById("touch-zone-name");
        const zoneCompEl = document.getElementById("touch-zone-comp");
        const wavesBadge = document.getElementById("touch-waves-badge");
        if (ev.active && ev.zone) {
          if (zoneNameEl) zoneNameEl.textContent = ev.zone;
          if (zoneCompEl && typeof ev.compliance === "number") {
            zoneCompEl.textContent = `${Math.round(ev.compliance * 100)}% Softness`;
          }
        }
        if (wavesBadge && typeof ev.activeWaves === "number") {
          wavesBadge.textContent = `${ev.activeWaves} Wave${ev.activeWaves === 1 ? "" : "s"} Active`;
        }
        if (!touchReadout) return;
        if (ev.active && ev.point) {
          const compTxt = typeof ev.compliance === "number" ? ` · ${Math.round(ev.compliance * 100)}% Soft` : "";
          touchReadout.textContent = `${ev.mode || "Tissue Grab"} · ${ev.zone || "Skin"}${compTxt} · (${ev.point.x.toFixed(2)}, ${ev.point.y.toFixed(2)}, ${ev.point.z.toFixed(2)})`;
        } else if (!ev.active) {
          touchReadout.textContent = "Drag directly on skin, elastane, or skirt to grab/pull · Shift+Drag to pinch · Havok 15-zone boink live";
        }
      },
      onTelemetry: (t) => {
        if (telBackend) telBackend.textContent = t.backend;
        if (telPhysics) telPhysics.textContent = `Havok · ${t.havokColliders}C/${t.havokNodes}S · ${t.activeWaves || 0}W`;
        if (telFps) telFps.textContent = `${t.fps} fps · ${t.morphCount} Morphs`;
        const wavesBadge = document.getElementById("touch-waves-badge");
        if (wavesBadge) wavesBadge.textContent = `${t.activeWaves || 0} Wave${(t.activeWaves || 0) === 1 ? "" : "s"} Active`;
        const boinksBadge = document.getElementById("touch-boinks-badge");
        if (boinksBadge) boinksBadge.textContent = `${t.boinkCount || 0} Boinks · ${(t.bounceHz || 2.08).toFixed(2)} Hz`;
        const bounceEl = document.getElementById("touch-bounce-hz");
        if (bounceEl) bounceEl.textContent = `${(t.bounceHz || 2.08).toFixed(2)} Hz · ${t.boinkCount || 0} Boinks`;
        const zoneNameEl = document.getElementById("touch-zone-name");
        const zoneCompEl = document.getElementById("touch-zone-comp");
        if (zoneNameEl && t.touchZoneLabel && t.touchZoneLabel !== "Ready") {
          zoneNameEl.textContent = t.touchZoneLabel;
        }
        if (zoneCompEl && t.touchCompliance > 0) {
          zoneCompEl.textContent = `${Math.round(t.touchCompliance * 100)}% Softness`;
        }
        const bPct = Math.round(Math.max(t.activations.bicepsL, t.activations.bicepsR) * 100);
        const dPct = Math.round(t.activations.delts * 100);
        const cPct = Math.round(t.activations.core * 100);
        const gPct = Math.round(t.activations.glutes * 100);
        const qPct = Math.round(Math.max(t.activations.quadsL, t.activations.quadsR) * 100);
        const sPct = Math.round(t.stretch * 100);

        if (telMuscle) telMuscle.textContent = `Bicep ${bPct}% · Core ${cPct}% · Quad ${qPct}%`;

        const setBar = (id, pct) => {
          const bar = document.getElementById(`bar-${id}`);
          const lbl = document.getElementById(`pct-${id}`);
          const clamped = Math.max(0, Math.min(100, pct));
          if (bar) bar.style.width = `${clamped}%`;
          if (lbl) lbl.textContent = `${clamped}%`;
        };
        setBar("biceps", bPct);
        setBar("delts", dPct);
        setBar("core", cPct);
        setBar("glutes", gPct);
        setBar("quads", qPct);
        setBar("stretch", sPct);

        const momentFill = document.getElementById("moment-fill");
        const momentLbl = document.getElementById("moment-label");
        if (momentFill) momentFill.style.width = `${Math.max(12, Math.min(100, Math.round(28 + sPct * 0.65)))}%`;
        if (momentLbl) {
          momentLbl.textContent = sPct > 65 ? "High Joint Stretch" : sPct > 35 ? "Active Muscle Tension" : "Taut Athletic Hold";
        }
        const natuEl = document.getElementById("touch-natupy-readout");
        if (natuEl && t.natupy) {
          const cLbl = t.natupy.condition === "none" ? "Bare Gravity" : t.natupy.condition === "bra" ? "Lounge Bra" : t.natupy.condition === "bikini" ? "Light Support" : "Sports Hold";
          natuEl.textContent = `${cLbl} · ${t.natupy.maxAmpMm.toFixed(1)} mm · Lift ${t.natupy.liftVsNoneMm >= 0 ? "+" : ""}${t.natupy.liftVsNoneMm.toFixed(1)} mm`;
        }
        const volEl = document.getElementById("touch-volume-cc");
        if (volEl && typeof t.volumeCurrentCc === "number") {
          volEl.textContent = `${t.volumeCurrentCc.toFixed(1)} / ${(t.volumeBaseCc || 534.2).toFixed(1)} cc`;
        }
        const dyEl = document.getElementById("touch-dy-readout");
        if (dyEl && typeof t.nippleDyMm === "number") {
          const nSign = t.nippleDyMm >= 0 ? "+" : "";
          const uDy = Number(t.upperLobeDyMm || 0);
          const uSign = uDy >= 0 ? "+" : "";
          dyEl.textContent = `${nSign}${t.nippleDyMm.toFixed(1)} / ${uSign}${uDy.toFixed(1)} mm`;
        }
        const nedoEl = document.getElementById("touch-nedo-readout");
        if (nedoEl && t.neckGap) {
          nedoEl.textContent = `Sides ${t.neckGap.sideMm.toFixed(2)} mm · Mid ${t.neckGap.midMm.toFixed(2)} mm`;
        }
        updateMeasurementsUI(t.measurements, studio?.biomech?.anat);
      },
    });

    clearTimeout(safeTimer);
    if (loadingOverlay) loadingOverlay.classList.add("is-hidden");
    window.__nilaStudio = studio;
  } catch (err) {
    clearTimeout(safeTimer);
    console.error("Failed to initialize Babylon Nila Studio:", err);
    reportBootFailure(`Engine Error: ${err?.message || err}`);
    return;
  }

  const { biomech, havok, wardrobe, matInfo } = studio;
  const skinMat = matInfo.byName.get("Fitted body")?.material ||
    [...matInfo.byName.values()].find((m) => m.material?.name?.toLowerCase().includes("character"))?.material;

  const setSliderVal = (id, outId, val, fmt = (v) => v.toFixed(2)) => {
    const el = document.getElementById(id);
    const out = outId ? document.getElementById(outId) : null;
    if (el && typeof val === "number" && Number.isFinite(val)) {
      el.value = String(val);
      syncSliderProgress(el);
    }
    if (out && typeof val === "number" && Number.isFinite(val)) {
      out.textContent = fmt(val);
    }
  };

  function syncUIFromStudio() {
    const m = biomech.measurements;
    const anat = biomech.anat || NILA_MASTER_SPEC_DEFAULTS.anat;
    const detail = biomech.detail || NILA_MASTER_SPEC_DEFAULTS.detail;
    setSliderVal("s-waist", "o-waist", m.waist);
    setSliderVal("s-hips", "o-hips", m.hips);
    setSliderVal("s-thighs", "o-thighs", m.thighs);
    setSliderVal("s-glutes", "o-glutes", m.glutes);
    setSliderVal("s-bust", "o-bust", m.bust);
    setSliderVal("s-shoulders", "o-shoulders", m.shoulders);
    setSliderVal("s-tone", "o-tone", m.tone);
    setSliderVal("s-height", "o-height", m.heightScale, (v) => `${v.toFixed(2)}x`);
    setSliderVal("s-bust-fold", "o-bust-fold", anat.bustFoldDepth);
    setSliderVal("s-glute-fold", "o-glute-fold", anat.gluteFoldDepth);
    setSliderVal("s-stretch-marks", "o-stretch-marks", anat.stretchMarks);
    setSliderVal("s-vellus-hair", "o-vellus-hair", anat.vellusBodyHair);
    setSliderVal("s-asymmetry", "o-asymmetry", detail.asymmetryGain);
    setSliderVal("s-humidity-frizz", "o-humidity-frizz", detail.humidityFrizz);
    setSliderVal("s-pore-depth", "o-pore-depth", detail.poreDepth);
    updateMeasurementsUI(m, anat);

    setSliderVal("p-muscle-gain", "op-muscle-gain", biomech.muscleGain, (v) => `${v.toFixed(2)}x`);
    setSliderVal("p-stretch-gain", "op-stretch-gain", biomech.skinStretchGain, (v) => `${v.toFixed(2)}x`);
    setSliderVal("p-crease-gain", "op-crease-gain", biomech.creaseGain, (v) => `${v.toFixed(2)}x`);
    setSliderVal("p-vein-gain", "op-vein-gain", biomech.veinGain, (v) => `${v.toFixed(2)}x`);
    setSliderVal("p-flush-gain", "op-flush-gain", biomech.flushGain, (v) => `${v.toFixed(2)}x`);
    if (skinMat?.subSurface) setSliderVal("p-sss", "op-sss", skinMat.subSurface.translucencyIntensity);
    if (skinMat?.bumpTexture) setSliderVal("p-pores", "op-pores", skinMat.bumpTexture.level);
    if (skinMat?.sheen) setSliderVal("p-peach", "op-peach", skinMat.sheen.intensity);
    if (skinMat?.clearCoat) setSliderVal("p-oil", "op-oil", skinMat.clearCoat.intensity);
    setSliderVal("p-elastic", "op-elastic", havok.softness ?? 1.0, (v) => `${v.toFixed(2)}x`);
    setSliderVal("p-jiggle-damp", "op-jiggle-damp", havok.jiggleDamping ?? 0.85);
    setSliderVal("p-laxity", "op-laxity", havok.ligamentLaxity ?? 0.42);
    setSliderVal("p-support", "op-support", havok.garmentSupport ?? 0.55);
    setSliderVal("p-gather", "op-gather", havok.cleavageGathering ?? 0.45);

    document.querySelectorAll("[data-pose]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-pose") === biomech.pose));
    document.querySelectorAll("[data-exp]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-exp") === biomech.expression));
    document.querySelectorAll("[data-gravity]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-gravity") === (havok.gravityMode || "stand")));
    document.querySelectorAll("[data-look]").forEach((c) => c.classList.toggle("is-active", c.getAttribute("data-look") === wardrobe.activeLook));
    document.querySelectorAll("[data-swatch]").forEach((s) => s.classList.toggle("is-active", s.getAttribute("data-swatch") === wardrobe.activeSwatch));
    document.querySelectorAll("[data-print]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-print") === wardrobe.activePrint));
    document.querySelectorAll("[data-life]").forEach((b) => {
      const k = b.getAttribute("data-life");
      const active = Boolean(biomech.behavioralLife?.[k]);
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const vfx = studio.getGraphicsProfile?.();
    if (vfx) {
      setSliderVal("v-exposure", "ov-exposure", vfx.exposure);
      setSliderVal("v-contrast", "ov-contrast", vfx.contrast);
      setSliderVal("v-hair-gloss", "ov-hair-gloss", vfx.hairGloss);
      setSliderVal("v-eye-wet", "ov-eye-wet", vfx.eyeWetness);
      document.querySelectorAll("[data-vfx-preset]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-vfx-preset") === vfx.lightingPreset);
      });
      const pBtn = document.getElementById("btn-vfx-particles");
      if (pBtn) {
        const on = vfx.particlesEnabled !== false;
        pBtn.classList.toggle("is-active", on);
        pBtn.setAttribute("aria-pressed", on ? "true" : "false");
        pBtn.textContent = on ? "Rim Dust Motes: On" : "Rim Dust Motes: Off";
      }
    }
  }

  let refreshRealismUI = () => {};

  const updatePuterStatusUI = (info) => {
    const cntEl = document.getElementById("ai-commit-count");
    const engEl = document.getElementById("ai-engine-name");
    const stEl = document.getElementById("ai-sculpt-status");
    const cloudBtn = document.getElementById("btn-puter-cloud");
    if (cntEl && info.history) {
      const n = info.history.length;
      const top = info.history[n - 1];
      cntEl.textContent = `${n} Commit${n === 1 ? "" : "s"} (${top?.id || "v0"})`;
    }
    if (engEl && info.lastEngine) engEl.textContent = info.lastEngine;
    if (stEl && info.lastStatus) stEl.textContent = info.lastStatus;
    if (cloudBtn) {
      cloudBtn.textContent = info.cloudSignedIn ? "Puter Cloud Ready" : "Puter Cloud AI";
    }
  };

  const sculptAgent = new PuterSculptAgent(studio, {
    onChange: (info) => {
      updatePuterStatusUI(info);
      syncUIFromStudio();
      refreshRealismUI();
    },
  });
  window.__nilaSculpt = sculptAgent;
  studio.sculptAgent = sculptAgent;

  const renderMemoryUI = (summary) => {
    if (!summary) return;
    const setTxt = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setTxt("memory-bond-badge", `Bond ${summary.rapportPct}% · ${summary.trustLevel}`);
    setTxt("memory-mood-val", summary.mood || "playful-warm");
    setTxt("memory-user-name", summary.userName || "Friend (Tell Nila your name)");
    const factsEl = document.getElementById("memory-facts-list");
    if (factsEl) {
      factsEl.replaceChildren();
      for (const fact of (summary.facts || []).slice(-8)) {
        const li = document.createElement("li");
        li.textContent = fact;
        factsEl.appendChild(li);
      }
    }
    const logEl = document.getElementById("memory-chat-log");
    if (logEl) {
      logEl.replaceChildren();
      for (const msg of (summary.messages || []).slice(-12)) {
        const div = document.createElement("div");
        div.className = `memory-msg ${msg.role === "user" ? "user" : "nila"}`;
        div.textContent = `${msg.role === "user" ? (summary.userName || "You") : "Nila"}: ${msg.text}`;
        if (msg.patchSummary) {
          const meta = document.createElement("span");
          meta.className = "memory-msg-meta";
          meta.textContent = `Updated: ${msg.patchSummary}`;
          div.appendChild(meta);
        }
        logEl.appendChild(div);
      }
      logEl.scrollTop = logEl.scrollHeight;
    }
  };

  const nilaMemory = new NilaSoulMemory(renderMemoryUI);
  studio.nilaMemory = nilaMemory;
  nilaMemory.syncFromCloud().catch(() => {});
  renderMemoryUI(nilaMemory.getSummary());

  const voiceSync = new NilaVoiceLipSync({
    onStateChange: (vs) => {
      const dot = document.getElementById("voice-speaking-dot");
      const subEl = document.getElementById("nila-speech-subtitle");
      const spkBtn = document.getElementById("btn-voice-speaker");
      const micBtn = document.getElementById("btn-voice-mic");
      const bkEl = document.getElementById("voice-backend-val");
      if (dot) {
        dot.classList.toggle("is-speaking", Boolean(vs.speaking));
        dot.classList.toggle("is-listening", Boolean(vs.listening));
      }
      if (subEl && vs.subtitle) subEl.textContent = `"${vs.subtitle}"`;
      if (spkBtn) {
        spkBtn.classList.toggle("is-on", Boolean(vs.voiceEnabled));
        spkBtn.setAttribute("aria-pressed", vs.voiceEnabled ? "true" : "false");
        spkBtn.textContent = vs.voiceEnabled ? "Voice On" : "Muted";
      }
      if (micBtn) {
        micBtn.classList.toggle("is-listening", Boolean(vs.listening));
        micBtn.setAttribute("aria-pressed", vs.listening ? "true" : "false");
        micBtn.textContent = vs.listening ? "Listening…" : "Mic";
      }
      if (bkEl && vs.backend) bkEl.textContent = vs.backend;
    },
    onTranscript: ({ interim, final }) => {
      const inp = document.getElementById("voice-chat-input");
      if (inp && (interim || final)) inp.value = final || interim;
      if (final) {
        document.getElementById("voice-chat-form")?.requestSubmit?.();
      }
    },
  });
  studio.voiceSync = voiceSync;

  studio.scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.05, (studio.engine.getDeltaTime?.() || 16) * 0.001);
    const sample = voiceSync.sampleVisemes(dt);
    biomech.setSpeechVisemes?.(sample.visemes, sample.headNodPitch, sample.headNodYaw, sample.speaking);
  });

  const renderRealismState = (rs) => {
    if (!rs) return;
    const score = rs.score || evaluateRealismScore(studio, sculptAgent);
    const setTxt = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setTxt("realism-score-val", `${score.total}%`);
    const bar = document.getElementById("realism-score-bar");
    if (bar) bar.style.inlineSize = `${score.total}%`;
    setTxt("realism-engine-name", rs.lastEngine);
    setTxt("realism-status-text", rs.statusText);
    setTxt("realism-pass-meta", `${rs.iteration} Passes · ${rs.rateLimitHits} Quota Waits`);
    if (score.pillars) {
      setTxt("realism-pillar-top", `${score.pillars.dermalOptics}% / ${score.pillars.ocularOptics}% / ${score.pillars.trichologyHair}%`);
      setTxt("realism-pillar-bot", `${score.pillars.softTissueFem}% / ${score.pillars.cinematicVfx}% / ${score.pillars.behavioralLife}% / ${score.pillars.anatomicalRatio}%`);
    }
    const toggleBtn = document.getElementById("btn-realism-toggle");
    const pillBtn = document.getElementById("btn-auto-realism-pill");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", rs.running ? "true" : "false");
      toggleBtn.textContent = rs.running
        ? rs.status === "rate_limit_waiting"
          ? `Waiting Quota (${rs.waitRemainingSec}s) · Stop`
          : `Auto-Enhancing #${rs.iteration} · Pause`
        : "Auto-Enhance Loop (Infinite)";
    }
    if (pillBtn) {
      pillBtn.classList.toggle("is-active", rs.running);
      pillBtn.setAttribute("aria-pressed", rs.running ? "true" : "false");
      pillBtn.textContent = rs.running
        ? rs.status === "rate_limit_waiting"
          ? `Wait ${rs.waitRemainingSec}s`
          : `AI ${score.total}%`
        : `GTA-6 AI: ${score.total}%`;
    }
  };

  const realismRefiner = new HyperRealismRefiner(studio, sculptAgent, renderRealismState);
  studio.realismRefiner = realismRefiner;
  refreshRealismUI = () => renderRealismState(realismRefiner.getState());
  refreshRealismUI();

  // Header Actions
  const btnBackdrop = document.getElementById("btn-backdrop-mode");
  btnBackdrop?.addEventListener("click", () => {
    const next = btnBackdrop.getAttribute("aria-pressed") === "true" ? "atelier" : "gallery";
    const applied = studio.setBackdropMode(next);
    const isGallery = applied === "gallery";
    btnBackdrop.setAttribute("aria-pressed", isGallery ? "true" : "false");
    btnBackdrop.textContent = isGallery ? "Backdrop: Gallery Ivory" : "Backdrop: Atelier Dark";
  });

  const btnSandbox = document.getElementById("btn-sandbox-inspector");
  btnSandbox?.addEventListener("click", async () => {
    const opened = await studio.toggleInspector();
    btnSandbox.setAttribute("aria-pressed", opened ? "true" : "false");
    btnSandbox.textContent = opened ? "Close Sandbox" : "Babylon Sandbox";
  });

  const btnHavokWire = document.getElementById("btn-havok-wire");
  btnHavokWire?.addEventListener("click", () => {
    const on = studio.togglePhysicsDebug();
    btnHavokWire.setAttribute("aria-pressed", on ? "true" : "false");
    btnHavokWire.textContent = on ? "Hide Colliders" : "Havok Colliders";
  });

  // Top Stage Mode, Shader Look Modes & Camera Presets
  document.querySelectorAll("[data-interact]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-interact");
      studio.setInteractionMode(mode);
      document.querySelectorAll("[data-interact]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });

  const LOOK_LABELS = {
    studio: "Studio PBR",
    stress: "Stress Map",
    tissue: "Tissue & Fat",
    touch: "Touch Heat",
    thermal: "Thermal",
    grid: "Stretch Grid",
  };
  document.querySelectorAll("[data-viz]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const viz = btn.getAttribute("data-viz");
      studio.setLookMode(viz);
      const lookLbl = document.getElementById("touch-look-name");
      if (lookLbl) lookLbl.textContent = LOOK_LABELS[viz] || "Studio PBR";
      document.querySelectorAll("[data-viz]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });

  const btnMeshWire = document.getElementById("btn-mesh-wire");
  btnMeshWire?.addEventListener("click", () => {
    const next = btnMeshWire.getAttribute("aria-pressed") !== "true";
    const on = studio.setWireframeOverlay(next);
    btnMeshWire.classList.toggle("is-active", on);
    btnMeshWire.setAttribute("aria-pressed", on ? "true" : "false");
  });

  document.querySelectorAll("[data-cam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      studio.setCameraView(btn.getAttribute("data-cam"));
      document.querySelectorAll("[data-cam]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  // Pose & Speed Controls
  document.querySelectorAll("[data-pose]").forEach((btn) => {
    btn.addEventListener("click", () => {
      biomech.pose = btn.getAttribute("data-pose");
      document.querySelectorAll("[data-pose]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  const turntableCheck = document.getElementById("toggle-turntable");
  turntableCheck?.addEventListener("change", () => {
    biomech.turntable = turntableCheck.checked;
  });

  const speedSlider = document.getElementById("slider-speed");
  speedSlider?.addEventListener("input", () => {
    biomech.motionSpeed = parseFloat(speedSlider.value);
  });

  // Boutique Looks & Swatches
  const LOOK_SUPPORT_PRESETS = {
    skinfit: 0.72,
    bralette_shorts: 0.56,
    crop_skirt: 0.42,
    bra_leggings: 0.65,
    silk_trousers: 0.48,
    overshirt: 0.52,
    bare: 0.0,
  };
  document.querySelectorAll("[data-look]").forEach((card) => {
    card.addEventListener("click", () => {
      const look = card.getAttribute("data-look");
      wardrobe.setLook(look);
      if (look && typeof LOOK_SUPPORT_PRESETS[look] === "number") {
        havok.setGarmentSupport?.(LOOK_SUPPORT_PRESETS[look]);
        setSliderVal("p-support", "op-support", LOOK_SUPPORT_PRESETS[look]);
      }
      document.querySelectorAll("[data-look]").forEach((c) => c.classList.toggle("is-active", c === card));
    });
  });

  document.querySelectorAll("[data-swatch]").forEach((sw) => {
    sw.addEventListener("click", () => {
      wardrobe.swatchColor(sw.getAttribute("data-swatch"));
      document.querySelectorAll("[data-swatch]").forEach((s) => s.classList.toggle("is-active", s === sw));
    });
  });

  // Shape Measurements
  const bindRange = (id, outId, cb, fmt = (v) => v.toFixed(2)) => {
    const el = document.getElementById(id);
    const out = outId ? document.getElementById(outId) : null;
    if (!el) return;
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      if (out) out.textContent = fmt(v);
      cb(v);
    });
  };

  bindRange("s-waist", "o-waist", (v) => { biomech.measurements.waist = v; });
  bindRange("s-hips", "o-hips", (v) => { biomech.measurements.hips = v; });
  bindRange("s-thighs", "o-thighs", (v) => { biomech.measurements.thighs = v; });
  bindRange("s-glutes", "o-glutes", (v) => { biomech.measurements.glutes = v; });
  bindRange("s-bust", "o-bust", (v) => { biomech.measurements.bust = v; });
  bindRange("s-shoulders", "o-shoulders", (v) => { biomech.measurements.shoulders = v; });
  bindRange("s-tone", "o-tone", (v) => { biomech.measurements.tone = v; });
  bindRange("s-height", "o-height", (v) => { biomech.measurements.heightScale = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("s-bust-fold", "o-bust-fold", (v) => { if (biomech.anat) biomech.anat.bustFoldDepth = v; });
  bindRange("s-glute-fold", "o-glute-fold", (v) => { if (biomech.anat) biomech.anat.gluteFoldDepth = v; });
  bindRange("s-stretch-marks", "o-stretch-marks", (v) => { if (biomech.anat) biomech.anat.stretchMarks = v; });
  bindRange("s-vellus-hair", "o-vellus-hair", (v) => { if (biomech.anat) biomech.anat.vellusBodyHair = v; });
  bindRange("s-asymmetry", "o-asymmetry", (v) => { if (biomech.detail) biomech.detail.asymmetryGain = v; });
  bindRange("s-humidity-frizz", "o-humidity-frizz", (v) => { if (biomech.detail) biomech.detail.humidityFrizz = v; });
  bindRange("s-pore-depth", "o-pore-depth", (v) => { if (biomech.detail) biomech.detail.poreDepth = v; });

  // Facial Expressions & Manual Rig
  document.querySelectorAll("[data-exp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      biomech.expression = btn.getAttribute("data-exp");
      biomech.manualFace = { jawOpen: null, tongueOut: null, smile: null };
      document.querySelectorAll("[data-exp]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  bindRange("s-jaw", "o-jaw", (v) => { biomech.manualFace.jawOpen = v; });
  bindRange("s-tongue", "o-tongue", (v) => { biomech.manualFace.tongueOut = v; });
  bindRange("s-smile", "o-smile", (v) => { biomech.manualFace.smile = v; });

  bindRange("j-head-pitch", "oj-head-pitch", (v) => { biomech.manualJoints.headPitch = v; });
  bindRange("j-head-yaw", "oj-head-yaw", (v) => { biomech.manualJoints.headYaw = v; });
  bindRange("j-spine", "oj-spine", (v) => { biomech.manualJoints.spineFlex = v; });
  bindRange("j-arm-l", "oj-arm-l", (v) => { biomech.manualJoints.armRaiseL = v; });
  bindRange("j-arm-r", "oj-arm-r", (v) => { biomech.manualJoints.armRaiseR = v; });
  bindRange("j-elbow-l", "oj-elbow-l", (v) => { biomech.manualJoints.elbowL = v; });
  bindRange("j-elbow-r", "oj-elbow-r", (v) => { biomech.manualJoints.elbowR = v; });
  bindRange("j-hip-l", "oj-hip-l", (v) => { biomech.manualJoints.hipBendL = v; });
  bindRange("j-knee-l", "oj-knee-l", (v) => { biomech.manualJoints.kneeL = v; });
  bindRange("j-fingers", "oj-fingers", (v) => { biomech.manualJoints.fingerCurl = v; });
  bindRange("j-clavicle", "oj-clavicle", (v) => { biomech.manualJoints.clavicleLift = v; });
  bindRange("j-wrist", "oj-wrist", (v) => {
    biomech.manualJoints.wristL = v;
    biomech.manualJoints.wristR = v;
  });
  bindRange("j-ankle", "oj-ankle", (v) => {
    biomech.manualJoints.ankleL = v;
    biomech.manualJoints.ankleR = v;
  });
  bindRange("j-toe", "oj-toe", (v) => {
    biomech.manualJoints.toeL = v;
    biomech.manualJoints.toeR = v;
  });

  // Real Human Behavioral Life Toggles
  document.querySelectorAll("[data-life]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-life");
      const next = !biomech.behavioralLife[key];
      biomech.setBehavioralLife({ [key]: next });
      btn.classList.toggle("is-active", next);
      btn.setAttribute("aria-pressed", next ? "true" : "false");
    });
  });

  // Puter.js AI Auto-Sculpt & Git-Safe Checkpoint / Rollback
  const aiPromptInput = document.getElementById("ai-sculpt-prompt");
  const btnAiSculpt = document.getElementById("btn-ai-sculpt");
  document.querySelectorAll("[data-aisculpt]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rawAttr = btn.getAttribute("data-aisculpt") || "";
      const prompt = rawAttr === "master-spec" ? NILA_MASTER_SPEC_PROMPT : rawAttr;
      if (aiPromptInput) aiPromptInput.value = prompt;
      document.querySelectorAll("[data-aisculpt]").forEach((b) => b.classList.toggle("is-active", b === btn));
      await sculptAgent.runAutoSculpt(prompt);
    });
  });
  btnAiSculpt?.addEventListener("click", async () => {
    btnAiSculpt.disabled = true;
    btnAiSculpt.textContent = "Sculpting…";
    try {
      await sculptAgent.runAutoSculpt(aiPromptInput?.value || NILA_MASTER_SPEC_PROMPT);
    } finally {
      btnAiSculpt.disabled = false;
      btnAiSculpt.textContent = "Execute AI Sculpt Command";
    }
  });
  document.getElementById("btn-ai-commit")?.addEventListener("click", () => {
    sculptAgent.commitCheckpoint(aiPromptInput?.value?.slice(0, 30) || "Manual Snapshot");
  });
  document.getElementById("btn-ai-rollback")?.addEventListener("click", () => {
    sculptAgent.rollbackLast();
  });
  document.getElementById("btn-puter-cloud")?.addEventListener("click", async () => {
    await sculptAgent.connectPuterCloud();
  });

  // Physics & Skin Optics Sliders
  bindRange("p-muscle-gain", "op-muscle-gain", (v) => { biomech.muscleGain = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-stretch-gain", "op-stretch-gain", (v) => { biomech.skinStretchGain = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-crease-gain", "op-crease-gain", (v) => { biomech.creaseGain = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-vein-gain", "op-vein-gain", (v) => { biomech.veinGain = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-flush-gain", "op-flush-gain", (v) => { biomech.flushGain = v; }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-sss", "op-sss", (v) => {
    if (skinMat?.subSurface) skinMat.subSurface.translucencyIntensity = v;
  });
  bindRange("p-pores", "op-pores", (v) => {
    if (skinMat?.bumpTexture) skinMat.bumpTexture.level = v;
    if (biomech.detail) biomech.detail.poreDepth = Math.max(0.2, Math.min(2.0, v * 0.94));
  });
  bindRange("p-peach", "op-peach", (v) => {
    if (skinMat?.sheen) skinMat.sheen.intensity = v;
  });
  bindRange("p-oil", "op-oil", (v) => {
    if (skinMat?.clearCoat) skinMat.clearCoat.intensity = v;
  });
  bindRange("p-elastic", "op-elastic", (v) => { havok.setSoftness(v); }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-jiggle-damp", "op-jiggle-damp", (v) => { havok.setJiggleDamping(v); }, (v) => v.toFixed(2));
  bindRange("p-touch-radius", "op-touch-radius", (v) => { havok.setTouchRadius(v); }, (v) => `${v.toFixed(2)} m`);
  bindRange("p-strain-gain", "op-strain-gain", (v) => { studio.uniformState.setStrainGain(v); }, (v) => `${v.toFixed(2)}x`);
  bindRange("p-laxity", "op-laxity", (v) => { havok.setLigamentLaxity?.(v); });
  bindRange("p-support", "op-support", (v) => { havok.setGarmentSupport?.(v); });
  bindRange("p-gather", "op-gather", (v) => { havok.setCleavageGathering?.(v); });

  // Gravity Orientation Presets (Stand / Supine / Prone / 0G)
  document.querySelectorAll("[data-gravity]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gMode = btn.getAttribute("data-gravity");
      havok.setGravityMode?.(gMode);
      document.querySelectorAll("[data-gravity]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  // 2D Drag-to-Shake Pad
  const shakePad = document.getElementById("shake-pad");
  const shakeDot = document.getElementById("shake-pad-dot");
  if (shakePad && shakeDot) {
    let draggingPad = false;
    let lastX = 0;
    let lastY = 0;
    const resetDot = () => {
      draggingPad = false;
      shakeDot.style.transform = "translate(0px, 0px)";
    };
    shakePad.addEventListener("pointerdown", (e) => {
      draggingPad = true;
      lastX = e.clientX;
      lastY = e.clientY;
      shakePad.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    shakePad.addEventListener("pointermove", (e) => {
      if (!draggingPad) return;
      const rect = shakePad.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.36;
      let ox = e.clientX - cx;
      let oy = e.clientY - cy;
      const mag = Math.hypot(ox, oy);
      if (mag > maxR) {
        ox = (ox / mag) * maxR;
        oy = (oy / mag) * maxR;
      }
      shakeDot.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      const dvx = e.clientX - lastX;
      const dvy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      havok.applyMotionAcceleration?.(dvx * 0.65, -dvy * 0.65, (ox / maxR) * 4.5);
    });
    shakePad.addEventListener("pointerup", resetDot);
    shakePad.addEventListener("pointercancel", resetDot);
  }

  // Mobile DeviceMotion Accelerometer Bridge (Android WebView & Mobile Browsers)
  const btnAccel = document.getElementById("btn-accel-toggle");
  if (btnAccel) {
    let accelOn = false;
    let lastMotionTs = 0;
    const onDeviceMotion = (ev) => {
      const now = performance.now();
      if (now - lastMotionTs < 24) return;
      lastMotionTs = now;
      const a = ev.acceleration || ev.accelerationIncludingGravity;
      if (!a) return;
      const gx = Number.isFinite(a.x) ? a.x : 0;
      const gy = Number.isFinite(a.y) ? a.y : 0;
      const gz = Number.isFinite(a.z) ? a.z : 0;
      const scale = ev.acceleration ? 1.45 : 0.35;
      havok.applyMotionAcceleration?.(gx * scale, gy * scale, gz * scale);
    };
    btnAccel.addEventListener("click", async () => {
      if (!accelOn && typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
        try {
          const res = await DeviceMotionEvent.requestPermission();
          if (res !== "granted") return;
        } catch {
          return;
        }
      }
      accelOn = !accelOn;
      if (accelOn) window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
      else window.removeEventListener("devicemotion", onDeviceMotion);
      btnAccel.setAttribute("aria-pressed", accelOn ? "true" : "false");
      btnAccel.classList.toggle("is-active", accelOn);
      btnAccel.textContent = accelOn ? "Mobile Sensor: On" : "Mobile Sensor: Off";
    });
  }

  // Textile Weave / Print Modes
  document.querySelectorAll("[data-print]").forEach((btn) => {
    btn.addEventListener("click", () => {
      wardrobe.setPrintMode(btn.getAttribute("data-print"));
      document.querySelectorAll("[data-print]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  // Touch Gesture Modes & Hop / Shake / Oil Glow
  document.querySelectorAll("[data-gesture]").forEach((btn) => {
    btn.addEventListener("click", () => {
      havok.setGestureMode(btn.getAttribute("data-gesture"));
      document.querySelectorAll("[data-gesture]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  document.getElementById("btn-hop-impulse")?.addEventListener("click", () => {
    havok.triggerHop();
  });
  document.getElementById("btn-shake-impulse")?.addEventListener("click", () => {
    havok.triggerShake();
  });
  const btnOilGlow = document.getElementById("btn-oil-glow");
  btnOilGlow?.addEventListener("click", () => {
    const next = btnOilGlow.getAttribute("aria-pressed") !== "true";
    const on = studio.setOilGlow(next);
    btnOilGlow.classList.toggle("is-active", on);
    btnOilGlow.setAttribute("aria-pressed", on ? "true" : "false");
  });

  // GTA-6 Hyper-Realism Auto-Enhancer Controls
  const toggleRealismLoop = () => {
    if (realismRefiner.running) realismRefiner.stop("Paused by user");
    else realismRefiner.start();
  };
  document.getElementById("btn-realism-toggle")?.addEventListener("click", toggleRealismLoop);
  document.getElementById("btn-auto-realism-pill")?.addEventListener("click", toggleRealismLoop);
  document.getElementById("btn-realism-step")?.addEventListener("click", async () => {
    const btn = document.getElementById("btn-realism-step");
    if (btn) btn.disabled = true;
    try {
      await realismRefiner.stepOnce();
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // GTA-6 Cinema Lighting & VFX Controls
  document.querySelectorAll("[data-vfx-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-vfx-preset");
      studio.setLightingPreset?.(key);
      syncUIFromStudio();
      refreshRealismUI();
    });
  });

  document.getElementById("btn-vfx-particles")?.addEventListener("click", () => {
    const cur = studio.getGraphicsProfile?.()?.particlesEnabled !== false;
    studio.applyGraphicsProfile?.({ particlesEnabled: !cur });
    syncUIFromStudio();
    refreshRealismUI();
  });

  bindRange("v-exposure", "ov-exposure", (v) => {
    studio.applyGraphicsProfile?.({ exposure: v });
    refreshRealismUI();
  });
  bindRange("v-contrast", "ov-contrast", (v) => {
    studio.applyGraphicsProfile?.({ contrast: v });
    refreshRealismUI();
  });
  bindRange("v-hair-gloss", "ov-hair-gloss", (v) => {
    studio.applyGraphicsProfile?.({ hairGloss: v });
    refreshRealismUI();
  });
  bindRange("v-eye-wet", "ov-eye-wet", (v) => {
    studio.applyGraphicsProfile?.({ eyeWetness: v });
    refreshRealismUI();
  });

  // Live Puter AI Voice Conversation, Lip-Sync & Memory Reset
  const voiceForm = document.getElementById("voice-chat-form");
  const voiceInput = document.getElementById("voice-chat-input");
  const voiceSendBtn = document.getElementById("btn-voice-send");
  let speakingBusy = false;

  const submitVoiceMessage = async (rawText) => {
    const text = String(rawText || "").trim();
    if (!text || speakingBusy) return;
    speakingBusy = true;
    if (voiceSendBtn) voiceSendBtn.disabled = true;
    try {
      const realismRep = evaluateRealismScore(studio, sculptAgent);
      const res = await sculptAgent.chatWithNila(text, nilaMemory, realismRep);
      if (voiceInput) voiceInput.value = "";
      syncUIFromStudio();
      refreshRealismUI();
      if (res?.reply) {
        await voiceSync.speak(res.reply);
      }
    } finally {
      speakingBusy = false;
      if (voiceSendBtn) voiceSendBtn.disabled = false;
    }
  };

  voiceForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitVoiceMessage(voiceInput?.value || "");
  });

  document.getElementById("btn-voice-mic")?.addEventListener("click", () => {
    voiceSync.toggleMicrophone();
  });
  document.getElementById("btn-voice-speaker")?.addEventListener("click", () => {
    voiceSync.setVoiceEnabled(!voiceSync.voiceEnabled);
  });
  document.getElementById("btn-reset-memory")?.addEventListener("click", () => {
    nilaMemory.resetMemory();
    voiceSync.stopSpeaking();
    renderMemoryUI(nilaMemory.getSummary());
  });

  // Reset Button
  document.getElementById("btn-reset-studio")?.addEventListener("click", () => {
    biomech.pose = NILA_MASTER_SPEC_DEFAULTS.pose;
    biomech.expression = NILA_MASTER_SPEC_DEFAULTS.expression;
    biomech.turntable = false;
    biomech.turntableAngle = 0;
    biomech.manualFace = { jawOpen: null, tongueOut: null, smile: null };
    biomech.clearJointOverrides();
    biomech.setBehavioralLife({ enabled: true, saccades: true, doubleBlink: true, breathing: true, weightShift: true, hairPendulum: true });
    Object.assign(biomech.manualJoints, {
      headPitch: 0, headYaw: 0, spineFlex: 0, clavicleLift: 0, armRaiseL: 0, armRaiseR: 0,
      elbowL: 0, elbowR: 0, wristL: 0, wristR: 0,
      hipBendL: 0, kneeL: 0, ankleL: 0, toeL: 0,
      hipBendR: 0, kneeR: 0, ankleR: 0, toeR: 0,
      fingerCurl: 0.14,
    });
    Object.assign(biomech.measurements, NILA_MASTER_SPEC_DEFAULTS.measurements);
    if (biomech.anat) Object.assign(biomech.anat, NILA_MASTER_SPEC_DEFAULTS.anat);
    if (biomech.detail) Object.assign(biomech.detail, NILA_MASTER_SPEC_DEFAULTS.detail);
    biomech.muscleGain = NILA_MASTER_SPEC_DEFAULTS.optics.muscleGain;
    biomech.skinStretchGain = NILA_MASTER_SPEC_DEFAULTS.optics.skinStretchGain;
    biomech.veinGain = NILA_MASTER_SPEC_DEFAULTS.optics.veinGain;
    biomech.creaseGain = NILA_MASTER_SPEC_DEFAULTS.optics.creaseGain;
    biomech.flushGain = NILA_MASTER_SPEC_DEFAULTS.optics.flushGain;
    if (skinMat?.subSurface) skinMat.subSurface.translucencyIntensity = 0.56;
    if (skinMat?.sheen) skinMat.sheen.intensity = 0.26;
    if (skinMat) skinMat.roughness = 0.72;
    wardrobe.swatchColor("charcoal");
    wardrobe.setPrintMode("ribbed");
    wardrobe.setLook("skinfit");
    havok.setGestureMode("pull");
    havok.setLigamentLaxity?.(0.42);
    havok.setGarmentSupport?.(0.55);
    havok.setCleavageGathering?.(0.45);
    havok.setGravityMode?.("stand");
    studio.setLookMode("studio");
    studio.setBackdropMode("atelier");
    studio.setLightingPreset?.("gta6");
    studio.applyGraphicsProfile?.({ hairGloss: 0.86, eyeWetness: 0.24, skinRoughness: 0.72, particlesEnabled: true });
    studio.setOilGlow(false);
    studio.setWireframeOverlay(false);
    studio.setCameraView("front");
    if (turntableCheck) turntableCheck.checked = false;
    if (btnBackdrop) {
      btnBackdrop.setAttribute("aria-pressed", "false");
      btnBackdrop.textContent = "Backdrop: Atelier Dark";
    }
    if (btnMeshWire) {
      btnMeshWire.classList.remove("is-active");
      btnMeshWire.setAttribute("aria-pressed", "false");
    }
    if (btnOilGlow) {
      btnOilGlow.classList.remove("is-active");
      btnOilGlow.setAttribute("aria-pressed", "false");
    }
    const lookLbl = document.getElementById("touch-look-name");
    if (lookLbl) lookLbl.textContent = "Studio PBR";
    document.querySelectorAll("[data-viz]").forEach((b) => {
      const act = b.getAttribute("data-viz") === "studio";
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", act ? "true" : "false");
    });
    document.querySelectorAll("[data-gesture]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-gesture") === "pull"));
    syncUIFromStudio();
    refreshRealismUI();
  });

  syncUIFromStudio();
  refreshRealismUI();
}

bootStudio();
