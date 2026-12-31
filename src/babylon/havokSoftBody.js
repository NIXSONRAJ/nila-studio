import HavokPhysics from "@babylonjs/havok";
import havokWasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import {
  HavokPlugin,
  Physics6DoFConstraint,
  PhysicsBody,
  PhysicsConstraintAxis,
  PhysicsMotionType,
  PhysicsPrestepType,
  PhysicsShapeBox,
  PhysicsShapeCapsule,
  PhysicsShapeSphere,
  Quaternion,
  TransformNode,
  Vector3,
} from "@babylonjs/core";

function fromUnitVectorsToRef(fromVec, toVec, result) {
  const dot = Vector3.Dot(fromVec, toVec);
  if (dot >= 0.999999) {
    result.copyFromFloats(0, 0, 0, 1);
    return result;
  }
  if (dot <= -0.999999) {
    const tmp = Vector3.Cross(Vector3.Right(), fromVec);
    if (tmp.lengthSquared() < 1e-6) Vector3.CrossToRef(Vector3.Forward(), fromVec, tmp);
    tmp.normalize();
    return Quaternion.RotationAxisToRef(tmp, Math.PI, result);
  }
  const axis = Vector3.Cross(fromVec, toVec);
  const s = Math.sqrt((1 + dot) * 2);
  const invs = 1 / s;
  result.copyFromFloats(axis.x * invs, axis.y * invs, axis.z * invs, s * 0.5);
  result.normalize();
  return result;
}

const COLLIDER_SPECS = [
  { name: "pelvis", boneA: "mixamorigHips", offsetA: [0, -0.02, 0.0], offsetB: [0, 0.08, 0.0], radius: 0.145 },
  { name: "gluteL", boneA: "mixamorigHips", offsetA: [0.085, -0.075, -0.068], offsetB: [0.085, -0.035, -0.088], radius: 0.095 },
  { name: "gluteR", boneA: "mixamorigHips", offsetA: [-0.085, -0.075, -0.068], offsetB: [-0.085, -0.035, -0.088], radius: 0.095 },
  { name: "waist", boneA: "mixamorigSpine", offsetA: [0, -0.04, 0], offsetB: [0, 0.09, 0.01], radius: 0.105 },
  { name: "chest", boneA: "mixamorigSpine2", offsetA: [0, -0.06, 0.01], offsetB: [0, 0.11, 0.01], radius: 0.135 },
  { name: "head", boneA: "mixamorigHead", offsetA: [0, 0.02, 0], offsetB: [0, 0.14, 0.01], radius: 0.105 },
  { name: "thighL", boneA: "mixamorigLeftUpLeg", boneB: "mixamorigLeftLeg", radius: 0.092 },
  { name: "thighR", boneA: "mixamorigRightUpLeg", boneB: "mixamorigRightLeg", radius: 0.092 },
  { name: "shinL", boneA: "mixamorigLeftLeg", boneB: "mixamorigLeftFoot", radius: 0.058 },
  { name: "shinR", boneA: "mixamorigRightLeg", boneB: "mixamorigRightFoot", radius: 0.058 },
  { name: "armL", boneA: "mixamorigLeftArm", boneB: "mixamorigLeftForeArm", radius: 0.052 },
  { name: "armR", boneA: "mixamorigRightArm", boneB: "mixamorigRightForeArm", radius: 0.052 },
  { name: "forearmL", boneA: "mixamorigLeftForeArm", boneB: "mixamorigLeftHand", radius: 0.042 },
  { name: "forearmR", boneA: "mixamorigRightForeArm", boneB: "mixamorigRightHand", radius: 0.042 },
];

// Full-body subcutaneous adipose & soft-tissue spring nodes (15 independent anatomical zones)
const SOFT_NODE_SPECS = [
  { id: "bustL", bone: "mixamorigSpine2", localOffset: [0.086, 0.012, 0.132], mass: 0.46, baseStiffness: 118, baseDamping: 4.8, compliance: 0.98 },
  { id: "bustR", bone: "mixamorigSpine2", localOffset: [-0.086, 0.012, 0.132], mass: 0.46, baseStiffness: 118, baseDamping: 4.8, compliance: 0.98 },
  { id: "gluteL", bone: "mixamorigHips", localOffset: [0.088, -0.075, -0.108], mass: 0.72, baseStiffness: 108, baseDamping: 4.5, compliance: 0.98 },
  { id: "gluteR", bone: "mixamorigHips", localOffset: [-0.088, -0.075, -0.108], mass: 0.72, baseStiffness: 108, baseDamping: 4.5, compliance: 0.98 },
  { id: "thighL", bone: "mixamorigLeftUpLeg", localOffset: [0.015, -0.18, 0.02], mass: 0.64, baseStiffness: 130, baseDamping: 5.2, compliance: 0.90 },
  { id: "thighR", bone: "mixamorigRightUpLeg", localOffset: [-0.015, -0.18, 0.02], mass: 0.64, baseStiffness: 130, baseDamping: 5.2, compliance: 0.90 },
  { id: "hipL", bone: "mixamorigHips", localOffset: [0.165, -0.025, 0.005], mass: 0.48, baseStiffness: 142, baseDamping: 5.5, compliance: 0.82 },
  { id: "hipR", bone: "mixamorigHips", localOffset: [-0.165, -0.025, 0.005], mass: 0.48, baseStiffness: 142, baseDamping: 5.5, compliance: 0.82 },
  { id: "abdomen", bone: "mixamorigSpine", localOffset: [0.0, 0.025, 0.095], mass: 0.38, baseStiffness: 165, baseDamping: 6.2, compliance: 0.72 },
  { id: "tricepL", bone: "mixamorigLeftArm", localOffset: [0.055, -0.08, -0.028], mass: 0.28, baseStiffness: 182, baseDamping: 6.8, compliance: 0.64 },
  { id: "tricepR", bone: "mixamorigRightArm", localOffset: [-0.055, -0.08, -0.028], mass: 0.28, baseStiffness: 182, baseDamping: 6.8, compliance: 0.64 },
  { id: "calfL", bone: "mixamorigLeftLeg", localOffset: [0.01, -0.16, -0.035], mass: 0.34, baseStiffness: 195, baseDamping: 7.2, compliance: 0.56 },
  { id: "calfR", bone: "mixamorigRightLeg", localOffset: [-0.01, -0.16, -0.035], mass: 0.34, baseStiffness: 195, baseDamping: 7.2, compliance: 0.56 },
  { id: "cheekL", bone: "mixamorigHead", localOffset: [0.045, 0.055, 0.075], mass: 0.14, baseStiffness: 205, baseDamping: 7.5, compliance: 0.65 },
  { id: "cheekR", bone: "mixamorigHead", localOffset: [-0.045, 0.055, 0.075], mass: 0.14, baseStiffness: 205, baseDamping: 7.5, compliance: 0.65 },
];

