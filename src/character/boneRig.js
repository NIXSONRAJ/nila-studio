import * as THREE from 'three/webgpu';

const DEG2RAD = Math.PI / 180;
const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _qInv = new THREE.Quaternion();

export const HUMANOID_BONES = [
  'mixamorigHips',
  'mixamorigSpine',
  'mixamorigSpine1',
  'mixamorigSpine2',
  'mixamorigNeck',
  'mixamorigHead',
  'mixamorigLeftShoulder',
  'mixamorigLeftArm',
  'mixamorigLeftForeArm',
  'mixamorigLeftHand',
  'mixamorigLeftHandThumb1', 'mixamorigLeftHandThumb2', 'mixamorigLeftHandThumb3',
  'mixamorigLeftHandIndex1', 'mixamorigLeftHandIndex2', 'mixamorigLeftHandIndex3',
  'mixamorigLeftHandMiddle1', 'mixamorigLeftHandMiddle2', 'mixamorigLeftHandMiddle3',
  'mixamorigLeftHandRing1', 'mixamorigLeftHandRing2', 'mixamorigLeftHandRing3',
  'mixamorigLeftHandPinky1', 'mixamorigLeftHandPinky2', 'mixamorigLeftHandPinky3',
  'mixamorigRightShoulder',
  'mixamorigRightArm',
  'mixamorigRightForeArm',
  'mixamorigRightHand',
  'mixamorigRightHandThumb1', 'mixamorigRightHandThumb2', 'mixamorigRightHandThumb3',
  'mixamorigRightHandIndex1', 'mixamorigRightHandIndex2', 'mixamorigRightHandIndex3',
  'mixamorigRightHandMiddle1', 'mixamorigRightHandMiddle2', 'mixamorigRightHandMiddle3',
  'mixamorigRightHandRing1', 'mixamorigRightHandRing2', 'mixamorigRightHandRing3',
  'mixamorigRightHandPinky1', 'mixamorigRightHandPinky2', 'mixamorigRightHandPinky3',
  'mixamorigLeftUpLeg',
  'mixamorigLeftLeg',
  'mixamorigLeftFoot',
  'mixamorigLeftToeBase',
  'mixamorigRightUpLeg',
  'mixamorigRightLeg',
  'mixamorigRightFoot',
  'mixamorigRightToeBase',
];

export class BoneRigController {
  constructor(root) {
    this.root = root;
    this.bones = new Map();
    this.restLocalQuats = new Map();
    this.restLocalPos = new Map();
    this.restWorldQuats = new Map();
    this.restWorldPos = new Map();
    this.targetRotDeg = new Map();
    this.currentRotDeg = new Map();
    this.hipsOffsetY = 0;
    this.hipsOffsetZ = 0;
    this.fingerCurl = 0.14;
    this.manualJointOffsets = {
      headPitch: 0,
      headYaw: 0,
      spineFlex: 0,
      armRaise: 0,
      kneeBend: 0,
      fingerCurl: 0.14,
    };

    this.ikEnabled = false;
    this.ikTargets = {
      leftHand: new THREE.Vector3(0.36, 1.05, 0.14),
      rightHand: new THREE.Vector3(-0.36, 1.05, 0.14),
      leftFoot: new THREE.Vector3(0.11, 0.06, 0.02),
      rightFoot: new THREE.Vector3(-0.11, 0.06, 0.02),
    };

    this._captureRestPose();
  }

  _captureRestPose() {
    this.root.updateMatrixWorld(true);
    const byName = new Map();
    this.root.traverse((obj) => {
      if (obj.isBone || obj.name.startsWith('mixamorig')) {
        byName.set(obj.name, obj);
      }
    });

    for (const name of HUMANOID_BONES) {
      const bone = byName.get(name);
      if (!bone) continue;
      this.bones.set(name, bone);
      this.restLocalQuats.set(name, bone.quaternion.clone());
      this.restLocalPos.set(name, bone.position.clone());
      const wq = new THREE.Quaternion();
      const wp = new THREE.Vector3();
      bone.getWorldQuaternion(wq);
      bone.getWorldPosition(wp);
      this.restWorldQuats.set(name, wq);
      this.restWorldPos.set(name, wp);
      this.targetRotDeg.set(name, [0, 0, 0]);
      this.currentRotDeg.set(name, [0, 0, 0]);
    }
  }

