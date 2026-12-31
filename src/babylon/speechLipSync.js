/**
 * Real-time Puter AI Voice Synthesis (puter.ai.txt2speech) + Web Speech fallback +
 * Acoustic AnalyserNode + Coarticulated 51-ARKit Blendshape Lip-Sync & Mic Input.
 */

const VISEME_REST = {
  jawOpen: 0,
  mouthFunnel: 0,
  mouthPucker: 0,
  mouthPressLeft: 0,
  mouthPressRight: 0,
  mouthStretchLeft: 0,
  mouthStretchRight: 0,
  mouthLowerDownLeft: 0,
  mouthLowerDownRight: 0,
  mouthUpperUpLeft: 0,
  mouthUpperUpRight: 0,
  mouthRollLower: 0,
  mouthRollUpper: 0,
  tongueOut: 0,
  browInnerUp: 0,
};

function charToViseme(ch, prev = "", next = "") {
  const pair = `${prev}${ch}`.toLowerCase();
  const c = ch.toLowerCase();
  if (" .,!?;:\n-".includes(c)) {
    return { jawOpen: 0.01, mouthPressLeft: 0.04, mouthPressRight: 0.04, weight: 0.55 };
  }
  if ("pbm".includes(c)) {
    return {
      jawOpen: 0.02,
      mouthPressLeft: 0.72,
      mouthPressRight: 0.72,
      mouthRollLower: 0.34,
      mouthRollUpper: 0.28,
      weight: 0.85,
    };
  }
  if ("fv".includes(c)) {
    return {
      jawOpen: 0.14,
      mouthRollLower: 0.54,
      mouthUpperUpLeft: 0.24,
      mouthUpperUpRight: 0.24,
      mouthLowerDownLeft: 0.18,
      mouthLowerDownRight: 0.18,
      weight: 0.9,
    };
  }
  if (pair === "oo" || pair === "qu" || "ouqw".includes(c)) {
    return {
      jawOpen: c === "o" ? 0.44 : 0.28,
      mouthFunnel: 0.72,
      mouthPucker: 0.56,
      weight: 1.0,
    };
  }
  if (pair === "ee" || pair === "ea" || "eiy".includes(c)) {
    return {
      jawOpen: c === "e" ? 0.30 : 0.22,
      mouthStretchLeft: 0.56,
      mouthStretchRight: 0.56,
      mouthLowerDownLeft: 0.24,
      mouthLowerDownRight: 0.24,
      weight: 1.0,
    };
  }
  if ("a".includes(c)) {
    return {
      jawOpen: 0.62,
      mouthLowerDownLeft: 0.42,
      mouthLowerDownRight: 0.42,
      mouthUpperUpLeft: 0.24,
      mouthUpperUpRight: 0.24,
      mouthFunnel: next === "o" || next === "u" ? 0.24 : 0.08,
      weight: 1.05,
    };
  }
  if (pair === "th" || pair === "sh" || pair === "ch") {
    return {
      jawOpen: 0.20,
      mouthFunnel: pair === "sh" || pair === "ch" ? 0.48 : 0.12,
      tongueOut: pair === "th" ? 0.24 : 0.05,
      mouthStretchLeft: 0.18,
      mouthStretchRight: 0.18,
      weight: 0.95,
    };
  }
  if ("tdlnr".includes(c)) {
    return {
      jawOpen: 0.22,
      tongueOut: c === "l" ? 0.16 : 0.05,
      mouthStretchLeft: 0.22,
      mouthStretchRight: 0.22,
      mouthLowerDownLeft: 0.16,
      mouthLowerDownRight: 0.16,
      weight: 0.85,
    };
  }
  return {
    jawOpen: 0.18,
    mouthStretchLeft: 0.30,
    mouthStretchRight: 0.30,
    weight: 0.8,
  };
}

function buildVisemeTimeline(text, estimatedDurationSec) {
  const chars = Array.from(String(text || ""));
  if (chars.length === 0) return [];
  const rawSteps = chars.map((ch, idx) => {
    const v = charToViseme(ch, chars[idx - 1] || "", chars[idx + 1] || "");
    return { ch, ...v };
  });
  const totalW = rawSteps.reduce((acc, s) => acc + (s.weight || 1), 0) || 1;
  const dur = Math.max(0.6, estimatedDurationSec);
  let cursor = 0;
  return rawSteps.map((step) => {
    const span = ((step.weight || 1) / totalW) * dur;
    const item = { ...step, t0: cursor, t1: cursor + span };
    cursor += span;
    return item;
  });
}