/**
 * Evaluates anatomical subcutaneous fat softness (0.10 bony -> 1.00 thick adipose)
 * continuously across Nila's entire body coordinates.
 */
export function estimateRegionalCompliance(worldPt) {
  const x = Math.abs(worldPt.x);
  const y = worldPt.y;
  const z = worldPt.z;
  const gBand = (v, c, s) => Math.exp(-0.5 * ((v - c) / s) ** 2);

  const bust = gBand(y, 1.195, 0.058) * gBand(x, 0.085, 0.056) * (z > 0.04 ? 1 : 0.25) * 0.96;
  const glutes = gBand(y, 0.835, 0.078) * gBand(x, 0.088, 0.075) * (z < 0.0 ? 1 : 0.3) * 0.98;
  const hips = gBand(y, 0.865, 0.070) * gBand(x, 0.165, 0.055) * 0.86;
  const thighs = gBand(y, 0.665, 0.115) * (x < 0.20 ? 1 : 0.2) * 0.90;
  const belly = gBand(y, 0.995, 0.075) * (x < 0.14 ? 1 : 0.3) * (z > 0.02 ? 0.78 : 0.45);
  const triceps = gBand(y, 1.22, 0.085) * gBand(x, 0.22, 0.075) * 0.66;
  const calves = gBand(y, 0.32, 0.085) * (z < 0.02 ? 0.60 : 0.20);
  const cheeks = gBand(y, 1.515, 0.035) * gBand(x, 0.042, 0.028) * (z > 0.03 ? 0.68 : 0.2);

  // Stiff bony zones (shins, patella, clavicles, sternum, forehead, skull, hands/feet)
  const boneStiff = Math.max(
    gBand(y, 1.585, 0.042) * gBand(x, 0, 0.055) * 0.80, // forehead/brow
    gBand(y, 1.355, 0.025) * (x < 0.13 ? 0.78 : 0.2),   // clavicle ridge
    gBand(y, 0.468, 0.035) * (z > 0.02 ? 0.82 : 0.2),   // kneecap
    gBand(y, 0.28, 0.12) * (z > 0.025 ? 0.85 : 0.15)    // anterior shin bone
  );

  const soft = Math.max(0.24, bust, glutes, hips, thighs, belly, triceps, calves, cheeks);
  return Math.max(0.12, Math.min(1.0, soft * (1.0 - boneStiff * 0.78)));
}

export class HavokBiomechPhysics {
  constructor(scene, biomechCtrl, uniformState) {
    this.scene = scene;
    this.ctrl = biomechCtrl;
    this.uniformState = uniformState;

    this.ready = false;
    this.havokPlugin = null;
    this.boneBodies = [];
    this.softNodes = [];
    this.colliderCapsules = [];

    this.softnessFactor = 1.0;
    this.touchRadius = 0.125;
    this.jiggleDamping = 0.85; // 0.3 very bouncy -> 1.6 firmer
    this.gestureMode = "pull";

    this.telemetry = {
      bustLY: 0,
      bustLZ: 0,
      bustRY: 0,
      bustRZ: 0,
      gluteLY: 0,
      gluteRY: 0,
      thighSway: 0,
      abdomenY: 0,
      hipL: 0,
      hipR: 0,
      tricep: 0,
      cheek: 0,
      touchForce: 0,
      touchCompliance: 0.9,
      touchZoneLabel: "Rest",
      gestureMode: "pull",
      bounceHz: 2.08,
      activeWaves: 0,
      boinkCount: 0,
      softNodesCount: 0,
      colliderCount: 0,
      natupy: {
        condition: "sports",
        n3MmL: [0, 0, 0],
        n3MmR: [0, 0, 0],
        maxAmpMm: 0,
        armSwing: 0,
        liftVsNoneMm: 9.6,
      },
    };
    this.natupy = null;

    // 4-slot independent underdamped 3D spring wave bank (Booboink-style multi-zone grab & boink)
    this._waves = Array.from({ length: 4 }, (_, i) => ({
      id: i,
      active: false,
      anchor: new Vector3(0, 1.15, 0.18),
      normal: new Vector3(0, 0, 1),
      radius: 0.125,
      compliance: 0.9,
      targetDisp: new Vector3(),
      disp: new Vector3(),
      vel: new Vector3(),
      pressTarget: 0,
      press: 0,
      pressVel: 0,
      energy: 0,
    }));
    this._mark = { pos: new Vector3(0, 1.15, 0.25), radius: 0.08, alpha: 0 };
    this._nextSlot = 0;
    this._activeWave = null;
    this._lastClient = null;
  }

  attachNatuPy(solver) {
    this.natupy = solver;
    if (this.natupy && this.ctrl?.garmentType) {
      this.natupy.setCondition(this.ctrl.garmentType);
    }
  }