  getBone(name) {
    return this.bones.get(name) || null;
  }

  getBoneWorldPosition(name, out = new THREE.Vector3()) {
    const b = this.bones.get(name);
    if (!b) return out.set(0, 1, 0);
    return b.getWorldPosition(out);
  }

  /**
   * Apply world-anatomical Euler rotation (degrees: pitchX, yawY, rollZ)
   * cleanly conjugated into the bone's rest Mixamo local frame.
   */
  setBoneAnatomical(name, pitchDeg, yawDeg, rollDeg) {
    const bone = this.bones.get(name);
    const restLocal = this.restLocalQuats.get(name);
    const restWorld = this.restWorldQuats.get(name);
    if (!bone || !restLocal || !restWorld) return;

    _euler.set(pitchDeg * DEG2RAD, yawDeg * DEG2RAD, rollDeg * DEG2RAD, 'YXZ');
    _qDelta.setFromEuler(_euler);
    _qInv.copy(restWorld).invert();

    // qLocal = restLocal * (restWorld^-1 * qDelta * restWorld)
    bone.quaternion.copy(restLocal).multiply(_qInv).multiply(_qDelta).multiply(restWorld);
  }

  resetAllTargetRotations() {
    for (const name of this.bones.keys()) {
      this.targetRotDeg.set(name, [0, 0, 0]);
    }
    this.hipsOffsetY = 0;
    this.hipsOffsetZ = 0;
  }

  setTarget(name, pitchDeg, yawDeg, rollDeg) {
    if (!this.bones.has(name)) return;
    this.targetRotDeg.set(name, [pitchDeg, yawDeg, rollDeg]);
  }

