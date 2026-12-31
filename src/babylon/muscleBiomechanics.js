import { Matrix, Quaternion, Vector3 } from "@babylonjs/core";

export const MIXAMO_BONES = [
  "mixamorigHips",
  "mixamorigSpine",
  "mixamorigSpine1",
  "mixamorigSpine2",
  "mixamorigNeck",
  "mixamorigHead",
  "mixamorigLeftShoulder",
  "mixamorigLeftArm",
  "mixamorigLeftForeArm",
  "mixamorigLeftHand",
  "mixamorigRightShoulder",
  "mixamorigRightArm",
  "mixamorigRightForeArm",
  "mixamorigRightHand",
  "mixamorigLeftUpLeg",
  "mixamorigLeftLeg",
  "mixamorigLeftFoot",
  "mixamorigLeftToeBase",
  "mixamorigRightUpLeg",
  "mixamorigRightLeg",
  "mixamorigRightFoot",
  "mixamorigRightToeBase",
];

const FINGER_JOINTS_LEFT = [
  "mixamorigLeftHandThumb1",
  "mixamorigLeftHandThumb2",
  "mixamorigLeftHandThumb3",
  "mixamorigLeftHandIndex1",
  "mixamorigLeftHandIndex2",
  "mixamorigLeftHandIndex3",
  "mixamorigLeftHandMiddle1",
  "mixamorigLeftHandMiddle2",
  "mixamorigLeftHandMiddle3",
  "mixamorigLeftHandRing1",
  "mixamorigLeftHandRing2",
  "mixamorigLeftHandRing3",
  "mixamorigLeftHandPinky1",
  "mixamorigLeftHandPinky2",
  "mixamorigLeftHandPinky3",
];

const FINGER_JOINTS_RIGHT = FINGER_JOINTS_LEFT.map((n) => n.replace("Left", "Right"));

export const ALL_MIXAMO_BONES = [
  ...MIXAMO_BONES,
  ...FINGER_JOINTS_LEFT,
  ...FINGER_JOINTS_RIGHT,
];

export const BONE_ROM_LIMITS = {
  mixamorigHips: [-0.85, 0.95, -0.65, 0.65, -0.45, 0.45],
  mixamorigSpine: [-0.48, 0.65, -0.42, 0.42, -0.34, 0.34],
  mixamorigSpine1: [-0.42, 0.56, -0.38, 0.38, -0.30, 0.30],
  mixamorigSpine2: [-0.38, 0.48, -0.38, 0.38, -0.28, 0.28],
  mixamorigNeck: [-0.65, 0.60, -0.85, 0.85, -0.42, 0.42],
  mixamorigHead: [-0.62, 0.58, -0.92, 0.92, -0.45, 0.45],
  Shoulder: [-0.28, 0.32, -0.28, 0.28, -0.45, 0.45],
  Arm: [-2.20, 1.55, -1.40, 1.40, -2.65, 2.65],
  ForeArm: [-2.45, 0.22, -1.35, 1.35, -0.35, 0.35],
  Hand: [-0.95, 0.95, -0.70, 0.70, -0.58, 0.58],
  UpLeg: [-2.05, 0.55, -0.78, 0.78, -1.95, 1.95],
  Leg: [-0.06, 2.38, -0.26, 0.26, -0.18, 0.18],
  Foot: [-0.82, 0.92, -0.36, 0.36, -0.42, 0.42],
  ToeBase: [-0.90, 0.68, -0.18, 0.18, -0.18, 0.18],
  Finger: [-0.45, 1.45, -0.42, 0.42, -1.62, 1.62],
};

function clampJointEuler(boneName, rx, ry, rz) {
  let lim = BONE_ROM_LIMITS[boneName];
  if (!lim) {
    if (boneName.includes("HandThumb") || boneName.includes("HandIndex") || boneName.includes("HandMiddle") || boneName.includes("HandRing") || boneName.includes("HandPinky")) {
      lim = BONE_ROM_LIMITS.Finger;
    } else if (boneName.includes("Shoulder")) lim = BONE_ROM_LIMITS.Shoulder;
    else if (boneName.includes("ForeArm")) lim = BONE_ROM_LIMITS.ForeArm;
    else if (boneName.includes("Arm")) lim = BONE_ROM_LIMITS.Arm;
    else if (boneName.includes("Hand")) lim = BONE_ROM_LIMITS.Hand;
    else if (boneName.includes("UpLeg")) lim = BONE_ROM_LIMITS.UpLeg;
    else if (boneName.includes("Leg")) lim = BONE_ROM_LIMITS.Leg;
    else if (boneName.includes("ToeBase")) lim = BONE_ROM_LIMITS.ToeBase;
    else if (boneName.includes("Foot")) lim = BONE_ROM_LIMITS.Foot;
  }
  if (!lim) return [rx, ry, rz];
  return [
    Math.max(lim[0], Math.min(lim[1], rx)),
    Math.max(lim[2], Math.min(lim[3], ry)),
    Math.max(lim[4], Math.min(lim[5], rz)),
  ];
}

export const EXPRESSION_PRESETS = {
  shy: {
    mouthSmileLeft: 0.34,
    mouthSmileRight: 0.24,
    cheekSquintLeft: 0.06,
    cheekSquintRight: 0.04,
    eyeSquintLeft: 0.01,
    eyeSquintRight: 0.01,
    eyeWideLeft: 0.22,
    eyeWideRight: 0.22,
    browInnerUp: 0.05,
    mouthPucker: 0.04,
    jawOpen: 0.0,
  },
  confident: {
    mouthSmileLeft: 0.26,
    mouthSmileRight: 0.18,
    eyeSquintLeft: 0.02,
    eyeSquintRight: 0.03,
    eyeWideLeft: 0.18,
    eyeWideRight: 0.18,
    browOuterUpLeft: 0.12,
    browDownRight: 0.05,
    jawOpen: 0.0,
  },
  happy: {
    mouthSmileLeft: 0.68,
    mouthSmileRight: 0.64,
    cheekSquintLeft: 0.26,
    cheekSquintRight: 0.24,
    eyeSquintLeft: 0.10,
    eyeSquintRight: 0.10,
    eyeWideLeft: 0.08,
    eyeWideRight: 0.08,
    jawOpen: 0.08,
  },
  tongue: {
    mouthSmileLeft: 0.34,
    mouthSmileRight: 0.24,
    jawOpen: 0.34,
    mouthFunnel: 0.14,
    tongueOut: 0.88,
    eyeSquintLeft: 0.03,
    eyeSquintRight: 0.03,
    eyeWideLeft: 0.12,
    eyeWideRight: 0.12,
    browInnerUp: 0.12,
  },
  neutral: {
    mouthSmileLeft: 0.06,
    mouthSmileRight: 0.05,
    eyeWideLeft: 0.08,
    eyeWideRight: 0.08,
    jawOpen: 0.0,
    tongueOut: 0.0,
  },
};