  async init() {
    const havokInstance = await HavokPhysics({
      locateFile: (file) => (file.endsWith(".wasm") ? havokWasmUrl : file),
    });
    this.havokPlugin = new HavokPlugin(true, havokInstance);
    const enabled = this.scene.enablePhysics(new Vector3(0, -9.81, 0), this.havokPlugin);
    if (!enabled) {
      throw new Error("Babylon scene.enablePhysics(HavokPlugin) returned false");
    }

    const floorNode = new TransformNode("HavokFloorNode", this.scene);
    floorNode.position.set(0, -0.05, 0);
    const floorBody = new PhysicsBody(floorNode, PhysicsMotionType.STATIC, false, this.scene);
    const floorShape = new PhysicsShapeBox(
      Vector3.Zero(),
      Quaternion.Identity(),
      new Vector3(10, 0.1, 10),
      this.scene
    );
    floorShape.filterMembershipMask = 2;
    floorShape.filterCollideMask = 1;
    floorBody.shape = floorShape;

    this._buildSkeletonColliders();
    this._buildSoftTissueNodes();

    this.ready = true;
    this.telemetry.softNodesCount = this.softNodes.length;
    this.telemetry.colliderCount = this.boneBodies.length;
    return true;
  }

  _buildSkeletonColliders() {
    const tmpA = new Vector3();
    const tmpB = new Vector3();

    for (const spec of COLLIDER_SPECS) {
      const tnA = this.ctrl.tnByName.get(spec.boneA);
      if (!tnA) continue;
      tnA.computeWorldMatrix(true);

      let pA = tnA.absolutePosition.clone();
      let pB = pA.add(new Vector3(0, 0.12, 0));

      if (spec.boneB) {
        const tnB = this.ctrl.tnByName.get(spec.boneB);
        if (tnB) {
          tnB.computeWorldMatrix(true);
          pB = tnB.absolutePosition.clone();
        }
      } else {
        pA = tnA.absolutePosition.add(new Vector3(...spec.offsetA));
        pB = tnA.absolutePosition.add(new Vector3(...spec.offsetB));
      }

      const mid = pA.add(pB).scale(0.5);
      const len = Math.max(0.04, Vector3.Distance(pA, pB));
      const dir = pB.subtract(pA).normalize();

      const colNode = new TransformNode(`Col_${spec.name}`, this.scene);
      colNode.position.copyFrom(mid);

      const body = new PhysicsBody(colNode, PhysicsMotionType.ANIMATED, false, this.scene);
      body.setPrestepType(PhysicsPrestepType.TELEPORT);

      const half = Math.max(0.015, len * 0.44);
      const shape = new PhysicsShapeCapsule(
        new Vector3(0, -half, 0),
        new Vector3(0, half, 0),
        spec.radius,
        this.scene
      );
      shape.filterMembershipMask = 1;
      shape.filterCollideMask = 2;
      body.shape = shape;

      const qInit = fromUnitVectorsToRef(Vector3.Up(), dir, new Quaternion());
      colNode.rotationQuaternion = qInit;

      this.boneBodies.push({
        spec,
        tnA,
        tnB: spec.boneB ? this.ctrl.tnByName.get(spec.boneB) : null,
        colNode,
        body,
        pA: tmpA.clone(),
        pB: tmpB.clone(),
        radius: spec.radius,
        restDeltaLocalA: spec.offsetA ? new Vector3(...spec.offsetA) : Vector3.Zero(),
        restDeltaLocalB: spec.offsetB ? new Vector3(...spec.offsetB) : new Vector3(0, 0.14, 0),
      });
      this.colliderCapsules.push({
        name: spec.name,
        pA: pA.clone(),
        pB: pB.clone(),
        radius: spec.radius,
      });
    }
  }

  _buildSoftTissueNodes() {
    for (const spec of SOFT_NODE_SPECS) {
      const parentTn = this.ctrl.tnByName.get(spec.bone);
      if (!parentTn) continue;
      parentTn.computeWorldMatrix(true);

      const restBonePos = this.ctrl.restWorldPos.get(spec.bone) || parentTn.absolutePosition.clone();
      const targetWorldPos = restBonePos.add(new Vector3(...spec.localOffset));

      const anchorNode = new TransformNode(`Anchor_${spec.id}`, this.scene);
      anchorNode.position.copyFrom(targetWorldPos);
      anchorNode.rotationQuaternion = Quaternion.Identity();
      const anchorBody = new PhysicsBody(anchorNode, PhysicsMotionType.ANIMATED, false, this.scene);
      anchorBody.setPrestepType(PhysicsPrestepType.TELEPORT);
      const anchorShape = new PhysicsShapeSphere(Vector3.Zero(), 0.014, this.scene);
      anchorShape.filterMembershipMask = 8;
      anchorShape.filterCollideMask = 0;
      anchorBody.shape = anchorShape;

      const dynNode = new TransformNode(`SoftTissue_${spec.id}`, this.scene);
      dynNode.position.copyFrom(targetWorldPos);
      dynNode.rotationQuaternion = Quaternion.Identity();
      const dynBody = new PhysicsBody(dynNode, PhysicsMotionType.DYNAMIC, false, this.scene);
      const dynShape = new PhysicsShapeSphere(Vector3.Zero(), 0.038, this.scene);
      dynShape.filterMembershipMask = 4;
      dynShape.filterCollideMask = 0;
      dynBody.shape = dynShape;
      dynBody.setMassProperties({ mass: spec.mass });
      dynBody.setLinearDamping(1.9);
      dynBody.setAngularDamping(6.0);

      const boneInv = parentTn.getWorldMatrix().clone().invert();
      const localAnchorOffset = Vector3.TransformCoordinates(targetWorldPos, boneInv);

      const constraint = new Physics6DoFConstraint(
        {
          pivotA: Vector3.Zero(),
          pivotB: Vector3.Zero(),
          axisA: new Vector3(1, 0, 0),
          axisB: new Vector3(1, 0, 0),
          perpAxisA: new Vector3(0, 1, 0),
          perpAxisB: new Vector3(0, 1, 0),
          collision: false,
        },
        [
          { axis: PhysicsConstraintAxis.LINEAR_X, minLimit: -0.036, maxLimit: 0.036, stiffness: spec.baseStiffness, damping: spec.baseDamping },
          { axis: PhysicsConstraintAxis.LINEAR_Y, minLimit: -0.042, maxLimit: 0.042, stiffness: spec.baseStiffness * 1.04, damping: spec.baseDamping },
          { axis: PhysicsConstraintAxis.LINEAR_Z, minLimit: -0.042, maxLimit: 0.042, stiffness: spec.baseStiffness * 0.96, damping: spec.baseDamping },
          { axis: PhysicsConstraintAxis.ANGULAR_X, minLimit: 0, maxLimit: 0 },
          { axis: PhysicsConstraintAxis.ANGULAR_Y, minLimit: 0, maxLimit: 0 },
          { axis: PhysicsConstraintAxis.ANGULAR_Z, minLimit: 0, maxLimit: 0 },
        ],
        this.scene
      );
      anchorBody.addConstraint(dynBody, constraint);

      this.softNodes.push({
        spec,
        parentTn,
        localAnchorOffset,
        anchorNode,
        anchorBody,
        dynNode,
        dynBody,
        constraint,
        lastAnchorPos: targetWorldPos.clone(),
        relDisplacement: new Vector3(),
      });
    }
  }

