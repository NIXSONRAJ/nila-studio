import * as THREE from 'three/webgpu';

export class HairDynamics {
  constructor(root, rig) {
    this.root = root;
    this.rig = rig;
    this.longHairMesh = null;
    this.updoHairMesh = null;
    this.basePos = null;
    this.uvAttr = null;
    this.prevHeadPos = new THREE.Vector3();
    this.hairOffset = new THREE.Vector3();
    this.hairVel = new THREE.Vector3();
    this.initDone = false;

    this._findMeshes();
  }

  _findMeshes() {
    this.root.traverse((obj) => {
      if (!obj.isMesh) return;
      const n = obj.name.toLowerCase();
      if (n.includes('nilalongwaves') || (obj.material?.name || '').toLowerCase().includes('nila long waves')) {
        this.longHairMesh = obj;
        obj.frustumCulled = false;
        const pos = obj.geometry.getAttribute('position');
        this.basePos = new Float32Array(pos.array);
        this.uvAttr = obj.geometry.getAttribute('uv');
      } else if (n.includes('baked hair cards') || (obj.material?.name || '').toLowerCase().includes('fitted cards')) {
        this.updoHairMesh = obj;
        obj.frustumCulled = false;
      }
    });
    this.setLongWaves(true);
  }

  setLongWaves(useLong) {
    if (this.longHairMesh) this.longHairMesh.visible = useLong;
    if (this.updoHairMesh) this.updoHairMesh.visible = !useLong;
  }

  addTouchImpulse(vec) {
    this.hairVel.addScaledVector(vec, 0.35);
  }

  update(dt, timeSec, windEnabled = false) {
    if (!this.longHairMesh || !this.longHairMesh.visible || !this.basePos || !this.uvAttr) return;
    const headPos = this.rig.getBoneWorldPosition('mixamorigHead', new THREE.Vector3());

    if (!this.initDone) {
      this.prevHeadPos.copy(headPos);
      this.initDone = true;
      return;
    }

    const cDt = Math.min(0.03, Math.max(0.004, dt));
    const headVel = headPos.clone().sub(this.prevHeadPos).divideScalar(cDt);
    this.prevHeadPos.copy(headPos);

    // Damped spring lag on long lower-back hair
    const windX = windEnabled ? Math.sin(timeSec * 2.4) * 0.045 + 0.025 : 0;
    const windZ = windEnabled ? Math.cos(timeSec * 1.9) * 0.03 : 0;
    const targetX = THREE.MathUtils.clamp(-headVel.x * 0.045 + windX, -0.09, 0.09);
    const targetY = THREE.MathUtils.clamp(-headVel.y * 0.032, -0.06, 0.08);
    const targetZ = THREE.MathUtils.clamp(-headVel.z * 0.045 + windZ, -0.08, 0.08);

    const k = 42.0;
    const d = 6.5;
    this.hairVel.x += ((targetX - this.hairOffset.x) * k - this.hairVel.x * d) * cDt;
    this.hairVel.y += ((targetY - this.hairOffset.y) * k - this.hairVel.y * d) * cDt;
    this.hairVel.z += ((targetZ - this.hairOffset.z) * k - this.hairVel.z * d) * cDt;
    this.hairOffset.addScaledVector(this.hairVel, cDt);

    const posAttr = this.longHairMesh.geometry.getAttribute('position');
    const arr = posAttr.array;
    const uvs = this.uvAttr.array;
    const count = posAttr.count;

    for (let i = 0; i < count; i++) {
      const v = uvs[i * 2 + 1]; // 0 at scalp, 1 at lower-back tips
      const swayW = Math.max(0, (v - 0.16) / 0.84);
      const w2 = swayW * swayW;
      const flutter = windEnabled ? Math.sin(timeSec * 4.8 + v * 6.0 + this.basePos[i * 3] * 14.0) * 0.008 * w2 : 0;
      const i3 = i * 3;
      arr[i3] = this.basePos[i3] + this.hairOffset.x * w2 + flutter;
      arr[i3 + 1] = this.basePos[i3 + 1] + this.hairOffset.y * w2;
      arr[i3 + 2] = this.basePos[i3 + 2] + this.hairOffset.z * w2;
    }
    posAttr.needsUpdate = true;
  }
}