const POSE_LIBRARY = {
  editorial: {
    hipYOffset: -0.008,
    joints: {
      mixamorigHips: [0.055, 0.09, -0.048], // natural anterior pelvic tilt + contrapposto shift
      mixamorigSpine: [-0.065, -0.04, 0.03],
      mixamorigSpine1: [-0.045, -0.03, 0.02],
      mixamorigSpine2: [-0.04, -0.02, 0.01], // retracted scapulae / chest lift
      mixamorigLeftShoulder: [0.02, 0.0, -0.05],
      mixamorigRightShoulder: [0.02, 0.0, 0.05],
      mixamorigNeck: [0.02, -0.04, 0.02],
      mixamorigHead: [-0.01, -0.04, 0.03], // bright direct gaze without downward eyelid hooding
      mixamorigLeftArm: [-0.04, 0.06, -0.52],
      mixamorigLeftForeArm: [0.14, 0.04, 0.04],
      mixamorigLeftHand: [0.04, -0.22, -0.08],
      mixamorigRightArm: [-0.02, -0.06, 0.52],
      mixamorigRightForeArm: [0.14, -0.04, -0.04],
      mixamorigRightHand: [0.04, 0.22, 0.08],
      mixamorigLeftUpLeg: [-0.05, 0.03, -0.045],
      mixamorigLeftLeg: [0.08, 0, 0],
      mixamorigLeftFoot: [-0.04, 0, 0.03],
      mixamorigRightUpLeg: [0.03, -0.04, 0.06],
      mixamorigRightLeg: [0.04, 0, 0],
      mixamorigRightFoot: [-0.03, 0, -0.04],
    },
  },
  armsUp: {
    hipYOffset: 0.0,
    joints: {
      mixamorigHips: [0.04, 0.0, 0.0],
      mixamorigSpine: [-0.06, 0, 0],
      mixamorigSpine2: [-0.08, 0, 0],
      mixamorigLeftShoulder: [0, 0, 0.34],
      mixamorigRightShoulder: [0, 0, -0.34],
      mixamorigLeftArm: [-0.15, 0.18, 2.38],
      mixamorigLeftForeArm: [-0.24, 0, 0.14],
      mixamorigRightArm: [-0.15, -0.18, -2.38],
      mixamorigRightForeArm: [-0.24, 0, -0.14],
      mixamorigNeck: [-0.04, 0, 0],
      mixamorigHead: [-0.04, 0, 0],
      mixamorigLeftUpLeg: [-0.03, 0, -0.04],
      mixamorigRightUpLeg: [-0.03, 0, 0.04],
    },
  },
  armsOut: {
    hipYOffset: 0.0,
    joints: {
      mixamorigHips: [0.05, 0, 0],
      mixamorigSpine2: [-0.06, 0, 0],
      mixamorigLeftShoulder: [0, 0, 0.12],
      mixamorigRightShoulder: [0, 0, -0.12],
      mixamorigLeftArm: [-0.04, 0.08, 1.38],
      mixamorigLeftForeArm: [-0.12, 0, 0],
      mixamorigRightArm: [-0.04, -0.08, -1.38],
      mixamorigRightForeArm: [-0.12, 0, 0],
      mixamorigLeftUpLeg: [-0.03, 0, -0.06],
      mixamorigRightUpLeg: [-0.03, 0, 0.06],
    },
  },
  squat: {
    hipYOffset: -0.34,
    joints: {
      mixamorigHips: [0.22, 0, 0],
      mixamorigSpine: [0.28, 0, 0],
      mixamorigSpine1: [0.16, 0, 0],
      mixamorigSpine2: [-0.12, 0, 0],
      mixamorigNeck: [-0.18, 0, 0],
      mixamorigHead: [-0.18, 0, 0],
      mixamorigLeftArm: [-0.72, 0.18, 0.24],
      mixamorigLeftForeArm: [-0.42, 0, 0],
      mixamorigRightArm: [-0.72, -0.18, -0.24],
      mixamorigRightForeArm: [-0.42, 0, 0],
      mixamorigLeftUpLeg: [-1.42, 0.18, -0.22],
      mixamorigLeftLeg: [1.96, 0, 0],
      mixamorigLeftFoot: [-0.52, 0, 0],
      mixamorigRightUpLeg: [-1.42, -0.18, 0.22],
      mixamorigRightLeg: [1.96, 0, 0],
      mixamorigRightFoot: [-0.52, 0, 0],
    },
  },
  kneel: {
    hipYOffset: -0.39,
    joints: {
      mixamorigHips: [0.08, 0, 0],
      mixamorigSpine: [-0.06, 0, 0],
      mixamorigSpine2: [-0.06, 0, 0],
      mixamorigHead: [0.04, 0, 0],
      mixamorigLeftArm: [0.12, 0, 0.10],
      mixamorigLeftForeArm: [-0.36, 0, 0],
      mixamorigRightArm: [0.12, 0, -0.10],
      mixamorigRightForeArm: [-0.36, 0, 0],
      mixamorigLeftUpLeg: [-0.16, 0.04, -0.06],
      mixamorigLeftLeg: [1.98, 0, 0],
      mixamorigLeftFoot: [0.68, 0, 0],
      mixamorigRightUpLeg: [-0.16, -0.04, 0.06],
      mixamorigRightLeg: [1.98, 0, 0],
      mixamorigRightFoot: [0.68, 0, 0],
    },
  },
  bend: {
    hipYOffset: -0.08,
    joints: {
      mixamorigHips: [0.55, 0, 0],
      mixamorigSpine: [0.34, 0, 0],
      mixamorigSpine1: [0.28, 0, 0],
      mixamorigSpine2: [0.18, 0, 0],
      mixamorigNeck: [-0.38, 0, 0],
      mixamorigHead: [-0.32, 0, 0],
      mixamorigLeftArm: [-0.46, 0, 0.12],
      mixamorigLeftForeArm: [-0.18, 0, 0],
      mixamorigRightArm: [-0.46, 0, -0.12],
      mixamorigRightForeArm: [-0.18, 0, 0],
      mixamorigLeftUpLeg: [-0.52, 0, -0.05],
      mixamorigLeftLeg: [0.14, 0, 0],
      mixamorigRightUpLeg: [-0.52, 0, 0.05],
      mixamorigRightLeg: [0.14, 0, 0],
    },
  },
  stretch180: {
    hipYOffset: -0.02,
    joints: {
      mixamorigHips: [0.06, 0.08, -0.18],
      mixamorigSpine: [-0.08, -0.05, 0.12],
      mixamorigSpine2: [-0.06, -0.04, 0.06],
      mixamorigLeftArm: [-0.14, 0.18, 0.56],
      mixamorigLeftForeArm: [-0.48, 0, 0],
      mixamorigRightArm: [-0.05, -0.12, -1.18],
      mixamorigRightForeArm: [-0.24, 0, 0],
      mixamorigLeftUpLeg: [-0.16, 0.10, -1.82],
      mixamorigLeftLeg: [0.04, 0, 0],
      mixamorigLeftFoot: [0.35, 0, 0],
      mixamorigRightUpLeg: [0.04, 0, 0.08],
      mixamorigRightLeg: [0.04, 0, 0],
    },
  },
};