  getColliderCapsules() {
    return this.colliderCapsules;
  }

  setSoftness(factor) {
    this.softnessFactor = Math.max(0.25, Math.min(2.2, factor));
    this.uniformState.optics.w = this.softnessFactor;
    if (this.natupy) {
      this.natupy.tune({ softness: 1.0 + Math.max(0, this.softnessFactor - 0.75) * 0.8 });
    }
  }

  setJiggleDamping(dampingFactor) {
    this.jiggleDamping = Math.max(0.25, Math.min(1.8, dampingFactor));
    if (this.natupy) {
      this.natupy.tune({ damping: Math.max(0.25, Math.min(1.0, this.jiggleDamping)) });
    }
  }

  setLigamentLaxity(laxity) {
    const val = Math.max(0.0, Math.min(1.0, Number(laxity) || 0));
    this.ligamentLaxity = val;
    this.telemetry.ligamentLaxity = val;
    if (this.natupy) {
      this.natupy.tune({ laxity: val });
    }
  }

  setGarmentSupport(support) {
    const val = Math.max(0.0, Math.min(1.0, Number(support) || 0));
    this.garmentSupport = val;
    this.telemetry.garmentSupport = val;
    if (this.natupy) {
      this.natupy.tune({ support: val });
    }
  }

  setCleavageGathering(gathering) {
    const val = Math.max(0.0, Math.min(1.0, Number(gathering) || 0));
    this.cleavageGathering = val;
    this.telemetry.cleavageGathering = val;
    if (this.natupy) {
      this.natupy.tune({ gathering: val });
    }
  }

  setGravityMode(mode) {
    const presets = {
      stand: [0, -9.80665, 0],
      supine: [0, 0, -9.80665],
      prone: [0, 0, 9.80665],
      zeroG: [0, 0, 0],
    };
    const key = presets[mode] ? mode : "stand";
    const g = presets[key];
    this.gravityMode = key;
    if (!this.gravityVec) this.gravityVec = new Vector3(g[0], g[1], g[2]);
    else this.gravityVec.set(g[0], g[1], g[2]);
    this.telemetry.gravityMode = key;
    try {
      const pe = this.scene?.getPhysicsEngine?.();
      if (pe?.setGravity) pe.setGravity(this.gravityVec);
    } catch {
      // Ignore if Havok plugin not ready
    }
    if (this.natupy?.setGravityMode) {
      this.natupy.setGravityMode(key);
    }
  }

  applyMotionAcceleration(ax, ay, az = 0) {
    const cx = Math.max(-18, Math.min(18, Number(ax) || 0));
    const cy = Math.max(-18, Math.min(18, Number(ay) || 0));
    const cz = Math.max(-18, Math.min(18, Number(az) || 0));
    if (Math.hypot(cx, cy, cz) < 0.04) return;
    const lax = this.ligamentLaxity ?? 0.42;
    const supDamp = 1.0 - (this.garmentSupport ?? 0.55) * 0.42;
    const gain = (0.72 + lax * 0.78) * Math.max(0.25, supDamp) * this.softnessFactor;
    if (this.natupy) {
      this.natupy.left.applyExternalImpulse([cx * gain * 0.08, cy * gain * 0.08, cz * gain * 0.08], 0.035);
      this.natupy.right.applyExternalImpulse([cx * gain * 0.08, cy * gain * 0.08, -cz * gain * 0.04], 0.035);
    }
    if (this.ready) {
      for (const sn of this.softNodes) {
        const c = sn.spec.compliance || 0.7;
        sn.dynBody.applyImpulse(new Vector3(cx * 0.06 * c * gain, cy * 0.06 * c * gain, cz * 0.05 * c * gain), sn.dynNode.position);
      }
    }
    for (let i = 0; i < 4; i++) {
      const s = this._waves[i];
      if (!s.active) {
        s.anchor.set(i % 2 === 0 ? 0.085 : -0.085, i < 2 ? 1.19 : 0.835, i < 2 ? 0.14 : -0.11);
        s.normal.set(0, 0, i < 2 ? 1 : -1);
        s.compliance = 0.92;
        s.radius = this.touchRadius * 1.38;
        s.vel.x += cx * 0.025 * gain;
        s.vel.y += cy * 0.025 * gain;
        s.vel.z += cz * 0.02 * gain;
        s.energy = Math.min(1.0, (s.energy || 0) + 0.35);
      }
    }
  }

  triggerImpulse(kind = "landing") {
    if (kind === "lateral" || kind === "shake") return this.triggerShake();
    return this.triggerHop();
  }

  setTouchRadius(rad) {
    this.touchRadius = Math.max(0.06, Math.min(0.24, rad));
  }

  setGestureMode(mode) {
    const valid = ["pull", "finger", "palm", "pinch", "slap"];
    this.gestureMode = valid.includes(mode) ? mode : "pull";
    this.telemetry.gestureMode = this.gestureMode;
  }

