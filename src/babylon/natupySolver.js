/**
 * NatuPy Reduced-Order FEM Breast Dynamics Solver (MIT License)
 * Adapted directly from https://github.com/mino-minomushi/NatuPy
 * Copyright (c) 2026 るー (@ru__ru__ru__ru)
 *
 * Frame convention (right-handed thorax frame, SI units):
 *   +X = body's left, +Y = up, +Z = forward (exact match with Nila GLB & Babylon RHS).
 * Supports adult body FEM parameter tables (534.21 mL) across "none", "bra", "sports", "bikini".
 */

import { Quaternion, Vector3 } from "@babylonjs/core";

export const NATUPY_GRAVITY = 9.80665;
export const NATUPY_ARM_SWING_DEG = 62.0;
export const NATUPY_POINTS = [
  "T1", "T2",
  "U1", "U2", "U3", "U4", "U5",
  "M1", "M2", "M3", "M4", "M5",
  "N1", "N2", "N3", "N4", "N5",
  "B2", "B3",
];
export const NATUPY_AT_REST = [0, -NATUPY_GRAVITY, 0, 0, 0, 0, 0, 0, 0];

const DOF = 5;
const MAX_SUBSTEP = 0.002;
const REFERENCE_ML = 743.54;
const HISTORY_LAGS = [0.018, 0.075, 0.24];
const HISTORY_CASCADE = 0.030;

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function saturate(x) {
  return x / Math.sqrt(1.0 + x * x);
}

function hinge(x, w) {
  return 0.5 * (x + Math.sqrt(x * x + w * w));
}

function hingeSlope(x, w) {
  return 0.5 * (1.0 + x / Math.sqrt(x * x + w * w));
}

function lagFilter(y, u0, u1, dt, tau) {
  const q = dt / tau;
  const e = Math.exp(-q);
  const m = -Math.expm1(-q) / q;
  const out = new Array(y.length);
  for (let i = 0; i < y.length; i++) {
    out[i] = e * y[i] + (m - e) * u0[i] + (1.0 - m) * u1[i];
  }
  return out;
}

function solvePositiveDefinite5(m, y) {
  for (let k = 0; k < DOF; k++) {
    const mk = m[k];
    for (let j = k + 1; j < DOF; j++) {
      const mj = m[j];
      const q = mj[k] / mk[k];
      for (let i = k; i < DOF; i++) {
        mj[i] -= q * mk[i];
      }
      y[j] -= q * y[k];
    }
  }
  const x = [0, 0, 0, 0, 0];
  for (let k = DOF - 1; k >= 0; k--) {
    let acc = y[k];
    for (let j = k + 1; j < DOF; j++) acc -= m[k][j] * x[j];
    x[k] = acc / m[k][k];
  }
  return x;
}

export function natupyArmSwing(leftDeg, rightDeg) {
  return Math.max(-1.0, Math.min(1.0, (leftDeg - rightDeg) / NATUPY_ARM_SWING_DEG));
}

class NatuPyDynamics {
  constructor(c) {
    this.c = c;
    this.center = c.center;
    this.force = c.force;
    this.spin = c.spin;
    this.spinSquared = c.spin_squared;
    this.arm = c.arm;
    this.corner = c.corner;
    this.stopRadius = c.stop.radius;
    this.stopStiffness = c.stop.stiffness;
    this.z = [0, 0, 0, 0, 0];
    this.v = [0, 0, 0, 0, 0];
    this.tune(1.0, 1.0, 0.42);
  }

  tune(softness, damping, laxity = 0.42) {
    const c = this.c;
    const invSqrtS = 1.0 / Math.sqrt(Math.max(0.45, softness));
    const strapSlackShift = (laxity - 0.42) * 0.016;
    this.stiffness = c.stiffness.map((row) => row.map((v) => v / Math.max(0.45, softness)));
    this.damping = c.damping.map((row) => row.map((v) => v * damping));
    this.straps = c.straps.map((s) => {
      const slack = s.slack + strapSlackShift;
      return {
        direction: s.direction.map((v) => v * invSqrtS),
        slack,
        damping: s.damping * damping,
        preload: hinge(-slack, this.corner),
      };
    });
  }

