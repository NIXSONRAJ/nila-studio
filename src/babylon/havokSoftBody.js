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

const SOFT_NODE_SPECS = [
  { id: "bustL", bone: "mixamorigSpine2", localOffset: [0.088, 0.015, 0.135], mass: 0.44, baseStiffness: 165, baseDamping: 11.5 },
  { id: "bustR", bone: "mixamorigSpine2", localOffset: [-0.088, 0.015, 0.135], mass: 0.44, baseStiffness: 165, baseDamping: 11.5 },
  { id: "gluteL", bone: "mixamorigHips", localOffset: [0.088, -0.075, -0.105], mass: 0.68, baseStiffness: 140, baseDamping: 10.5 },
  { id: "gluteR", bone: "mixamorigHips", localOffset: [-0.088, -0.075, -0.105], mass: 0.68, baseStiffness: 140, baseDamping: 10.5 },
  { id: "thighL", bone: "mixamorigLeftUpLeg", localOffset: [0.01, -0.18, 0.02], mass: 0.62, baseStiffness: 155, baseDamping: 11.0 },
  { id: "thighR", bone: "mixamorigRightUpLeg", localOffset: [-0.01, -0.18, 0.02], mass: 0.62, baseStiffness: 155, baseDamping: 11.0 },
  { id: "core", bone: "mixamorigSpine", localOffset: [0.0, 0.03, 0.085], mass: 0.36, baseStiffness: 190, baseDamping: 12.5 },
];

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

    this.softnessFactor = 1.0; // Controlled by UI Soft-Tissue slider
    this.telemetry = {
      bustZ: 0,
      bustY: 0,
      gluteY: 0,
      thighSway: 0,
      touchForce: 0,
      softNodesCount: 0,
      colliderCount: 0,
    };

    // Spring state for localized touch indentation & pull rebound
    this._touchActive = false;
    this._touchMode = "poke"; // "poke" | "pull"
    this._touchTargetDepth = 0;
    this._touchDepth = 0;
    this._touchDepthVel = 0;
    this._touchPos = new Vector3(0, 1.15, 0.18);
    this._touchNormal = new Vector3(0, 0, 1);
    this._touchPull = new Vector3(0, 0, 0);
    this._touchPullTarget = new Vector3(0, 0, 0);
    this._touchPullVel = new Vector3(0, 0, 0);
    this._touchLastClient = null;
    this._touchRadius = 0.105;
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

    // Ground plane collider so physics inspector shows ground reference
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

      // Local capsule along local Y
      const half = Math.max(0.015, len * 0.44);
      const shape = new PhysicsShapeCapsule(
        new Vector3(0, -half, 0),
        new Vector3(0, half, 0),
        spec.radius,
        this.scene
      );
      shape.filterMembershipMask = 1;
      shape.filterCollideMask = 2; // Keep colliders out of self-fighting; cloth & floor use mask
      body.shape = shape;

      // Orient collider node from +Y toward segment dir
      const qInit = fromUnitVectorsToRef(Vector3.Up(), dir, new Quaternion());
      colNode.rotationQuaternion = qInit;

      const entry = {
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
      };
      this.boneBodies.push(entry);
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

      // Kinematic anchor body following exact bone world transform
      const anchorNode = new TransformNode(`Anchor_${spec.id}`, this.scene);
      anchorNode.position.copyFrom(targetWorldPos);
      anchorNode.rotationQuaternion = Quaternion.Identity();
      const anchorBody = new PhysicsBody(anchorNode, PhysicsMotionType.ANIMATED, false, this.scene);
      anchorBody.setPrestepType(PhysicsPrestepType.TELEPORT);
      const anchorShape = new PhysicsShapeSphere(Vector3.Zero(), 0.015, this.scene);
      anchorShape.filterMembershipMask = 8;
      anchorShape.filterCollideMask = 0;
      anchorBody.shape = anchorShape;

      // Dynamic Havok mass attached by 6DoF spring constraint
      const dynNode = new TransformNode(`SoftTissue_${spec.id}`, this.scene);
      dynNode.position.copyFrom(targetWorldPos);
      dynNode.rotationQuaternion = Quaternion.Identity();
      const dynBody = new PhysicsBody(dynNode, PhysicsMotionType.DYNAMIC, false, this.scene);
      const dynShape = new PhysicsShapeSphere(Vector3.Zero(), 0.042, this.scene);
      dynShape.filterMembershipMask = 4;
      dynShape.filterCollideMask = 0;
      dynBody.shape = dynShape;
      dynBody.setMassProperties({ mass: spec.mass });
      dynBody.setLinearDamping(3.4);
      dynBody.setAngularDamping(8.0);

      // Compute bone-local offset matching world offset at rest pose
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
          { axis: PhysicsConstraintAxis.LINEAR_X, minLimit: -0.026, maxLimit: 0.026, stiffness: spec.baseStiffness, damping: spec.baseDamping },
          { axis: PhysicsConstraintAxis.LINEAR_Y, minLimit: -0.032, maxLimit: 0.032, stiffness: spec.baseStiffness * 1.05, damping: spec.baseDamping },
          { axis: PhysicsConstraintAxis.LINEAR_Z, minLimit: -0.032, maxLimit: 0.032, stiffness: spec.baseStiffness * 0.96, damping: spec.baseDamping },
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
    this.softnessFactor = Math.max(0.25, Math.min(2.0, factor));
    this.uniformState.elasticity = this.softnessFactor;
  }

  startTouch(pickInfo, pointerEvent) {
    if (!pickInfo?.hit || !pickInfo.pickedPoint) return false;
    const hitPoint = pickInfo.pickedPoint;
    const n = pickInfo.getNormal(true, true) || new Vector3(0, 0, 1);
    this._touchActive = true;
    this._touchMode = pointerEvent?.shiftKey || pointerEvent?.button === 2 ? "pull" : "poke";
    this._touchPos.copyFrom(hitPoint);
    this._touchNormal.copyFrom(n).normalize();
    this._touchTargetDepth = this._touchMode === "pull" ? 0.017 : -0.016;
    this._touchPullTarget.set(0, 0, 0);
    this._touchLastClient = pointerEvent ? { x: pointerEvent.clientX, y: pointerEvent.clientY } : null;

    // Physical Havok impulse onto nearest soft tissue spring node
    if (this.ready && this.softNodes.length) {
      let closest = null;
      let minDist = Infinity;
      for (const sn of this.softNodes) {
        const d = Vector3.Distance(sn.dynNode.position, hitPoint);
        if (d < minDist) {
          minDist = d;
          closest = sn;
        }
      }
      if (closest && minDist < 0.34) {
        const sign = this._touchMode === "pull" ? 1.0 : -1.0;
        const imp = this._touchNormal.scale(sign * 1.45 * this.softnessFactor);
        closest.dynBody.applyImpulse(imp, closest.dynNode.position);
      }
    }
    return true;
  }

  moveTouch(pickInfo, pointerEvent) {
    if (!this._touchActive) return;
    if (pickInfo?.hit && pickInfo.pickedPoint) {
      this._touchPos.copyFrom(pickInfo.pickedPoint);
      const n = pickInfo.getNormal(true, true);
      if (n) this._touchNormal.copyFrom(n).normalize();
    }
    if (pointerEvent && this._touchLastClient) {
      const dx = (pointerEvent.clientX - this._touchLastClient.x) * 0.00018;
      const dy = -(pointerEvent.clientY - this._touchLastClient.y) * 0.00018;
      this._touchPullTarget.x = Math.max(-0.022, Math.min(0.022, this._touchPullTarget.x + dx));
      this._touchPullTarget.y = Math.max(-0.022, Math.min(0.022, this._touchPullTarget.y + dy));
      this._touchLastClient = { x: pointerEvent.clientX, y: pointerEvent.clientY };

      if (this.ready) {
        for (const sn of this.softNodes) {
          const d = Vector3.Distance(sn.dynNode.position, this._touchPos);
          if (d < 0.25) {
            sn.dynBody.applyImpulse(
              new Vector3(dx * 5.0, dy * 5.0, 0).scale(this.softnessFactor),
              sn.dynNode.position
            );
          }
        }
      }
    }
  }

  endTouch() {
    this._touchActive = false;
    this._touchTargetDepth = 0;
    this._touchPullTarget.set(0, 0, 0);
    this._touchLastClient = null;
  }

  /**
   * Syncs skeleton colliders, steps Havok soft-body spring nodes, and returns real physics telemetry
   * for NilaSkinBiomechPlugin shader & muscle controller.
   */
  step(dt) {
    const safeDt = Math.min(0.04, Math.max(0.001, dt));
    const qTmp = Quaternion.Identity();
    const rotMatTmp = new Vector3();

    // 1. Update kinematic skeleton capsules (real Havok collider shapes + cloth solver array)
    for (let i = 0; i < this.boneBodies.length; i++) {
      const entry = this.boneBodies[i];
      const { tnA, tnB, colNode, body, spec } = entry;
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
      void rotMatTmp;
      void spec;
    }

    // 2. Update anchor bodies & sample dynamic Havok soft-tissue spring displacements
    let bustY = 0;
    let bustZ = 0;
    let gluteY = 0;
    let thighX = 0;
    let bustCount = 0;
    let gluteCount = 0;

    if (this.ready) {
      const braSupport = this.ctrl.garmentType === "skinfit" || this.ctrl.garmentType === "bra_leggings" ? 1.45 : 0.92;
      const gain = (0.65 * this.softnessFactor) / braSupport;

      for (const sn of this.softNodes) {
        sn.parentTn.computeWorldMatrix(false);
        const targetAnchor = Vector3.TransformCoordinates(sn.localAnchorOffset, sn.parentTn.getWorldMatrix());

        // Feed bone acceleration/velocity as inertial counter-lag
        sn.anchorNode.position.copyFrom(targetAnchor);
        sn.anchorBody.setTargetTransform(targetAnchor, Quaternion.Identity());

        const diff = sn.dynNode.position.subtract(targetAnchor);
        sn.relDisplacement.copyFrom(diff);
        sn.lastAnchorPos.copyFrom(targetAnchor);

        const clampAxis = (v, lim) => Math.max(-lim, Math.min(lim, v));
        if (sn.spec.id.startsWith("bust")) {
          bustY += clampAxis(diff.y * 1.45 * gain, 0.022);
          bustZ += clampAxis(diff.z * 1.25 * gain, 0.018);
          bustCount++;
        } else if (sn.spec.id.startsWith("glute")) {
          gluteY += clampAxis(diff.y * 1.35 * this.softnessFactor, 0.024);
          gluteCount++;
        } else if (sn.spec.id.startsWith("thigh")) {
          thighX += clampAxis(diff.x * 1.2 * this.softnessFactor, 0.020);
        }
      }
    }

    this.telemetry.bustY = bustCount ? bustY / bustCount : 0;
    this.telemetry.bustZ = bustCount ? bustZ / bustCount : 0;
    this.telemetry.gluteY = gluteCount ? gluteY / gluteCount : 0;
    this.telemetry.thighSway = thighX * 0.5;

    // 3. Visco-elastic damped harmonic touch indentation & rebound oscillator
    const kTouch = 210 / Math.max(0.5, this.softnessFactor);
    const cTouch = 16.5;
    const fDepth = (this._touchTargetDepth - this._touchDepth) * kTouch - this._touchDepthVel * cTouch;
    this._touchDepthVel += fDepth * safeDt;
    this._touchDepth += this._touchDepthVel * safeDt;

    const fx = (this._touchPullTarget.x - this._touchPull.x) * kTouch - this._touchPullVel.x * cTouch;
    const fy = (this._touchPullTarget.y - this._touchPull.y) * kTouch - this._touchPullVel.y * cTouch;
    const fz = (this._touchPullTarget.z - this._touchPull.z) * kTouch - this._touchPullVel.z * cTouch;
    this._touchPullVel.set(
      this._touchPullVel.x + fx * safeDt,
      this._touchPullVel.y + fy * safeDt,
      this._touchPullVel.z + fz * safeDt
    );
    this._touchPull.set(
      this._touchPull.x + this._touchPullVel.x * safeDt,
      this._touchPull.y + this._touchPullVel.y * safeDt,
      this._touchPull.z + this._touchPullVel.z * safeDt
    );

    const activeAmp = Math.abs(this._touchDepth) + this._touchPull.length();
    this.telemetry.touchForce = activeAmp * 100.0;

    this.uniformState.touchPos.set(
      this._touchPos.x,
      this._touchPos.y,
      this._touchPos.z,
      this._touchDepth * this.softnessFactor
    );
    this.uniformState.touchDir.set(
      this._touchNormal.x,
      this._touchNormal.y,
      this._touchNormal.z,
      this._touchRadius
    );
    this.uniformState.touchVel.set(
      this._touchPull.x * this.softnessFactor,
      this._touchPull.y * this.softnessFactor,
      this._touchPull.z * this.softnessFactor,
      this._touchActive || activeAmp > 0.0005 ? 1.0 : 0.0
    );

    return this.telemetry;
  }
}