  triggerHop() {
    this.telemetry.boinkCount++;
    if (this.natupy) {
      this.natupy.left.applyExternalImpulse([0.04, -0.85 * this.softnessFactor, 0.25], 0.04);
      this.natupy.right.applyExternalImpulse([-0.04, -0.85 * this.softnessFactor, 0.25], 0.04);
    }
    if (this.ready) {
      for (const sn of this.softNodes) {
        const weight = 0.65 + (sn.spec.compliance || 0.7) * 0.9;
        sn.dynBody.applyImpulse(new Vector3(0, -1.65 * weight * this.softnessFactor, 0.42 * weight), sn.dynNode.position);
      }
    }
    const anchors = [
      { pos: [0.085, 1.19, 0.14], c: 0.96 },
      { pos: [-0.085, 1.19, 0.14], c: 0.96 },
      { pos: [0.088, 0.835, -0.11], c: 0.98 },
      { pos: [-0.088, 0.835, -0.11], c: 0.98 },
    ];
    for (let i = 0; i < 4; i++) {
      const s = this._waves[i];
      const a = anchors[i];
      s.active = false;
      s.anchor.set(a.pos[0], a.pos[1], a.pos[2]);
      s.normal.set(0, 0, i < 2 ? 1 : -1);
      s.compliance = a.c;
      s.radius = this.touchRadius * 1.45;
      s.targetDisp.set(0, 0, 0);
      s.vel.set(0, -0.36 * a.c * this.softnessFactor, (i < 2 ? 0.16 : -0.16) * this.softnessFactor);
      s.pressTarget = 0;
      s.pressVel = -0.18 * this.softnessFactor;
      s.energy = 1.0;
    }
  }

  triggerShake() {
    this.telemetry.boinkCount++;
    if (this.natupy) {
      this.natupy.left.applyExternalImpulse([0.75 * this.softnessFactor, -0.15, 0.25], 0.04);
      this.natupy.right.applyExternalImpulse([0.75 * this.softnessFactor, 0.15, -0.25], 0.04);
    }
    if (this.ready) {
      for (let i = 0; i < this.softNodes.length; i++) {
        const sn = this.softNodes[i];
        const dir = sn.spec.id.endsWith("L") ? 1 : sn.spec.id.endsWith("R") ? -1 : (i % 2 === 0 ? 1 : -1);
        const w = 0.7 + (sn.spec.compliance || 0.7) * 0.85;
        sn.dynBody.applyImpulse(new Vector3(dir * 1.45 * w * this.softnessFactor, 0.25, 0.35 * dir), sn.dynNode.position);
      }
    }
    const anchors = [
      { pos: [0.085, 1.19, 0.14], vx: 0.42 },
      { pos: [-0.085, 1.19, 0.14], vx: 0.42 },
      { pos: [0.105, 0.67, 0.08], vx: -0.38 },
      { pos: [-0.105, 0.67, 0.08], vx: -0.38 },
    ];
    for (let i = 0; i < 4; i++) {
      const s = this._waves[i];
      s.active = false;
      s.anchor.set(anchors[i].pos[0], anchors[i].pos[1], anchors[i].pos[2]);
      s.normal.set(0, 0, 1);
      s.compliance = 0.94;
      s.radius = this.touchRadius * 1.5;
      s.targetDisp.set(0, 0, 0);
      s.vel.set(anchors[i].vx * this.softnessFactor, -0.14, 0.18 * (i % 2 === 0 ? 1 : -1));
      s.pressTarget = 0;
      s.pressVel = 0.16 * this.softnessFactor;
      s.energy = 1.0;
    }
  }

  _describeZone(pt) {
    const x = pt.x;
    const y = pt.y;
    const z = pt.z;
    if (y > 1.44 && z > 0.02) return Math.abs(x) > 0.025 ? "Cheek Adipose" : "Jaw / Forehead";
    if (y > 1.13 && y < 1.29 && z > 0.05 && Math.abs(x) < 0.16) return x >= 0 ? "Left Bust Tissue" : "Right Bust Tissue";
    if (y > 0.93 && y <= 1.13 && Math.abs(x) < 0.15) return "Abdomen / Core";
    if (y >= 0.76 && y <= 0.93 && z < -0.02 && Math.abs(x) < 0.16) return x >= 0 ? "Left Glute Cushion" : "Right Glute Cushion";
    if (y >= 0.78 && y <= 0.94 && Math.abs(x) >= 0.14) return "Hip / Iliac Flank";
    if (y >= 0.50 && y < 0.78 && Math.abs(x) < 0.21) return x >= 0 ? "Left Thigh Adipose" : "Right Thigh Adipose";
    if (Math.abs(x) >= 0.19 && y > 1.0) return "Upper Arm / Tricep";
    if (y < 0.45 && z < 0.01) return "Calf Gastrocnemius";
    if (y < 0.48 && z >= 0.01) return "Patella / Shin (Firm Bone)";
    return "Dermal Soft Tissue";
  }