  applyPosePreset(poseName, t = 0) {
    this.resetAllTargetRotations();
    const { headPitch, headYaw, spineFlex, armRaise, kneeBend, fingerCurl } = this.manualJointOffsets;

    // Natural relaxed standing A-pose shoulders slightly lowered so arms hang naturally
    let lArm = [4, -5, -24 + armRaise];
    let rArm = [4, 5, 24 - armRaise];
    let lFore = [-14, -12, 0];
    let rFore = [-14, 12, 0];
    let lHip = [0, 2, 1];
    let rHip = [0, -2, -1];
    let lKnee = [3 + kneeBend, 0, 0];
    let rKnee = [3 + kneeBend, 0, 0];
    let lFoot = [-2, 0, 0];
    let rFoot = [-2, 0, 0];
    let hips = [3, 0, 0];
    let spine = [1 + spineFlex * 0.4, 0, 0];
    let spine1 = [1 + spineFlex * 0.35, 0, 0];
    let spine2 = [1 + spineFlex * 0.25, 0, 0];
    let neck = [2 + headPitch * 0.4, headYaw * 0.4, 0];
    let head = [4 + headPitch * 0.6, headYaw * 0.6, 1.5];

    if (poseName === 'editorial') {
      hips = [4, -5, 2.0];
      spine = [1 + spineFlex * 0.4, 3, -1.0];
      spine1 = [1 + spineFlex * 0.35, 2, -0.5];
      spine2 = [1 + spineFlex * 0.25, 2, 0];
      neck = [2 + headPitch * 0.4, headYaw * 0.4 - 2, 1];
      head = [4 + headPitch * 0.6, headYaw * 0.6 - 3, 1.5];
      lArm = [6, -12, -26 + armRaise];
      rArm = [4, 8, 25 - armRaise];
      lFore = [-22, -18, 0];
      rFore = [-16, 14, 0];
      lHip = [-5, 5, 2.5];
      rHip = [3, -6, -3];
      lKnee = [6 + kneeBend, 0, 0];
      rKnee = [2 + kneeBend, 0, 0];
      this.hipsOffsetY = -0.008;
    } else if (poseName === 'walk') {
      const w = t * 4.4;
      const s = Math.sin(w);
      const c = Math.cos(w);
      this.hipsOffsetY = Math.abs(c) * 0.024 - 0.014;
      hips = [5, s * 6, c * 3.5];
      spine = [-3 + spineFlex * 0.4, -s * 5, -c * 2];
      spine2 = [-2 + spineFlex * 0.25, -s * 6, -c * 1.5];
      lHip = [s * 24 - 4, 2, 1.5];
      rHip = [-s * 24 - 4, -2, -1.5];
      lKnee = [Math.max(4, -c * 28 + 14) + kneeBend, 0, 0];
      rKnee = [Math.max(4, c * 28 + 14) + kneeBend, 0, 0];
      lFoot = [-s * 12, 0, 0];
      rFoot = [s * 12, 0, 0];
      lArm = [6, s * 18 - 8, -25 + armRaise];
      rArm = [6, s * 18 + 8, 25 - armRaise];
      lFore = [-18 - Math.max(0, -s) * 14, -12, 0];
      rFore = [-18 - Math.max(0, s) * 14, 12, 0];
    } else if (poseName === 'run') {
      const w = t * 8.2;
      const s = Math.sin(w);
      const c = Math.cos(w);
      this.hipsOffsetY = Math.abs(Math.sin(w)) * 0.065 - 0.03;
      hips = [11, s * 9, c * 4];
      spine = [6 + spineFlex * 0.4, -s * 8, -c * 2];
      spine2 = [4 + spineFlex * 0.25, -s * 9, 0];
      lHip = [s * 44 - 16, 2, 2];
      rHip = [-s * 44 - 16, -2, -2];
      lKnee = [Math.max(8, -c * 55 + 42) + kneeBend, 0, 0];
      rKnee = [Math.max(8, c * 55 + 42) + kneeBend, 0, 0];
      lFoot = [s * 22 - 8, 0, 0];
      rFoot = [-s * 22 - 8, 0, 0];
      lArm = [12, s * 42 - 12, -22 + armRaise];
      rArm = [12, s * 42 + 12, 22 - armRaise];
      lFore = [-72, -22, 0];
      rFore = [-72, 22, 0];
    } else if (poseName === 'jump') {
      const phase = (t * 1.15) % 1;
      let jumpY = 0;
      let crouch = 0;
      if (phase < 0.22) {
        crouch = Math.sin((phase / 0.22) * Math.PI);
        jumpY = -0.14 * crouch;
      } else if (phase < 0.72) {
        const airT = (phase - 0.22) / 0.50;
        jumpY = Math.sin(airT * Math.PI) * 0.42;
      } else {
        const landT = (phase - 0.72) / 0.28;
        crouch = Math.sin(landT * Math.PI) * 0.85;
        jumpY = -0.11 * crouch;
      }
      this.hipsOffsetY = jumpY;
      const inAir = Math.max(0, jumpY * 2.3);
      hips = [8 * crouch + 2, 0, 0];
      spine = [10 * crouch - 4 + spineFlex * 0.4, 0, 0];
      lHip = [-52 * crouch - 24 * inAir, 3, 4];
      rHip = [-52 * crouch - 24 * inAir, -3, -4];
      lKnee = [85 * crouch + 48 * inAir + kneeBend, 0, 0];
      rKnee = [85 * crouch + 48 * inAir + kneeBend, 0, 0];
      lFoot = [-30 * crouch + 25 * inAir, 0, 0];
      rFoot = [-30 * crouch + 25 * inAir, 0, 0];
      lArm = [10, -25 * crouch - 18 * inAir, -20 + 92 * inAir + armRaise];
      rArm = [10, 25 * crouch + 18 * inAir, 20 - 92 * inAir - armRaise];
      lFore = [-45 * crouch - 25 * inAir, -12, 0];
      rFore = [-45 * crouch - 25 * inAir, 12, 0];
    } else if (poseName === 'squat') {
      this.hipsOffsetY = -0.34;
      this.hipsOffsetZ = -0.11;
      hips = [14, 0, 0];
      spine = [16 + spineFlex * 0.4, 0, 0];
      spine1 = [8 + spineFlex * 0.3, 0, 0];
      spine2 = [4 + spineFlex * 0.2, 0, 0];
      neck = [-14 + headPitch * 0.4, headYaw * 0.4, 0];
      head = [-10 + headPitch * 0.6, headYaw * 0.6, 0];
      lHip = [-92, 10, 14];
      rHip = [-92, -10, -14];
      lKnee = [104 + kneeBend, 0, 0];
      rKnee = [104 + kneeBend, 0, 0];
      lFoot = [-24, 0, 0];
      rFoot = [-24, 0, 0];
      lArm = [0, -56, -12 + armRaise];
      rArm = [0, 56, 12 - armRaise];
      lFore = [-28, -22, 0];
      rFore = [-28, 22, 0];
    } else if (poseName === 'kneel') {
      this.hipsOffsetY = -0.37;
      hips = [6, 0, 0];
      spine = [-3 + spineFlex * 0.4, 0, 0];
      lHip = [-78, 4, 4];
      lKnee = [82 + kneeBend, 0, 0];
      lFoot = [-6, 0, 0];
      rHip = [-2, -2, -3];
      rKnee = [92 + kneeBend, 0, 0];
      rFoot = [28, 0, 0];
      lArm = [6, -16, -24 + armRaise];
      rArm = [6, 12, 24 - armRaise];
      lFore = [-40, -15, 0];
      rFore = [-26, 15, 0];
    } else if (poseName === 'bend') {
      this.hipsOffsetY = -0.07;
      hips = [22, 0, 0];
      spine = [26 + spineFlex * 0.4, 0, 0];
      spine1 = [24 + spineFlex * 0.35, 0, 0];
      spine2 = [18 + spineFlex * 0.25, 0, 0];
      neck = [-16 + headPitch * 0.4, headYaw * 0.4, 0];
      head = [-20 + headPitch * 0.6, headYaw * 0.6, 0];
      lHip = [-28, 2, 2];
      rHip = [-28, -2, -2];
      lKnee = [14 + kneeBend, 0, 0];
      rKnee = [14 + kneeBend, 0, 0];
      lFoot = [-8, 0, 0];
      rFoot = [-8, 0, 0];
      lArm = [55, -24, -10 + armRaise];
      rArm = [55, 24, 10 - armRaise];
      lFore = [-15, -10, 0];
      rFore = [-15, 10, 0];
    } else if (poseName === 'stretch180') {
      // High 180-degree lateral/oblique leg stretch for thigh & fabric mobility check
      this.hipsOffsetY = -0.04;
      hips = [6, -12, 18];
      spine = [-6 + spineFlex * 0.4, 8, -14];
      spine1 = [-4 + spineFlex * 0.35, 6, -8];
      spine2 = [-3 + spineFlex * 0.25, 4, -4];
      lHip = [-34, -8, 102];
      lKnee = [6 + kneeBend, 0, 0];
      lFoot = [28, 0, 0];
      rHip = [4, 6, -8];
      rKnee = [4 + kneeBend, 0, 0];
      lArm = [8, -28, 36 + armRaise];
      rArm = [6, 10, -58 - armRaise];
      lFore = [-35, -12, 0];
      rFore = [-18, 10, 0];
    } else if (poseName === 'armsUp') {
      hips = [4, 0, 0];
      spine = [-5 + spineFlex * 0.4, 0, 0];
      spine2 = [-4 + spineFlex * 0.25, 0, 0];
      lArm = [4, -12, 92 + armRaise * 0.3];
      rArm = [4, 12, -92 - armRaise * 0.3];
      lFore = [-16, -24, 0];
      rFore = [-16, 24, 0];
      this.setTarget('mixamorigLeftShoulder', 0, 0, 22);
      this.setTarget('mixamorigRightShoulder', 0, 0, -22);
    } else if (poseName === 'armsOut') {
      lArm = [0, 0, 24 + armRaise * 0.3];
      rArm = [0, 0, -24 - armRaise * 0.3];
      lFore = [-4, -4, 0];
      rFore = [-4, 4, 0];
    }

    this.setTarget('mixamorigHips', ...hips);
    this.setTarget('mixamorigSpine', ...spine);
    this.setTarget('mixamorigSpine1', ...spine1);
    this.setTarget('mixamorigSpine2', ...spine2);
    this.setTarget('mixamorigNeck', ...neck);
    this.setTarget('mixamorigHead', ...head);

    this.setTarget('mixamorigLeftArm', ...lArm);
    this.setTarget('mixamorigLeftForeArm', ...lFore);
    this.setTarget('mixamorigRightArm', ...rArm);
    this.setTarget('mixamorigRightForeArm', ...rFore);

    this.setTarget('mixamorigLeftUpLeg', ...lHip);
    this.setTarget('mixamorigLeftLeg', ...lKnee);
    this.setTarget('mixamorigLeftFoot', ...lFoot);

    this.setTarget('mixamorigRightUpLeg', ...rHip);
    this.setTarget('mixamorigRightLeg', ...rKnee);
    this.setTarget('mixamorigRightFoot', ...rFoot);

    // Subtle natural finger curl across all 30 finger joints
    const fc = (fingerCurl ?? 0.14) * 42;
    const fingerPrefixes = [
      'LeftHandIndex', 'LeftHandMiddle', 'LeftHandRing', 'LeftHandPinky',
      'RightHandIndex', 'RightHandMiddle', 'RightHandRing', 'RightHandPinky',
    ];
    for (const pref of fingerPrefixes) {
      const sgn = pref.startsWith('Left') ? 1 : -1;
      for (const seg of ['1', '2', '3']) {
        this.setTarget(`mixamorig${pref}${seg}`, 0, sgn * fc * 0.55, -sgn * fc * 0.28);
      }
    }
    this.setTarget('mixamorigLeftHandThumb1', fc * 0.25, -fc * 0.35, 0);
    this.setTarget('mixamorigRightHandThumb1', fc * 0.25, fc * 0.35, 0);
  }