export const NILA_MASTER_SPEC_DEFAULTS = {
  pose: "editorial",
  expression: "shy",
  measurements: {
    waist: 0.28,
    hips: 0.30,
    thighs: 0.36,
    glutes: 0.42,
    bust: 0.36,
    shoulders: 0.0,
    tone: 0.22,
    heightScale: 1.0,
  },
  anat: {
    bustFoldDepth: 1.0,
    gluteFoldDepth: 1.0,
    stretchMarks: 0.95,
    vellusBodyHair: 0.95,
  },
  detail: {
    asymmetryGain: 1.0,
    humidityFrizz: 0.35,
    poreDepth: 1.05,
    moleWeight: 1.0,
  },
  optics: {
    muscleGain: 1.05,
    skinStretchGain: 1.10,
    veinGain: 0.85,
    creaseGain: 1.05,
    flushGain: 0.90,
  },
};

export class NilaBiomechanicsController {
  constructor(skeleton, skinnedMeshes, uniformState) {
    this.skeleton = skeleton;
    this.meshes = skinnedMeshes;
    this.uniformState = uniformState;

    this.bonesByName = new Map();
    this.tnByName = new Map();
    this.restWorldQuat = new Map();
    this.restWorldPos = new Map();
    this.restLocalQuat = new Map();
    this.restLocalPos = new Map();
    this.currentEuler = new Map();

    // Collect named morph targets across all meshes (body + skinfit bra + boyshorts + eyes/lashes/teeth)
    this.morphsByName = new Map();
    for (const mesh of this.meshes) {
      const mtm = mesh.morphTargetManager;
      if (!mtm) continue;
      // Keep optimizeInfluencers=true so 0-weight ARKit targets never crowd out body/muscle morphs at indices 51..74
      mtm.optimizeInfluencers = true;
      try {
        mtm.numMaxInfluencers = Math.min(48, mtm.numTargets);
      } catch {
        // Ignore if engine caps below 48
      }
      for (let i = 0; i < mtm.numTargets; i++) {
        const t = mtm.getTarget(i);
        if (!t?.name) continue;
        if (!this.morphsByName.has(t.name)) this.morphsByName.set(t.name, []);
        this.morphsByName.get(t.name).push(t);
      }
    }

    this._captureRestPose();

    // Interactive state
    this.pose = NILA_MASTER_SPEC_DEFAULTS.pose;
    this.motionSpeed = 1.0;
    this.turntable = false;
    this.turntableAngle = 0;
    this.expression = NILA_MASTER_SPEC_DEFAULTS.expression;
    this.muscleGain = NILA_MASTER_SPEC_DEFAULTS.optics.muscleGain;
    this.skinStretchGain = NILA_MASTER_SPEC_DEFAULTS.optics.skinStretchGain;
    this.veinGain = NILA_MASTER_SPEC_DEFAULTS.optics.veinGain;
    this.creaseGain = NILA_MASTER_SPEC_DEFAULTS.optics.creaseGain;
    this.flushGain = NILA_MASTER_SPEC_DEFAULTS.optics.flushGain;

    this.garmentType = "skinfit";
    this.measurements = { ...NILA_MASTER_SPEC_DEFAULTS.measurements };
    this.anat = { ...NILA_MASTER_SPEC_DEFAULTS.anat };
    this.detail = { ...NILA_MASTER_SPEC_DEFAULTS.detail };

    this.manualJoints = {
      headPitch: 0,
      headYaw: 0,
      spineFlex: 0,
      clavicleLift: 0,
      armRaiseL: 0,
      armRaiseR: 0,
      elbowL: 0,
      elbowR: 0,
      wristL: 0,
      wristR: 0,
      hipBendL: 0,
      kneeL: 0,
      ankleL: 0,
      toeL: 0,
      hipBendR: 0,
      kneeR: 0,
      ankleR: 0,
      toeR: 0,
      fingerCurl: 0.14,
    };

    this.jointOverrides = new Map();

    this.behavioralLife = {
      enabled: true,
      saccades: true,
      doubleBlink: true,
      breathing: true,
      weightShift: true,
      hairPendulum: true,
    };

    this.manualFace = {
      jawOpen: null,
      tongueOut: null,
      smile: null,
    };
    this._speechVisemes = null;
    this._speechActive = false;
    this._speechHeadPitch = 0;
    this._speechHeadYaw = 0;

    // Smoothed live physiological channels
    this.activations = {
      bicepsL: 0.14,
      bicepsR: 0.14,
      triceps: 0.08,
      delts: 0.15,
      core: 0.24,
      glutes: 0.22,
      quadsL: 0.20,
      quadsR: 0.20,
      calves: 0.14,
      skinStretch: 0.16,
      exertion: 0.18,
    };

    this._nextBlinkTime = 2.6;
    this._blinkPhase = 0;
    this._doubleBlinkPending = false;
    this._nextSaccadeTime = 1.4;
    this._gazeTarget = { yaw: 0.0, pitch: 0.0 };
    this._gazeCurr = { yaw: 0.0, pitch: 0.0 };
    this._prevHeadWorldPos = null;
    this._hairPendulum = new Vector3(0, 0, 0);
    this._hairVel = new Vector3(0, 0, 0);
    this._prevPose = new Map();
    this._prevVel = new Map();
    this.rootNode = null;
  }

  _captureRestPose() {
    if (!this.skeleton) return;
    for (const bone of this.skeleton.bones) {
      const tn = bone.getTransformNode();
      if (!tn) continue;
      tn.computeWorldMatrix(true);
      const wm = tn.getWorldMatrix();
      const s = new Vector3();
      const r = new Quaternion();
      const p = new Vector3();
      wm.decompose(s, r, p);
      this.bonesByName.set(bone.name, bone);
      this.tnByName.set(bone.name, tn);
      this.restWorldQuat.set(bone.name, r.clone());
      this.restWorldPos.set(bone.name, p.clone());
      const lr = tn.rotationQuaternion
        ? tn.rotationQuaternion.clone()
        : Quaternion.FromEulerAngles(tn.rotation.x, tn.rotation.y, tn.rotation.z);
      this.restLocalQuat.set(bone.name, lr);
      this.restLocalPos.set(bone.name, tn.position.clone());
    }
  }

  setRootNode(node) {
    this.rootNode = node;
  }

  getBoneWorldPosition(boneName, target = new Vector3()) {
    const tn = this.tnByName.get(boneName);
    if (!tn) return target;
    tn.computeWorldMatrix(false);
    target.copyFrom(tn.absolutePosition);
    return target;
  }

  getMorphValue(name) {
    const arr = this.morphsByName.get(name);
    return arr && arr.length ? arr[0].influence : 0;
  }

  setMorph(name, value) {
    const arr = this.morphsByName.get(name);
    if (!arr) return;
    const clamped = Math.max(-0.35, Math.min(1.6, value));
    for (let i = 0; i < arr.length; i++) {
      arr[i].influence = clamped;
    }
  }

  setBehavioralLife(partial) {
    if (partial && typeof partial === "object") {
      Object.assign(this.behavioralLife, partial);
    }
    return { ...this.behavioralLife };
  }