  startTouch(pickInfo, pointerEvent) {
    if (!pickInfo?.hit || !pickInfo.pickedPoint) return false;
    const hitPoint = pickInfo.pickedPoint;
    const n = (pickInfo.getNormal(true, true) || new Vector3(0, 0, 1)).normalize();

    const compliance = estimateRegionalCompliance(hitPoint);
    const slot = this._waves[this._nextSlot];
    this._nextSlot = (this._nextSlot + 1) % this._waves.length;

    const shiftPinch = Boolean(pointerEvent?.shiftKey || pointerEvent?.button === 2);
    const mode = shiftPinch ? "pinch" : this.gestureMode;

    slot.anchor.copyFrom(hitPoint);
    slot.normal.copyFrom(n);
    slot.compliance = compliance;
    slot.targetDisp.set(0, 0, 0);
    slot.disp.set(0, 0, 0);
    slot.vel.set(0, 0, 0);
    slot.press = 0;
    slot.pressVel = 0;
    slot.energy = 1.0;

    if (mode === "finger") {
      slot.active = true;
      slot.radius = this.touchRadius * (0.52 + 0.35 * compliance);
      slot.pressTarget = -0.024 * compliance * this.softnessFactor;
      slot.pressVel = -0.18 * compliance * this.softnessFactor;
    } else if (mode === "palm") {
      slot.active = true;
      slot.radius = this.touchRadius * (1.35 + 0.72 * compliance);
      slot.pressTarget = -0.020 * compliance * this.softnessFactor;
      slot.pressVel = -0.22 * compliance * this.softnessFactor;
    } else if (mode === "pinch") {
      slot.active = true;
      slot.radius = this.touchRadius * (0.62 + 0.42 * compliance);
      slot.pressTarget = 0.021 * compliance * this.softnessFactor;
      this._mark.pos.copyFrom(hitPoint);
      this._mark.radius = slot.radius * 0.75;
      this._mark.alpha = Math.min(1, 0.72 * compliance);
    } else if (mode === "slap") {
      slot.active = false;
      slot.radius = this.touchRadius * (1.05 + 0.55 * compliance);
      slot.pressTarget = 0;
      slot.pressVel = -0.46 * compliance * this.softnessFactor;
      slot.vel.copyFrom(n.scale(-0.34 * compliance * this.softnessFactor));
      slot.vel.y -= 0.14 * compliance * this.softnessFactor;
      this._mark.pos.copyFrom(hitPoint);
      this._mark.radius = slot.radius * 0.92;
      this._mark.alpha = Math.min(1.0, 0.95 * (0.35 + 0.65 * compliance));
    } else {
      // Pull / Grab default
      slot.active = true;
      slot.radius = this.touchRadius * (0.68 + 0.56 * compliance);
      slot.pressTarget = -0.017 * compliance * this.softnessFactor;
    }

    this._activeWave = slot.active ? slot : null;
    this._lastClient = pointerEvent ? { x: pointerEvent.clientX, y: pointerEvent.clientY } : null;

    this.telemetry.touchCompliance = compliance;
    this.telemetry.touchZoneLabel = this._describeZone(hitPoint);
    this.telemetry.boinkCount++;

    if (this.natupy && hitPoint.y > 1.10 && hitPoint.y < 1.32 && hitPoint.z > 0.02 && Math.abs(hitPoint.x) < 0.18) {
      const sign = mode === "pinch" ? 1.0 : mode === "slap" ? -2.4 : -1.1;
      const sideM = hitPoint.x >= 0 ? this.natupy.left : this.natupy.right;
      sideM.applyExternalImpulse([n.x * sign * 0.9, (n.y * sign - 0.35) * 0.9, n.z * sign * 0.9], 0.04);
    }

    // Physical Havok impulse onto nearest dynamic soft-body spring nodes
    if (this.ready && this.softNodes.length) {
      const sign = mode === "pinch" ? 1.0 : mode === "slap" ? -2.2 : -1.0;
      const reach = mode === "palm" ? 0.42 : 0.28;
      for (const sn of this.softNodes) {
        const d = Vector3.Distance(sn.dynNode.position, hitPoint);
        if (d < reach) {
          const w = 1.0 - d / reach;
          const imp = n.scale(sign * 1.75 * w * compliance * this.softnessFactor);
          sn.dynBody.applyImpulse(imp, sn.dynNode.position);
        }
      }
    }
    return true;
  }

  moveTouch(pickInfo, pointerEvent, camera) {
    const slot = this._activeWave;
    if (!slot || !slot.active) return;

    if (pointerEvent && this._lastClient) {
      const dxPx = pointerEvent.clientX - this._lastClient.x;
      const dyPx = pointerEvent.clientY - this._lastClient.y;
      this._lastClient = { x: pointerEvent.clientX, y: pointerEvent.clientY };

      // Project screen drag into true 3D camera-plane pull vector (Booboink direct mesh grab feel)
      const invView = this.scene.getViewMatrix().clone().invert();
      const camRight = Vector3.TransformNormal(Vector3.Right(), invView).normalize();
      const camUp = Vector3.TransformNormal(Vector3.Up(), invView).normalize();
      const camScale = (camera?.radius || 2.5) * 0.00058 * (0.45 + 0.85 * slot.compliance) * this.softnessFactor;

      const deltaWorld = camRight.scale(dxPx * camScale).add(camUp.scale(-dyPx * camScale));
      slot.targetDisp.addInPlace(deltaWorld);

      // Soft hyperbolic elastic cap prevents unnatural polygon tearing
      const maxStretch = 0.072 * (0.35 + 0.85 * slot.compliance) * this.softnessFactor;
      const len = slot.targetDisp.length();
      if (len > maxStretch) {
        slot.targetDisp.scaleInPlace(maxStretch / len);
      }
      slot.energy = 1.0;

      if (this.natupy && slot.anchor.y > 1.10 && slot.anchor.y < 1.32 && slot.anchor.z > 0.02 && Math.abs(slot.anchor.x) < 0.18) {
        const sideM = slot.anchor.x >= 0 ? this.natupy.left : this.natupy.right;
        sideM.applyExternalImpulse([deltaWorld.x * 26.0, deltaWorld.y * 26.0, deltaWorld.z * 26.0], 0.03);
      }

      // Apply continuous Havok spring traction to matching body regions
      if (this.ready) {
        for (const sn of this.softNodes) {
          const d = Vector3.Distance(sn.dynNode.position, slot.anchor);
          if (d < 0.28) {
            const w = 1.0 - d / 0.28;
            sn.dynBody.applyImpulse(deltaWorld.scale(48.0 * w), sn.dynNode.position);
          }
        }
      }
    } else if (pickInfo?.hit && pickInfo.pickedPoint) {
      slot.anchor.copyFrom(pickInfo.pickedPoint);
    }
  }