  step(dt, d0, d1, arm0, arm1) {
    const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP - 1e-9));
    const h = dt / n;
    const interp = new Array(9);
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n;
      for (let k = 0; k < 9; k++) interp[k] = d0[k] + (d1[k] - d0[k]) * q;
      this._substep(h, interp, arm0 + (arm1 - arm0) * q);
    }
  }

  _substep(h, d, arm) {
    const z = this.z;
    const v = this.v;
    const r = [0, 0, 0];
    const rv = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      let ri = this.center[i];
      let rvi = 0;
      for (let k = 0; k < DOF; k++) {
        ri += this.force[k][i] * z[k];
        rvi += this.force[k][i] * v[k];
      }
      r[i] = ri;
      rv[i] = rvi;
    }

    const w = [d[3], d[4], d[5]];
    const a = [d[6], d[7], d[8]];
    const euler = cross(a, r);
    const cent = cross(w, cross(w, r));
    const cor = cross(w, rv);
    const u = [
      d[0] - euler[0] - cent[0] - 2 * cor[0],
      d[1] - euler[1] - cent[1] - 2 * cor[1] + NATUPY_GRAVITY,
      d[2] - euler[2] - cent[2] - 2 * cor[2],
    ];
    const ww = [
      w[0] * w[0],
      w[1] * w[1],
      w[2] * w[2],
      w[0] * w[1],
      w[1] * w[2],
      w[0] * w[2],
    ];

    const g = new Array(DOF);
    const m = new Array(DOF);
    for (let k = 0; k < DOF; k++) {
      let gk = this.arm[k] * arm + dot(this.spinSquared[k], ww);
      for (let i = 0; i < 3; i++) {
        gk += this.force[k][i] * u[i] + this.spin[k][i] * a[i];
      }
      gk -= dot(this.stiffness[k], z);
      g[k] = gk;

      const row = new Array(DOF);
      for (let j = 0; j < DOF; j++) {
        row[j] = (k === j ? 1.0 : 0.0) + h * this.damping[k][j];
      }
      m[k] = row;
    }

    for (let sIdx = 0; sIdx < this.straps.length; sIdx++) {
      const s = this.straps[sIdx];
      const stretch = dot(s.direction, z) - s.slack;
      const tension = hinge(stretch, this.corner) - s.preload;
      const hd = h * s.damping * hingeSlope(stretch, this.corner);
      for (let k = 0; k < DOF; k++) {
        const dk = s.direction[k];
        g[k] -= dk * tension;
        for (let j = 0; j < DOF; j++) {
          m[k][j] += hd * dk * s.direction[j];
        }
      }
    }

    const size = Math.sqrt(dot(z, z));
    if (size > this.stopRadius) {
      const fac = (this.stopStiffness * (size - this.stopRadius)) / size;
      for (let k = 0; k < DOF; k++) g[k] -= fac * z[k];
    }

    const rhs = new Array(DOF);
    for (let k = 0; k < DOF; k++) rhs[k] = v[k] + h * g[k];
    const nextV = solvePositiveDefinite5(m, rhs);
    for (let k = 0; k < DOF; k++) {
      v[k] = nextV[k];
      z[k] += h * nextV[k];
    }
  }
}

class NatuPyHistory {
  constructor() {
    this.last = null;
    this.single = null;
    this.triple = null;
  }

  static features(d, p) {
    const a = saturate(d[0] / 5);
    const b = saturate((d[1] + NATUPY_GRAVITY) / 5);
    const c = saturate(d[2] / 5);
    const u = saturate(d[3] / 2.5);
    const v = saturate(d[4] / 2.5);
    const w = saturate(d[5] / 2.5);
    const x = saturate(d[6] / 25);
    const y = saturate(d[7] / 25);
    const z = saturate(d[8] / 25);
    return [
      a, b, c, p, p * Math.abs(p), p * p, b * Math.abs(b), a * a, c * c, b * p,
      u, v, w, x, y, z,
      v * v, v * w, u * v, u * u, w * w, y * y, y * v, v * p, y * p, u * p, w * p,
      v * a, v * b, v * c, y * a, y * b, y * c,
      Math.abs(v) * v, Math.abs(y) * y, y * z, v * z, y * w, x * v,
      v * v * v, v * v * y, y * y * v,
      b * b, b * c, a * c, a * b, p * a, p * c, p * y * y,
    ];
  }