  setSpeechVisemes(visemes, headNodPitch = 0, headNodYaw = 0, active = false) {
    this._speechVisemes = visemes || null;
    this._speechHeadPitch = Number.isFinite(headNodPitch) ? headNodPitch : 0;
    this._speechHeadYaw = Number.isFinite(headNodYaw) ? headNodYaw : 0;
    this._speechActive = Boolean(active);
  }

  getJointMap() {
    const out = {};
    for (const boneName of ALL_MIXAMO_BONES) {
      const e = this.currentEuler.get(boneName) || [0, 0, 0];
      out[boneName] = [
        Number(e[0].toFixed(4)),
        Number(e[1].toFixed(4)),
        Number(e[2].toFixed(4)),
      ];
    }
    return out;
  }

  setJointEuler(boneName, rx = 0, ry = 0, rz = 0) {
    if (!this.tnByName.has(boneName)) return false;
    const [cx, cy, cz] = clampJointEuler(boneName, Number(rx) || 0, Number(ry) || 0, Number(rz) || 0);
    this.jointOverrides.set(boneName, [cx, cy, cz]);
    return true;
  }

  clearJointOverrides() {
    this.jointOverrides.clear();
  }

  /**
   * Rotates a bone by anatomical world-space XYZ radians (conjugated by its exact glTF rest quaternion),
   * enforcing biological range-of-motion (RoM) bounds per Mixamo joint category.
   */
  applyWorldDeltaEuler(boneName, rx, ry, rz, lerpFactor = 1.0) {
    const tn = this.tnByName.get(boneName);
    const qRestWorld = this.restWorldQuat.get(boneName);
    const qRestLocal = this.restLocalQuat.get(boneName);
    if (!tn || !qRestWorld || !qRestLocal) return;

    const [cx, cy, cz] = clampJointEuler(boneName, rx, ry, rz);
    const prev = this.currentEuler.get(boneName) || [0, 0, 0];
    const ex = prev[0] + (cx - prev[0]) * lerpFactor;
    const ey = prev[1] + (cy - prev[1]) * lerpFactor;
    const ez = prev[2] + (cz - prev[2]) * lerpFactor;
    this.currentEuler.set(boneName, [ex, ey, ez]);

    // Convert world-axis Euler -> local delta: q_local_delta = qRestWorld^-1 * qWorldDelta * qRestWorld
    const qWorldDelta = Quaternion.RotationYawPitchRoll(ey, ex, ez);
    const qRestInv = Quaternion.Inverse(qRestWorld);
    const qLocalDelta = qRestInv.multiply(qWorldDelta).multiply(qRestWorld);
    const qTarget = qRestLocal.multiply(qLocalDelta);
    qTarget.normalize();

    if (!tn.rotationQuaternion) tn.rotationQuaternion = new Quaternion();
    tn.rotationQuaternion.copyFrom(qTarget);
  }

  _buildDynamicPose(t) {
    if (this.pose === "walk") {
      const w = t * 4.2 * Math.max(0.25, this.motionSpeed);
      const s = Math.sin(w);
      const c = Math.cos(w);
      const s2 = Math.sin(w * 2.0);
      const toePushL = Math.max(0, -s);
      const toePushR = Math.max(0, s);
      const heelStrikeL = Math.max(0, s);
      const heelStrikeR = Math.max(0, -s);
      return {
        hipYOffset: -0.024 + Math.abs(c) * 0.026,
        joints: {
          mixamorigHips: [0.06, s * 0.095, c * 0.058],
          mixamorigSpine: [-0.04, -s * 0.065, -c * 0.034],
          mixamorigSpine1: [-0.03, -s * 0.055, -c * 0.020],
          mixamorigSpine2: [-0.03, -s * 0.085, 0],
          mixamorigLeftShoulder: [s * 0.05, 0, -0.04 + c * 0.03],
          mixamorigRightShoulder: [-s * 0.05, 0, 0.04 + c * 0.03],
          mixamorigNeck: [0.01, s * 0.045, 0],
          mixamorigHead: [-0.01, s * 0.04, -c * 0.018],
          mixamorigLeftArm: [s * 0.44, 0.05, -0.44 + c * 0.04],
          mixamorigLeftForeArm: [-0.24 - heelStrikeR * 0.34, 0, 0],
          mixamorigLeftHand: [0.04 + s * 0.08, -0.14, -0.06],
          mixamorigRightArm: [-s * 0.44, -0.05, 0.44 + c * 0.04],
          mixamorigRightForeArm: [-0.24 - heelStrikeL * 0.34, 0, 0],
          mixamorigRightHand: [0.04 - s * 0.08, 0.14, 0.06],
          mixamorigLeftUpLeg: [-s * 0.49 - 0.06, 0, -0.045 + s2 * 0.012],
          mixamorigLeftLeg: [Math.max(0.06, c * 0.74 + 0.16), 0, 0],
          mixamorigLeftFoot: [-c * 0.22 - heelStrikeL * 0.16 + toePushL * 0.28, 0, 0.02],
          mixamorigLeftToeBase: [-toePushL * 0.48 + heelStrikeL * 0.12, 0, 0],
          mixamorigRightUpLeg: [s * 0.49 - 0.06, 0, 0.045 - s2 * 0.012],
          mixamorigRightLeg: [Math.max(0.06, -c * 0.74 + 0.16), 0, 0],
          mixamorigRightFoot: [c * 0.22 - heelStrikeR * 0.16 + toePushR * 0.28, 0, -0.02],
          mixamorigRightToeBase: [-toePushR * 0.48 + heelStrikeR * 0.12, 0, 0],
        },
      };
    }

    if (this.pose === "run") {
      const w = t * 7.6 * Math.max(0.25, this.motionSpeed);
      const s = Math.sin(w);
      const c = Math.cos(w);
      const pushL = Math.max(0, -s);
      const pushR = Math.max(0, s);
      return {
        hipYOffset: -0.05 + Math.max(0, Math.abs(c) - 0.25) * 0.14,
        joints: {
          mixamorigHips: [0.16, s * 0.11, c * 0.06],
          mixamorigSpine: [0.10, -s * 0.10, 0],
          mixamorigSpine1: [0.08, -s * 0.08, 0],
          mixamorigSpine2: [-0.04, -s * 0.10, 0],
          mixamorigNeck: [-0.06, s * 0.04, 0],
          mixamorigHead: [-0.10, s * 0.05, 0],
          mixamorigLeftShoulder: [s * 0.09, 0, -0.04],
          mixamorigRightShoulder: [-s * 0.09, 0, 0.04],
          mixamorigLeftArm: [s * 0.78 - 0.18, 0.08, -0.34],
          mixamorigLeftForeArm: [-1.18 - Math.max(0, -s) * 0.35, 0, 0],
          mixamorigLeftHand: [0.08, -0.18, -0.06],
          mixamorigRightArm: [-s * 0.78 - 0.18, -0.08, 0.34],
          mixamorigRightForeArm: [-1.18 - Math.max(0, s) * 0.35, 0, 0],
          mixamorigRightHand: [0.08, 0.18, 0.06],
          mixamorigLeftUpLeg: [-s * 0.85 - 0.22, 0, -0.04],
          mixamorigLeftLeg: [Math.max(0.14, c * 1.15 + 0.42), 0, 0],
          mixamorigLeftFoot: [-c * 0.28 + pushL * 0.34, 0, 0],
          mixamorigLeftToeBase: [-pushL * 0.56, 0, 0],
          mixamorigRightUpLeg: [s * 0.85 - 0.22, 0, 0.04],
          mixamorigRightLeg: [Math.max(0.14, -c * 1.15 + 0.42), 0, 0],
          mixamorigRightFoot: [c * 0.28 + pushR * 0.34, 0, 0],
          mixamorigRightToeBase: [-pushR * 0.56, 0, 0],
        },
      };
    }

    if (this.pose === "jump") {
      const cycle = (t * 2.1 * Math.max(0.3, this.motionSpeed)) % (Math.PI * 2);
      const lift = Math.max(0, Math.sin(cycle));
      const crouch = Math.max(0, -Math.sin(cycle));
      return {
        hipYOffset: lift * 0.32 - crouch * 0.18,
        joints: {
          mixamorigHips: [0.06 + crouch * 0.16, 0, 0],
          mixamorigSpine: [-0.04 + crouch * 0.14, 0, 0],
          mixamorigSpine2: [-0.06 - lift * 0.08, 0, 0],
          mixamorigLeftArm: [-0.25, 0.12, -0.35 + lift * 1.85],
          mixamorigLeftForeArm: [-0.35 - crouch * 0.45, 0, 0],
          mixamorigRightArm: [-0.25, -0.12, 0.35 - lift * 1.85],
          mixamorigRightForeArm: [-0.35 - crouch * 0.45, 0, 0],
          mixamorigLeftUpLeg: [-0.14 - crouch * 0.72 - lift * 0.48, 0, -0.05],
          mixamorigLeftLeg: [0.16 + crouch * 1.25 + lift * 0.92, 0, 0],
          mixamorigLeftFoot: [lift * 0.46 - crouch * 0.35, 0, 0],
          mixamorigLeftToeBase: [-crouch * 0.42 + lift * 0.24, 0, 0],
          mixamorigRightUpLeg: [-0.14 - crouch * 0.72 - lift * 0.48, 0, 0.05],
          mixamorigRightLeg: [0.16 + crouch * 1.25 + lift * 0.92, 0, 0],
          mixamorigRightFoot: [lift * 0.46 - crouch * 0.35, 0, 0],
          mixamorigRightToeBase: [-crouch * 0.42 + lift * 0.24, 0, 0],
        },
      };
    }

    return POSE_LIBRARY[this.pose] || POSE_LIBRARY.editorial;
  }

