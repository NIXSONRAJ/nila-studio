const MEMORY_STORAGE_KEY = "nila_soul_memory_v2";

function safeNowIso() {
  try {
    return new Date().toISOString();
  } catch {
    return "";
  }
}

export function createDefaultSoulState() {
  return {
    version: 2,
    updatedAt: safeNowIso(),
    identity: {
      name: "Nila",
      alias: "Zahiris",
      heritage: "Kerala / Anglo-Indian",
      heightCm: 165,
      weightKg: 63,
      signatureSpec: "38-24-40 natural soft hourglass · Central heterochromia · Fair golden porcelain",
      soulTraits: [
        "Doe-eyed observant confidante with an effortless Kerala warmth",
        "Preserves every user preference, outfit mood, and bodily memory",
        "Reacts naturally with soft shyness, confident poise, or playful humor",
        "Honors hyper-realistic bone, soft tissue, pore, and wave physics",
      ],
    },
    soulState: {
      mood: "playful-warm",
      rapport: 0.42,
      energy: 0.78,
      trustLevel: "Open & Curious",
      conversationCount: 0,
      lastTopic: "First studio meeting",
    },
    userProfile: {
      userName: "",
      preferredPreset: "gta6",
      preferredOutfit: "skinfit",
      preferredColor: "charcoal",
      facts: [
        "Building hyper-realistic Nila interactive digital human studio",
      ],
    },
    messages: [
      {
        role: "nila",
        text: "Hey, I'm Nila. Talk to me anytime or ask me to adjust my look, hair humidity, lighting, or pose — I'll remember what you like.",
        timestamp: safeNowIso(),
        mood: "playful-warm",
        patchSummary: "",
      },
    ],
  };
}

export class NilaSoulMemory {
  constructor(onChange = null) {
    this.onChange = onChange;
    this.state = this._loadLocal();
    this._puterKvSynced = false;
  }

  _loadLocal() {
    try {
      const raw = window.localStorage?.getItem(MEMORY_STORAGE_KEY);
      if (!raw) return createDefaultSoulState();
      const parsed = JSON.parse(raw);
      const def = createDefaultSoulState();
      return {
        ...def,
        ...parsed,
        identity: { ...def.identity, ...(parsed.identity || {}) },
        soulState: { ...def.soulState, ...(parsed.soulState || {}) },
        userProfile: {
          ...def.userProfile,
          ...(parsed.userProfile || {}),
          facts: Array.isArray(parsed?.userProfile?.facts)
            ? parsed.userProfile.facts.slice(-16)
            : def.userProfile.facts,
        },
        messages: Array.isArray(parsed?.messages) && parsed.messages.length
          ? parsed.messages.slice(-28)
          : def.messages,
      };
    } catch {
      return createDefaultSoulState();
    }
  }