  step(dt, d, p) {
    const f = NatuPyHistory.features(d, p);
    if (!this.last) {
      this.single = [f.slice(), f.slice(), f.slice()];
      this.triple = [f.slice(), f.slice(), f.slice()];
    } else {
      for (let i = 0; i < 3; i++) {
        this.single[i] = lagFilter(this.single[i], this.last, f, dt, HISTORY_LAGS[i]);
      }
      let before = this.last;
      let now = f;
      const nextTriple = [];
      for (let i = 0; i < 3; i++) {
        const stage = this.triple[i];
        now = lagFilter(stage, before, now, dt, HISTORY_CASCADE);
        before = stage;
        nextTriple.push(now);
      }
      this.triple = nextTriple;
    }
    this.last = f;
    return [
      ...this.single[0],
      ...this.single[1],
      ...this.single[2],
      ...this.triple[2],
    ];
  }
}

export class NatuPySwayModel {
  constructor(coeffBundle, condition = "sports", { adult = true, side = "L", softness = 1.0, damping = 1.0, laxity = 0.42, support = 0.55, gathering = 0.45 } = {}) {
    if (adult !== true) {
      throw new Error("NatuPy FEM model is for adult bodies only.");
    }
    this.bundle = coeffBundle;
    this.side = side === "R" ? "R" : "L";
    this.sign = this.side === "L" ? 1.0 : -1.0;
    this.softness = 1.0;
    this.damping = 1.0;
    this.laxity = Math.max(0.0, Math.min(1.0, laxity));
    this.support = Math.max(0.0, Math.min(1.0, support));
    this.gathering = Math.max(0.0, Math.min(1.0, gathering));
    this.condition = "sports";
    this.setCondition(condition, { softness, damping, laxity, support, gathering });
  }

  setCondition(condition, { softness = this.softness, damping = this.damping, laxity = this.laxity, support = this.support, gathering = this.gathering } = {}) {
    const key = this.bundle[condition] ? condition : "sports";
    this.condition = key;
    this._c = this.bundle[key];
    this.volumeMl = Number(this._c.volume_ml || 534.21);
    this._points = NATUPY_POINTS.map((k) => this._c.readout.points[k]);
    this.rest = {};
    for (let i = 0; i < NATUPY_POINTS.length; i++) {
      const r = this._points[i].rest;
      this.rest[NATUPY_POINTS[i]] = [this.sign * r[0], r[1], r[2]];
    }
    this.softness = Math.max(1.0, Math.min(2.0, softness));
    this.damping = Math.max(0.25, Math.min(1.0, damping));
    this.laxity = Math.max(0.0, Math.min(1.0, laxity));
    this.support = Math.max(0.0, Math.min(1.0, support));
    this.gathering = Math.max(0.0, Math.min(1.0, gathering));
    this.reset();
  }

  _applyTuning() {
    if (!this._dynamics) return;
    const laxMul = 0.78 + this.laxity * 0.56;
    const supMul = 1.18 - this.support * 0.34;
    const effSoftness = Math.max(0.55, Math.min(2.5, this.softness * laxMul * supMul));
    const effDamping = Math.max(0.22, Math.min(1.65, this.damping * (0.82 + this.support * 0.42) * (1.10 - this.laxity * 0.22)));
    this._dynamics.tune(effSoftness, effDamping, this.laxity);
  }

  tune({ softness, damping, laxity, support, gathering } = {}) {
    if (typeof softness === "number") this.softness = Math.max(1.0, Math.min(2.0, softness));
    if (typeof damping === "number") this.damping = Math.max(0.25, Math.min(1.0, damping));
    if (typeof laxity === "number") this.laxity = Math.max(0.0, Math.min(1.0, laxity));
    if (typeof support === "number") this.support = Math.max(0.0, Math.min(1.0, support));
    if (typeof gathering === "number") this.gathering = Math.max(0.0, Math.min(1.0, gathering));
    this._applyTuning();
  }

  reset() {
    this._dynamics = new NatuPyDynamics(this._c.dynamics);
    this._applyTuning();
    this._history = new NatuPyHistory();
    this._force = [0, 0, 0];
    this._last = null;
  }