  _updateFaceAndBreath(t, dt, exertionLevel, rawDt = dt) {
    const preset = EXPRESSION_PRESETS[this.expression] || EXPRESSION_PRESETS.shy;
    const life = this.behavioralLife;
    const breathFreq = 1.65 + exertionLevel * 1.45;
    const breath = life.enabled && life.breathing ? 0.5 + 0.5 * Math.sin(t * breathFreq) : 0.35;

    // Subtle organic blink + natural occasional double-blink timed in real wall-clock seconds
    if (t >= this._nextBlinkTime && this._blinkPhase <= 0) {
      this._blinkPhase = 0.001;
      if (life.enabled && life.doubleBlink && !this._doubleBlinkPending && Math.random() < 0.22) {
        this._doubleBlinkPending = true;
        this._nextBlinkTime = t + 0.28;
      } else {
        this._doubleBlinkPending = false;
        this._nextBlinkTime = t + 3.2 + Math.random() * 2.9;
      }
    }
    let blinkW = 0;
    if (this._blinkPhase > 0) {
      this._blinkPhase += Math.max(dt, Math.min(0.35, rawDt)) * 13.5;
      if (this._blinkPhase >= Math.PI) {
        this._blinkPhase = 0;
      } else {
        blinkW = Math.sin(this._blinkPhase);
      }
    }

    // Organic eye gaze saccades & micro-fixation
    if (life.enabled && life.saccades && t >= this._nextSaccadeTime) {
      const centerBias = Math.random() < 0.55;
      this._gazeTarget.yaw = centerBias ? (Math.random() - 0.5) * 0.08 : (Math.random() - 0.5) * 0.26;
      this._gazeTarget.pitch = centerBias ? (Math.random() - 0.5) * 0.06 : (Math.random() - 0.5) * 0.16;
      this._nextSaccadeTime = t + 1.6 + Math.random() * 2.8;
    }
    const gRate = Math.min(1.0, Math.max(dt, Math.min(0.2, rawDt)) * 11.0);
    if (life.enabled && life.saccades) {
      this._gazeCurr.yaw += (this._gazeTarget.yaw - this._gazeCurr.yaw) * gRate;
      this._gazeCurr.pitch += (this._gazeTarget.pitch - this._gazeCurr.pitch) * gRate;
    } else {
      this._gazeCurr.yaw += (0 - this._gazeCurr.yaw) * gRate;
      this._gazeCurr.pitch += (0 - this._gazeCurr.pitch) * gRate;
    }

    // Apply all facial targets cleanly (preserving preset + manual overrides + live speech lip-sync visemes)
    const microWarmth = life.enabled ? 0.015 * Math.sin(t * 0.9) : 0;
    const sv = this._speechVisemes;
    const arkitFaceKeys = [
      "mouthSmileLeft", "mouthSmileRight", "cheekSquintLeft", "cheekSquintRight",
      "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft", "eyeWideRight",
      "browInnerUp", "browOuterUpLeft", "browDownRight",
      "mouthPucker", "mouthFunnel", "mouthPressLeft", "mouthPressRight",
      "mouthStretchLeft", "mouthStretchRight", "mouthLowerDownLeft", "mouthLowerDownRight",
      "mouthUpperUpLeft", "mouthUpperUpRight", "mouthRollLower", "mouthRollUpper",
      "jawOpen", "tongueOut",
    ];
    for (const k of arkitFaceKeys) {
      let val = preset[k] || 0;
      if (k === "browInnerUp") val += Math.max(0, microWarmth);
      if (sv && typeof sv[k] === "number" && sv[k] > 0.002) {
        if (k === "jawOpen" || k === "mouthFunnel" || k === "mouthPucker" || k === "mouthPressLeft" || k === "mouthPressRight" || k === "mouthRollLower" || k === "mouthRollUpper" || k === "tongueOut") {
          val = Math.max(val, sv[k]);
        } else {
          val = Math.min(1.0, val + sv[k] * 0.85);
        }
      }
      if (k === "jawOpen" && this.manualFace.jawOpen !== null) val = this.manualFace.jawOpen;
      if (k === "tongueOut" && this.manualFace.tongueOut !== null) val = this.manualFace.tongueOut;
      if ((k === "mouthSmileLeft" || k === "mouthSmileRight") && this.manualFace.smile !== null) {
        val = this.manualFace.smile * (k === "mouthSmileRight" ? 0.92 : 1.0);
      }
      this.setMorph(k, val);
    }

    // Drive directional ARKit eye saccades
    const gYaw = this._gazeCurr.yaw;
    const gPitch = this._gazeCurr.pitch;
    this.setMorph("eyeLookInLeft", Math.max(0, -gYaw));
    this.setMorph("eyeLookOutLeft", Math.max(0, gYaw));
    this.setMorph("eyeLookOutRight", Math.max(0, -gYaw));
    this.setMorph("eyeLookInRight", Math.max(0, gYaw));
    this.setMorph("eyeLookUpLeft", Math.max(0, gPitch));
    this.setMorph("eyeLookUpRight", Math.max(0, gPitch));
    this.setMorph("eyeLookDownLeft", Math.max(0, -gPitch));
    this.setMorph("eyeLookDownRight", Math.max(0, -gPitch));

    this.setMorph("eyeBlinkLeft", blinkW);
    this.setMorph("eyeBlinkRight", blinkW);
    this.setMorph("phys_breathe_expand", breath * (0.55 + exertionLevel * 0.45));
  }