  endTouch() {
    const slot = this._activeWave;
    if (slot) {
      // Transfer elastic spring release kick so released tissue genuinely boinks/oscillates
      slot.vel.addInPlace(slot.targetDisp.subtract(slot.disp).scale(16.0));
      slot.vel.addInPlace(slot.disp.scale(-6.0));
      slot.active = false;
      slot.targetDisp.set(0, 0, 0);
      slot.pressTarget = 0;

      if (this.ready) {
        for (const sn of this.softNodes) {
          const d = Vector3.Distance(sn.dynNode.position, slot.anchor);
          if (d < 0.30) {
            const w = 1.0 - d / 0.30;
            sn.dynBody.applyImpulse(slot.disp.scale(-28.0 * w * this.softnessFactor), sn.dynNode.position);
          }
        }
      }
    }
    this._activeWave = null;
    this._lastClient = null;
  }

  step(dt) {
    const safeDt = Math.min(0.035, Math.max(0.001, dt));
    const qTmp = Quaternion.Identity();

    // 1. Update kinematic skeleton capsules
    for (let i = 0; i < this.boneBodies.length; i++) {
      const entry = this.boneBodies[i];
      const { tnA, tnB, colNode, body } = entry;
      tnA.computeWorldMatrix(false);
      let pA;
      let pB;
      if (tnB) {
        tnB.computeWorldMatrix(false);
        pA = tnA.absolutePosition;
        pB = tnB.absolutePosition;
      } else {
        const wm = tnA.getWorldMatrix();
        Vector3.TransformCoordinatesToRef(entry.restDeltaLocalA, wm, entry.pA);
        Vector3.TransformCoordinatesToRef(entry.restDeltaLocalB, wm, entry.pB);
        pA = entry.pA;
        pB = entry.pB;
      }

      this.colliderCapsules[i].pA.copyFrom(pA);
      this.colliderCapsules[i].pB.copyFrom(pB);

      const dir = pB.subtract(pA);
      const len = dir.length();
      if (len > 1e-4) {
        dir.scaleInPlace(1 / len);
        fromUnitVectorsToRef(Vector3.Up(), dir, qTmp);
      } else {
        qTmp.copyFrom(Quaternion.Identity());
      }
      const mid = pA.add(pB).scale(0.5);
      colNode.position.copyFrom(mid);
      if (!colNode.rotationQuaternion) colNode.rotationQuaternion = new Quaternion();
      colNode.rotationQuaternion.copyFrom(qTmp);
      body.setTargetTransform(mid, qTmp);
    }

    // 2. Sample ALL 15 dynamic Havok 6DoF soft-tissue spring displacements cleanly
    let bustLY = 0, bustLZ = 0, bustRY = 0, bustRZ = 0;
    let gluteLY = 0, gluteRY = 0, thighSway = 0, abdomenY = 0;
    let hipL = 0, hipR = 0, tricep = 0, cheek = 0;

    if (this.ready) {
      const braHold = this.ctrl.garmentType === "skinfit" || this.ctrl.garmentType === "bra_leggings" ? 1.38 : 0.88;
      const gain = (0.85 * this.softnessFactor) / braHold;
      const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));