  /**
   * 2-bone analytical CCD IK step for limb chains when user drags IK targets.
   */
  solveTwoBoneIK(upperName, lowerName, endName, targetWorldPos, poleHintWorld) {
    const upper = this.bones.get(upperName);
    const lower = this.bones.get(lowerName);
    const end = this.bones.get(endName);
    if (!upper || !lower || !end) return;

    for (let iter = 0; iter < 5; iter++) {
      this.root.updateMatrixWorld(true);
      const pEnd = end.getWorldPosition(_vA);
      const pLow = lower.getWorldPosition(_vB);
      const toEnd = pEnd.clone().sub(pLow).normalize();
      const toTgt = targetWorldPos.clone().sub(pLow).normalize();
      if (toEnd.lengthSq() > 0.001 && toTgt.lengthSq() > 0.001) {
        const q = new THREE.Quaternion().setFromUnitVectors(toEnd, toTgt);
        const parentW = new THREE.Quaternion();
        lower.parent.getWorldQuaternion(parentW);
        const localDelta = parentW.clone().invert().multiply(q).multiply(parentW);
        lower.quaternion.premultiply(localDelta);
      }

      this.root.updateMatrixWorld(true);
      const pEnd2 = end.getWorldPosition(_vA);
      const pUp = upper.getWorldPosition(_vC);
      const toEnd2 = pEnd2.clone().sub(pUp).normalize();
      const toTgt2 = targetWorldPos.clone().sub(pUp).normalize();
      if (toEnd2.lengthSq() > 0.001 && toTgt2.lengthSq() > 0.001) {
        const q2 = new THREE.Quaternion().setFromUnitVectors(toEnd2, toTgt2);
        const parentW2 = new THREE.Quaternion();
        upper.parent.getWorldQuaternion(parentW2);
        const localDelta2 = parentW2.clone().invert().multiply(q2).multiply(parentW2);
        upper.quaternion.premultiply(localDelta2);
      }
    }

    if (poleHintWorld) {
      this.root.updateMatrixWorld(true);
      const pUp = upper.getWorldPosition(_vA);
      const pLow = lower.getWorldPosition(_vB);
      const pEnd = end.getWorldPosition(_vC);
      const axis = pEnd.clone().sub(pUp).normalize();
      const curDir = pLow.clone().sub(pUp);
      curDir.addScaledVector(axis, -curDir.dot(axis));
      const hintDir = poleHintWorld.clone().sub(pUp);
      hintDir.addScaledVector(axis, -hintDir.dot(axis));
      if (curDir.lengthSq() > 1e-4 && hintDir.lengthSq() > 1e-4) {
        curDir.normalize();
        hintDir.normalize();
        const twistQ = new THREE.Quaternion().setFromUnitVectors(curDir, hintDir);
        const parentW = new THREE.Quaternion();
        upper.parent.getWorldQuaternion(parentW);
        const localTwist = parentW.clone().invert().multiply(twistQ).multiply(parentW);
        upper.quaternion.premultiply(localTwist);
      }
    }
  }

