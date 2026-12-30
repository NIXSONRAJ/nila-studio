import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

/**
 * Rapier3D kinematic rigid-body & articulated bone collider world.
 * Builds capsule colliders between anatomical joint pairs on the live skeleton
 * and exposes fast signed-distance/capsule push-out for cloth & hair simulation.
 */
export class RapierPhysicsWorld {
  constructor() {
    this.world = null;
    this.colliders = []; // { name, a, b, radius, body, collider, pA, pB, debugMesh }
    this.debugGroup = new THREE.Group();
    this.debugGroup.name = 'RapierColliderDebug';
    this.debugGroup.visible = false;
    this.ready = false;
  }

  async init(rig) {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });

    // Ground floor static collider
    const groundDesc = RAPIER.ColliderDesc.cuboid(4.0, 0.1, 4.0).setTranslation(0, -0.1, 0);
    this.world.createCollider(groundDesc);

    const specs = [
      { name: 'pelvis', a: 'mixamorigHips', b: 'mixamorigSpine', radius: 0.146, offsetX: 0.0, offsetY: 0.0, offsetZ: -0.025 },
      { name: 'lGlute', a: 'mixamorigHips', b: 'mixamorigLeftUpLeg', radius: 0.118, offsetX: 0.024, offsetY: -0.045, offsetZ: -0.072 },
      { name: 'rGlute', a: 'mixamorigHips', b: 'mixamorigRightUpLeg', radius: 0.118, offsetX: -0.024, offsetY: -0.045, offsetZ: -0.072 },
      { name: 'waist', a: 'mixamorigSpine', b: 'mixamorigSpine1', radius: 0.098, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.012 },
      { name: 'chest', a: 'mixamorigSpine1', b: 'mixamorigSpine2', radius: 0.116, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.018 },
      { name: 'lBust', a: 'mixamorigSpine2', b: 'mixamorigSpine1', radius: 0.088, offsetX: 0.068, offsetY: -0.032, offsetZ: 0.105 },
      { name: 'rBust', a: 'mixamorigSpine2', b: 'mixamorigSpine1', radius: 0.088, offsetX: -0.068, offsetY: -0.032, offsetZ: 0.105 },
      { name: 'neck', a: 'mixamorigSpine2', b: 'mixamorigNeck', radius: 0.052, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'head', a: 'mixamorigNeck', b: 'mixamorigHead', radius: 0.088, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.01 },
      { name: 'lThigh', a: 'mixamorigLeftUpLeg', b: 'mixamorigLeftLeg', radius: 0.096, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.008 },
      { name: 'rThigh', a: 'mixamorigRightUpLeg', b: 'mixamorigRightLeg', radius: 0.096, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.008 },
      { name: 'lShin', a: 'mixamorigLeftLeg', b: 'mixamorigLeftFoot', radius: 0.056, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'rShin', a: 'mixamorigRightLeg', b: 'mixamorigRightFoot', radius: 0.056, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'lUpperArm', a: 'mixamorigLeftArm', b: 'mixamorigLeftForeArm', radius: 0.038, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'rUpperArm', a: 'mixamorigRightArm', b: 'mixamorigRightForeArm', radius: 0.038, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'lForeArm', a: 'mixamorigLeftForeArm', b: 'mixamorigLeftHand', radius: 0.030, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
      { name: 'rForeArm', a: 'mixamorigRightForeArm', b: 'mixamorigRightHand', radius: 0.030, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0 },
    ];

    const debugMat = new THREE.MeshBasicMaterial({
      color: '#8f4733',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });

    for (const s of specs) {
      if (!rig.getBone(s.a) || !rig.getBone(s.b)) continue;
      rig.getBoneWorldPosition(s.a, _v0);
      rig.getBoneWorldPosition(s.b, _v1);
      const len = Math.max(0.04, _v0.distanceTo(_v1));
      const halfH = Math.max(0.02, len * 0.5 - s.radius * 0.3);

      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1, 0);
      const body = this.world.createRigidBody(bodyDesc);
      const colDesc = RAPIER.ColliderDesc.capsule(halfH, s.radius);
      const collider = this.world.createCollider(colDesc, body);

      const debugMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(s.radius, halfH * 2, 6, 12),
        debugMat
      );
      this.debugGroup.add(debugMesh);

      this.colliders.push({
        ...s,
        baseRadius: s.radius,
        body,
        collider,
        pA: new THREE.Vector3(),
        pB: new THREE.Vector3(),
        debugMesh,
      });
    }

    this.ready = true;
  }

  update(rig, bodyParams, heightScale = 1.0) {
    if (!this.ready) return;

    const hipScale = 1.0 + bodyParams.hipWidth * 0.16;
    const gluteScale = 1.0 + bodyParams.hipWidth * 0.10 + bodyParams.gluteFlow * 0.14;
    const thighScale = 1.0 + bodyParams.thighFullness * 0.18;
    const waistScale = 1.0 - bodyParams.waistPinch * 0.12;
    const bustScale = 1.0 + bodyParams.bustVolume * 0.16;

    for (const c of this.colliders) {
      rig.getBoneWorldPosition(c.a, _v0);
      rig.getBoneWorldPosition(c.b, _v1);

      let radMul = 1.0;
      if (c.name === 'pelvis') radMul = hipScale;
      else if (c.name === 'lGlute' || c.name === 'rGlute') radMul = gluteScale;
      else if (c.name === 'waist') radMul = waistScale;
      else if (c.name === 'chest' || c.name === 'lBust' || c.name === 'rBust') radMul = bustScale;
      else if (c.name === 'lThigh' || c.name === 'rThigh') radMul = thighScale;

      c.radius = c.baseRadius * radMul * heightScale;

      // Rotate rest-space anatomical offset by bone A's live orientation delta from rest pose
      _mid.set(c.offsetX * heightScale, c.offsetY * heightScale, c.offsetZ * heightScale);
      const boneA = rig.getBone(c.a);
      const restQ = rig.restWorldQuats?.get(c.a);
      if (boneA && restQ && _mid.lengthSq() > 1e-8) {
        boneA.getWorldQuaternion(_quat);
        _dir.set(restQ.x, restQ.y, restQ.z);
        const invRestQ = new THREE.Quaternion(-restQ.x, -restQ.y, -restQ.z, restQ.w);
        _quat.multiply(invRestQ);
        _mid.applyQuaternion(_quat);
      }

      _v0.add(_mid);
      _v1.add(_mid);

      if (c.name === 'pelvis') {
        _dir.set(0, -0.04 * heightScale, -0.025 * heightScale);
        if (boneA && restQ) {
          boneA.getWorldQuaternion(_quat);
          _quat.multiply(new THREE.Quaternion(-restQ.x, -restQ.y, -restQ.z, restQ.w));
          _dir.applyQuaternion(_quat);
        }
        _v0.add(_dir);
      } else if (c.name === 'lBust' || c.name === 'rBust') {
        _dir.set(0, 0.04 * heightScale, 0);
        if (boneA && restQ) {
          boneA.getWorldQuaternion(_quat);
          _quat.multiply(new THREE.Quaternion(-restQ.x, -restQ.y, -restQ.z, restQ.w));
          _dir.applyQuaternion(_quat);
        }
        _v1.add(_dir);
      }

      c.pA.copy(_v0);
      c.pB.copy(_v1);

      _mid.addVectors(_v0, _v1).multiplyScalar(0.5);
      _dir.subVectors(_v1, _v0);
      const len = _dir.length();
      if (len > 1e-4) {
        _dir.divideScalar(len);
        _quat.setFromUnitVectors(_up, _dir);
      }

      c.body.setNextKinematicTranslation({ x: _mid.x, y: _mid.y, z: _mid.z });
      c.body.setNextKinematicRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });

      c.debugMesh.position.copy(_mid);
      c.debugMesh.quaternion.copy(_quat);
      c.debugMesh.scale.set(radMul * heightScale, heightScale, radMul * heightScale);
    }

    this.world.step();
  }

  /**
   * Fast analytical capsule push-out for cloth & hair particles against the live Rapier rig.
   */
  resolveParticleCollision(pos, margin = 0.008) {
    // Floor plane
    if (pos.y < margin) {
      pos.y = margin;
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const ax = c.pA.x, ay = c.pA.y, az = c.pA.z;
      const abx = c.pB.x - ax, aby = c.pB.y - ay, abz = c.pB.z - az;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      if (abLenSq < 1e-6) continue;

      let t = ((pos.x - ax) * abx + (pos.y - ay) * aby + (pos.z - az) * abz) / abLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const cx = ax + abx * t;
      const cy = ay + aby * t;
      const cz = az + abz * t;

      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dz = pos.z - cz;
      const distSq = dx * dx + dy * dy + dz * dz;
      const minDist = c.radius + margin;

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 1e-5;
        const push = (minDist - dist) / dist;
        pos.x += dx * push;
        pos.y += dy * push;
        pos.z += dz * push;
      }
    }
  }
}