  /**
   * Injects a tactile surface force perturbation (from user touch/grab/slap in world meters)
   * directly into NatuPy's 5 modal velocities so pointer drags induce true FEM multi-mode sway.
   */
  applyExternalImpulse(localForceVec3, dt) {
    if (!this._dynamics) return;
    const f = this._dynamics.force;
    for (let k = 0; k < DOF; k++) {
      const proj = f[k][0] * this.sign * localForceVec3[0] + f[k][1] * localForceVec3[1] + f[k][2] * localForceVec3[2];
      this._dynamics.v[k] += proj * dt * 0.22 * this.softness;
    }
  }

  _forceAtRest(d) {
    const r = this._dynamics.center;
    const w = [d[3], d[4], d[5]];
    const a = [d[6], d[7], d[8]];
    const euler = cross(a, r);
    const cent = cross(w, cross(w, r));
    return [
      d[0] - euler[0] - cent[0],
      d[1] - euler[1] - cent[1] + NATUPY_GRAVITY,
      d[2] - euler[2] - cent[2],
    ];
  }

  _read(p) {
    const z = this._dynamics.z;
    const v = this._dynamics.v;
    const limit = this._c.readout.bend_limit;
    const bent = new Array(DOF);
    for (let i = 0; i < DOF; i++) {
      const t = z[i] / limit;
      bent[i] = z[i] / Math.sqrt(1.0 + t * t);
    }
    const f = [...z, p];
    for (let i = 0; i < DOF; i++) {
      for (let j = i; j < DOF; j++) {
        f.push(bent[i] * bent[j]);
      }
    }
    if (Math.abs(this.volumeMl - REFERENCE_ML) > 0.01) {
      f.push(p * Math.abs(p), p * p);
      for (let i = 0; i < DOF; i++) {
        const t = v[i] / 0.9;
        f.push(v[i] / Math.sqrt(1.0 + t * t));
      }
      for (let i = 0; i < 3; i++) {
        const t = this._force[i] / 23.0;
        f.push(this._force[i] / Math.sqrt(1.0 + t * t));
      }
    }
    const out = new Array(57);
    for (let pi = 0; pi < this._points.length; pi++) {
      const pt = this._points[pi];
      const wts = pt.weights;
      const dx = dot(f, wts[0]);
      const dy = dot(f, wts[1]);
      const dz = dot(f, wts[2]);
      const size = Math.hypot(dx, dy, dz);
      const cap = pt.limit;
      let sc = 1.0;
      if (size > cap && size > 1e-12) {
        sc = (cap + 0.5 * cap * (1.0 - Math.exp(-(size - cap) / (0.5 * cap)))) / size;
      }
      out[pi * 3 + 0] = dx * sc;
      out[pi * 3 + 1] = dy * sc;
      out[pi * 3 + 2] = dz * sc;
    }
    return out;
  }

  step(dt, drive, arm = 0.0) {
    const safeDt = Math.max(1e-4, Math.min(0.05, dt));
    let d = drive.slice();
    let p = Math.max(-1.0, Math.min(1.0, arm));
    if (this.side === "R") {
      d = [-d[0], d[1], d[2], d[3], -d[4], -d[5], d[6], -d[7], -d[8]];
      p = -p;
    }
    if (this._last) {
      this._dynamics.step(safeDt, this._last.d, d, this._last.p, p);
      if (Math.abs(this.volumeMl - REFERENCE_ML) > 0.01) {
        this._force = lagFilter(
          this._force,
          this._forceAtRest(this._last.d),
          this._forceAtRest(d),
          safeDt,
          0.015
        );
      }
    }
    this._last = { d, p };
    const out = this._read(p);
    const history = this._history.step(safeDt, d, p);
    const hWeights = this._c.history.weights;
    const capMm = this._c.history.cap_mm;
    for (let i = 0; i < 57; i++) {
      const hTerm = Math.max(-capMm, Math.min(capMm, dot(hWeights[i], history)));
      out[i] += 0.001 * hTerm;
    }

    const res = {};
    for (let i = 0; i < NATUPY_POINTS.length; i++) {
      const k = NATUPY_POINTS[i];
      res[k] = [this.sign * out[i * 3 + 0], out[i * 3 + 1], out[i * 3 + 2]];
    }
    return res;
  }
}

/**
 * Dual-side NatuPy FEM solver driven by live Babylon thorax bone kinematics (mixamorigSpine2).
 */
