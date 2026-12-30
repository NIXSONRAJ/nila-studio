import * as THREE from 'three/webgpu';

export const EXPRESSION_PRESETS = {
  shySmile: {
    mouthSmileLeft: 0.44,
    mouthSmileRight: 0.36,
    mouthDimpleLeft: 0.22,
    mouthDimpleRight: 0.18,
    cheekSquintLeft: 0.24,
    cheekSquintRight: 0.20,
    eyeSquintLeft: 0.18,
    eyeSquintRight: 0.16,
    browInnerUp: 0.12,
    jawOpen: 0.03,
    tongueOut: 0.0,
    mouthPucker: 0.0,
    eyeBlinkLeft: 0.0,
    eyeBlinkRight: 0.0,
  },
  warmLaugh: {
    mouthSmileLeft: 0.78,
    mouthSmileRight: 0.76,
    jawOpen: 0.28,
    cheekSquintLeft: 0.48,
    cheekSquintRight: 0.46,
    eyeSquintLeft: 0.34,
    eyeSquintRight: 0.34,
    mouthUpperUpLeft: 0.16,
    mouthUpperUpRight: 0.16,
    tongueOut: 0.0,
    mouthPucker: 0.0,
    eyeBlinkLeft: 0.0,
    eyeBlinkRight: 0.0,
  },
  playfulWink: {
    mouthSmileLeft: 0.56,
    mouthSmileRight: 0.28,
    eyeBlinkLeft: 0.92,
    eyeBlinkRight: 0.04,
    cheekSquintLeft: 0.52,
    browOuterUpRight: 0.28,
    jawOpen: 0.05,
    tongueOut: 0.0,
    mouthPucker: 0.08,
  },
  tonguePlay: {
    jawOpen: 0.56,
    tongueOut: 1.0,
    mouthSmileLeft: 0.48,
    mouthSmileRight: 0.42,
    eyeWideLeft: 0.18,
    eyeWideRight: 0.18,
    mouthPucker: 0.0,
    eyeBlinkLeft: 0.0,
    eyeBlinkRight: 0.0,
  },
  neutral: {
    mouthSmileLeft: 0.0,
    mouthSmileRight: 0.0,
    jawOpen: 0.0,
    tongueOut: 0.0,
    mouthPucker: 0.0,
    cheekSquintLeft: 0.0,
    cheekSquintRight: 0.0,
    eyeSquintLeft: 0.0,
    eyeSquintRight: 0.0,
    browInnerUp: 0.0,
    browOuterUpRight: 0.0,
    eyeBlinkLeft: 0.0,
    eyeBlinkRight: 0.0,
  },
};

const _vTmp1 = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _nTmp = new THREE.Vector3();

