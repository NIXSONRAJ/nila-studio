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

export const EXPRESSION_PRESETS = {
  shy: {
    mouthSmileLeft: 0.44,
    mouthSmileRight: 0.30,
    cheekSquintLeft: 0.24,
    cheekSquintRight: 0.17,
    eyeSquintLeft: 0.14,
    eyeSquintRight: 0.12,
    browInnerUp: 0.22,
    mouthPucker: 0.08,
    jawOpen: 0.03,
  },
  confident: {
    mouthSmileLeft: 0.32,
    mouthSmileRight: 0.22,
    eyeSquintLeft: 0.20,
    eyeSquintRight: 0.22,
    browOuterUpLeft: 0.16,
    browDownRight: 0.08,
    jawOpen: 0.02,
  },
  happy: {
    mouthSmileLeft: 0.72,
    mouthSmileRight: 0.68,
    cheekSquintLeft: 0.46,
    cheekSquintRight: 0.44,
    eyeSquintLeft: 0.32,
    eyeSquintRight: 0.32,
    jawOpen: 0.12,
  },
  tongue: {
    mouthSmileLeft: 0.34,
    mouthSmileRight: 0.24,
    jawOpen: 0.34,
    mouthFunnel: 0.14,
    tongueOut: 0.88,
    eyeSquintLeft: 0.16,
    eyeSquintRight: 0.16,
    browInnerUp: 0.18,
  },
  neutral: {
    mouthSmileLeft: 0.06,
    mouthSmileRight: 0.05,
    jawOpen: 0.0,
    tongueOut: 0.0,
  },
};