  update(dt, poseName, timeSec) {
    this.applyPosePreset(poseName, timeSec);
    const alpha = Math.min(1, dt * 11);

    for (const [name, target] of this.targetRotDeg.entries()) {
      const cur = this.currentRotDeg.get(name) || [0, 0, 0];
      cur[0] += (target[0] - cur[0]) * alpha;
      cur[1] += (target[1] - cur[1]) * alpha;
      cur[2] += (target[2] - cur[2]) * alpha;
      this.currentRotDeg.set(name, cur);
      this.setBoneAnatomical(name, cur[0], cur[1], cur[2]);
    }

    // Smooth hip root translation
    const hips = this.bones.get('mixamorigHips');
    const restHipPos = this.restLocalPos.get('mixamorigHips');
    if (hips && restHipPos) {
      const tgtY = restHipPos.y + this.hipsOffsetY;
      const tgtZ = restHipPos.z + this.hipsOffsetZ;
      hips.position.y += (tgtY - hips.position.y) * alpha;
      hips.position.z += (tgtZ - hips.position.z) * alpha;
    }

    if (this.ikEnabled) {
      this.solveTwoBoneIK('mixamorigLeftArm', 'mixamorigLeftForeArm', 'mixamorigLeftHand', this.ikTargets.leftHand, new THREE.Vector3(0.4, 1.1, -0.4));
      this.solveTwoBoneIK('mixamorigRightArm', 'mixamorigRightForeArm', 'mixamorigRightHand', this.ikTargets.rightHand, new THREE.Vector3(-0.4, 1.1, -0.4));
      this.solveTwoBoneIK('mixamorigLeftUpLeg', 'mixamorigLeftLeg', 'mixamorigLeftFoot', this.ikTargets.leftFoot, new THREE.Vector3(0.15, 0.5, 0.6));
      this.solveTwoBoneIK('mixamorigRightUpLeg', 'mixamorigRightLeg', 'mixamorigRightFoot', this.ikTargets.rightFoot, new THREE.Vector3(-0.15, 0.5, 0.6));
    }

    this.root.updateMatrixWorld(true);
  }
}