export class MorphSystem {
  constructor(root, rig, softUniforms = null) {
    this.root = root;
    this.rig = rig;
    this.softUniforms = softUniforms;
    this.morphMeshes = [];
    this.bodyMesh = null;

    this.bodyParams = {
      heightCm: 166,
      waistPinch: 0.20,
      hipWidth: 0.25,
      thighFullness: 0.25,
      gluteFlow: 0.25,
      bustVolume: 0.15,
      shoulders: 0.0,
      muscleTone: 0.45,
    };

    this.faceParams = {
      smile: 0.42,
      jawOpen: 0.03,
      pucker: 0.0,
      tongueOut: 0.0,
      browRaise: 0.12,
      blink: 0.0,
      gazeX: 0.0,
      gazeY: 0.0,
    };

    this.garmentPhysics = {
      sportsBraLift: 0.0,
      normalBraDrop: 0.0,
      leggingsLift: 0.0,
      shortsFold: 0.0,
      waistbandIndent: 0.35,
      chestSupport: 0.4,
      gluteSupport: 0.2,
    };

    this.softTissueEnabled = true;
    this.autonomousEnabled = true;
    this.jiggleGain = 1.0;

    // 3D damped spring oscillators for genuine visible secondary soft-tissue motion
    this.chestDisp = 0;
    this.chestVel = 0;
    this.gluteDisp = 0;
    this.gluteVel = 0;
    this.chestVec = new THREE.Vector3();
    this.chestVelVec = new THREE.Vector3();
    this.gluteVec = new THREE.Vector3();
    this.gluteVelVec = new THREE.Vector3();
    this.thighVec = new THREE.Vector3();
    this.thighVelVec = new THREE.Vector3();

    this.prevChestWorld = new THREE.Vector3();
    this.prevHipsWorld = new THREE.Vector3();
    this.prevChestVel = new THREE.Vector3();
    this.prevHipsVel = new THREE.Vector3();
    this.initializedSprings = false;
    this.touchBounce = 0;

    // Interactive pointer localized skin poke / stretch / elastic rebound
    this.touchGrabActive = false;
    this.touchOriginLocal = new THREE.Vector3(0, 1.2, 0.14);
    this.touchNormalLocal = new THREE.Vector3(0, 0, 1);
    this.touchDragTargetLocal = new THREE.Vector3();
    this.touchDispLocal = new THREE.Vector3();
    this.touchVelLocal = new THREE.Vector3();
    this.touchRadius = 0.115;

    this.blinkTimer = 2.4;
    this.blinkState = 0;

    this._collectMeshes();
    this.applyExpressionPreset('shySmile');
  }