export class NatuPyDualSolver {
  constructor(coeffBundle, initialCondition = "sports") {
    this.bundle = coeffBundle;
    this.condition = coeffBundle[initialCondition] ? initialCondition : "sports";
    this.left = new NatuPySwayModel(coeffBundle, this.condition, { side: "L", adult: true });
    this.right = new NatuPySwayModel(coeffBundle, this.condition, { side: "R", adult: true });

    this._prevPos = null;
    this._vel = new Vector3();
    this._acc = new Vector3();
    this._prevQuat = null;
    this._omega = new Vector3();
    this._alpha = new Vector3();

    this.gravityMode = "stand";
    this.gravityVec = new Vector3(0, -NATUPY_GRAVITY, 0);
    this.laxity = 0.42;
    this.support = 0.55;
    this.gathering = 0.45;

    this.lastDrive = NATUPY_AT_REST.slice();
    this.lastArm = 0;
    this.lastDispL = null;
    this.lastDispR = null;
    this.lastMetrics = {
      condition: this.condition,
      n3MmL: [0, 0, 0],
      n3MmR: [0, 0, 0],
      maxAmpMm: 0,
      armSwing: 0,
      liftVsNoneMm: 0,
      volumeBaseCc: +(this.left.volumeMl || 534.21).toFixed(1),
      volumeCurrentCc: +(this.left.volumeMl || 534.21).toFixed(1),
      nippleDyMm: 0,
      upperLobeDyMm: 0,
    };
  }

  setGravityMode(mode) {
    const gMap = {
      stand: [0, -NATUPY_GRAVITY, 0],
      supine: [0, 0, -NATUPY_GRAVITY],
      prone: [0, 0, NATUPY_GRAVITY],
      zeroG: [0, 0, 0],
    };
    const k = gMap[mode] ? mode : "stand";
    this.gravityMode = k;
    this.gravityVec.set(gMap[k][0], gMap[k][1], gMap[k][2]);
  }

  setCondition(condition) {
    const mapped =
      condition === "bare" ? "none" :
      condition === "bralette_shorts" ? "bra" :
      condition === "crop_skirt" || condition === "silk_trousers" ? "bikini" :
      condition === "skinfit" || condition === "bra_leggings" || condition === "overshirt" ? "sports" :
      condition;
    if (mapped === this.condition || !this.bundle[mapped]) return;
    this.condition = mapped;
    this.left.setCondition(mapped);
    this.right.setCondition(mapped);
  }

  tune({ softness, damping, laxity, support, gathering } = {}) {
    if (typeof laxity === "number") this.laxity = Math.max(0.0, Math.min(1.0, laxity));
    if (typeof support === "number") this.support = Math.max(0.0, Math.min(1.0, support));
    if (typeof gathering === "number") this.gathering = Math.max(0.0, Math.min(1.0, gathering));
    this.left.tune({ softness, damping, laxity, support, gathering });
    this.right.tune({ softness, damping, laxity, support, gathering });
  }