const POSE_LIBRARY = {
  editorial: {
    hipYOffset: -0.008,
    joints: {
      mixamorigHips: [0.06, 0.09, -0.05], // anterior pelvic tilt + contrapposto shift
      mixamorigSpine: [-0.07, -0.04, 0.03],
      mixamorigSpine1: [-0.05, -0.03, 0.02],
      mixamorigSpine2: [-0.04, -0.02, 0.01], // retracted scapulae / chest lift
      mixamorigLeftShoulder: [0, 0, -0.04],
      mixamorigRightShoulder: [0, 0, 0.04],
      mixamorigNeck: [0.02, -0.04, 0.02],
      mixamorigHead: [-0.05, -0.05, 0.04],
      mixamorigLeftArm: [0.05, 0.12, -0.44],
      mixamorigLeftForeArm: [-0.24, 0.08, 0.06],
      mixamorigRightArm: [0.07, -0.10, 0.44],
      mixamorigRightForeArm: [-0.28, -0.10, -0.06],
      mixamorigLeftUpLeg: [-0.06, 0.03, -0.05],
      mixamorigLeftLeg: [0.10, 0, 0],
      mixamorigLeftFoot: [-0.04, 0, 0.03],
      mixamorigRightUpLeg: [0.04, -0.04, 0.07],
      mixamorigRightLeg: [0.05, 0, 0],
      mixamorigRightFoot: [-0.04, 0, -0.04],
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
    this.pose = "editorial";
    this.motionSpeed = 1.0;
    this.turntable = false;
    this.turntableAngle = 0;
    this.expression = "shy";
    this.muscleGain = 1.15;
    this.skinStretchGain = 1.10;
    this.veinGain = 0.85;
    this.creaseGain = 1.05;
    this.flushGain = 0.90;

    this.garmentType = "skinfit";
    this.measurements = {
      waist: 0.25,
      hips: 0.35,
      thighs: 0.35,
      glutes: 0.35,
      bust: 0.25,
      shoulders: 0.0,
      tone: 0.45,
      heightScale: 1.0,
    };

    this.manualJoints = {
      headPitch: 0,
      headYaw: 0,
      spineFlex: 0,
      armRaiseL: 0,
      armRaiseR: 0,
      elbowL: 0,
      elbowR: 0,
      hipBendL: 0,
      kneeL: 0,
      hipBendR: 0,
      kneeR: 0,
      fingerCurl: 0.14,
    };

    this.manualFace = {
      jawOpen: null,
      tongueOut: null,
      smile: null,
    };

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

  /**
   * Rotates a bone by anatomical world-space XYZ radians (conjugated by its exact glTF rest quaternion),
   * guaranteeing predictable anatomical flexion regardless of local Mixamo bone roll.
   */
  applyWorldDeltaEuler(boneName, rx, ry, rz, lerpFactor = 1.0) {
    const tn = this.tnByName.get(boneName);
    const qRestWorld = this.restWorldQuat.get(boneName);
    const qRestLocal = this.restLocalQuat.get(boneName);
    if (!tn || !qRestWorld || !qRestLocal) return;

    const prev = this.currentEuler.get(boneName) || [0, 0, 0];
    const ex = prev[0] + (rx - prev[0]) * lerpFactor;
    const ey = prev[1] + (ry - prev[1]) * lerpFactor;
    const ez = prev[2] + (rz - prev[2]) * lerpFactor;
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
      return {
        hipYOffset: -0.025 + Math.abs(c) * 0.024,
        joints: {
          mixamorigHips: [0.06, s * 0.08, c * 0.05],
          mixamorigSpine: [-0.04, -s * 0.06, -c * 0.03],
          mixamorigSpine2: [-0.03, -s * 0.08, 0],
          mixamorigLeftArm: [s * 0.42, 0.05, 0.14],
          mixamorigLeftForeArm: [-0.28 - Math.max(0, -s) * 0.34, 0, 0],
          mixamorigRightArm: [-s * 0.42, -0.05, -0.14],
          mixamorigRightForeArm: [-0.28 - Math.max(0, s) * 0.34, 0, 0],
          mixamorigLeftUpLeg: [-s * 0.48 - 0.06, 0, -0.04],
          mixamorigLeftLeg: [Math.max(0.06, c * 0.72 + 0.15), 0, 0],
          mixamorigLeftFoot: [-c * 0.18, 0, 0],
          mixamorigRightUpLeg: [s * 0.48 - 0.06, 0, 0.04],
          mixamorigRightLeg: [Math.max(0.06, -c * 0.72 + 0.15), 0, 0],
          mixamorigRightFoot: [c * 0.18, 0, 0],
        },
      };
    }

    if (this.pose === "run") {
      const w = t * 7.6 * Math.max(0.25, this.motionSpeed);
      const s = Math.sin(w);
      const c = Math.cos(w);
      return {
        hipYOffset: -0.05 + Math.max(0, Math.abs(c) - 0.25) * 0.14,
        joints: {
          mixamorigHips: [0.16, s * 0.11, c * 0.06],
          mixamorigSpine: [0.10, -s * 0.10, 0],
          mixamorigSpine1: [0.08, -s * 0.08, 0],
          mixamorigSpine2: [-0.04, -s * 0.10, 0],
          mixamorigHead: [-0.14, 0, 0],
          mixamorigLeftArm: [s * 0.78 - 0.18, 0.08, 0.16],
          mixamorigLeftForeArm: [-1.18 - Math.max(0, -s) * 0.35, 0, 0],
          mixamorigRightArm: [-s * 0.78 - 0.18, -0.08, -0.16],
          mixamorigRightForeArm: [-1.18 - Math.max(0, s) * 0.35, 0, 0],
          mixamorigLeftUpLeg: [-s * 0.85 - 0.22, 0, -0.04],
          mixamorigLeftLeg: [Math.max(0.14, c * 1.15 + 0.42), 0, 0],
          mixamorigLeftFoot: [-c * 0.26, 0, 0],
          mixamorigRightUpLeg: [s * 0.85 - 0.22, 0, 0.04],
          mixamorigRightLeg: [Math.max(0.14, -c * 1.15 + 0.42), 0, 0],
          mixamorigRightFoot: [c * 0.26, 0, 0],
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
          mixamorigLeftArm: [-0.25, 0.12, 0.24 + lift * 1.55],
          mixamorigLeftForeArm: [-0.35 - crouch * 0.45, 0, 0],
          mixamorigRightArm: [-0.25, -0.12, -0.24 - lift * 1.55],
          mixamorigRightForeArm: [-0.35 - crouch * 0.45, 0, 0],
          mixamorigLeftUpLeg: [-0.14 - crouch * 0.72 - lift * 0.48, 0, -0.05],
          mixamorigLeftLeg: [0.16 + crouch * 1.25 + lift * 0.92, 0, 0],
          mixamorigLeftFoot: [lift * 0.42 - crouch * 0.35, 0, 0],
          mixamorigRightUpLeg: [-0.14 - crouch * 0.72 - lift * 0.48, 0, 0.05],
          mixamorigRightLeg: [0.16 + crouch * 1.25 + lift * 0.92, 0, 0],
          mixamorigRightFoot: [lift * 0.42 - crouch * 0.35, 0, 0],
        },
      };
    }

    return POSE_LIBRARY[this.pose] || POSE_LIBRARY.editorial;
  }

  _updateFaceAndBreath(t, dt, exertionLevel) {
    const preset = EXPRESSION_PRESETS[this.expression] || EXPRESSION_PRESETS.shy;
    const breathFreq = 1.65 + exertionLevel * 1.45;
    const breath = 0.5 + 0.5 * Math.sin(t * breathFreq);

    // Subtle organic blink & saccade
    if (t >= this._nextBlinkTime && this._blinkPhase <= 0) {
      this._blinkPhase = 0.001;
      this._nextBlinkTime = t + 2.8 + Math.random() * 2.4;
    }
    let blinkW = 0;
    if (this._blinkPhase > 0) {
      this._blinkPhase += dt * 7.2;
      if (this._blinkPhase >= Math.PI) {
        this._blinkPhase = 0;
      } else {
        blinkW = Math.sin(this._blinkPhase);
      }
    }

    // Apply all facial targets cleanly (preserving preset + manual overrides)
    const arkitFaceKeys = [
      "mouthSmileLeft", "mouthSmileRight", "cheekSquintLeft", "cheekSquintRight",
      "eyeSquintLeft", "eyeSquintRight", "browInnerUp", "browOuterUpLeft", "browDownRight",
      "mouthPucker", "mouthFunnel", "jawOpen", "tongueOut",
    ];
    for (const k of arkitFaceKeys) {
      let val = preset[k] || 0;
      if (k === "jawOpen" && this.manualFace.jawOpen !== null) val = this.manualFace.jawOpen;
      if (k === "tongueOut" && this.manualFace.tongueOut !== null) val = this.manualFace.tongueOut;
      if ((k === "mouthSmileLeft" || k === "mouthSmileRight") && this.manualFace.smile !== null) {
        val = this.manualFace.smile * (k === "mouthSmileRight" ? 0.92 : 1.0);
      }
      this.setMorph(k, val);
    }

    this.setMorph("eyeBlinkLeft", blinkW);
    this.setMorph("eyeBlinkRight", blinkW);
    this.setMorph("phys_breathe_expand", breath * (0.55 + exertionLevel * 0.45));
  }

  _updateBodyMeasurementsAndFit() {
    const m = this.measurements;
    this.setMorph("body_waist_pinch", m.waist);
    this.setMorph("body_hip_width", m.hips);
    this.setMorph("body_thigh_fullness", m.thighs);
    this.setMorph("body_glute_flow", m.glutes);
    this.setMorph("body_bust_volume", m.bust);
    this.setMorph("body_shoulders", m.shoulders);
    this.setMorph("body_muscle_tone", m.tone);

    // Clothing soft-tissue compression/lift morphs + garment elastic dimple uniform
    let sportsBraLift = 0.0;
    let normalBraDrop = 0.0;
    let leggingsLift = 0.0;
    let shortsFold = 0.0;
    let waistbandIndent = 0.0;
    let bandShader = 0.0;

    if (this.garmentType === "skinfit" || this.garmentType === "bra_leggings") {
      sportsBraLift = 0.85;
      leggingsLift = this.garmentType === "bra_leggings" ? 0.92 : 0.42;
      shortsFold = this.garmentType === "skinfit" ? 0.48 : 0.0;
      waistbandIndent = 0.72;
      bandShader = 0.82;
    } else if (this.garmentType === "bralette_shorts") {
      normalBraDrop = 0.55;
      shortsFold = 0.78;
      waistbandIndent = 0.45;
      bandShader = 0.45;
    } else if (this.garmentType === "crop_skirt" || this.garmentType === "silk_trousers") {
      sportsBraLift = 0.42;
      waistbandIndent = 0.65;
      bandShader = 0.55;
    }

    this.setMorph("phys_sports_bra_lift", sportsBraLift);
    this.setMorph("phys_normal_bra_drop", normalBraDrop);
    this.setMorph("phys_leggings_glute_lift", leggingsLift);
    this.setMorph("phys_shorts_glute_fold", shortsFold);
    this.setMorph("phys_waistband_indent", waistbandIndent);
    this.uniformState.bandCompression = bandShader;

    if (this.rootNode) {
      this.rootNode.scaling.set(m.heightScale, m.heightScale, m.heightScale);
    }
  }

  /**
   * Main biomechanics frame update: solves pose bones, computes real joint-angle
   * muscle contractions, pumps all 10 live anatomical muscle/stretch morph targets,
   * and pushes synchronized skin stretch/vein/crease uniforms to NilaSkinBiomechPlugin.
   */
  update(dt, elapsed, physicsTelemetry = null) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const lerpRate = Math.min(1.0, safeDt * 12.0);
    const dynamicPose = this._buildDynamicPose(elapsed);
    const mj = this.manualJoints;

    // Combine pose preset + manual joint controls + subtle breathing scapula motion
    const breathPhase = Math.sin(elapsed * 1.75) * 0.5 + 0.5;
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

    addOffset("mixamorigHead", mj.headPitch, mj.headYaw, 0);
    addOffset("mixamorigSpine", mj.spineFlex * 0.5, 0, 0);
    addOffset("mixamorigSpine1", mj.spineFlex * 0.5, 0, 0);
    addOffset("mixamorigSpine2", -breathPhase * 0.025, 0, 0);
    addOffset("mixamorigLeftShoulder", 0, 0, breathPhase * 0.028);
    addOffset("mixamorigRightShoulder", 0, 0, -breathPhase * 0.028);

    addOffset("mixamorigLeftArm", -mj.armRaiseL * 0.25, 0, mj.armRaiseL);
    addOffset("mixamorigRightArm", -mj.armRaiseR * 0.25, 0, -mj.armRaiseR);
    addOffset("mixamorigLeftForeArm", -mj.elbowL, 0, 0);
    addOffset("mixamorigRightForeArm", -mj.elbowR, 0, 0);
    addOffset("mixamorigLeftUpLeg", -mj.hipBendL, 0, 0);
    addOffset("mixamorigLeftLeg", mj.kneeL, 0, 0);
    addOffset("mixamorigRightUpLeg", -mj.hipBendR, 0, 0);
    addOffset("mixamorigRightLeg", mj.kneeR, 0, 0);

    for (const [name, [rx, ry, rz]] of boneTargets.entries()) {
      this.applyWorldDeltaEuler(name, rx, ry, rz, lerpRate);
    }

    // Natural finger articulation on all 30 phalange joints
    const curl = mj.fingerCurl;
    for (const fName of FINGER_JOINTS_LEFT) {
      const isThumb = fName.includes("Thumb");
      const rx = isThumb ? curl * 0.28 : 0;
      const rz = isThumb ? -curl * 0.42 : -curl * 0.72;
      this.applyWorldDeltaEuler(fName, rx, 0, rz, lerpRate);
    }
    for (const fName of FINGER_JOINTS_RIGHT) {
      const isThumb = fName.includes("Thumb");
      const rx = isThumb ? curl * 0.28 : 0;
      const rz = isThumb ? curl * 0.42 : curl * 0.72;
      this.applyWorldDeltaEuler(fName, rx, 0, rz, lerpRate);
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
    const rawCalves = Math.min(1.0, 0.14 + (Math.abs(footL[0]) + Math.abs(footR[0])) * 0.48 + (kAngleL + kAngleR) * 0.14 + dynPoseBoost * 0.3);
    const rawStretch = Math.min(1.0, 0.15 + Math.max(kAngleL, kAngleR) * 0.30 + Math.max(Math.abs(eL[0]), Math.abs(eR[0])) * 0.22 + Math.abs(legL[2]) * 0.35);
    const rawExert = Math.min(1.0, Math.max(rawQuadsL, rawQuadsR, rawCore, rawDelts) * 0.68 + dynPoseBoost * 0.32);

    const actRate = Math.min(1.0, safeDt * 7.5);
    const smoothAct = (key, target) => {
      this.activations[key] += (target - this.activations[key]) * actRate;
      return this.activations[key];
    };

    const g = Math.min(1.25, this.muscleGain);
    const sGain = Math.min(1.25, this.skinStretchGain);
    this.setMorph("phys_muscle_biceps_l", smoothAct("bicepsL", rawBicepsL) * g);
    this.setMorph("phys_muscle_biceps_r", smoothAct("bicepsR", rawBicepsR) * g);
    this.setMorph("phys_muscle_triceps", smoothAct("triceps", rawTriceps) * g);
    this.setMorph("phys_muscle_delts", smoothAct("delts", rawDelts) * g);
    this.setMorph("phys_muscle_core", smoothAct("core", rawCore) * g);
    this.setMorph("phys_muscle_glutes", smoothAct("glutes", rawGlutes) * g);
    this.setMorph("phys_muscle_quads_l", smoothAct("quadsL", rawQuadsL) * g);
    this.setMorph("phys_muscle_quads_r", smoothAct("quadsR", rawQuadsR) * g);
    this.setMorph("phys_muscle_calves", smoothAct("calves", rawCalves) * g);
    this.setMorph("phys_skin_joint_stretch", smoothAct("skinStretch", rawStretch) * sGain);
    this.setMorph("phys_exertion_flex", smoothAct("exertion", rawExert) * g);

    this._updateFaceAndBreath(elapsed, safeDt, this.activations.exertion);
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
    this.uniformState.time = elapsed;
    this.uniformState.optics.z = elapsed;
    this.uniformState.optics.y = this.uniformState.bandCompression;

    if (physicsTelemetry && physicsTelemetry.softNodesCount) {
      this.uniformState.viz.z = physicsTelemetry.activeWaves || 0;
    }
  }
}