  _collectMeshes() {
    let maxH = 0;
    this.root.traverse((obj) => {
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this.morphMeshes.push(obj);
        const normName = obj.name.toLowerCase().replace(/[_-]+/g, ' ');
        if (normName.includes('fitted body')) {
          this.bodyMesh = obj;
        } else if (obj.isSkinnedMesh) {
          obj.geometry.computeBoundingBox();
          const h = obj.geometry.boundingBox
            ? obj.geometry.boundingBox.max.y - obj.geometry.boundingBox.min.y
            : 0;
          if (h > maxH) {
            maxH = h;
            this.bodyMesh = obj;
          }
        }
      }
    });
  }

  setMorph(name, val) {
    const v = Math.max(-0.5, Math.min(1.6, val));
    for (const mesh of this.morphMeshes) {
      const idx = mesh.morphTargetDictionary[name];
      if (idx !== undefined) {
        mesh.morphTargetInfluences[idx] = v;
      }
    }
  }

  applyExpressionPreset(presetName) {
    const preset = EXPRESSION_PRESETS[presetName] || EXPRESSION_PRESETS.shySmile;
    for (const mesh of this.morphMeshes) {
      for (const [key, idx] of Object.entries(mesh.morphTargetDictionary)) {
        if (!key.startsWith('body_') && !key.startsWith('phys_')) {
          mesh.morphTargetInfluences[idx] = 0;
        }
      }
    }
    for (const [k, v] of Object.entries(preset)) {
      this.setMorph(k, v);
    }
    this.faceParams.smile = ((preset.mouthSmileLeft ?? 0) + (preset.mouthSmileRight ?? 0)) * 0.5;
    this.faceParams.jawOpen = preset.jawOpen ?? 0;
    this.faceParams.pucker = preset.mouthPucker ?? 0;
    this.faceParams.tongueOut = preset.tongueOut ?? 0;
    this.faceParams.browRaise = preset.browInnerUp ?? 0;
    this.faceParams.blink = preset.eyeBlinkLeft ?? 0;
  }

  startSkinTouch(worldPoint, worldNormal, zone = 'body') {
    this.root.updateMatrixWorld(true);
    this.touchOriginLocal.copy(worldPoint);
    this.root.worldToLocal(this.touchOriginLocal);

    if (worldNormal) {
      const invMat = new THREE.Matrix3().getNormalMatrix(this.root.matrixWorld).invert();
      this.touchNormalLocal.copy(worldNormal).applyMatrix3(invMat).normalize();
    } else {
      this.touchNormalLocal.set(0, 0, 1);
    }

    this.touchRadius = zone === 'face' || zone === 'cheek' ? 0.055 : zone === 'chest' ? 0.095 : 0.125;
    this.touchGrabActive = true;
    // Initial gentle tactile indentation when finger touches skin
    this.touchDragTargetLocal.copy(this.touchNormalLocal).multiplyScalar(-0.018 * Math.max(0.45, this.jiggleGain));
    this.setTouchImpulse(zone, 1.0);
  }

  moveSkinTouch(worldDragDelta) {
    if (!this.touchGrabActive) return;
    this.root.updateMatrixWorld(true);
    const invLinear = new THREE.Matrix3().setFromMatrix4(this.root.matrixWorld).invert();
    const localDelta = _vTmp1.copy(worldDragDelta).applyMatrix3(invLinear);
    // Keep soft-tissue stretch anatomically plausible (up to ~4.2cm localized pull / indent)
    const maxPull = 0.042;
    if (localDelta.length() > maxPull) {
      localDelta.setLength(maxPull);
    }
    this.touchDragTargetLocal.copy(localDelta).addScaledVector(this.touchNormalLocal, -0.010);
  }

  endSkinTouch() {
    if (!this.touchGrabActive) return;
    this.touchGrabActive = false;
    // Add crisp elastic snap impulse opposite to current pull for authentic wobble
    this.touchVelLocal.addScaledVector(this.touchDispLocal, -12.5);
  }

  setTouchImpulse(zone, strength = 0.95) {
    const g = strength * Math.max(0.3, this.jiggleGain);
    if (zone === 'chest') {
      this.chestVel -= g * 4.5;
      this.chestVelVec.y -= 0.16 * g;
      this.chestVelVec.z += 0.14 * g;
      this.chestVelVec.x += (Math.random() - 0.5) * 0.12 * g;
    } else if (zone === 'glute' || zone === 'hips') {
      this.gluteVel -= g * 4.8;
      this.gluteVelVec.y -= 0.18 * g;
      this.gluteVelVec.z -= 0.16 * g;
      this.gluteVelVec.x += (Math.random() - 0.5) * 0.14 * g;
    } else if (zone === 'thigh') {
      this.gluteVel -= g * 3.4;
      this.thighVelVec.y -= 0.16 * g;
      this.thighVelVec.x += (Math.random() - 0.5) * 0.14 * g;
    } else {
      this.touchBounce = Math.min(1, this.touchBounce + g * 0.65);
    }
  }

  computeMeasurements() {
    const hScale = this.bodyParams.heightCm / 164.3;
    const bust = Math.round((87.5 + this.bodyParams.bustVolume * 9.5) * (0.94 + 0.06 * hScale));
    const waist = Math.round((61.5 - this.bodyParams.waistPinch * 6.8) * (0.95 + 0.05 * hScale));
    const hips = Math.round((96.0 + this.bodyParams.hipWidth * 10.5 + this.bodyParams.gluteFlow * 3.5) * (0.95 + 0.05 * hScale));
    const thigh = Math.round((59.0 + this.bodyParams.thighFullness * 7.8) * (0.95 + 0.05 * hScale));
    const whr = +(waist / Math.max(1, hips)).toFixed(2);
    return {
      heightCm: Math.round(this.bodyParams.heightCm),
      bustCm: bust,
      waistCm: waist,
      hipsCm: hips,
      thighCm: thigh,
      whr,
      heightScale: hScale,
    };
  }

  update(dt, timeSec, poseName) {
    // 1. Apply height scale
    const hScale = this.bodyParams.heightCm / 164.3;
    this.root.scale.setScalar(hScale);

    // 2. Apply anatomical proportion morphs
    this.setMorph('body_waist_pinch', this.bodyParams.waistPinch);
    this.setMorph('body_hip_width', this.bodyParams.hipWidth);
    this.setMorph('body_thigh_fullness', this.bodyParams.thighFullness);
    this.setMorph('body_glute_flow', this.bodyParams.gluteFlow);
    this.setMorph('body_bust_volume', this.bodyParams.bustVolume);
    this.setMorph('body_shoulders', this.bodyParams.shoulders);
    this.setMorph('body_muscle_tone', this.bodyParams.muscleTone);

    // 3. Multi-axis Soft-Tissue spring oscillators driven by live 3D skeleton acceleration
    const chestWorld = this.rig.getBoneWorldPosition('mixamorigSpine2', _vTmp1);
    const hipsWorld = this.rig.getBoneWorldPosition('mixamorigHips', _vTmp2);

    const cDt = Math.min(0.035, Math.max(0.002, dt));
    if (!this.initializedSprings) {
      this.prevChestWorld.copy(chestWorld);
      this.prevHipsWorld.copy(hipsWorld);
      this.initializedSprings = true;
    } else {
      const chestVelW = _nTmp.copy(chestWorld).sub(this.prevChestWorld).divideScalar(cDt);
      const chestAccW = chestVelW.clone().sub(this.prevChestVel).divideScalar(cDt);
      this.prevChestVel.copy(chestVelW);
      this.prevChestWorld.copy(chestWorld);

      const hipsVelW = hipsWorld.clone().sub(this.prevHipsWorld).divideScalar(cDt);
      const hipsAccW = hipsVelW.clone().sub(this.prevHipsVel).divideScalar(cDt);
      this.prevHipsVel.copy(hipsVelW);
      this.prevHipsWorld.copy(hipsWorld);

      if (this.softTissueEnabled) {
        const chestDamp = 1.0 - Math.min(0.84, this.garmentPhysics.chestSupport * 0.88);
        const gluteDamp = 1.0 - Math.min(0.78, this.garmentPhysics.gluteSupport * 0.82);

        // Morph bounce scalar (for sports_bra_lift / normal_bra_drop / glute_fold morph modulation)
        const kScalar = 52;
        const dScalar = 5.4;
        const fChestS = -THREE.MathUtils.clamp(chestAccW.y, -28, 28) * 0.85 * chestDamp * this.jiggleGain - kScalar * this.chestDisp - dScalar * this.chestVel;
        this.chestVel += fChestS * cDt;
        this.chestDisp = THREE.MathUtils.clamp(this.chestDisp + this.chestVel * cDt, -0.75, 0.75);

        const fGluteS = -THREE.MathUtils.clamp(hipsAccW.y, -28, 28) * 0.95 * gluteDamp * this.jiggleGain - 46 * this.gluteDisp - 5.0 * this.gluteVel;
        this.gluteVel += fGluteS * cDt;
        this.gluteDisp = THREE.MathUtils.clamp(this.gluteDisp + this.gluteVel * cDt, -0.80, 0.80);

        // 3D volumetric inertia vectors (meters in character local space!)
        const accGainC = 0.011 * chestDamp * this.jiggleGain;
        const k3 = 82;
        const d3 = 6.2;
        const txC = THREE.MathUtils.clamp(-chestAccW.x * accGainC, -0.022, 0.022);
        const tyC = THREE.MathUtils.clamp(-chestAccW.y * accGainC - 0.004 * (1 - chestDamp), -0.025, 0.025);
        const tzC = THREE.MathUtils.clamp(-chestAccW.z * accGainC, -0.020, 0.020);
        this.chestVelVec.x += ((txC - this.chestVec.x) * k3 - this.chestVelVec.x * d3) * cDt;
        this.chestVelVec.y += ((tyC - this.chestVec.y) * k3 - this.chestVelVec.y * d3) * cDt;
        this.chestVelVec.z += ((tzC - this.chestVec.z) * k3 - this.chestVelVec.z * d3) * cDt;
        this.chestVec.addScaledVector(this.chestVelVec, cDt);

        const accGainG = 0.013 * gluteDamp * this.jiggleGain;
        const k3g = 68;
        const d3g = 5.6;
        const txG = THREE.MathUtils.clamp(-hipsAccW.x * accGainG, -0.024, 0.024);
        const tyG = THREE.MathUtils.clamp(-hipsAccW.y * accGainG, -0.028, 0.028);
        const tzG = THREE.MathUtils.clamp(-hipsAccW.z * accGainG, -0.022, 0.022);
        this.gluteVelVec.x += ((txG - this.gluteVec.x) * k3g - this.gluteVelVec.x * d3g) * cDt;
        this.gluteVelVec.y += ((tyG - this.gluteVec.y) * k3g - this.gluteVelVec.y * d3g) * cDt;
        this.gluteVelVec.z += ((tzG - this.gluteVec.z) * k3g - this.gluteVelVec.z * d3g) * cDt;
        this.gluteVec.addScaledVector(this.gluteVelVec, cDt);

        const k3t = 62;
        const d3t = 6.0;
        const txT = THREE.MathUtils.clamp(-hipsAccW.x * 0.010 * this.jiggleGain, -0.018, 0.018);
        const tyT = THREE.MathUtils.clamp(-hipsAccW.y * 0.010 * this.jiggleGain, -0.020, 0.020);
        const tzT = THREE.MathUtils.clamp(-hipsAccW.z * 0.008 * this.jiggleGain, -0.018, 0.018);
        this.thighVelVec.x += ((txT - this.thighVec.x) * k3t - this.thighVelVec.x * d3t) * cDt;
        this.thighVelVec.y += ((tyT - this.thighVec.y) * k3t - this.thighVelVec.y * d3t) * cDt;
        this.thighVelVec.z += ((tzT - this.thighVec.z) * k3t - this.thighVelVec.z * d3t) * cDt;
        this.thighVec.addScaledVector(this.thighVelVec, cDt);
      } else {
        this.chestDisp *= 0.85;
        this.gluteDisp *= 0.85;
        this.chestVec.multiplyScalar(0.85);
        this.gluteVec.multiplyScalar(0.85);
        this.thighVec.multiplyScalar(0.85);
      }
    }

    // 3B. Localized Touch Spring Physics (under-damped wobble after pointer pull/poke)
    if (this.touchGrabActive) {
      this.touchDispLocal.lerp(this.touchDragTargetLocal, Math.min(1, cDt * 18));
      this.touchVelLocal.multiplyScalar(0.7);
    } else {
      const kTouch = 145;
      const dTouch = 6.8;
      this.touchVelLocal.x += (-this.touchDispLocal.x * kTouch - this.touchVelLocal.x * dTouch) * cDt;
      this.touchVelLocal.y += (-this.touchDispLocal.y * kTouch - this.touchVelLocal.y * dTouch) * cDt;
      this.touchVelLocal.z += (-this.touchDispLocal.z * kTouch - this.touchVelLocal.z * dTouch) * cDt;
      this.touchDispLocal.addScaledVector(this.touchVelLocal, cDt);
    }

    // Sync GPU TSL Soft-Body Uniforms with exact live skeleton anatomical centers
    if (this.softUniforms) {
      this.root.updateMatrixWorld(true);
      const boneOffsetToLocal = (boneName, baseWorld, dx, dy, dz, out) => {
        out.set(dx * hScale, dy * hScale, dz * hScale);
        const bone = this.rig.getBone(boneName);
        const restQ = this.rig.restWorldQuats?.get(boneName);
        if (bone && restQ) {
          const curQ = bone.getWorldQuaternion(new THREE.Quaternion());
          const invRest = new THREE.Quaternion(-restQ.x, -restQ.y, -restQ.z, restQ.w);
          curQ.multiply(invRest);
          out.applyQuaternion(curQ);
        }
        out.add(baseWorld);
        return this.root.worldToLocal(out);
      };

      const chestC = boneOffsetToLocal('mixamorigSpine2', chestWorld, 0, -0.03, 0.11, new THREE.Vector3());
      const gluteC = boneOffsetToLocal('mixamorigHips', hipsWorld, 0, -0.055, -0.095, new THREE.Vector3());
      const thighC = boneOffsetToLocal('mixamorigHips', hipsWorld, 0, -0.23, 0.0, new THREE.Vector3());

      this.softUniforms.chestCenter.value.copy(chestC);
      this.softUniforms.chestInertia.value.copy(this.chestVec);
      this.softUniforms.gluteCenter.value.copy(gluteC);
      this.softUniforms.gluteInertia.value.copy(this.gluteVec);
      this.softUniforms.thighCenter.value.copy(thighC);
      this.softUniforms.thighInertia.value.copy(this.thighVec);

      this.softUniforms.touchOrigin.value.copy(this.touchOriginLocal);
      this.softUniforms.touchNormal.value.copy(this.touchNormalLocal);
      this.softUniforms.touchDisp.value.copy(this.touchDispLocal);
      this.softUniforms.touchRadius.value = this.touchRadius;
    }

    this.touchBounce *= Math.exp(-cDt * 4);

    // 4. Garment-specific soft-tissue compression & lift + spring modulation
    this.setMorph('phys_sports_bra_lift', Math.max(0, this.garmentPhysics.sportsBraLift + this.chestDisp * 0.45));
    this.setMorph('phys_normal_bra_drop', Math.max(-0.35, this.garmentPhysics.normalBraDrop - this.chestDisp * 1.15));
    this.setMorph('phys_leggings_glute_lift', Math.max(0, this.garmentPhysics.leggingsLift + this.gluteDisp * 0.45));
    this.setMorph('phys_shorts_glute_fold', Math.max(-0.35, this.garmentPhysics.shortsFold - this.gluteDisp * 0.95));
    this.setMorph('phys_waistband_indent', this.garmentPhysics.waistbandIndent + this.touchBounce * 0.16);

    // 5. Breathing & Exertion flex
    const breathe = this.autonomousEnabled ? (0.5 + 0.5 * Math.sin(timeSec * 1.45)) * 0.58 : 0.1;
    this.setMorph('phys_breathe_expand', breathe);
    const activePose = ['run', 'jump', 'squat', 'stretch180'].includes(poseName) ? 0.72 : 0.12;
    this.setMorph('phys_exertion_flex', activePose);

    // 6. Face, Lips, Tongue & Blinking
    this.setMorph('mouthSmileLeft', this.faceParams.smile * 1.04);
    this.setMorph('mouthSmileRight', this.faceParams.smile * 0.92);
    this.setMorph('jawOpen', this.faceParams.jawOpen);
    this.setMorph('mouthPucker', this.faceParams.pucker);
    this.setMorph('tongueOut', this.faceParams.tongueOut);
    this.setMorph('browInnerUp', this.faceParams.browRaise);

    if (this.autonomousEnabled) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkState = 1.0;
        this.blinkTimer = 2.8 + Math.random() * 2.5;
      }
      this.blinkState = Math.max(0, this.blinkState - dt * 7.5);
    } else {
      this.blinkState = 0;
    }
    const blinkVal = Math.max(this.faceParams.blink, Math.sin(this.blinkState * Math.PI));
    this.setMorph('eyeBlinkLeft', blinkVal);
    this.setMorph('eyeBlinkRight', blinkVal);

    const gx = this.faceParams.gazeX;
    const gy = this.faceParams.gazeY;
    this.setMorph('eyeLookOutLeft', Math.max(0, gx));
    this.setMorph('eyeLookInRight', Math.max(0, gx));
    this.setMorph('eyeLookInLeft', Math.max(0, -gx));
    this.setMorph('eyeLookOutRight', Math.max(0, -gx));
    this.setMorph('eyeLookUpLeft', Math.max(0, gy));
    this.setMorph('eyeLookUpRight', Math.max(0, gy));
    this.setMorph('eyeLookDownLeft', Math.max(0, -gy));
    this.setMorph('eyeLookDownRight', Math.max(0, -gy));
  }
}