      for (const sn of this.softNodes) {
        sn.parentTn.computeWorldMatrix(false);
        const targetAnchor = Vector3.TransformCoordinates(sn.localAnchorOffset, sn.parentTn.getWorldMatrix());
        sn.anchorNode.position.copyFrom(targetAnchor);
        sn.anchorBody.setTargetTransform(targetAnchor, Quaternion.Identity());

        const diff = sn.dynNode.position.subtract(targetAnchor);
        sn.relDisplacement.copyFrom(diff);
        sn.lastAnchorPos.copyFrom(targetAnchor);

        const id = sn.spec.id;
        if (id === "bustL") {
          bustLY = clamp(diff.y * 1.65 * gain, 0.028);
          bustLZ = clamp(diff.z * 1.45 * gain, 0.024);
        } else if (id === "bustR") {
          bustRY = clamp(diff.y * 1.65 * gain, 0.028);
          bustRZ = clamp(diff.z * 1.45 * gain, 0.024);
        } else if (id === "gluteL") {
          gluteLY = clamp(diff.y * 1.55 * this.softnessFactor, 0.028);
        } else if (id === "gluteR") {
          gluteRY = clamp(diff.y * 1.55 * this.softnessFactor, 0.028);
        } else if (id === "thighL" || id === "thighR") {
          thighSway += clamp(diff.x * 1.2 * this.softnessFactor, 0.024) * 0.5;
        } else if (id === "abdomen") {
          abdomenY = clamp(diff.y * 1.35 * this.softnessFactor, 0.018);
        } else if (id === "hipL") {
          hipL = clamp(diff.x * 1.45 * this.softnessFactor, 0.020);
        } else if (id === "hipR") {
          hipR = clamp(diff.x * 1.45 * this.softnessFactor, 0.020);
        } else if (id === "tricepL" || id === "tricepR") {
          tricep += clamp(diff.y * 1.2 * this.softnessFactor, 0.016) * 0.5;
        } else if (id === "cheekL" || id === "cheekR") {
          cheek += clamp(diff.y * 1.1 * this.softnessFactor, 0.010) * 0.5;
        }
      }
    }

    if (this.natupy && this.ctrl?.tnByName) {
      const sp2 = this.ctrl.tnByName.get("mixamorigSpine2");
      if (sp2) {
        sp2.computeWorldMatrix(false);
        const wm = sp2.getWorldMatrix();
        const sc = new Vector3();
        const q = new Quaternion();
        const pos = new Vector3();
        wm.decompose(sc, q, pos);
        const armLE = this.ctrl.currentEuler.get("mixamorigLeftArm") || [0, 0, 0];
        const armRE = this.ctrl.currentEuler.get("mixamorigRightArm") || [0, 0, 0];
        const armLDeg = (-armLE[0] + 0.15) * 57.2958;
        const armRDeg = (-armRE[0] + 0.15) * 57.2958;
        const nRes = this.natupy.stepFromThorax(safeDt, pos, q, armLDeg, armRDeg);
        this.telemetry.natupy = nRes.metrics;
        const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));
        const femGain = 0.92 * this.softnessFactor;
        const npLY = clamp(nRes.dispL.N3[1] * femGain + nRes.dispL.M3[1] * 0.35 * femGain, 0.036);
        const npLZ = clamp(nRes.dispL.N3[2] * femGain + nRes.dispL.B3[2] * 0.25 * femGain, 0.030);
        const npRY = clamp(nRes.dispR.N3[1] * femGain + nRes.dispR.M3[1] * 0.35 * femGain, 0.036);
        const npRZ = clamp(nRes.dispR.N3[2] * femGain + nRes.dispR.B3[2] * 0.25 * femGain, 0.030);
        bustLY = clamp(bustLY * 0.28 + npLY, 0.038);
        bustLZ = clamp(bustLZ * 0.28 + npLZ, 0.032);
        bustRY = clamp(bustRY * 0.28 + npRY, 0.038);
        bustRZ = clamp(bustRZ * 0.28 + npRZ, 0.032);
      }
    }

    this.telemetry.bustLY = bustLY;
    this.telemetry.bustLZ = bustLZ;
    this.telemetry.bustRY = bustRY;
    this.telemetry.bustRZ = bustRZ;
    this.telemetry.gluteLY = gluteLY;
    this.telemetry.gluteRY = gluteRY;
    this.telemetry.thighSway = thighSway;
    this.telemetry.abdomenY = abdomenY;
    this.telemetry.hipL = hipL;
    this.telemetry.hipR = hipR;
    this.telemetry.tricep = tricep;
    this.telemetry.cheek = cheek;

    // 3. Integrate 4-slot underdamped harmonic spring-boink waves with sub-stepping for crisp oscillation
    const subSteps = 3;
    const h = safeDt / subSteps;
    let activeWaves = 0;
    let totalForce = 0;

    for (let i = 0; i < this._waves.length; i++) {
      const w = this._waves[i];
      // Lower stiffness on high adipose compliance -> heavier, juicier underdamped boink
      const omega = (w.active ? 26.0 : 21.5) * (1.22 - 0.36 * w.compliance) / Math.sqrt(Math.max(0.5, this.softnessFactor));
      const k = omega * omega;
      const zeta = w.active ? 0.62 : 0.145 * this.jiggleDamping;
      const c = 2.0 * zeta * omega;

      for (let st = 0; st < subSteps; st++) {
        const ax = (w.targetDisp.x - w.disp.x) * k - w.vel.x * c;
        const ay = (w.targetDisp.y - w.disp.y) * k - w.vel.y * c;
        const az = (w.targetDisp.z - w.disp.z) * k - w.vel.z * c;
        w.vel.x += ax * h;
        w.vel.y += ay * h;
        w.vel.z += az * h;
        w.disp.x += w.vel.x * h;
        w.disp.y += w.vel.y * h;
        w.disp.z += w.vel.z * h;

        const ap = (w.pressTarget - w.press) * k - w.pressVel * c;
        w.pressVel += ap * h;
        w.press += w.pressVel * h;
      }

      const mag = w.disp.length() + Math.abs(w.press) + (w.vel.length() + Math.abs(w.pressVel)) * 0.03;
      w.energy = mag;
      if (w.active || mag > 0.00025) {
        activeWaves++;
        totalForce += (w.disp.length() + Math.abs(w.press)) * 120.0;
      } else {
        w.disp.set(0, 0, 0);
        w.vel.set(0, 0, 0);
        w.press = 0;
        w.pressVel = 0;
      }

      const posU = this.uniformState.wavePos[i];
      const dispU = this.uniformState.waveDisp[i];
      posU.set(w.anchor.x, w.anchor.y, w.anchor.z, w.active || mag > 0.00025 ? w.radius : 0.0);
      dispU.set(w.disp.x, w.disp.y, w.disp.z, w.press);
    }

    // 4. Decay fading pinch/slap dermal mark & push regional Havok inertial displacements
    if (this._mark.alpha > 0.002) {
      this._mark.alpha = Math.max(0, this._mark.alpha - safeDt * 0.28);
    } else {
      this._mark.alpha = 0;
    }
    if (this.uniformState.markPos) {
      this.uniformState.markPos.set(this._mark.pos.x, this._mark.pos.y, this._mark.pos.z, this._mark.radius);
      this.uniformState.markVal.x = this._mark.alpha;
    }

    const bustMassScale = 1.0 + Math.max(-0.35, this.ctrl?.measurements?.bust || 0) * 0.42;
    this.telemetry.bounceHz = +(2.08 / Math.sqrt(Math.max(0.45, this.softnessFactor) * Math.max(0.5, bustMassScale))).toFixed(2);
    this.telemetry.activeWaves = activeWaves;
    this.telemetry.touchForce = totalForce;
    const nm = this.natupy?.lastMetrics;
    const baseCc = (nm?.volumeBaseCc || 534.2) * bustMassScale;
    const curCc = (nm?.volumeCurrentCc || 534.2) * bustMassScale;
    this.telemetry.volumeBaseCc = +baseCc.toFixed(1);
    this.telemetry.volumeCurrentCc = +curCc.toFixed(1);
    this.telemetry.nippleDyMm = nm?.nippleDyMm ?? +(bustLY * 1000).toFixed(1);
    this.telemetry.upperLobeDyMm = nm?.upperLobeDyMm ?? +(bustLY * 720).toFixed(1);
    this.telemetry.ligamentLaxity = this.ligamentLaxity ?? 0.42;
    this.telemetry.garmentSupport = this.garmentSupport ?? 0.55;
    this.telemetry.cleavageGathering = this.cleavageGathering ?? 0.45;
    this.telemetry.gravityMode = this.gravityMode ?? "stand";
    this.uniformState.viz.z = activeWaves;

    // Push regional Havok inertial displacements into shader uniform vectors
    this.uniformState.dynUpper.set(bustLY, bustLZ, bustRY, bustRZ);
    this.uniformState.dynLower.set(gluteLY, gluteRY, thighSway, abdomenY);
    this.uniformState.dynLimb.set(hipL, hipR, tricep, cheek);

    return this.telemetry;
  }
}