  stepFromThorax(dt, thoraxPos, thoraxQuat, leftArmFlexDeg = 0, rightArmFlexDeg = 0) {
    const safeDt = Math.max(0.002, Math.min(0.04, dt));

    if (!this._prevPos || !this._prevQuat) {
      this._prevPos = thoraxPos.clone();
      this._prevQuat = thoraxQuat.clone();
    } else {
      const instVel = thoraxPos.subtract(this._prevPos).scale(1.0 / safeDt);
      const rawAcc = instVel.subtract(this._vel).scale(1.0 / safeDt);
      this._vel.scaleInPlace(0.65).addInPlace(instVel.scale(0.35));
      this._acc.scaleInPlace(0.72).addInPlace(rawAcc.scale(0.28));
      // Clamp numerical transients when switching poses abruptly
      if (this._acc.length() > 38.0) {
        this._acc.normalize().scaleInPlace(38.0);
      }
      this._prevPos.copyFrom(thoraxPos);

      // Relative angular velocity from world quaternion delta
      const qInv = Quaternion.Inverse(this._prevQuat);
      const dq = qInv.multiply(thoraxQuat);
      dq.normalize();
      if (dq.w < 0) {
        dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w;
      }
      const sinHalf = Math.hypot(dq.x, dq.y, dq.z);
      const angle = 2.0 * Math.atan2(sinHalf, dq.w);
      const factor = sinHalf > 1e-6 ? angle / (safeDt * sinHalf) : 0.0;
      const worldW = new Vector3(dq.x * factor, dq.y * factor, dq.z * factor);

      // Transform into thorax frame columns (left, up, forward)
      const invQ = Quaternion.Inverse(thoraxQuat);
      const localW = worldW.clone();
      worldW.rotateByQuaternionToRef(invQ, localW);
      if (localW.length() > 14.0) localW.normalize().scaleInPlace(14.0);

      const rawAlpha = localW.subtract(this._omega).scale(1.0 / safeDt);
      this._omega.scaleInPlace(0.65).addInPlace(localW.scale(0.35));
      this._alpha.scaleInPlace(0.72).addInPlace(rawAlpha.scale(0.28));
      if (this._alpha.length() > 95.0) this._alpha.normalize().scaleInPlace(95.0);
      this._prevQuat.copyFrom(thoraxQuat);
    }

    // Specific force in world = gravityVec - a_thorax, rotated into thorax local frame
    const worldSpecific = new Vector3(
      this.gravityVec.x - this._acc.x,
      this.gravityVec.y - this._acc.y,
      this.gravityVec.z - this._acc.z
    );
    const invQ = Quaternion.Inverse(thoraxQuat);
    const localF = new Vector3();
    worldSpecific.rotateByQuaternionToRef(invQ, localF);

    const drive = [
      localF.x, localF.y, localF.z,
      this._omega.x, this._omega.y, this._omega.z,
      this._alpha.x, this._alpha.y, this._alpha.z,
    ];
    const arm = natupyArmSwing(leftArmFlexDeg, rightArmFlexDeg);
    this.lastDrive = drive;
    this.lastArm = arm;

    const dispL = this.left.step(safeDt, drive, arm);
    const dispR = this.right.step(safeDt, drive, arm);

    // Apply anatomical garment lift (+Y) and cleavage gathering (medial -/+X) biases cleanly
    const liftBias = (this.support - 0.55) * 0.011;
    const gatherBias = (this.gathering - 0.45) * 0.010;
    const laxDropBias = (this.laxity - 0.42) * -0.008;
    for (let i = 0; i < NATUPY_POINTS.length; i++) {
      const pk = NATUPY_POINTS[i];
      const wY = pk.startsWith("B") ? 1.05 : pk.startsWith("N") ? 1.0 : pk.startsWith("M") ? 0.85 : 0.62;
      const wX = pk.startsWith("M") || pk.startsWith("N") ? 1.0 : 0.55;
      dispL[pk][0] -= gatherBias * wX;
      dispR[pk][0] += gatherBias * wX;
      dispL[pk][1] += (liftBias + laxDropBias) * wY;
      dispR[pk][1] += (liftBias + laxDropBias) * wY;
    }

    this.lastDispL = dispL;
    this.lastDispR = dispR;

    const noneY = this.bundle.none.readout.points.N3.rest[1];
    const curY = this.bundle[this.condition].readout.points.N3.rest[1];
    const n3L = dispL.N3;
    const n3R = dispR.N3;
    const u3L = dispL.U3;
    const u3R = dispR.U3;
    const maxAmpMm = Math.max(
      Math.hypot(n3L[0], n3L[1], n3L[2]) * 1000.0,
      Math.hypot(n3R[0], n3R[1], n3R[2]) * 1000.0
    );
    const volBase = Number(this.left.volumeMl || 534.21);
    const strainFrac = Math.max(-0.003, Math.min(0.003, (n3L[1] + n3R[1]) * 0.03));

    this.lastMetrics = {
      condition: this.condition,
      n3MmL: [n3L[0] * 1000, n3L[1] * 1000, n3L[2] * 1000],
      n3MmR: [n3R[0] * 1000, n3R[1] * 1000, n3R[2] * 1000],
      maxAmpMm,
      armSwing: arm,
      liftVsNoneMm: (curY - noneY) * 1000.0 + liftBias * 1000.0,
      volumeBaseCc: +volBase.toFixed(1),
      volumeCurrentCc: +(volBase * (1.0 - strainFrac)).toFixed(1),
      nippleDyMm: +((n3L[1] + n3R[1]) * 500.0).toFixed(1),
      upperLobeDyMm: +((u3L[1] + u3R[1]) * 500.0).toFixed(1),
    };

    return {
      dispL,
      dispR,
      metrics: this.lastMetrics,
    };
  }
}