  _updateBodyMeasurementsAndFit() {
    const m = this.measurements;
    const anat = this.anat || {};
    const detail = this.detail || {};
    this.setMorph("body_waist_pinch", m.waist);
    this.setMorph("body_hip_width", m.hips);
    this.setMorph("body_thigh_fullness", m.thighs);
    this.setMorph("body_glute_flow", m.glutes);
    this.setMorph("body_bust_volume", m.bust);
    this.setMorph("body_shoulders", m.shoulders);
    this.setMorph("body_muscle_tone", m.tone);

    // Garment soft-tissue compression/lift aligned with NatuPy 534.21 rest support ("none" / "bra" / "sports" / "bikini")
    const bendLean = this.pose === "bend" ? 0.55 : this.pose === "squat" ? 0.18 : 0.0;
    const bustFoldGain = 0.72 + 0.28 * (anat.bustFoldDepth ?? 1.0);
    const gluteFoldGain = 0.76 + 0.24 * (anat.gluteFoldDepth ?? 1.0);
    let sportsBraLift = 0.0;
    let normalBraDrop = 0.0;
    let leggingsLift = 0.0;
    let shortsFold = 0.0;
    let waistbandIndent = 0.0;
    let bandShader = 0.0;

    if (this.garmentType === "bare" || this.garmentType === "none") {
      sportsBraLift = 0.0;
      normalBraDrop = Math.min(1.42, (0.64 + bendLean * 0.48) * bustFoldGain);
      leggingsLift = 0.0;
      shortsFold = Math.max(0.0, ((anat.gluteFoldDepth ?? 1.0) - 1.0) * 0.42);
      waistbandIndent = 0.0;
      bandShader = 0.0;
    } else if (this.garmentType === "skinfit" || this.garmentType === "bra_leggings" || this.garmentType === "overshirt") {
      sportsBraLift = 0.94 - bendLean * 0.08;
      leggingsLift = this.garmentType === "bra_leggings" ? 0.92 : 0.42;
      shortsFold = this.garmentType === "bra_leggings" ? 0.0 : 0.46 * gluteFoldGain;
      waistbandIndent = 0.72;
      bandShader = 0.82;
    } else if (this.garmentType === "bralette_shorts") {
      sportsBraLift = 0.24;
      normalBraDrop = (0.44 + bendLean * 0.30) * bustFoldGain;
      shortsFold = 0.78 * gluteFoldGain;
      waistbandIndent = 0.48;
      bandShader = 0.45;
    } else if (this.garmentType === "crop_skirt" || this.garmentType === "silk_trousers") {
      sportsBraLift = 0.50;
      normalBraDrop = (0.20 + bendLean * 0.22) * bustFoldGain;
      waistbandIndent = 0.65;
      bandShader = 0.55;
    }

    this.setMorph("phys_sports_bra_lift", sportsBraLift);
    this.setMorph("phys_normal_bra_drop", normalBraDrop);
    this.setMorph("phys_leggings_glute_lift", leggingsLift);
    this.setMorph("phys_shorts_glute_fold", shortsFold);
    this.setMorph("phys_waistband_indent", waistbandIndent);
    this.uniformState.bandCompression = bandShader;

    const skinMats = this.uniformState._skinMaterials;
    if (skinMats && skinMats.length) {
      const targetBump = Math.max(0.06, Math.min(1.2, 0.22 + 0.20 * (detail.poreDepth ?? 1.0)));
      for (const mat of skinMats) {
        if (mat.detailMap && Math.abs(mat.detailMap.bumpLevel - targetBump) > 0.005) {
          mat.detailMap.bumpLevel = targetBump;
        }
      }
    }

    if (this.rootNode) {
      this.rootNode.scaling.set(m.heightScale, m.heightScale, m.heightScale);
    }
  }

