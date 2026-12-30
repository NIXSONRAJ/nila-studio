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

export class MorphSystem {
  constructor(root, rig) {
    this.root = root;
    this.rig = rig;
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

    // Damped harmonic oscillators for secondary soft-body bounce
    this.chestDisp = 0;
    this.chestVel = 0;
    this.gluteDisp = 0;
    this.gluteVel = 0;
    this.prevChestPos = new THREE.Vector3();
    this.prevHipsPos = new THREE.Vector3();
    this.prevChestVelY = 0;
    this.prevHipsVelY = 0;
    this.initializedSprings = false;
    this.touchBounce = 0;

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
    const v = Math.max(-0.5, Math.min(1.5, val));
    for (const mesh of this.morphMeshes) {
      const idx = mesh.morphTargetDictionary[name];
      if (idx !== undefined) {
        mesh.morphTargetInfluences[idx] = v;
      }
    }
  }

  applyExpressionPreset(presetName) {
    const preset = EXPRESSION_PRESETS[presetName] || EXPRESSION_PRESETS.shySmile;
    // Zero common ARKit face keys first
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

  setTouchImpulse(zone, strength = 0.85) {
    if (zone === 'chest') {
      this.chestVel -= strength * 0.65;
    } else if (zone === 'glute' || zone === 'thigh' || zone === 'hips') {
      this.gluteVel -= strength * 0.72;
    } else {
      this.touchBounce = Math.min(1, this.touchBounce + strength * 0.5);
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

    // 3. Soft-tissue spring oscillator driven by skeleton acceleration
    const chestPos = this.rig.getBoneWorldPosition('mixamorigSpine2', new THREE.Vector3());
    const hipsPos = this.rig.getBoneWorldPosition('mixamorigHips', new THREE.Vector3());

    if (!this.initializedSprings) {
      this.prevChestPos.copy(chestPos);
      this.prevHipsPos.copy(hipsPos);
      this.initializedSprings = true;
    } else if (dt > 1e-4) {
      const chestVelY = (chestPos.y - this.prevChestPos.y) / dt;
      const hipsVelY = (hipsPos.y - this.prevHipsPos.y) / dt;
      const chestAccelY = (chestVelY - this.prevChestVelY) / dt;
      const hipsAccelY = (hipsVelY - this.prevHipsVelY) / dt;
      this.prevChestVelY = chestVelY;
      this.prevHipsVelY = hipsVelY;
      this.prevChestPos.copy(chestPos);
      this.prevHipsPos.copy(hipsPos);

      if (this.softTissueEnabled) {
        const chestDamp = 1.0 - Math.min(0.82, this.garmentPhysics.chestSupport * 0.85);
        const gluteDamp = 1.0 - Math.min(0.75, this.garmentPhysics.gluteSupport * 0.78);

        const kChest = 115;
        const cChest = 11.5;
        const forceChest = -chestAccelY * 0.045 * chestDamp * this.jiggleGain - kChest * this.chestDisp - cChest * this.chestVel;
        this.chestVel += forceChest * dt;
        this.chestDisp = Math.max(-0.55, Math.min(0.55, this.chestDisp + this.chestVel * dt));

        const kGlute = 95;
        const cGlute = 10.5;
        const forceGlute = -hipsAccelY * 0.055 * gluteDamp * this.jiggleGain - kGlute * this.gluteDisp - cGlute * this.gluteVel;
        this.gluteVel += forceGlute * dt;
        this.gluteDisp = Math.max(-0.6, Math.min(0.6, this.gluteDisp + this.gluteVel * dt));
      } else {
        this.chestDisp *= 0.85;
        this.gluteDisp *= 0.85;
      }
    }

    this.touchBounce *= Math.exp(-dt * 4);

    // 4. Garment-specific soft-tissue compression & lift + spring modulation
    this.setMorph('phys_sports_bra_lift', Math.max(0, this.garmentPhysics.sportsBraLift + this.chestDisp * 0.35));
    this.setMorph('phys_normal_bra_drop', Math.max(0, this.garmentPhysics.normalBraDrop - this.chestDisp * 0.95));
    this.setMorph('phys_leggings_glute_lift', Math.max(0, this.garmentPhysics.leggingsLift + this.gluteDisp * 0.38));
    this.setMorph('phys_shorts_glute_fold', Math.max(0, this.garmentPhysics.shortsFold - this.gluteDisp * 0.75));
    this.setMorph('phys_waistband_indent', this.garmentPhysics.waistbandIndent + this.touchBounce * 0.12);

    // 5. Breathing & Exertion flex
    const breathe = this.autonomousEnabled ? (0.5 + 0.5 * Math.sin(timeSec * 1.45)) * 0.55 : 0.1;
    this.setMorph('phys_breathe_expand', breathe);
    const activePose = ['run', 'jump', 'squat', 'stretch180'].includes(poseName) ? 0.65 : 0.1;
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