export class NilaVoiceLipSync {
  constructor(opts = {}) {
    this.onStateChange = opts.onStateChange || null;
    this.onTranscript = opts.onTranscript || null;
    this.voiceEnabled = true;
    this.speaking = false;
    this.listening = false;
    this.activeBackend = "Ready (Puter TTS + Web Speech)";
    this.currentSubtitle = "";

    this._audioCtx = null;
    this._analyser = null;
    this._freqData = null;
    this._activeAudioEl = null;
    this._timeline = [];
    this._speakStartPerf = 0;
    this._estimatedDur = 0;
    this._spokenCharIndex = -1;
    this._speechTimer = null;
    this._recognition = null;

    this._currentViseme = { ...VISEME_REST };
    this._headNodPitch = 0;
    this._headNodYaw = 0;
  }

  setVoiceEnabled(enabled) {
    this.voiceEnabled = Boolean(enabled);
    if (!this.voiceEnabled) this.stopSpeaking();
    this._emitState();
  }

  _ensureAudioContext() {
    if (this._audioCtx) {
      if (this._audioCtx.state === "suspended") {
        this._audioCtx.resume().catch(() => {});
      }
      return this._audioCtx;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    this._audioCtx = new Ctx();
    this._analyser = this._audioCtx.createAnalyser();
    this._analyser.fftSize = 256;
    this._analyser.smoothingTimeConstant = 0.58;
    this._analyser.connect(this._audioCtx.destination);
    this._freqData = new Uint8Array(this._analyser.frequencyBinCount);
    return this._audioCtx;
  }

  stopSpeaking() {
    if (this._speechTimer) {
      clearTimeout(this._speechTimer);
      this._speechTimer = null;
    }
    if (this._activeAudioEl) {
      try {
        this._activeAudioEl.pause();
        this._activeAudioEl.currentTime = 0;
      } catch {
        // ignore audio stop error
      }
      this._activeAudioEl = null;
    }
    try {
      window.speechSynthesis?.cancel?.();
    } catch {
      // ignore synthesis cancel error
    }
    this.speaking = false;
    this._timeline = [];
    this._spokenCharIndex = -1;
    this._emitState();
  }

  async speak(text, opts = {}) {
    const clean = String(text || "").trim();
    if (!clean) return { spoken: false };
    this.stopSpeaking();

    const words = Math.max(1, clean.split(/\s+/).length);
    const fallbackDur = Math.max(1.1, Math.min(18.0, words / 2.35));
    this._timeline = buildVisemeTimeline(clean, fallbackDur);
    this._estimatedDur = fallbackDur;
    this._speakStartPerf = performance.now();
    this._spokenCharIndex = -1;
    this.currentSubtitle = clean;
    this.speaking = true;
    this._emitState();

    if (!this.voiceEnabled || opts.silent) {
      this.activeBackend = "Visual Lip-Sync (Muted)";
      this._emitState();
      await new Promise((r) => {
        this._speechTimer = setTimeout(r, fallbackDur * 1000);
      });
      this.speaking = false;
      this._emitState();
      return { spoken: true, backend: this.activeBackend };
    }

    // Path A: Puter AI Neural TTS (when signed in, with Web Audio AnalyserNode for acoustic lip sync)
    if (window.puter?.auth?.isSignedIn?.() && window.puter?.ai?.txt2speech) {
      try {
        const audio = await Promise.race([
          window.puter.ai.txt2speech(clean, {
            voice: opts.voice || "Joanna",
            engine: "neural",
            language: "en-US",
          }),
          new Promise((_, rej) => setTimeout(() => rej(new Error("puter tts timeout")), 6500)),
        ]);
        if (audio && typeof audio.play === "function") {
          this._activeAudioEl = audio;
          try {
            if (!audio.crossOrigin) audio.crossOrigin = "anonymous";
            const ctx = this._ensureAudioContext();
            if (ctx && this._analyser && !audio._nilaNodeWired) {
              const src = ctx.createMediaElementSource(audio);
              src.connect(this._analyser);
              audio._nilaNodeWired = true;
            }
          } catch {
            // CORS or sandbox audio restriction: still plays via audio.play() + timeline coarticulation
          }
          if (Number.isFinite(audio.duration) && audio.duration > 0.3) {
            this._estimatedDur = audio.duration;
            this._timeline = buildVisemeTimeline(clean, audio.duration);
          } else {
            audio.addEventListener("loadedmetadata", () => {
              if (Number.isFinite(audio.duration) && audio.duration > 0.3) {
                this._estimatedDur = audio.duration;
                this._timeline = buildVisemeTimeline(clean, audio.duration);
              }
            });
          }
          this.activeBackend = "Puter AI Neural Voice + AnalyserNode";
          this._emitState();
          await new Promise((resolve) => {
            const done = () => {
              this.speaking = false;
              this._activeAudioEl = null;
              this._emitState();
              resolve();
            };
            audio.onended = done;
            audio.onerror = done;
            audio.play().catch(done);
          });
          return { spoken: true, backend: this.activeBackend };
        }
      } catch {
        // Fallback to native browser speechSynthesis below
      }
    }

    // Path B: Browser Web Speech API with live word boundary lip-sync tracking
    if (typeof window !== "undefined" && window.speechSynthesis && typeof SpeechSynthesisUtterance === "function") {
      try {
        this.activeBackend = "Web Speech Synthesis + Viseme Sync";
        this._emitState();
        const played = await new Promise((resolve) => {
          const u = new SpeechSynthesisUtterance(clean);
          const voices = window.speechSynthesis.getVoices?.() || [];
          const preferred =
            voices.find((v) => /en/i.test(v.lang) && /natural|neural|google.*female|aria|samantha|zira/i.test(v.name)) ||
            voices.find((v) => /en/i.test(v.lang) && /female|woman/i.test(v.name)) ||
            voices.find((v) => /en/i.test(v.lang));
          if (preferred) u.voice = preferred;
          u.pitch = 1.08;
          u.rate = 0.98;
          let resolved = false;
          const finish = (ok) => {
            if (resolved) return;
            resolved = true;
            this.speaking = false;
            this._emitState();
            resolve(ok);
          };
          u.onboundary = (ev) => {
            if (typeof ev.charIndex === "number") {
              this._spokenCharIndex = ev.charIndex;
            }
          };
          u.onend = () => finish(true);
          u.onerror = () => finish(false);
          // Safety cap if headless Chrome speech_dispatcher has no audio sink and never fires onend
          const guard = setTimeout(() => finish(false), Math.min(2000, fallbackDur * 550));
          u.onstart = () => clearTimeout(guard);
          window.speechSynthesis.speak(u);
        });
        if (played) {
          return { spoken: true, backend: this.activeBackend };
        }
      } catch {
        // Fallback to visual timed coarticulation below
      }
    }

    // Path C: Clean visual coarticulated speech timing fallback
    this.activeBackend = "Coarticulated Viseme Stream";
    this._speakStartPerf = performance.now();
    this.speaking = true;
    this._emitState();
    await new Promise((resolve) => {
      this._speechTimer = setTimeout(() => {
        this.speaking = false;
        this._emitState();
        resolve();
      }, fallbackDur * 1000);
    });
    return { spoken: true, backend: this.activeBackend };
  }

  sampleVisemes(dt = 0.016) {
    const target = { ...VISEME_REST };
    let targetPitch = 0;
    let targetYaw = 0;

    if (this.speaking && this._timeline.length > 0) {
      let elapsedSec = 0;
      if (this._activeAudioEl && Number.isFinite(this._activeAudioEl.currentTime) && this._activeAudioEl.currentTime > 0) {
        elapsedSec = this._activeAudioEl.currentTime;
      } else {
        elapsedSec = Math.max(0, (performance.now() - this._speakStartPerf) * 0.001);
      }

      if (elapsedSec <= this._estimatedDur + 0.12) {
        let idx = this._timeline.findIndex((item) => elapsedSec >= item.t0 && elapsedSec <= item.t1);
        if (this._spokenCharIndex >= 0 && this._spokenCharIndex < this._timeline.length) {
          const textIdx = this._spokenCharIndex + Math.min(8, Math.floor((elapsedSec % 0.45) * 14));
          idx = Math.min(this._timeline.length - 1, textIdx);
        }
        const cur = idx >= 0 ? this._timeline[idx] : this._timeline[this._timeline.length - 1];
        const next = idx >= 0 && idx + 1 < this._timeline.length ? this._timeline[idx + 1] : cur;

        // Live Web Audio Analyser acoustic energy boost when audio stream passes through WebAudio
        let audioRms = 0;
        let lowRatio = 0.5;
        let highRatio = 0.3;
        if (this._analyser && this._freqData) {
          this._analyser.getByteFrequencyData(this._freqData);
          let sum = 0;
          let low = 0;
          let high = 0;
          for (let i = 0; i < this._freqData.length; i++) {
            const v = this._freqData[i] / 255;
            sum += v * v;
            if (i < 16) low += v;
            else if (i > 32 && i < 84) high += v;
          }
          audioRms = Math.sqrt(sum / this._freqData.length);
          const tot = low + high + 0.001;
          lowRatio = low / tot;
          highRatio = high / tot;
        }

        const acousticBlend = audioRms > 0.03 ? Math.min(1.0, audioRms * 2.4) : 0;
        const syllableWave = 0.72 + 0.28 * Math.sin(elapsedSec * 14.5);
        for (const key of Object.keys(VISEME_REST)) {
          if (key === "browInnerUp") continue;
          const v0 = cur[key] || 0;
          const v1 = next[key] || 0;
          target[key] = (v0 * 0.72 + v1 * 0.28) * syllableWave;
        }
        if (acousticBlend > 0.04) {
          target.jawOpen = Math.min(0.82, Math.max(target.jawOpen, 0.18 + acousticBlend * 0.56));
          target.mouthFunnel = Math.max(target.mouthFunnel, acousticBlend * lowRatio * 0.65);
          target.mouthStretchLeft = Math.max(target.mouthStretchLeft, acousticBlend * highRatio * 0.48);
          target.mouthStretchRight = Math.max(target.mouthStretchRight, acousticBlend * highRatio * 0.48);
        }
        target.browInnerUp = 0.09 + 0.08 * Math.max(0, Math.sin(elapsedSec * 4.2));
        targetPitch = 0.028 * Math.sin(elapsedSec * 3.1);
        targetYaw = 0.036 * Math.sin(elapsedSec * 1.9);
      }
    }

    const rate = Math.min(1.0, Math.max(0.08, dt * 18.0));
    for (const k of Object.keys(this._currentViseme)) {
      this._currentViseme[k] += (target[k] - this._currentViseme[k]) * rate;
    }
    this._headNodPitch += (targetPitch - this._headNodPitch) * Math.min(1, dt * 8);
    this._headNodYaw += (targetYaw - this._headNodYaw) * Math.min(1, dt * 8);

    return {
      speaking: this.speaking,
      visemes: this._currentViseme,
      headNodPitch: this._headNodPitch,
      headNodYaw: this._headNodYaw,
    };
  }

  supportsMicrophone() {
    return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  toggleMicrophone() {
    if (this.listening && this._recognition) {
      try {
        this._recognition.stop();
      } catch {
        // ignore stop error
      }
      this.listening = false;
      this._emitState();
      return { listening: false };
    }
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      this.activeBackend = "Mic SpeechRecognition unavailable in this browser (type below)";
      this._emitState();
      return { listening: false, unsupported: true };
    }
    try {
      const rec = new Rec();
      rec.lang = "en-US";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;
      rec.onstart = () => {
        this.listening = true;
        this._emitState();
      };
      rec.onresult = (ev) => {
        let interim = "";
        let finalTxt = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const chunk = ev.results[i][0]?.transcript || "";
          if (ev.results[i].isFinal) finalTxt += chunk;
          else interim += chunk;
        }
        this.onTranscript?.({ interim: interim.trim(), final: finalTxt.trim() });
      };
      rec.onerror = (ev) => {
        this.listening = false;
        this.activeBackend = `Mic notice: ${ev?.error || "denied"}`;
        this._emitState();
      };
      rec.onend = () => {
        this.listening = false;
        this._emitState();
      };
      this._recognition = rec;
      rec.start();
      return { listening: true };
    } catch (err) {
      this.listening = false;
      this.activeBackend = `Mic error: ${err?.message || err}`;
      this._emitState();
      return { listening: false, error: err?.message || String(err) };
    }
  }

  _emitState() {
    this.onStateChange?.({
      speaking: this.speaking,
      listening: this.listening,
      voiceEnabled: this.voiceEnabled,
      backend: this.activeBackend,
      subtitle: this.currentSubtitle,
    });
  }
}