  /**
   * Main biomechanics frame update: solves pose bones, computes real joint-angle
   * muscle contractions, pumps all anatomical muscle/stretch morph targets,
   * and pushes synchronized skin stretch/vein/crease uniforms to NilaSkinBiomechPlugin.
   */
  update(dt, elapsed, physicsTelemetry = null, rawDt = dt) {
    this._lastRawDt = rawDt;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const lerpRate = Math.min(1.0, safeDt * 12.0);
    const dynamicPose = this._buildDynamicPose(elapsed);
    const mj = this.manualJoints;
    const life = this.behavioralLife;

    // Combine pose preset + manual joint controls + subtle breathing scapula motion
    const breathPhase = life.enabled && life.breathing ? Math.sin(elapsed * 1.75) * 0.5 + 0.5 : 0.35;
    const boneTargets = new Map();
    for (const name of MIXAMO_BONES) {
      const base = dynamicPose.joints[name] || [0, 0, 0];
      boneTargets.set(name, [base[0], base[1], base[2]]);
    }

    const addOffset = (name, dx, dy, dz) => {
      const arr = boneTargets.get(name) || [0, 0, 0];
      arr[0] += dx;
      arr[1] += dy;
      arr[2] += dz;
      boneTargets.set(name, arr);
    };

    // Subtle organic standing weight-shift, right-hip ~2-3mm elevation asymmetry & vestibular head stabilization
    const isStaticStance = this.pose === "editorial" || this.pose === "armsUp" || this.pose === "armsOut";
    const asym = Math.max(0.0, Math.min(1.5, this.detail?.asymmetryGain ?? 1.0));
    if (isStaticStance && asym > 0.01) {
      addOffset("mixamorigHips", 0.004 * asym, 0.0, -0.012 * asym);
      addOffset("mixamorigSpine", -0.003 * asym, 0.0, 0.009 * asym);
      addOffset("mixamorigLeftShoulder", 0.0, 0.0, -0.006 * asym);
    }
    if (life.enabled && life.weightShift && isStaticStance) {
      const swayX = Math.sin(elapsed * 0.72);
      const swayZ = Math.sin(elapsed * 0.36 + 0.8);
      addOffset("mixamorigHips", swayX * 0.008, swayZ * 0.016, swayZ * 0.014);
      addOffset("mixamorigSpine", -swayX * 0.006, -swayZ * 0.012, -swayZ * 0.010);
      addOffset("mixamorigNeck", swayX * 0.004, -swayZ * 0.008, 0);
      addOffset("mixamorigHead", -swayX * 0.006, swayZ * 0.010, -swayZ * 0.006);
      addOffset("mixamorigLeftFoot", -swayZ * 0.012, 0, swayZ * 0.008);
      addOffset("mixamorigRightFoot", swayZ * 0.012, 0, -swayZ * 0.008);
    }

    const spPitch = this._speechHeadPitch || 0;
    const spYaw = this._speechHeadYaw || 0;
    addOffset("mixamorigNeck", spPitch * 0.42, spYaw * 0.42, 0);
    addOffset("mixamorigHead", mj.headPitch + spPitch, mj.headYaw + spYaw, 0);
    addOffset("mixamorigSpine", mj.spineFlex * 0.5, 0, 0);
    addOffset("mixamorigSpine1", mj.spineFlex * 0.5, 0, 0);
    addOffset("mixamorigSpine2", -breathPhase * 0.025, 0, 0);
    addOffset("mixamorigLeftShoulder", 0, 0, breathPhase * 0.028 + mj.clavicleLift);
    addOffset("mixamorigRightShoulder", 0, 0, -breathPhase * 0.028 - mj.clavicleLift);

    addOffset("mixamorigLeftArm", -mj.armRaiseL * 0.25, 0, mj.armRaiseL);
    addOffset("mixamorigRightArm", -mj.armRaiseR * 0.25, 0, -mj.armRaiseR);
    addOffset("mixamorigLeftForeArm", -mj.elbowL, 0, 0);
    addOffset("mixamorigRightForeArm", -mj.elbowR, 0, 0);
    addOffset("mixamorigLeftHand", mj.wristL, 0, 0);
    addOffset("mixamorigRightHand", mj.wristR, 0, 0);
    addOffset("mixamorigLeftUpLeg", -mj.hipBendL, 0, 0);
    addOffset("mixamorigLeftLeg", mj.kneeL, 0, 0);
    addOffset("mixamorigLeftFoot", mj.ankleL, 0, 0);
    addOffset("mixamorigLeftToeBase", mj.toeL, 0, 0);
    addOffset("mixamorigRightUpLeg", -mj.hipBendR, 0, 0);
    addOffset("mixamorigRightLeg", mj.kneeR, 0, 0);
    addOffset("mixamorigRightFoot", mj.ankleR, 0, 0);
    addOffset("mixamorigRightToeBase", mj.toeR, 0, 0);

    for (const [bName, o] of this.jointOverrides.entries()) {
      if (MIXAMO_BONES.includes(bName)) {
        addOffset(bName, o[0], o[1], o[2]);
      }
    }

    for (const [name, [rx, ry, rz]] of boneTargets.entries()) {
      this.applyWorldDeltaEuler(name, rx, ry, rz, lerpRate);
    }

    // Natural graded anatomical finger cascade across all 30 phalange joints (plus explicit overrides)
    const curl = Math.max(0.0, mj.fingerCurl * 1.45);
    const fingerGain = (n) =>
      n.includes("Thumb") ? 0.55 :
      n.includes("Index") ? 0.72 :
      n.includes("Middle") ? 1.0 :
      n.includes("Ring") ? 1.28 : 1.55;
    for (const fName of FINGER_JOINTS_LEFT) {
      const isThumb = fName.includes("Thumb");
      const fg = fingerGain(fName);
      const ov = this.jointOverrides.get(fName) || [0, 0, 0];
      const rx = (isThumb ? curl * 0.28 : 0.06 * curl) + ov[0];
      const rz = (isThumb ? -curl * 0.36 : -curl * 0.86 * fg) + ov[2];
      this.applyWorldDeltaEuler(fName, rx, ov[1], rz, lerpRate);
    }
    for (const fName of FINGER_JOINTS_RIGHT) {
      const isThumb = fName.includes("Thumb");
      const fg = fingerGain(fName);
      const ov = this.jointOverrides.get(fName) || [0, 0, 0];
      const rx = (isThumb ? curl * 0.28 : 0.06 * curl) + ov[0];
      const rz = (isThumb ? curl * 0.36 : curl * 0.86 * fg) + ov[2];
      this.applyWorldDeltaEuler(fName, rx, ov[1], rz, lerpRate);
    }

    // Hip vertical grounding + turntable
    const hipTn = this.tnByName.get("mixamorigHips");
    const hipRest = this.restLocalPos.get("mixamorigHips");
    if (hipTn && hipRest) {
      const targetY = hipRest.y + (dynamicPose.hipYOffset || 0);
      hipTn.position.y += (targetY - hipTn.position.y) * lerpRate;
    }
    if (this.rootNode) {
      if (this.turntable) {
        this.turntableAngle += safeDt * 0.55;
      }
      if (!this.rootNode.rotationQuaternion) {
        this.rootNode.rotationQuaternion = Quaternion.Identity();
      }
      Quaternion.FromEulerAnglesToRef(0, this.turntableAngle, 0, this.rootNode.rotationQuaternion);
    }

    // Secondary damped hair pendulum driven by head acceleration & body spin inertia
    const headPos = this.getBoneWorldPosition("mixamorigHead", new Vector3());
    if (!this._prevHeadWorldPos) {
      this._prevHeadWorldPos = headPos.clone();
    }
    if (life.enabled && life.hairPendulum) {
      const dxW = (headPos.x - this._prevHeadWorldPos.x) / safeDt;
      const dyW = (headPos.y - this._prevHeadWorldPos.y) / safeDt;
      const dzW = (headPos.z - this._prevHeadWorldPos.z) / safeDt;
      const ang = -this.turntableAngle;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const vxLocal = dxW * ca - dzW * sa;
      const vzLocal = dxW * sa + dzW * ca;
      const fx = -vxLocal * 0.24 - this._hairPendulum.x * 26.0 - this._hairVel.x * 5.6;
      const fy = -dyW * 0.18 - this._hairPendulum.y * 30.0 - this._hairVel.y * 6.0;
      const fz = -vzLocal * 0.24 - this._hairPendulum.z * 26.0 - this._hairVel.z * 5.6;
      this._hairVel.x += fx * safeDt;
      this._hairVel.y += fy * safeDt;
      this._hairVel.z += fz * safeDt;
      this._hairPendulum.x = Math.max(-0.075, Math.min(0.075, this._hairPendulum.x + this._hairVel.x * safeDt));
      this._hairPendulum.y = Math.max(-0.055, Math.min(0.055, this._hairPendulum.y + this._hairVel.y * safeDt));
      this._hairPendulum.z = Math.max(-0.075, Math.min(0.075, this._hairPendulum.z + this._hairVel.z * safeDt));
    } else {
      this._hairPendulum.scaleInPlace(Math.max(0, 1 - safeDt * 8.0));
      this._hairVel.scaleInPlace(Math.max(0, 1 - safeDt * 8.0));
    }
    this._prevHeadWorldPos.copyFrom(headPos);
    if (this.uniformState.hair) {
      this.uniformState.hair.set(
        this._hairPendulum.x,
        this._hairPendulum.y,
        this._hairPendulum.z,
        elapsed
      );
    }

    // --- Real Joint-Angle Biomechanical Muscle Activation ---
    const eL = this.currentEuler.get("mixamorigLeftForeArm") || [0, 0, 0];
    const eR = this.currentEuler.get("mixamorigRightForeArm") || [0, 0, 0];
    const armL = this.currentEuler.get("mixamorigLeftArm") || [0, 0, 0];
    const armR = this.currentEuler.get("mixamorigRightArm") || [0, 0, 0];
    const legL = this.currentEuler.get("mixamorigLeftUpLeg") || [0, 0, 0];
    const legR = this.currentEuler.get("mixamorigRightUpLeg") || [0, 0, 0];
    const kneeL = this.currentEuler.get("mixamorigLeftLeg") || [0, 0, 0];
    const kneeR = this.currentEuler.get("mixamorigRightLeg") || [0, 0, 0];
    const footL = this.currentEuler.get("mixamorigLeftFoot") || [0, 0, 0];
    const footR = this.currentEuler.get("mixamorigRightFoot") || [0, 0, 0];
    const toeL = this.currentEuler.get("mixamorigLeftToeBase") || [0, 0, 0];
    const toeR = this.currentEuler.get("mixamorigRightToeBase") || [0, 0, 0];
    const spine = this.currentEuler.get("mixamorigSpine") || [0, 0, 0];
    const neck = this.currentEuler.get("mixamorigNeck") || [0, 0, 0];

    const dynPoseBoost = this.pose === "run" || this.pose === "jump" ? 0.26 : this.pose === "squat" ? 0.22 : 0.0;
    const rawBicepsL = Math.min(1.0, Math.max(0.12, Math.abs(eL[0]) * 0.56 + Math.max(0, armL[2]) * 0.18 + dynPoseBoost * 0.35));
    const rawBicepsR = Math.min(1.0, Math.max(0.12, Math.abs(eR[0]) * 0.56 + Math.max(0, -armR[2]) * 0.18 + dynPoseBoost * 0.35));
    const rawTriceps = Math.min(1.0, 0.12 + Math.max(0, 0.35 - Math.abs(eL[0]) * 0.4) * 0.35 + (Math.abs(armL[2]) + Math.abs(armR[2])) * 0.22);
    const rawDelts = Math.min(1.0, 0.14 + (Math.abs(armL[2]) + Math.abs(armR[2])) * 0.28 + dynPoseBoost * 0.25);
    const rawCore = Math.min(1.0, 0.22 + Math.abs(spine[0]) * 0.85 + Math.abs(legL[0] + legR[0]) * 0.18 + dynPoseBoost * 0.45);

    const kAngleL = Math.max(0, kneeL[0]);
    const kAngleR = Math.max(0, kneeR[0]);
    const rawQuadsL = Math.min(1.0, 0.16 + kAngleL * 0.34 + Math.max(0, -legL[0]) * 0.26 + dynPoseBoost * 0.35);
    const rawQuadsR = Math.min(1.0, 0.16 + kAngleR * 0.34 + Math.max(0, -legR[0]) * 0.26 + dynPoseBoost * 0.35);
    const rawGlutes = Math.min(1.0, 0.18 + (Math.abs(legL[0]) + Math.abs(legR[0])) * 0.25 + (kAngleL + kAngleR) * 0.16 + dynPoseBoost * 0.32);
    const rawCalves = Math.min(1.0, 0.14 + (Math.abs(footL[0]) + Math.abs(footR[0])) * 0.44 + (Math.abs(toeL[0]) + Math.abs(toeR[0])) * 0.32 + (kAngleL + kAngleR) * 0.14 + dynPoseBoost * 0.3);
    const rawStretch = Math.min(1.0, 0.15 + Math.max(kAngleL, kAngleR) * 0.30 + Math.max(Math.abs(eL[0]), Math.abs(eR[0])) * 0.22 + Math.abs(legL[2]) * 0.35);
    const rawExert = Math.min(1.0, Math.max(rawQuadsL, rawQuadsR, rawCore, rawDelts) * 0.68 + dynPoseBoost * 0.32);

    const actRate = Math.min(1.0, safeDt * 7.5);
    const smoothAct = (key, target) => {
      this.activations[key] += (target - this.activations[key]) * actRate;
      return this.activations[key];
    };

    const g = Math.min(1.25, this.muscleGain);
    const sGain = Math.min(1.25, this.skinStretchGain);
    const toneMix = 0.42 + 0.58 * Math.min(1.2, Math.max(0.0, this.measurements.tone));
    this.setMorph("phys_muscle_biceps_l", smoothAct("bicepsL", rawBicepsL) * g);
    this.setMorph("phys_muscle_biceps_r", smoothAct("bicepsR", rawBicepsR) * g);
    this.setMorph("phys_muscle_triceps", smoothAct("triceps", rawTriceps) * g);
    this.setMorph("phys_muscle_delts", smoothAct("delts", rawDelts) * g);
    this.setMorph("phys_muscle_core", smoothAct("core", rawCore) * g * toneMix);
    this.setMorph("phys_muscle_glutes", smoothAct("glutes", rawGlutes) * g);
    this.setMorph("phys_muscle_quads_l", smoothAct("quadsL", rawQuadsL) * g);
    this.setMorph("phys_muscle_quads_r", smoothAct("quadsR", rawQuadsR) * g);
    this.setMorph("phys_muscle_calves", smoothAct("calves", rawCalves) * g);
    this.setMorph("phys_skin_joint_stretch", smoothAct("skinStretch", rawStretch) * sGain);
    this.setMorph("phys_exertion_flex", smoothAct("exertion", rawExert) * g);

    this._updateFaceAndBreath(elapsed, safeDt, this.activations.exertion, rawDt);
    this._updateBodyMeasurementsAndFit();

    // Update NilaSkinBiomechPlugin live shader parameters + combine Havok soft-body offsets
    const elbowBend = Math.min(1.3, (Math.abs(eL[0]) + Math.abs(eR[0])) * 0.48);
    const neckBend = Math.min(1.1, Math.abs(neck[0]) * 1.45 + 0.12);

    this.uniformState.flex.set(
      this.activations.exertion * this.flushGain,
      (0.22 + this.activations.exertion * 0.92) * this.veinGain,
      elbowBend * this.creaseGain,
      this.activations.skinStretch * sGain
    );
    this.uniformState.zones.set(
      Math.min(1.3, kAngleL * 0.65 * this.creaseGain),
      Math.min(1.3, kAngleR * 0.65 * this.creaseGain),
      neckBend * this.creaseGain,
      this.creaseGain
    );
    if (this.uniformState.anat) {
      this.uniformState.anat.set(
        this.anat.bustFoldDepth,
        this.anat.gluteFoldDepth,
        this.anat.stretchMarks,
        this.anat.vellusBodyHair
      );
    }
    if (this.uniformState.detail) {
      this.uniformState.detail.set(
        this.detail.asymmetryGain,
        this.detail.humidityFrizz,
        this.detail.poreDepth,
        this.detail.moleWeight
      );
    }
    this.uniformState.time = elapsed;
    this.uniformState.optics.z = elapsed;
    this.uniformState.optics.y = this.uniformState.bandCompression;

    if (physicsTelemetry && physicsTelemetry.softNodesCount) {
      this.uniformState.viz.z = physicsTelemetry.activeWaves || 0;
    }
  }
}