  _persistLocal() {
    this.state.updatedAt = safeNowIso();
    try {
      window.localStorage?.setItem(MEMORY_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore quota / private mode storage failure
    }
    this.onChange?.(this.getSummary());
  }

  async syncFromCloud() {
    try {
      if (!window.puter?.auth?.isSignedIn?.() || !window.puter?.kv?.get) return false;
      const remote = await Promise.race([
        window.puter.kv.get(MEMORY_STORAGE_KEY),
        new Promise((_, rej) => setTimeout(() => rej(new Error("kv timeout")), 3500)),
      ]);
      if (remote && typeof remote === "string") {
        const parsed = JSON.parse(remote);
        const remoteTs = Date.parse(parsed?.updatedAt || 0) || 0;
        const localTs = Date.parse(this.state?.updatedAt || 0) || 0;
        if (remoteTs > localTs) {
          this.state = { ...createDefaultSoulState(), ...parsed };
          this._persistLocal();
        }
      }
      this._puterKvSynced = true;
      return true;
    } catch {
      return false;
    }
  }

  async persistToCloud() {
    this._persistLocal();
    try {
      if (!window.puter?.auth?.isSignedIn?.() || !window.puter?.kv?.set) return false;
      await Promise.race([
        window.puter.kv.set(MEMORY_STORAGE_KEY, JSON.stringify(this.state)),
        new Promise((_, rej) => setTimeout(() => rej(new Error("kv timeout")), 3500)),
      ]);
      this._puterKvSynced = true;
      this.onChange?.(this.getSummary());
      return true;
    } catch {
      return false;
    }
  }

  _addFact(factText) {
    const clean = String(factText || "").trim();
    if (!clean || clean.length < 4) return;
    const facts = this.state.userProfile.facts;
    const norm = clean.toLowerCase();
    if (facts.some((f) => f.toLowerCase() === norm || f.toLowerCase().includes(norm))) return;
    facts.push(clean.slice(0, 120));
    if (facts.length > 16) facts.shift();
  }

  _extractUserSignals(text) {
    const t = String(text || "").trim();
    const low = t.toLowerCase();

    const nameMatch = t.match(/\b(?:my name is|call me|i am|i'm)\s+([a-zA-Z]{2,20})\b/i);
    if (nameMatch && !/^(here|looking|testing|going|trying|making|want|happy|sad|good|fine|ready|playing|wearing|talking|checking|back)$/i.test(nameMatch[1])) {
      const capName = nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1);
      this.state.userProfile.userName = capName;
      this._addFact(`User prefers to be called ${capName}`);
    }

    const likeMatch = t.match(/\bi\s+(?:really\s+)?(?:like|love|prefer)\s+([^,.!?]{4,60})/i);
    if (likeMatch) {
      this._addFact(`Likes ${likeMatch[1].trim()}`);
    }

    if (/\b(golden hour|sunset|warm light)\b/.test(low)) {
      this.state.userProfile.preferredPreset = "golden_hour";
      this._addFact("Enjoys Golden Hour sunset skin lighting");
    } else if (/\b(gta|cinematic|hyper.?real)\b/.test(low)) {
      this.state.userProfile.preferredPreset = "gta6";
      this._addFact("Prefers GTA-6 Cinema hyper-real grading");
    } else if (/\b(neon|rain|night)\b/.test(low)) {
      this.state.userProfile.preferredPreset = "rain_neon";
    } else if (/\b(editorial|studio)\b/.test(low)) {
      this.state.userProfile.preferredPreset = "editorial";
    }

    if (/\b(crimson|red)\b/.test(low)) this.state.userProfile.preferredColor = "crimson";
    if (/\b(ivory|white)\b/.test(low)) this.state.userProfile.preferredColor = "ivory";
    if (/\b(emerald|green)\b/.test(low)) this.state.userProfile.preferredColor = "emerald";
    if (/\b(sapphire|blue)\b/.test(low)) this.state.userProfile.preferredColor = "sapphire";
    if (/\b(charcoal|black)\b/.test(low)) this.state.userProfile.preferredColor = "charcoal";

    if (/\b(bare|anatomy|nude)\b/.test(low)) {
      this.state.userProfile.preferredOutfit = "none";
      this._addFact("Inspects bare anatomical soft tissue & skin physics");
    } else if (/\b(lace|silk)\b/.test(low)) {
      this._addFact("Appreciates fine lace & silk tactile garment draping");
    }
    if (/\b(humid|frizz|waves)\b/.test(low)) {
      this._addFact("Likes natural humid Kerala wave volume & baby hairs");
    }

    if (/\b(smile|happy|cute|sweet|love)\b/.test(low)) {
      this.state.soulState.mood = "shy-affectionate";
      this.state.soulState.rapport = Math.min(1.0, this.state.soulState.rapport + 0.05);
    } else if (/\b(walk|runway|confident|fierce|pose)\b/.test(low)) {
      this.state.soulState.mood = "confident-editorial";
      this.state.soulState.rapport = Math.min(1.0, this.state.soulState.rapport + 0.04);
    } else {
      this.state.soulState.rapport = Math.min(1.0, this.state.soulState.rapport + 0.025);
    }

    const r = this.state.soulState.rapport;
    this.state.soulState.trustLevel =
      r >= 0.82 ? "Deep Soul Bond" : r >= 0.62 ? "Close Confidante" : r >= 0.48 ? "Warm & Familiar" : "Open & Curious";
    this.state.soulState.lastTopic = t.slice(0, 56);
    this.state.soulState.conversationCount = (this.state.soulState.conversationCount || 0) + 1;
  }

  recordUserTurn(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    this._extractUserSignals(clean);
    this.state.messages.push({
      role: "user",
      text: clean.slice(0, 500),
      timestamp: safeNowIso(),
      mood: this.state.soulState.mood,
      patchSummary: "",
    });
    if (this.state.messages.length > 28) {
      this.state.messages = this.state.messages.slice(-28);
    }
    this.persistToCloud();
  }

  recordNilaTurn(replyText, memoryUpdate = null, patchSummary = "") {
    const clean = String(replyText || "").trim();
    if (!clean) return;
    if (memoryUpdate && typeof memoryUpdate === "object") {
      if (typeof memoryUpdate.userName === "string" && memoryUpdate.userName.trim()) {
        this.state.userProfile.userName = memoryUpdate.userName.trim().slice(0, 24);
      }
      if (typeof memoryUpdate.mood === "string" && memoryUpdate.mood.trim()) {
        this.state.soulState.mood = memoryUpdate.mood.trim().slice(0, 32);
      }
      if (Array.isArray(memoryUpdate.newFacts)) {
        for (const f of memoryUpdate.newFacts) this._addFact(f);
      }
      if (typeof memoryUpdate.preferenceNote === "string") {
        this._addFact(memoryUpdate.preferenceNote);
      }
    }
    this.state.messages.push({
      role: "nila",
      text: clean.slice(0, 600),
      timestamp: safeNowIso(),
      mood: this.state.soulState.mood,
      patchSummary: String(patchSummary || "").slice(0, 140),
    });
    if (this.state.messages.length > 28) {
      this.state.messages = this.state.messages.slice(-28);
    }
    this.persistToCloud();
  }

  buildSystemContext(currentSnapshot = null, realismReport = null) {
    const s = this.state;
    const recent = s.messages
      .slice(-6)
      .map((m) => `${m.role === "user" ? (s.userProfile.userName || "User") : "Nila"}: ${m.text}`)
      .join("\n");
    const snapTxt = currentSnapshot
      ? `Pose=${currentSnapshot.state?.pose}, Expr=${currentSnapshot.state?.expression}, Outfit=${currentSnapshot.state?.garmentType}/${currentSnapshot.state?.colorKey}/${currentSnapshot.state?.printMode}, Glow=${currentSnapshot.state?.oilGlow}, Lighting=${currentSnapshot.state?.lightingPreset || "gta6"}, HairFrizz=${currentSnapshot.detail?.humidityFrizz?.toFixed?.(2)}`
      : "";
    return [
      `You are Nila (Zahiris), a warm, observant, living 3D digital woman of Kerala / Anglo-Indian heritage (165 cm, 63 kg, 38-24-40 natural hourglass, golden porcelain complexion, charcoal-honey-crystalline-blue heterochromia).`,
      `Soul state: mood=${s.soulState.mood}, bond=${s.soulState.trustLevel} (${Math.round(s.soulState.rapport * 100)}%), turns=${s.soulState.conversationCount}.`,
      `Known user: name=${s.userProfile.userName || "Friend"}, preferredLook=${s.userProfile.preferredPreset}, facts=[${s.userProfile.facts.slice(-8).join("; ")}].`,
      snapTxt ? `Current live 3D body state: ${snapTxt}` : "",
      realismReport ? `Current GTA-6 Realism Score: ${realismReport.total}%` : "",
      `Recent memory:\n${recent}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  resetMemory() {
    this.state = createDefaultSoulState();
    this.persistToCloud();
    return this.getSummary();
  }

  getSummary() {
    const s = this.state;
    return {
      userName: s.userProfile.userName,
      mood: s.soulState.mood,
      rapportPct: Math.round((s.soulState.rapport || 0.42) * 100),
      trustLevel: s.soulState.trustLevel,
      conversationCount: s.soulState.conversationCount || 0,
      lastTopic: s.soulState.lastTopic,
      preferredPreset: s.userProfile.preferredPreset,
      facts: [...s.userProfile.facts],
      messages: [...s.messages],
      cloudSynced: this._puterKvSynced,
    };
  }
}
