#!/usr/bin/env python3
"""
Morphological & Photophysical GLB Upgrade Pipeline for 'Nila' (Humanoit Model.glb).
Preserves all 52 Mixamo joints, skin weights, and all 51 ARKit face/jaw/lips/tongue morph targets.
Adds:
  1. Sculpted Nila default proportions (front waist pinch, widest hips, thick touching thighs,
     smooth glute-to-thigh side flow, teardrop bust, subtle organic micro-asymmetry).
  2. 14 live editable body measurement & soft-tissue physics morph targets on Fitted body.
  3. 4K (4096x2048) skin BaseColor, Normal (micro-pores & creases), and Roughness (T-zone oil vs
     matte cheeks), plus Central Heterochromia 768x768 eyes (charcoal limbus -> honey -> blue center).
  4. Long jet-black Type 2B/2C messy voluminous wavy hair mesh ('NilaLongWaves') rigged to Head/Spine
     reaching down to the lower back, alongside the original 'Baked hair cards' updo option.
"""

import io
import json
import math
import os
import struct
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, binary_dilation

ROOT_DIR = Path(__file__).resolve().parent.parent
SRC_GLB = str(ROOT_DIR / "assets" / "models" / "Model.glb")
DST_GLB = str(ROOT_DIR / "public" / "models" / "nila.glb")
PREVIEW_DIR = str(Path(tempfile.gettempdir()) / "glb_inspect")


def read_glb(path):
    with open(path, "rb") as f:
        magic, version, length = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67
        c0_len, c0_type = struct.unpack("<II", f.read(8))
        assert c0_type == 0x4E4F534A
        gltf = json.loads(f.read(c0_len).decode("utf-8"))
        c1_len, c1_type = struct.unpack("<II", f.read(8))
        assert c1_type == 0x004E4942
        bin_data = bytearray(f.read(c1_len))
    return gltf, bin_data


def compact_glb(gltf, bin_data):
    used = set()
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            used.add(acc["bufferView"])
        if "sparse" in acc:
            used.add(acc["sparse"]["indices"]["bufferView"])
            used.add(acc["sparse"]["values"]["bufferView"])
    for img in gltf.get("images", []):
        if "bufferView" in img:
            used.add(img["bufferView"])

    new_bin = bytearray()
    new_bvs = []
    remap = {}
    for old_idx in sorted(used):
        bv = dict(gltf["bufferViews"][old_idx])
        off = bv.get("byteOffset", 0)
        blen = bv["byteLength"]
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        new_off = len(new_bin)
        new_bin.extend(bin_data[off:off + blen])
        bv["byteOffset"] = new_off
        remap[old_idx] = len(new_bvs)
        new_bvs.append(bv)

    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
        if "sparse" in acc:
            acc["sparse"]["indices"]["bufferView"] = remap[acc["sparse"]["indices"]["bufferView"]]
            acc["sparse"]["values"]["bufferView"] = remap[acc["sparse"]["values"]["bufferView"]]
    for img in gltf.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = remap[img["bufferView"]]

    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    gltf["bufferViews"] = new_bvs
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)
    return new_bin


def write_glb(path, gltf, bin_data):
    bin_data = compact_glb(gltf, bin_data)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)


def read_raw(gltf, bin_data, bv_idx, offset_in_bv, count, ctype, ncomp):
    bv = gltf["bufferViews"][bv_idx]
    off = bv.get("byteOffset", 0) + offset_in_bv
    dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[ctype]
    stride = bv.get("byteStride")
    item_sz = ncomp * np.dtype(dtype).itemsize
    if not stride or stride == item_sz:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=off).copy()
    else:
        raw = bytearray(count * item_sz)
        for i in range(count):
            raw[i * item_sz:(i + 1) * item_sz] = bin_data[off + i * stride:off + i * stride + item_sz]
        arr = np.frombuffer(bytes(raw), dtype=dtype)
    return arr.reshape(count, ncomp) if ncomp > 1 else arr


def read_acc(gltf, bin_data, idx):
    acc = gltf["accessors"][idx]
    count = acc["count"]
    ctype = acc["componentType"]
    t = acc["type"]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[t]
    dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[ctype]
    if "bufferView" in acc:
        arr = read_raw(gltf, bin_data, acc["bufferView"], acc.get("byteOffset", 0), count, ctype, ncomp)
    else:
        arr = np.zeros((count, ncomp) if ncomp > 1 else (count,), dtype=dtype)
    if "sparse" in acc:
        sp = acc["sparse"]
        sc = sp["count"]
        idx_arr = read_raw(gltf, bin_data, sp["indices"]["bufferView"], sp["indices"].get("byteOffset", 0), sc, sp["indices"]["componentType"], 1)
        val_arr = read_raw(gltf, bin_data, sp["values"]["bufferView"], sp["values"].get("byteOffset", 0), sc, ctype, ncomp)
        arr[idx_arr] = val_arr
    if acc.get("normalized"):
        if dtype == np.uint8:
            arr = arr.astype(np.float32) / 255.0
        elif dtype == np.uint16:
            arr = arr.astype(np.float32) / 65535.0
    return arr


def append_buffer(gltf, bin_data, raw_bytes, target=None):
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    offset = len(bin_data)
    bin_data.extend(raw_bytes)
    bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
    if target is not None:
        bv["target"] = target
    bv_idx = len(gltf["bufferViews"])
    gltf["bufferViews"].append(bv)
    return bv_idx


def append_accessor(gltf, bin_data, arr, acc_type, ctype, target=None, include_minmax=False, normalized=False):
    raw_bytes = np.ascontiguousarray(arr).tobytes()
    bv_idx = append_buffer(gltf, bin_data, raw_bytes, target=target)
    acc = {
        "bufferView": bv_idx,
        "byteOffset": 0,
        "componentType": ctype,
        "count": int(arr.shape[0]),
        "type": acc_type,
    }
    if normalized:
        acc["normalized"] = True
    if include_minmax:
        if arr.ndim == 1:
            acc["min"] = [float(arr.min())]
            acc["max"] = [float(arr.max())]
        else:
            acc["min"] = [float(v) for v in arr.min(axis=0)]
            acc["max"] = [float(v) for v in arr.max(axis=0)]
    idx = len(gltf["accessors"])
    gltf["accessors"].append(acc)
    return idx


def overwrite_accessor_vec3(gltf, bin_data, acc_idx, arr_f32):
    arr_f32 = np.ascontiguousarray(arr_f32.astype(np.float32))
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    stride = bv.get("byteStride")
    raw = arr_f32.tobytes()
    if not stride or stride == 12:
        if len(raw) <= bv["byteLength"] - acc.get("byteOffset", 0):
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            bin_data[off:off + len(raw)] = raw
        else:
            bv_idx = append_buffer(gltf, bin_data, raw, target=bv.get("target"))
            acc["bufferView"] = bv_idx
            acc["byteOffset"] = 0
    else:
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        for i in range(arr_f32.shape[0]):
            bin_data[off + i * stride:off + i * stride + 12] = arr_f32[i].tobytes()
    acc["min"] = [float(v) for v in arr_f32.min(axis=0)]
    acc["max"] = [float(v) for v in arr_f32.max(axis=0)]


def gauss_band(v, center, width):
    return np.exp(-0.5 * ((v - center) / width) ** 2)


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def compute_sculpt_deltas(pos):
    """
    Compute smooth C2 spatial deformations purely from (x, y, z) so UV seam duplicate vertices
    always receive the identical displacement (zero seam cracks!).
    Coordinate convention in Model.glb:
      +Y = up (0..1.643m), +Z = front, -Z = back, +/-X = left/right.
    """
    x = pos[:, 0]
    y = pos[:, 1]
    z = pos[:, 2]
    absx = np.abs(x)
    signx = np.sign(x)

    torso_x_limit = 0.175 + 0.035 * smoothstep(0.95, 1.25, y)
    torso_mask = 1.0 - smoothstep(torso_x_limit - 0.025, torso_x_limit + 0.015, absx)
    leg_mask = (1.0 - smoothstep(0.19, 0.24, absx)) * (1.0 - smoothstep(0.84, 0.94, y))

    # 1. Waist pinch: crisp 24-inch (61 cm) natural hourglass taper from narrow ribcage without gym-hardened abs
    w_band = gauss_band(y, 1.055, 0.068) * torso_mask
    d_waist = np.zeros_like(pos)
    d_waist[:, 0] = -x * 0.138 * w_band
    front_core = smoothstep(-0.02, 0.08, z)
    back_lumbar = smoothstep(0.02, -0.06, z)
    d_waist[:, 2] = (-0.006 * front_core + 0.005 * back_lumbar) * w_band

    # 2. Hip width (~40 inches / ~102 cm): wide-set curved feminine iliac crest transitioning fluidly to outer thighs
    h_band = gauss_band(y, 0.835, 0.095) * torso_mask * (1.0 - smoothstep(0.95, 1.03, y))
    lat_factor = smoothstep(0.032, 0.145, absx)
    d_hips = np.zeros_like(pos)
    d_hips[:, 0] = signx * 0.016 * h_band * lat_factor

    # 3. Full gynoid thighs touching cleanly at rest without interpenetration & flowing from wide hips
    t_band = gauss_band(y, 0.675, 0.118) * (1.0 - smoothstep(0.79, 0.86, y)) * smoothstep(0.45, 0.54, y) * leg_mask
    medial = (1.0 - smoothstep(0.004, 0.085, absx)) * smoothstep(0.002, 0.010, absx)
    desired_inward = 0.011 * t_band * medial
    max_safe_inward = np.maximum(0.0, absx - 0.0014)
    inward_push = np.minimum(desired_inward, max_safe_inward)

    outer_thigh = smoothstep(0.07, 0.165, absx) * (1.0 - smoothstep(0.76, 0.84, y))
    front_quad = smoothstep(0.01, 0.095, z) * smoothstep(0.02, 0.09, absx)
    d_thighs = np.zeros_like(pos)
    d_thighs[:, 0] = -signx * inward_push + signx * 0.0085 * t_band * outer_thigh
    d_thighs[:, 2] = 0.0085 * t_band * front_quad

    # 4. Voluptuous glutes + gravity under-butt crescent fold flowing smoothly into full hamstrings
    back_mask = smoothstep(-0.01, -0.085, z) * torso_mask
    glute_peak = gauss_band(y, 0.836, 0.076) * back_mask
    ham_bridge = gauss_band(y, 0.722, 0.096) * smoothstep(-0.012, -0.082, z) * leg_mask
    lower_ham = gauss_band(y, 0.600, 0.088) * smoothstep(-0.010, -0.065, z) * leg_mask
    glute_lat = 1.0 - smoothstep(0.115, 0.195, absx)
    fold_y = 0.772 + 0.015 * np.clip((absx - 0.035) / 0.11, 0.0, 1.0) ** 2
    glute_fold_band = gauss_band(y - fold_y, 0.0, 0.0085) * smoothstep(0.012, 0.035, absx) * (1.0 - smoothstep(0.125, 0.168, absx)) * smoothstep(-0.035, -0.105, z)

    d_glutes = np.zeros_like(pos)
    d_glutes[:, 2] = (-0.015 * glute_peak - 0.018 * ham_bridge - 0.009 * lower_ham) * glute_lat + 0.0045 * glute_fold_band
    d_glutes[:, 1] = 0.006 * glute_peak * glute_lat - 0.0016 * glute_fold_band

    # 5. Soft 38D/DD natural pendulum bust: 45% straight-to-concave upper slope -> 55% heavier convex lower pole + under-bust crescent fold + natural button nipple & 6 cm areola contour
    bust_x = gauss_band(absx, 0.072, 0.048)
    bust_upper_slope = gauss_band(y, 1.246, 0.034) * smoothstep(0.055, 0.130, z)
    bust_lower_pole = gauss_band(y, 1.182, 0.044) * smoothstep(0.070, 0.145, z)
    bust_mask = bust_x * gauss_band(y, 1.190, 0.050) * smoothstep(0.070, 0.142, z) * torso_mask
    sternum_sep = np.exp(-0.5 * (absx / 0.018) ** 2) * gauss_band(y, 1.205, 0.055) * smoothstep(0.06, 0.13, z)

    ub_y = 1.147 - 0.010 * np.clip((absx - 0.072) / 0.045, -1.0, 1.0) ** 2
    ub_fold = gauss_band(y - ub_y, 0.0, 0.0072) * smoothstep(0.022, 0.046, absx) * (1.0 - smoothstep(0.115, 0.152, absx)) * smoothstep(0.055, 0.125, z)

    # Left & Right ~5.8 cm areola gentle bevel + ~20deg upward button nipple apex projection (hidden cleanly inside Skin-Fit bra via phys_sports_bra_lift)
    r_left = np.sqrt((x - 0.0685) ** 2 + (y - 1.1890) ** 2)
    r_right = np.sqrt((x + 0.0690) ** 2 + (y - 1.1920) ** 2)
    r_min = np.minimum(r_left, r_right)
    areola_mound = np.exp(-0.5 * (r_min / 0.017) ** 2) * smoothstep(0.145, 0.180, z)
    # Right nipple slightly more defined (+0.4mm), slight +20deg upward inclination (+Y/+Z)
    nip_proj = (
        np.exp(-0.5 * (r_left / 0.0054) ** 2) * 0.90
        + np.exp(-0.5 * (r_right / 0.0052) ** 2) * 1.05
    ) * smoothstep(0.155, 0.185, z)

    d_bust = np.zeros_like(pos)
    d_bust[:, 2] = (
        0.0085 * bust_x * bust_lower_pole * torso_mask
        - 0.0046 * bust_x * bust_upper_slope * torso_mask
        - 0.0038 * ub_fold
        - 0.0030 * sternum_sep
        + 0.0012 * areola_mound
        + 0.0024 * nip_proj
    )
    d_bust[:, 1] = -0.0032 * bust_mask - 0.0012 * ub_fold + 0.00085 * nip_proj
    d_bust[:, 0] = signx * 0.0032 * bust_mask

    # 6. Soft feminine jaw/chin transition (zero harsh masculinity, subtle mandibular smoothness)
    chin_band = gauss_band(y, 1.460, 0.018) * (1.0 - smoothstep(0.04, 0.07, absx)) * smoothstep(0.01, 0.06, z)
    d_chin = np.zeros_like(pos)
    d_chin[:, 1] = 0.0024 * chin_band
    d_chin[:, 2] = -0.0018 * chin_band

    # 7. Shoulder breadth
    sh_band = gauss_band(y, 1.35, 0.058) * smoothstep(0.11, 0.19, absx) * (1.0 - smoothstep(0.22, 0.30, absx))
    d_shoulders = np.zeros_like(pos)
    d_shoulders[:, 0] = signx * 0.012 * sh_band

    # 8. Soft living abdominal contour (delicate linea alba & gentle oblique taper without 6-pack cuts)
    ab_mid = gauss_band(absx, 0.0, 0.013) * gauss_band(y, 1.045, 0.085) * smoothstep(0.06, 0.12, z)
    ab_side = gauss_band(absx, 0.046, 0.015) * gauss_band(y, 1.045, 0.085) * smoothstep(0.06, 0.12, z)
    ab_wall = gauss_band(absx, 0.024, 0.014) * gauss_band(y, 1.045, 0.080) * smoothstep(0.065, 0.12, z)
    oblique = gauss_band(absx, 0.105, 0.025) * gauss_band(y, 1.04, 0.075) * smoothstep(0.01, 0.08, z)
    d_core = np.zeros_like(pos)
    d_core[:, 2] = -0.0052 * ab_mid - 0.0030 * ab_side + 0.0040 * ab_wall + 0.0028 * oblique
    d_core[:, 0] = -signx * 0.0035 * oblique

    # 9. Arm muscles along actual Model.glb upper-arm & forearm bones
    arm_mask = smoothstep(0.155, 0.205, absx)
    ua_dx, ua_dy = 0.276 - 0.146, 1.145 - 1.317
    ua_len2 = ua_dx * ua_dx + ua_dy * ua_dy
    t_ua = np.clip(((absx - 0.146) * ua_dx + (y - 1.317) * ua_dy) / ua_len2, 0.0, 1.0)
    ua_dist_x = absx - (0.146 + t_ua * ua_dx)
    ua_dist_y = y - (1.317 + t_ua * ua_dy)
    ua_rad = np.sqrt(ua_dist_x ** 2 + ua_dist_y ** 2)
    bicep_env = np.exp(-0.5 * ((t_ua - 0.52) / 0.24) ** 2) * (1.0 - smoothstep(0.035, 0.068, ua_rad)) * arm_mask
    bicep_front = smoothstep(-0.025, 0.028, z + 0.018)
    tricep_back = smoothstep(0.005, -0.045, z + 0.018)

    fa_dx, fa_dy, fa_dz = 0.379 - 0.276, 1.022 - 1.145, 0.111 + 0.015
    fa_len2 = fa_dx ** 2 + fa_dy ** 2 + fa_dz ** 2
    t_fa = np.clip(((absx - 0.276) * fa_dx + (y - 1.145) * fa_dy + (z + 0.015) * fa_dz) / fa_len2, 0.0, 1.0)
    brachio_env = np.exp(-0.5 * ((t_fa - 0.32) / 0.22) ** 2) * smoothstep(0.25, 0.30, absx)

    d_biceps_l = np.zeros_like(pos)
    d_biceps_l[x > 0, 2] = (0.0105 * bicep_env * bicep_front + 0.0050 * brachio_env)[x > 0]
    d_biceps_l[x > 0, 1] = (0.0060 * bicep_env * bicep_front)[x > 0]
    d_biceps_l[x > 0, 0] = (-0.0028 * bicep_env * bicep_front)[x > 0]

    d_biceps_r = np.zeros_like(pos)
    d_biceps_r[x < 0, 2] = (0.0105 * bicep_env * bicep_front + 0.0050 * brachio_env)[x < 0]
    d_biceps_r[x < 0, 1] = (0.0060 * bicep_env * bicep_front)[x < 0]
    d_biceps_r[x < 0, 0] = (0.0028 * bicep_env * bicep_front)[x < 0]

    d_triceps = np.zeros_like(pos)
    d_triceps[:, 2] = -0.0085 * bicep_env * tricep_back
    d_triceps[:, 0] = signx * 0.0036 * bicep_env * tricep_back

    # 10. Deltoids & trapezius/clavicle pull
    delt_env = gauss_band(absx, 0.178, 0.036) * gauss_band(y, 1.335, 0.045)
    trap_env = gauss_band(absx, 0.082, 0.032) * gauss_band(y, 1.395, 0.030) * smoothstep(-0.08, 0.03, z)
    d_delts = np.zeros_like(pos)
    d_delts[:, 0] = signx * 0.010 * delt_env
    d_delts[:, 1] = 0.006 * delt_env + 0.005 * trap_env
    d_delts[:, 2] = 0.0035 * delt_env * smoothstep(-0.02, 0.05, z)

    # 11. Gluteus maximus live contraction (tight lift & medius lock)
    d_glute_flex = np.zeros_like(pos)
    d_glute_flex[:, 1] = 0.012 * glute_peak * glute_lat
    d_glute_flex[:, 2] = -0.009 * glute_peak * glute_lat + 0.004 * ham_bridge * glute_lat
    d_glute_flex[:, 0] = -signx * 0.0045 * glute_peak * smoothstep(0.04, 0.14, absx)

    # 12. Independent Left/Right Quadriceps (soft gynoid overlay unless actively engaged)
    vmo_mask = gauss_band(y, 0.565, 0.068) * gauss_band(absx, 0.062, 0.032) * smoothstep(0.01, 0.085, z) * leg_mask
    rf_mask = gauss_band(y, 0.665, 0.088) * gauss_band(absx, 0.105, 0.045) * smoothstep(0.015, 0.10, z) * leg_mask
    quad_tot = np.clip(rf_mask * 0.9 + vmo_mask * 0.85, 0.0, 1.2)
    d_quads_l = np.zeros_like(pos)
    d_quads_l[x > 0, 2] = (0.0120 * quad_tot)[x > 0]
    d_quads_l[x > 0, 0] = (0.0055 * rf_mask * smoothstep(0.09, 0.16, absx))[x > 0]
    d_quads_r = np.zeros_like(pos)
    d_quads_r[x < 0, 2] = (0.0120 * quad_tot)[x < 0]
    d_quads_r[x < 0, 0] = (-0.0055 * rf_mask * smoothstep(0.09, 0.16, absx))[x < 0]

    # 13. Calves gastrocnemius contraction (soft diamond contour tapering to slim ankles)
    calf_peak = gauss_band(y, 0.315, 0.062) * smoothstep(-0.005, -0.055, z) * leg_mask
    achilles = gauss_band(y, 0.175, 0.055) * smoothstep(-0.01, -0.05, z) * leg_mask
    d_calves = np.zeros_like(pos)
    d_calves[:, 2] = -0.0095 * calf_peak + 0.0030 * achilles
    d_calves[:, 0] = signx * 0.0035 * calf_peak * smoothstep(0.08, 0.14, absx)

    # 14. Skin joint-stretch & neck SCM / clavicle skin sliding
    scm = gauss_band(absx, 0.028, 0.012) * gauss_band(y, 1.428, 0.032) * smoothstep(0.01, 0.06, z)
    clav_skin = gauss_band(absx, 0.065, 0.035) * gauss_band(y, 1.352, 0.014) * smoothstep(0.02, 0.08, z)
    d_skin_stretch = np.zeros_like(pos)
    d_skin_stretch[:, 2] = 0.0030 * scm + 0.0026 * clav_skin - 0.0022 * chin_band
    d_skin_stretch[:, 1] = 0.0018 * clav_skin

    # 15. Garment compression morphs (smooths subtle nipple tip under sports bra compression, shapes underband, glute lift & boyshort hem)
    underband = gauss_band(y, 1.116, 0.012) * torso_mask * smoothstep(0.01, 0.11, z)
    d_sports_bra = np.zeros_like(pos)
    d_sports_bra[:, 1] = 0.019 * bust_mask - 0.0008 * nip_proj
    d_sports_bra[:, 2] = -0.016 * bust_mask - 0.0068 * underband - 0.0023 * nip_proj
    d_sports_bra[:, 0] = -signx * 0.0075 * bust_mask

    lower_pole = bust_mask * smoothstep(1.23, 1.145, y)
    upper_pole = bust_mask * smoothstep(1.18, 1.26, y)
    d_normal_bra = np.zeros_like(pos)
    d_normal_bra[:, 1] = -0.009 * bust_mask
    d_normal_bra[:, 2] = 0.008 * lower_pole - 0.004 * upper_pole

    d_leggings = np.zeros_like(pos)
    d_leggings[:, 1] = 0.017 * glute_peak * glute_lat
    d_leggings[:, 2] = 0.009 * glute_peak * glute_lat - 0.008 * ham_bridge * glute_lat
    d_leggings[:, 0] = -signx * 0.006 * (t_band * outer_thigh + h_band * lat_factor)

    hem_indent = gauss_band(y, 0.762, 0.010) * leg_mask * smoothstep(0.02, 0.12, absx)
    hem_bulge = gauss_band(y, 0.735, 0.014) * leg_mask * smoothstep(-0.02, -0.10, z)
    d_shorts_fold = np.zeros_like(pos)
    d_shorts_fold[:, 2] = 0.0052 * hem_indent - 0.0065 * hem_bulge
    d_shorts_fold[:, 0] = -signx * 0.0040 * hem_indent
    d_shorts_fold[:, 1] = -0.0038 * hem_bulge

    wb_indent = gauss_band(y, 0.975, 0.011) * torso_mask
    wb_puff = (gauss_band(y, 1.002, 0.011) + gauss_band(y, 0.948, 0.011)) * torso_mask
    d_waistband = np.zeros_like(pos)
    rad = np.sqrt(x * x + z * z) + 1e-6
    d_waistband[:, 0] = (-0.0065 * wb_indent + 0.0020 * wb_puff) * (x / rad)
    d_waistband[:, 2] = (-0.0065 * wb_indent + 0.0020 * wb_puff) * (z / rad)

    chest_breathe = gauss_band(y, 1.24, 0.09) * torso_mask * smoothstep(-0.02, 0.12, z)
    d_breathe = np.zeros_like(pos)
    d_breathe[:, 2] = 0.0085 * chest_breathe
    d_breathe[:, 1] = 0.0052 * chest_breathe

    d_exert = (d_quads_l + d_quads_r) * 0.40 + d_core * 0.45 + d_glute_flex * 0.35

    # Natural organic bilateral human asymmetries (South Indian cranial occipital vault + brow, breast, hip, glute & thigh)
    asym = np.zeros_like(pos)
    occipital = smoothstep(1.535, 1.575, y) * (1.0 - smoothstep(1.615, 1.642, y)) * smoothstep(-0.045, -0.072, z) * (1.0 - smoothstep(0.035, 0.075, absx))
    face_asym = smoothstep(1.45, 1.58, y) * gauss_band(x, 0.034, 0.025) * smoothstep(0.03, 0.09, z)
    bust_l_soft = bust_mask * smoothstep(0.0, 0.025, x)
    hip_r_lift = h_band * smoothstep(0.0, 0.030, -x) * smoothstep(0.08, 0.18, -x)
    thigh_l_full = t_band * outer_thigh * smoothstep(0.0, 0.030, x)
    glute_r_proj = glute_peak * glute_lat * smoothstep(0.0, 0.025, -x)
    knee_r_lift = gauss_band(y, 0.47, 0.032) * smoothstep(0.02, 0.10, -x)

    asym[:, 0] = 0.0018 * thigh_l_full
    asym[:, 1] = 0.0009 * face_asym - 0.0024 * bust_l_soft + 0.0024 * hip_r_lift + 0.0015 * knee_r_lift
    asym[:, 2] = -0.0028 * occipital + 0.0005 * face_asym + 0.0012 * bust_l_soft - 0.0018 * glute_r_proj

    base_delta = (
        0.86 * d_waist
        + 0.42 * d_hips
        + 0.72 * d_thighs
        + 0.84 * d_glutes
        + 0.72 * d_bust
        + 0.85 * d_chin
        + 0.28 * d_core
        + 0.25 * (d_quads_l + d_quads_r)
        + asym
    )

    morph_deltas = [
        ("body_waist_pinch", d_waist * 1.15),
        ("body_hip_width", d_hips * 1.25),
        ("body_thigh_fullness", d_thighs * 1.20),
        ("body_glute_flow", d_glutes * 1.20),
        ("body_bust_volume", d_bust * 1.35),
        ("body_shoulders", d_shoulders * 1.25),
        ("body_muscle_tone", d_core * 1.35 + (d_quads_l + d_quads_r) * 0.85 + d_delts * 0.5),
        ("phys_sports_bra_lift", d_sports_bra),
        ("phys_normal_bra_drop", d_normal_bra),
        ("phys_leggings_glute_lift", d_leggings),
        ("phys_shorts_glute_fold", d_shorts_fold),
        ("phys_waistband_indent", d_waistband),
        ("phys_breathe_expand", d_breathe),
        ("phys_exertion_flex", d_exert),
        ("phys_muscle_biceps_l", d_biceps_l),
        ("phys_muscle_biceps_r", d_biceps_r),
        ("phys_muscle_triceps", d_triceps),
        ("phys_muscle_delts", d_delts),
        ("phys_muscle_core", d_core * 1.35),
        ("phys_muscle_glutes", d_glute_flex),
        ("phys_muscle_quads_l", d_quads_l),
        ("phys_muscle_quads_r", d_quads_r),
        ("phys_muscle_calves", d_calves),
        ("phys_skin_joint_stretch", d_skin_stretch),
    ]
    return base_delta, morph_deltas


def recompute_welded_normals(pos, indices):
    tris = indices.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    vnorm = np.zeros_like(pos, dtype=np.float64)
    np.add.at(vnorm, tris[:, 0], fn)
    np.add.at(vnorm, tris[:, 1], fn)
    np.add.at(vnorm, tris[:, 2], fn)

    q = np.round(pos * 100000.0).astype(np.int64)
    keys = np.core.records.fromarrays([q[:, 0], q[:, 1], q[:, 2]], names="x,y,z")
    _, inv, counts = np.unique(keys, return_inverse=True, return_counts=True)
    if (counts > 1).any():
        sum_n = np.zeros((counts.shape[0], 3), dtype=np.float64)
        np.add.at(sum_n, inv, vnorm)
        vnorm = sum_n[inv]

    lens = np.linalg.norm(vnorm, axis=1, keepdims=True)
    vnorm = vnorm / np.maximum(lens, 1e-12)
    return vnorm.astype(np.float32)


def rasterize_uv_xyz(pos, uv, indices, width, height):
    xyz_img = np.zeros((height, width, 3), dtype=np.float32)
    mask = np.zeros((height, width), dtype=bool)
    tris = indices.reshape(-1, 3)
    px = uv[:, 0] * (width - 1)
    py = uv[:, 1] * (height - 1)

    for a, b, c in tris:
        x0, y0 = px[a], py[a]
        x1, y1 = px[b], py[b]
        x2, y2 = px[c], py[c]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-6:
            continue
        minx = max(0, int(math.floor(min(x0, x1, x2))))
        maxx = min(width - 1, int(math.ceil(max(x0, x1, x2))))
        miny = max(0, int(math.floor(min(y0, y1, y2))))
        maxy = min(height - 1, int(math.ceil(max(y0, y1, y2))))
        if maxx < minx or maxy < miny:
            continue
        gx = np.arange(minx, maxx + 1, dtype=np.float32)[None, :]
        gy = np.arange(miny, maxy + 1, dtype=np.float32)[:, None]
        w0 = ((x1 - gx) * (y2 - gy) - (x2 - gx) * (y1 - gy)) / area
        w1 = ((x2 - gx) * (y0 - gy) - (x0 - gx) * (y2 - gy)) / area
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not inside.any():
            continue
        sub_xyz = xyz_img[miny:maxy + 1, minx:maxx + 1]
        sub_m = mask[miny:maxy + 1, minx:maxx + 1]
        p_interp = (
            w0[..., None] * pos[a]
            + w1[..., None] * pos[b]
            + w2[..., None] * pos[c]
        )
        sub_xyz[inside] = p_interp[inside]
        sub_m[inside] = True

    for _ in range(3):
        dil = binary_dilation(mask) & (~mask)
        if not dil.any():
            break
        ys, xs = np.where(dil)
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            ny = np.clip(ys + dy, 0, height - 1)
            nx = np.clip(xs + dx, 0, width - 1)
            valid = mask[ny, nx]
            xyz_img[ys[valid], xs[valid]] = xyz_img[ny[valid], nx[valid]]
            mask[ys[valid], xs[valid]] = True

    return xyz_img, mask


def enhance_skin_textures(bc_bytes, mr_bytes, nm_bytes, pos, uv, indices):
    bc_img = Image.open(io.BytesIO(bc_bytes)).convert("RGBA")
    mr_img = Image.open(io.BytesIO(mr_bytes)).convert("RGBA")
    nm_img = Image.open(io.BytesIO(nm_bytes)).convert("RGBA")

    W, H = bc_img.size  # 4096 x 2048
    bc = np.array(bc_img, dtype=np.float32)
    mr = np.array(mr_img, dtype=np.float32)
    nm = np.array(nm_img, dtype=np.float32)

    print("Rasterizing 3D UV correspondence (1024x512 -> 4096x2048)...", flush=True)
    xyz_lo, mask_lo = rasterize_uv_xyz(pos, uv, indices, W // 4, H // 4)
    from scipy.ndimage import zoom
    xyz = zoom(xyz_lo, (4, 4, 1), order=1)
    mask = zoom(mask_lo.astype(np.float32), (4, 4), order=0) > 0.5
    px = xyz[:, :, 0]
    py = xyz[:, :, 1]
    pz = xyz[:, :, 2]
    absx = np.abs(px)

    luma = (0.299 * bc[:, :, 0] + 0.587 * bc[:, :, 1] + 0.114 * bc[:, :, 2]) / 255.0

    # Clean baked undergarment/tan-line seams seamlessly without neck shadow bleeding
    mask_f = mask.astype(np.float32)
    den = np.maximum(gaussian_filter(mask_f, sigma=14.0), 1e-4)
    bc_smooth = np.stack([gaussian_filter(bc[:, :, c] * mask_f, sigma=14.0) / den for c in range(3)], axis=-1)

    den_nm = np.maximum(gaussian_filter(mask_f, sigma=5.0), 1e-4)
    nm_smooth = np.stack([gaussian_filter(nm[:, :, c] * mask_f, sigma=5.0) / den_nm for c in range(3)], axis=-1)

    # Keep neck faces pristine while removing baked garment/collar strap tan seams up to y=1.445
    torso_clean_zone = mask & (py > 0.72) & (py < 1.445) & (absx < 0.24)
    upper_strap_zone = mask & (py >= 1.20) & (py <= 1.445) & (absx >= 0.025) & (absx <= 0.185)
    midriff_band = mask & (py >= 0.90) & (py <= 1.22) & (absx < 0.22)
    limb_clean_zone = mask & ((py < 0.92) | (absx > 0.21))
    seam_clean = torso_clean_zone | limb_clean_zone

    # Preserve navel recess and bust contour
    preserve_navel = np.exp(-0.5 * (absx / 0.018) ** 2) * np.exp(-0.5 * ((py - 1.035) / 0.022) ** 2)
    preserve_bust = np.exp(-0.5 * ((absx - 0.085) / 0.042) ** 2) * np.exp(-0.5 * ((py - 1.195) / 0.042) ** 2) * smoothstep(0.08, 0.13, pz)
    preserve_zone = np.clip(preserve_navel + preserve_bust, 0.0, 1.0)

    nm_dx = np.abs(nm[:, :, 0] - 128.0) + np.abs(nm[:, :, 1] - 128.0)
    strap_ridge = seam_clean & (nm_dx > 8.0)
    bc_diff = np.abs(bc[:, :, :3] - bc_smooth).mean(axis=-1)
    tan_band = (upper_strap_zone | midriff_band | limb_clean_zone) & (bc_diff > 2.0)

    strap_mask = gaussian_filter((strap_ridge | tan_band).astype(np.float32), sigma=7.5)
    strap_mask = np.clip(np.maximum(strap_mask * 2.2, (upper_strap_zone | midriff_band).astype(np.float32) * 0.90), 0.0, 1.0) * seam_clean.astype(np.float32) * (1.0 - preserve_zone * 0.85)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - strap_mask[..., None]) + bc_smooth * strap_mask[..., None]

    blend_nm = np.clip(seam_clean.astype(np.float32) * 0.55 + strap_mask * 0.45, 0.0, 1.0) * (1.0 - preserve_zone * 0.7)
    nm[:, :, :3] = nm[:, :, :3] * (1.0 - blend_nm[..., None]) + nm_smooth * blend_nm[..., None]

    # Clean heavy baked eyeshadow/dark under-eye rings while preserving subtle 1.2mm lash margin depth
    orbital_zone = mask & (absx > 0.014) & (absx < 0.052) & (py > 1.533) & (py < 1.568) & (pz > 0.072)
    lash_margin = np.exp(-0.5 * ((py - 1.5515) / 0.0022) ** 2) * smoothstep(0.081, 0.086, pz)
    orbital_clean = orbital_zone.astype(np.float32) * (1.0 - 0.78 * lash_margin) * (1.0 - smoothstep(1.562, 1.568, py))
    porcelain_lid = np.array([174.0, 130.0, 98.0], dtype=np.float32)
    dark_defect = np.clip((164.0 - bc[:, :, :3].mean(axis=-1)) / 92.0, 0.0, 1.0)
    lid_fix = np.clip(orbital_clean * dark_defect * 0.88, 0.0, 0.88)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - lid_fix[..., None]) + porcelain_lid[None, None, :] * lid_fix[..., None]

    # Soft natural upper lashline tightline + organic brow arch depth (eliminates subpixel gaps on individual hair cards)
    upper_lid_curve = 1.5536 - 0.0030 * ((absx - 0.029) / 0.012) ** 2
    tightline = (
        mask.astype(np.float32)
        * smoothstep(0.016, 0.021, absx) * (1.0 - smoothstep(0.039, 0.044, absx))
        * np.exp(-0.5 * ((py - upper_lid_curve) / 0.0014) ** 2)
        * smoothstep(0.081, 0.085, pz)
    )
    brow_curve = 1.5618 + 0.0042 * smoothstep(0.016, 0.036, absx) - 0.0035 * smoothstep(0.036, 0.048, absx)
    brow_under = (
        mask.astype(np.float32)
        * smoothstep(0.014, 0.018, absx) * (1.0 - smoothstep(0.045, 0.050, absx))
        * np.exp(-0.5 * ((py - brow_curve) / 0.0022) ** 2)
        * smoothstep(0.081, 0.085, pz)
    )
    liner_col = np.array([32.0, 24.0, 22.0], dtype=np.float32)
    brow_col = np.array([56.0, 42.0, 36.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - tightline[..., None] * 0.62) + liner_col[None, None, :] * (tightline[..., None] * 0.62)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - brow_under[..., None] * 0.42) + brow_col[None, None, :] * (brow_under[..., None] * 0.42)

    # Natural irregular widow-soft hairline with temple & nape baby-hair feathering
    widow_dip = 0.011 * np.exp(-0.5 * (px / 0.016) ** 2)
    hairline_jit = 0.0045 * np.sin(px * 115.0) + 0.0030 * np.cos(px * 235.0 - py * 40.0)
    forehead_line = 1.608 - widow_dip - 0.042 * smoothstep(0.025, 0.072, absx) + hairline_jit
    scalp_crown = smoothstep(forehead_line - 0.008, forehead_line + 0.010, py) * (1.0 - smoothstep(0.068, 0.086, pz))
    scalp_part = (1.0 - smoothstep(0.006, 0.018, absx)) * smoothstep(1.594, 1.610, py) * smoothstep(0.020, 0.062, pz)
    scalp_back = smoothstep(1.484 + 0.004 * np.sin(px * 140.0), 1.520, py) * (1.0 - smoothstep(-0.014, 0.022, pz))
    scalp_temple = smoothstep(1.542 + hairline_jit, 1.578, py) * smoothstep(0.056, 0.074, absx) * (1.0 - smoothstep(0.014, 0.048, pz))
    baby_wisp = (
        np.exp(-0.5 * ((py - (forehead_line - 0.005)) / 0.006) ** 2)
        * smoothstep(0.042, 0.068, absx) * (1.0 - smoothstep(0.078, 0.092, absx))
        * np.clip(0.55 + 0.45 * np.sin(px * 680.0 + py * 420.0), 0.0, 1.0)
    )
    scalp_mask = np.clip(
        np.maximum(np.maximum(scalp_crown, scalp_part * 0.85), np.maximum(scalp_back, np.maximum(scalp_temple, baby_wisp * 0.62))),
        0.0, 1.0,
    ) * mask.astype(np.float32)

    skin_zone = mask & (luma > 0.30) & (scalp_mask < 0.45)

    # Fair Indian Golden-Porcelain Complexion + lived-in regional melanin variation
    warm_gain = np.array([1.03, 1.045, 1.04], dtype=np.float32)
    bc_lit = np.clip(bc[:, :, :3] * warm_gain[None, None, :], 0, 255)
    s_blend = np.clip((luma - 0.30) / 0.25, 0.0, 1.0) * mask.astype(np.float32) * (1.0 - scalp_mask)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - s_blend[..., None]) + bc_lit * s_blend[..., None]

    # Seamless Gaussian regional sun-kissed shoulder/joint modulation (no hard rectangular torso bands)
    shoulder_warm = np.exp(-0.5 * ((py - 1.385) / 0.055) ** 2) * smoothstep(0.09, 0.20, absx)
    strap_tan_hint = shoulder_warm * np.exp(-0.5 * ((absx - 0.148) / 0.014) ** 2) * 0.032
    torso_cool = np.exp(-0.5 * ((py - 1.02) / 0.14) ** 2) * np.exp(-0.5 * (absx / 0.14) ** 2)
    joint_pigment = np.clip(
        np.exp(-0.5 * ((py - 0.472) / 0.040) ** 2) * (1.0 - smoothstep(0.10, 0.17, absx)) * 0.45
        + np.exp(-0.5 * ((absx - 0.278) / 0.032) ** 2) * np.exp(-0.5 * ((py - 1.145) / 0.036) ** 2) * 0.40
        + (1.0 - smoothstep(0.045, 0.095, py)) * 0.40,
        0.0, 1.0,
    )
    regional_mult = (
        1.0
        - shoulder_warm[..., None] * np.array([0.018, 0.032, 0.042], dtype=np.float32)
        + strap_tan_hint[..., None] * np.array([0.025, 0.028, 0.032], dtype=np.float32)
        + torso_cool[..., None] * np.array([0.012, 0.016, 0.018], dtype=np.float32)
        - joint_pigment[..., None] * np.array([0.028, 0.042, 0.050], dtype=np.float32)
    )
    bc[:, :, :3] = np.clip(bc[:, :, :3] * (1.0 + (regional_mult - 1.0) * skin_zone[..., None]), 0, 255)

    scalp_root = np.array([12.0, 10.0, 11.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - scalp_mask[..., None] * 0.94) + scalp_root[None, None, :] * (scalp_mask[..., None] * 0.94)

    # Delicate biological vascular hemoglobin flush (natural living blood under porcelain skin)
    cheek_blush = (
        np.exp(-0.5 * ((absx - 0.041) / 0.015) ** 2)
        * np.exp(-0.5 * ((py - 1.518) / 0.015) ** 2)
        * smoothstep(0.058, 0.088, pz)
    )
    nose_blush = (
        np.exp(-0.5 * (absx / 0.012) ** 2)
        * np.exp(-0.5 * ((py - 1.524) / 0.011) ** 2)
        * smoothstep(0.092, 0.112, pz)
    )
    ear_blush = (
        smoothstep(0.064, 0.074, absx)
        * np.exp(-0.5 * ((py - 1.535) / 0.025) ** 2)
        * (1.0 - smoothstep(0.015, 0.035, pz))
        * smoothstep(1.48, 1.51, py)
    )
    knuckle_blush = (
        smoothstep(0.42, 0.56, absx)
        * (1.0 - smoothstep(0.95, 1.02, py))
    ) * 0.35
    knee_blush = (
        np.exp(-0.5 * ((py - 0.47) / 0.032) ** 2)
        * (1.0 - smoothstep(0.10, 0.18, absx))
        * smoothstep(0.02, 0.06, pz)
    ) * 0.36
    clavicle_blush = (
        np.exp(-0.5 * ((py - 1.335) / 0.024) ** 2)
        * np.exp(-0.5 * ((absx - 0.065) / 0.045) ** 2)
        * smoothstep(0.03, 0.07, pz)
    ) * 0.24
    elbow_blush = (
        np.exp(-0.5 * ((absx - 0.276) / 0.028) ** 2)
        * np.exp(-0.5 * ((py - 1.145) / 0.032) ** 2)
    ) * 0.28
    hip_glute_blush = (
        np.exp(-0.5 * ((py - 0.835) / 0.095) ** 2)
        * np.exp(-0.5 * ((absx - 0.095) / 0.065) ** 2)
        * (0.35 + 0.65 * smoothstep(0.0, -0.10, pz))
    ) * 0.14
    thigh_inner_blush = (
        np.exp(-0.5 * ((py - 0.68) / 0.095) ** 2)
        * (1.0 - smoothstep(0.02, 0.09, absx))
    ) * 0.16

    total_blush = np.clip(
        (
            cheek_blush * 0.14
            + nose_blush * 0.10
            + ear_blush * 0.15
            + knuckle_blush * 0.10
            + knee_blush * 0.09
            + clavicle_blush * 0.08
            + elbow_blush * 0.08
            + hip_glute_blush * 0.03
            + thigh_inner_blush * 0.04
        ),
        0.0, 0.17
    ) * skin_zone.astype(np.float32)
    blush_target = np.array([212.0, 134.0, 126.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - total_blush[..., None]) + blush_target[None, None, :] * total_blush[..., None]

    # Naturally rosy soft lips with vermilion border definition + unpolished pale-pink toenail/nailbed translucent glint
    lip_mask = (
        np.exp(-0.5 * (absx / 0.024) ** 2)
        * np.exp(-0.5 * ((py - 1.488) / 0.0085) ** 2)
        * smoothstep(0.082, 0.098, pz)
        * mask.astype(np.float32)
        * smoothstep(0.14, 0.30, luma)
    )
    lip_tint = np.array([176.0, 92.0, 92.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - 0.38 * lip_mask[..., None]) + lip_tint[None, None, :] * (0.38 * lip_mask[..., None])

    toenail_zone = (
        (1.0 - smoothstep(0.016, 0.030, py))
        * smoothstep(0.078, 0.115, pz)
        * smoothstep(0.030, 0.048, absx) * (1.0 - smoothstep(0.115, 0.140, absx))
        * skin_zone.astype(np.float32)
    )
    toenail_tint = np.array([224.0, 190.0, 186.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - 0.24 * toenail_zone[..., None]) + toenail_tint[None, None, :] * (0.24 * toenail_zone[..., None])

    # 38D/DD Natural 3D-arc ~5.6-6.0 cm Dusky Rose-Brown Areola + Button Nipple (~20 deg upward incline) + Montgomery bumps
    bust_front = smoothstep(0.132, 0.172, pz) * skin_zone.astype(np.float32)
    bx_l = px - 0.0685
    by_l = py - 1.1890  # calibrated between rest & bare gravity pendulum apex
    bz_l = np.minimum(0.0, pz - 0.197)
    th_l = np.arctan2(by_l, bx_l)
    r_l = np.sqrt(bx_l * bx_l + (by_l * 1.04) ** 2 + (bz_l * 0.42) ** 2)
    edge_l = 0.0210 + 0.0014 * np.sin(th_l * 7.0 + 1.1) + 0.0010 * np.cos(th_l * 13.0 - 2.0)

    bx_r = px + 0.0690
    by_r = py - 1.1920
    bz_r = np.minimum(0.0, pz - 0.197)
    th_r = np.arctan2(by_r, bx_r)
    r_r = np.sqrt(bx_r * bx_r + (by_r * 1.04) ** 2 + (bz_r * 0.42) ** 2)
    edge_r = 0.0206 + 0.0014 * np.sin(th_r * 7.0 - 1.1) + 0.0010 * np.cos(th_r * 13.0 + 2.0)

    areola_l = (1.0 - smoothstep(edge_l - 0.0085, edge_l + 0.0065, r_l)) * bust_front * (px > 0.0)
    areola_r = (1.0 - smoothstep(edge_r - 0.0085, edge_r + 0.0065, r_r)) * bust_front * (px < 0.0)
    areola_mask = np.clip(areola_l + areola_r, 0.0, 1.0)

    nipple_l = np.exp(-0.5 * (bx_l ** 2 + (by_l - 0.0020) ** 2) / (0.0052 ** 2)) * bust_front * (px > 0.0)
    nipple_r = np.exp(-0.5 * (bx_r ** 2 + (by_r - 0.0022) ** 2) / (0.0055 ** 2)) * bust_front * (px < 0.0)
    nipple_mask = np.clip(nipple_l + nipple_r, 0.0, 1.0)

    mont_ring_l = smoothstep(0.0085, 0.0115, r_l) * (1.0 - smoothstep(edge_l - 0.004, edge_l + 0.001, r_l)) * (px > 0.0)
    mont_ring_r = smoothstep(0.0085, 0.0115, r_r) * (1.0 - smoothstep(edge_r - 0.004, edge_r + 0.001, r_r)) * (px < 0.0)
    montgomery_bumps = (
        (mont_ring_l + mont_ring_r)
        * np.maximum(0.0, np.sin(px * 640.0) * np.cos(py * 710.0) - 0.35)
        * bust_front
    )

    areola_col = np.array([158.0, 106.0, 92.0], dtype=np.float32)
    nipple_col = np.array([126.0, 74.0, 68.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - areola_mask[..., None] * 0.52) + areola_col[None, None, :] * (areola_mask[..., None] * 0.52)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - nipple_mask[..., None] * 0.62) + nipple_col[None, None, :] * (nipple_mask[..., None] * 0.62)

    # Under-bust crescent crease & gravity under-butt crescent fold + glute cleft warmth/depth
    ub_y_curve = 1.142 + 0.018 * ((absx - 0.072) / 0.060) ** 2
    ub_crease_w = (
        np.exp(-0.5 * ((py - ub_y_curve) / 0.0075) ** 2)
        * smoothstep(0.022, 0.036, absx) * (1.0 - smoothstep(0.115, 0.148, absx))
        * smoothstep(0.068, 0.125, pz) * skin_zone.astype(np.float32)
    )
    gf_y_curve = 0.764 + 0.020 * ((absx - 0.092) / 0.075) ** 2
    gf_crease_w = (
        np.exp(-0.5 * ((py - gf_y_curve) / 0.0090) ** 2)
        * smoothstep(0.016, 0.032, absx) * (1.0 - smoothstep(0.130, 0.168, absx))
        * smoothstep(-0.025, -0.088, pz) * skin_zone.astype(np.float32)
    )
    glute_cleft_w = (
        np.exp(-0.5 * (absx / 0.011) ** 2)
        * smoothstep(0.768, 0.790, py) * (1.0 - smoothstep(0.885, 0.925, py))
        * smoothstep(-0.045, -0.095, pz) * skin_zone.astype(np.float32)
    )
    crease_tint = np.array([148.0, 98.0, 84.0], dtype=np.float32)
    fold_shade = np.clip(ub_crease_w * 0.24 + gf_crease_w * 0.28 + glute_cleft_w * 0.30, 0.0, 0.34)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - fold_shade[..., None]) + crease_tint[None, None, :] * fold_shade[..., None]

    # Delicate fine pale silvery tension stretch marks (lower-outer breast, lateral hip-thigh, under-glute transition)
    sm_bust = (
        np.exp(-0.5 * ((absx - 0.095) / 0.032) ** 2)
        * np.exp(-0.5 * ((py - 1.168) / 0.022) ** 2)
        * smoothstep(0.085, 0.145, pz)
    )
    sm_hip = (
        smoothstep(0.110, 0.165, absx) * (1.0 - smoothstep(0.185, 0.220, absx))
        * np.exp(-0.5 * ((py - 0.795) / 0.085) ** 2)
        * (1.0 - smoothstep(0.040, 0.100, np.abs(pz)))
    )
    sm_glute = (
        np.exp(-0.5 * ((absx - 0.115) / 0.045) ** 2)
        * np.exp(-0.5 * ((py - 0.778) / 0.028) ** 2)
        * smoothstep(-0.020, -0.085, pz)
    )
    sm_lines = np.maximum(0.0, np.sin(px * 430.0 + py * 95.0 + np.cos(pz * 180.0) * 1.3) - 0.78) / 0.22
    sm_lines2 = np.maximum(0.0, np.cos(px * 520.0 - py * 110.0) - 0.80) / 0.20
    stretch_mask = np.clip((sm_bust * 0.45 + sm_hip * 0.80 + sm_glute * 0.75) * np.maximum(sm_lines, sm_lines2), 0.0, 1.0) * skin_zone.astype(np.float32)
    silvery_col = np.array([228.0, 212.0, 206.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - stretch_mask[..., None] * 0.18) + silvery_col[None, None, :] * (stretch_mask[..., None] * 0.18)

    # Canonical signature beauty marks / moles (RHS: +X=Left, -X=Right, +Y=Up, +Z=Front)
    moles = [
        (0.028, 1.602, 0.072, 0.0012, 0.40),   # faint forehead hairline mole
        (-0.019, 1.496, 0.089, 0.0013, 0.56),  # signature dark beauty mark above right upper lip corner
        (0.056, 1.385, 0.052, 0.0016, 0.46),   # left clavicle signature mole
        (-0.036, 1.320, 0.078, 0.0015, 0.38),  # upper chest off-center mole
        (0.036, 1.196, 0.168, 0.0015, 0.42),   # left breast mid-right edge mole
        (-0.102, 0.962, 0.092, 0.0018, 0.38),  # midriff / hip bone mole
        (-0.142, 0.708, 0.066, 0.0019, 0.34),  # upper thigh mole
    ]
    for mx, my, mz, mr_rad, strength in moles:
        d2 = (px - mx) ** 2 + (py - my) ** 2 + (pz - mz) ** 2
        m_w = np.exp(-0.5 * d2 / (mr_rad ** 2)) * skin_zone.astype(np.float32) * strength
        bc[:, :, :3] *= (1.0 - m_w[..., None] * 0.58)

    # Subcutaneous micro-veins (very delicate faint cyan-blue under translucent porcelain areas + temples)
    temple_vein_zone = smoothstep(1.535, 1.565, py) * (1.0 - smoothstep(1.585, 1.610, py)) * smoothstep(0.055, 0.074, absx) * smoothstep(0.02, 0.06, pz)
    forearm_vein_zone = smoothstep(0.27, 0.36, absx) * (1.0 - smoothstep(0.46, 0.56, absx)) * smoothstep(-0.02, 0.04, pz)
    chest_vein_zone = smoothstep(1.22, 1.32, py) * (1.0 - smoothstep(1.38, 1.44, py)) * smoothstep(0.03, 0.09, absx) * smoothstep(0.03, 0.09, pz)
    thigh_vein_zone = np.exp(-0.5 * ((py - 0.64) / 0.13) ** 2) * (1.0 - smoothstep(0.11, 0.19, absx)) * 0.45
    foot_vein_zone = (1.0 - smoothstep(0.045, 0.095, py)) * smoothstep(0.02, 0.09, pz)
    vein_branch = (
        np.exp(-((np.sin(px * 48.0 + py * 26.0 + np.cos(pz * 55.0) * 1.4)) / 0.16) ** 2)
        * np.exp(-((np.cos(py * 62.0 - absx * 34.0)) / 0.34) ** 2)
    )
    vein_mask = np.clip((temple_vein_zone * 0.65 + forearm_vein_zone * 0.8 + chest_vein_zone * 0.55 + thigh_vein_zone * 0.55 + foot_vein_zone * 0.65) * vein_branch, 0.0, 1.0) * skin_zone.astype(np.float32) * 0.09
    vein_col = np.array([92.0, 120.0, 128.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - vein_mask[..., None]) + vein_col[None, None, :] * vein_mask[..., None]

    # Fine multi-scale dermal pores & organic melanin micro-variation (anti-plastic antidote)
    rng = np.random.default_rng(42)
    tile_sz = 1024
    n1 = rng.normal(0.0, 1.0, (tile_sz, tile_sz)).astype(np.float32)
    fine_pores = gaussian_filter(n1, sigma=0.52, mode="wrap") - gaussian_filter(n1, sigma=1.10, mode="wrap")
    micro_mottle = gaussian_filter(n1, sigma=4.0, mode="wrap")
    pits = np.clip(fine_pores, -1.9, 0.25)
    pore_tile = pits / (pits.std() + 1e-6)
    mottle_tile = micro_mottle / (micro_mottle.std() + 1e-6)

    pore_h = np.tile(pore_tile, (H // tile_sz, W // tile_sz))
    mottle_h = np.tile(mottle_tile, (H // tile_sz, W // tile_sz))
    # Subtle micro-mottle modulates epidermal tone by +-1.8% so skin never looks flat painted CG
    bc[:, :, :3] = np.clip(bc[:, :, :3] * (1.0 + mottle_h[..., None] * 0.018 * skin_zone[..., None]), 0, 255)

    cheek_zone = (
        np.exp(-0.5 * ((absx - 0.040) / 0.022) ** 2)
        * np.exp(-0.5 * ((py - 1.515) / 0.025) ** 2)
        * smoothstep(0.04, 0.08, pz)
    )
    t_zone = (
        (np.exp(-0.5 * (absx / 0.024) ** 2) * np.exp(-0.5 * ((py - 1.585) / 0.025) ** 2) * smoothstep(0.06, 0.09, pz))
        + (np.exp(-0.5 * (absx / 0.014) ** 2) * np.exp(-0.5 * ((py - 1.535) / 0.022) ** 2) * smoothstep(0.08, 0.11, pz))
        + (np.exp(-0.5 * (absx / 0.018) ** 2) * np.exp(-0.5 * ((py - 1.465) / 0.014) ** 2) * smoothstep(0.075, 0.095, pz))
    )
    t_zone = np.clip(t_zone, 0.0, 1.0)

    face_mask = smoothstep(1.44, 1.48, py) * mask.astype(np.float32) * (1.0 - scalp_mask)
    limb_grain = smoothstep(0.10, 0.85, py) * (1.0 - smoothstep(0.88, 1.05, py)) * 0.22 + smoothstep(0.20, 0.45, absx) * 0.20
    pore_amp = (0.38 + 0.44 * face_mask + 0.52 * t_zone + 0.34 * cheek_zone + limb_grain) * skin_zone.astype(np.float32)
    lip_grooves = np.sin(px * 950.0) * 0.34 * lip_mask

    # Joint & anatomical compression creases (knuckles, inner elbows, neck folds, knee creases, under-bust & under-glute fold)
    knuckle_creases = np.sin(absx * 1150.0) * smoothstep(0.39, 0.50, absx) * (1.0 - smoothstep(0.95, 1.04, py)) * 0.45
    elbow_creases = np.sin(absx * 480.0 + py * 320.0) * np.exp(-0.5 * ((absx - 0.285) / 0.032) ** 2) * smoothstep(0.0, 0.04, pz + 0.015) * 0.40
    neck_creases = np.sin(py * 420.0) * np.exp(-0.5 * ((py - 1.430) / 0.024) ** 2) * smoothstep(0.01, 0.06, pz) * 0.28
    knee_creases = np.sin(py * 460.0) * np.exp(-0.5 * ((py - 0.472) / 0.025) ** 2) * (1.0 - smoothstep(0.11, 0.17, absx)) * 0.38
    glute_crease = np.sin(py * 380.0) * gf_crease_w * 0.44
    ub_crease = np.sin(py * 410.0) * ub_crease_w * 0.36
    mont_relief = montgomery_bumps * 0.65
    stretch_relief = -stretch_mask * 0.28

    total_h = (
        pore_h * pore_amp
        + lip_grooves
        + mont_relief
        + stretch_relief
        + (knuckle_creases + elbow_creases + neck_creases + knee_creases + glute_crease + ub_crease) * skin_zone.astype(np.float32)
    )
    dh_dx = np.roll(total_h, -1, axis=1) - np.roll(total_h, 1, axis=1)
    dh_dy = np.roll(total_h, -1, axis=0) - np.roll(total_h, 1, axis=0)
    strength = 3.8
    nm[:, :, 0] = np.clip(nm[:, :, 0] - dh_dx * strength, 0, 255)
    nm[:, :, 1] = np.clip(nm[:, :, 1] - dh_dy * strength, 0, 255)

    # Photorealistic matte-velvet skin roughness (eliminates rubbery specular glare):
    # Cheeks/torso/thighs ~ 0.68-0.75 (174..192), T-zone sebum ~ 0.46 (118), lips satin ~ 0.28 (72), areola ~ 0.48
    fat_cushion_zone = np.clip(
        np.exp(-0.5 * ((py - 1.195) / 0.055) ** 2) * smoothstep(0.05, 0.14, pz) * 0.65
        + np.exp(-0.5 * ((py - 0.835) / 0.085) ** 2) * (1.0 - smoothstep(0.15, 0.21, absx)) * 0.70
        + np.exp(-0.5 * ((py - 0.655) / 0.11) ** 2) * (1.0 - smoothstep(0.12, 0.19, absx)) * 0.60,
        0.0, 1.0
    )
    bony_shine_zone = np.clip(
        clavicle_blush * 1.4
        + knee_blush * 1.2
        + np.exp(-0.5 * ((py - 0.28) / 0.11) ** 2) * smoothstep(0.02, 0.07, pz) * 0.55,
        0.0, 1.0
    )
    base_rough = np.full((H, W), 166.0, dtype=np.float32)  # 0.65 velvety skin baseline
    base_rough = base_rough * (1.0 - cheek_zone * 0.85) + 188.0 * (cheek_zone * 0.85)
    base_rough = base_rough * (1.0 - fat_cushion_zone * 0.55) + 178.0 * (fat_cushion_zone * 0.55)
    base_rough = base_rough * (1.0 - bony_shine_zone * 0.60) + 136.0 * (bony_shine_zone * 0.60)
    base_rough = base_rough * (1.0 - areola_mask * 0.82) + 124.0 * (areola_mask * 0.82)
    base_rough = base_rough * (1.0 - nipple_mask * 0.88) + 114.0 * (nipple_mask * 0.88)
    base_rough = base_rough * (1.0 - stretch_mask * 0.65) + 148.0 * (stretch_mask * 0.65)
    base_rough = base_rough * (1.0 - toenail_zone * 0.72) + 86.0 * (toenail_zone * 0.72)
    base_rough = base_rough * (1.0 - t_zone * 0.90) + 116.0 * (t_zone * 0.90)
    base_rough = base_rough * (1.0 - lip_mask * 0.95) + 72.0 * (lip_mask * 0.95)
    base_rough = base_rough * (1.0 - scalp_mask * 0.85) + 215.0 * (scalp_mask * 0.85)
    base_rough = np.clip(base_rough - pore_h * 4.5 + mottle_h * 4.0, 68.0, 224.0)

    # Cavity Ambient Occlusion into Red channel of ORM (nostrils, eyes, ears, navel, clavicle, underbust & glute fold/cleft)
    ao_nostril = np.exp(-0.5 * ((absx - 0.008) / 0.006) ** 2) * np.exp(-0.5 * ((py - 1.514) / 0.005) ** 2) * smoothstep(0.085, 0.105, pz) * 0.45
    ao_eye_socket = np.exp(-0.5 * ((absx - 0.028) / 0.014) ** 2) * np.exp(-0.5 * ((py - 1.552) / 0.009) ** 2) * smoothstep(0.065, 0.088, pz) * 0.28
    ao_navel = np.exp(-0.5 * (absx / 0.011) ** 2) * np.exp(-0.5 * ((py - 1.036) / 0.012) ** 2) * smoothstep(0.06, 0.10, pz) * 0.44
    ao_clavicle = np.exp(-0.5 * ((absx - 0.045) / 0.032) ** 2) * np.exp(-0.5 * ((py - 1.356) / 0.010) ** 2) * smoothstep(0.03, 0.075, pz) * 0.24
    ao_underbust = ub_crease_w * 0.34
    ao_glute_fold = gf_crease_w * 0.38
    ao_glute_cleft = glute_cleft_w * 0.36
    ao_val = np.clip(1.0 - (ao_nostril + ao_eye_socket + ao_navel + ao_clavicle + ao_underbust + ao_glute_fold + ao_glute_cleft), 0.34, 1.0) * 255.0

    rough_blend = np.clip(skin_zone.astype(np.float32) * 0.92 + scalp_mask * 0.90, 0.0, 1.0)
    mr[:, :, 0] = ao_val * mask.astype(np.float32) + 255.0 * (1.0 - mask.astype(np.float32))
    mr[:, :, 1] = mr[:, :, 1] * (1.0 - rough_blend) + base_rough * rough_blend
    mr[:, :, 2] = 0.0

    out_bc = io.BytesIO()
    Image.fromarray(np.clip(bc, 0, 255).astype(np.uint8), mode="RGBA").save(out_bc, format="PNG", compress_level=6)
    out_mr = io.BytesIO()
    Image.fromarray(np.clip(mr, 0, 255).astype(np.uint8), mode="RGBA").save(out_mr, format="PNG", compress_level=6)
    out_nm = io.BytesIO()
    Image.fromarray(np.clip(nm, 0, 255).astype(np.uint8), mode="RGBA").save(out_nm, format="PNG", compress_level=6)

    return out_bc.getvalue(), out_mr.getvalue(), out_nm.getvalue()


def enhance_eye_texture(eye_bytes, seed=7, cx_norm=0.5135, cy_norm=0.418):
    im = Image.open(io.BytesIO(eye_bytes)).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    H, W = arr.shape[:2]
    # Align exact Model.glb mirrored Left/Right iris UV center calmly forward inside aperture
    cx, cy = W * cx_norm, H * cy_norm

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = xx - cx
    dy = yy - cy
    r = np.sqrt(dx * dx + dy * dy)
    theta = np.arctan2(dy, dx)

    rng = np.random.default_rng(seed)
    ang_bins = 720
    radial_noise_1 = rng.normal(0.0, 1.0, ang_bins)
    radial_noise_2 = rng.normal(0.0, 1.0, ang_bins)
    radial_noise_1 = np.convolve(np.tile(radial_noise_1, 3), np.ones(5) / 5.0, mode="same")[ang_bins:2 * ang_bins]
    radial_noise_2 = np.convolve(np.tile(radial_noise_2, 3), np.ones(11) / 11.0, mode="same")[ang_bins:2 * ang_bins]

    ang_idx = np.clip(((theta + math.pi) / (2 * math.pi) * ang_bins).astype(int), 0, ang_bins - 1)
    fibers = radial_noise_1[ang_idx]
    bundles = radial_noise_2[ang_idx]

    t = (r - 58.0) / (196.0 - 58.0)
    iris_mask = smoothstep(54.0, 62.0, r) * (1.0 - smoothstep(188.0, 200.0, r))
    pupil_mask = 1.0 - smoothstep(56.0, 62.0, r)

    # Central Heterochromia: deep charcoal limbal ring -> amber honey -> luminous mineral blue core
    col_blue = np.array([62.0, 118.0, 162.0], dtype=np.float32)
    col_ice = np.array([132.0, 186.0, 218.0], dtype=np.float32)
    col_honey = np.array([186.0, 128.0, 48.0], dtype=np.float32)
    col_amber = np.array([124.0, 74.0, 26.0], dtype=np.float32)
    col_charcoal = np.array([12.0, 14.0, 18.0], dtype=np.float32)

    t_wavy = t + 0.055 * bundles + 0.02 * fibers
    w_honey = smoothstep(0.24, 0.44, t_wavy) * (1.0 - smoothstep(0.68, 0.84, t_wavy))
    w_limbus = smoothstep(0.68, 0.84, t_wavy)
    w_blue = np.clip(1.0 - w_honey - w_limbus, 0.0, 1.0)

    fleck = np.clip(0.5 + 0.5 * fibers + 0.35 * np.sin(r * 0.28 + bundles * 6.0), 0.0, 1.0)
    blue_mix = col_blue[None, None, :] * (1.0 - 0.58 * fleck[..., None]) + col_ice[None, None, :] * (0.58 * fleck[..., None])
    honey_mix = col_amber[None, None, :] * (1.0 - 0.65 * fleck[..., None]) + col_honey[None, None, :] * (0.65 * fleck[..., None])

    iris_rgb = (
        blue_mix * w_blue[..., None]
        + honey_mix * w_honey[..., None]
        + col_charcoal[None, None, :] * w_limbus[..., None]
    )

    collarette = np.exp(-0.5 * ((t_wavy - 0.34) / 0.04) ** 2) * 0.24
    iris_rgb *= (1.0 - collarette[..., None])

    pupil_rgb = np.array([4.0, 4.0, 6.0], dtype=np.float32)

    sclera_mask = smoothstep(194.0, 212.0, r)
    # Healthy warm-bright human sclera near limbus
    sclera_rgb = np.clip(arr[:, :, :3] * np.array([1.14, 1.12, 1.10], dtype=np.float32) + 26.0, 198, 244)

    out_rgb = arr[:, :, :3].copy()
    out_rgb = out_rgb * (1.0 - sclera_mask[..., None]) + sclera_rgb * sclera_mask[..., None]
    out_rgb = out_rgb * (1.0 - iris_mask[..., None]) + iris_rgb * iris_mask[..., None]
    out_rgb = out_rgb * (1.0 - pupil_mask[..., None]) + pupil_rgb[None, None, :] * pupil_mask[..., None]

    # Gentle upper eyelid ambient shadow without darkening the iris core
    lid_shadow = 1.0 - 0.18 * (1.0 - smoothstep(cy - 175.0, cy - 35.0, yy))
    out_rgb *= lid_shadow[..., None]

    arr[:, :, :3] = np.clip(out_rgb, 0, 255)
    arr[:, :, 3] = 255.0

    out = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8), mode="RGBA").save(out, format="PNG", optimize=True)
    return out.getvalue()


def generate_hair_strand_texture():
    W, H = 1024, 1024
    rng = np.random.default_rng(108)
    u = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, H, dtype=np.float32)[:, None]

    alpha = np.zeros((H, W), dtype=np.float32)
    strand_val = np.zeros((H, W), dtype=np.float32)

    # 700 dense coarse-to-fine Kerala jet-black filaments + staggered outer humidity wisps
    for f_i in range(700):
        is_wisp = f_i >= 620
        u0 = rng.uniform(0.03, 0.97) if is_wisp else rng.uniform(0.08, 0.92)
        freq = rng.uniform(2.2, 4.4) if is_wisp else rng.uniform(1.6, 3.6)
        phase = rng.uniform(0, 2 * math.pi)
        amp = (rng.uniform(0.010, 0.024) if is_wisp else rng.uniform(0.005, 0.015)) * (0.20 + 0.80 * v[:, 0])
        width = (rng.uniform(0.0014, 0.0032) if is_wisp else rng.uniform(0.0024, 0.0068)) * (1.0 - 0.42 * np.maximum(0.0, v[:, 0] - 0.68))
        tip_end = rng.uniform(0.45, 0.96) if is_wisp else rng.uniform(0.72, 0.98)
        tip_fade_s = 1.0 - smoothstep(tip_end - 0.18, tip_end, v[:, 0])
        center = u0 + amp * np.sin(v[:, 0] * freq * math.pi + phase)
        dist = np.abs(u - center[:, None]) / width[:, None]
        s = np.exp(-0.5 * (dist ** 2)) * tip_fade_s[:, None] * rng.uniform(0.55 if is_wisp else 0.68, 1.0)
        alpha = np.maximum(alpha, s)
        strand_val += s * rng.uniform(0.65, 1.18)

    core_body = smoothstep(0.14, 0.30, u) * (1.0 - smoothstep(0.70, 0.86, u)) * (1.0 - smoothstep(0.54, 0.78, v)) * 0.88
    alpha = np.maximum(alpha, core_body)
    edge_fade = smoothstep(0.01, 0.16, u) * (1.0 - smoothstep(0.84, 0.99, u))
    root_fade = smoothstep(0.0, 0.045, v)
    alpha = np.clip(alpha * edge_fade * root_fade * 1.25, 0.0, 1.0)

    shade = np.clip(strand_val / (strand_val.max() + 1e-6), 0.0, 1.0)
    # Deep Kerala jet-black eumelanin: blue-black shadow tint + subtle warm espresso cortex highlight
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(2 + 12 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(2 + 9 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(5 + 9 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    dx = np.roll(shade, -1, axis=1) - np.roll(shade, 1, axis=1)
    dy = np.roll(shade, -1, axis=0) - np.roll(shade, 1, axis=0)
    # Gentle smooth silk strand normals (no noisy white/gray specular glitter!)
    nm = np.zeros((H, W, 4), dtype=np.uint8)
    nm[:, :, 0] = np.clip(128 - dx * 28.0, 64, 192).astype(np.uint8)
    nm[:, :, 1] = np.clip(128 - dy * 12.0, 96, 160).astype(np.uint8)
    nm[:, :, 2] = 252
    nm[:, :, 3] = 255

    b_col = io.BytesIO()
    Image.fromarray(rgba, mode="RGBA").save(b_col, format="PNG", optimize=True)
    b_nm = io.BytesIO()
    Image.fromarray(nm, mode="RGBA").save(b_nm, format="PNG", optimize=True)
    return b_col.getvalue(), b_nm.getvalue()


def build_long_wavy_hair_mesh(joint_names):
    """
    Build Type 2B/2C lower-back wavy hair locks emerging seamlessly from behind/underneath
    Baked hair cards' crown and temples (zero chunky triangles over the forehead or eyes).
    """
    rng = np.random.default_rng(2026)
    idx_head = joint_names.index("mixamorigHead")
    idx_neck = joint_names.index("mixamorigNeck")
    idx_spine2 = joint_names.index("mixamorigSpine2")
    idx_spine1 = joint_names.index("mixamorigSpine1")

    positions = []
    normals = []
    uvs = []
    joints = []
    weights = []
    indices = []

    cols_per_row = 5
    u_coords = [0.0, 0.25, 0.5, 0.75, 1.0]
    arch_profile = [0.0, 0.16, 0.24, 0.16, 0.0]

    def add_strand_ribbon(pts_center, widths, rolls):
        n = len(pts_center)
        base_v = len(positions)
        for i in range(n):
            p = pts_center[i]
            if i == 0:
                tang = pts_center[1] - pts_center[0]
            elif i == n - 1:
                tang = pts_center[-1] - pts_center[-2]
            else:
                tang = pts_center[i + 1] - pts_center[i - 1]
            tang = tang / (np.linalg.norm(tang) + 1e-8)

            rad = np.array([p[0], 0.0, p[2] - 0.01], dtype=np.float32)
            if np.linalg.norm(rad) < 1e-4:
                rad = np.array([0.0, 0.0, -1.0], dtype=np.float32)
            rad = rad / np.linalg.norm(rad)

            side = np.cross(tang, rad)
            if np.linalg.norm(side) < 1e-4:
                side = np.array([1.0, 0.0, 0.0], dtype=np.float32)
            side = side / np.linalg.norm(side)

            c_r, s_r = math.cos(rolls[i]), math.sin(rolls[i])
            side_r = side * c_r + rad * s_r
            rad_r = np.cross(side_r, tang)
            rad_r = rad_r / (np.linalg.norm(rad_r) + 1e-8)

            w = widths[i] * 0.5
            v_coord = i / float(n - 1)
            y = p[1]
            if y >= 1.49:
                jw = [(idx_head, 1.0), (idx_neck, 0.0), (idx_spine2, 0.0), (idx_spine1, 0.0)]
            elif y >= 1.38:
                t = (1.49 - y) / 0.11
                jw = [(idx_head, 1.0 - 0.65 * t), (idx_neck, 0.65 * t), (idx_spine2, 0.0), (idx_spine1, 0.0)]
            elif y >= 1.24:
                t = (1.38 - y) / 0.14
                jw = [(idx_head, 0.35 * (1.0 - t)), (idx_neck, 0.65 * (1.0 - t) + 0.2 * t), (idx_spine2, 0.8 * t), (idx_spine1, 0.0)]
            else:
                t = float(np.clip((1.24 - y) / 0.22, 0.0, 1.0))
                jw = [(idx_head, 0.0), (idx_neck, 0.2 * (1.0 - t)), (idx_spine2, 0.8 * (1.0 - t) + 0.35 * t), (idx_spine1, 0.65 * t)]

            wsum = sum(wt for _, wt in jw)
            j_tup = [j for j, _ in jw]
            w_tup = [wt / wsum for _, wt in jw]

            for ci in range(cols_per_row):
                u_c = u_coords[ci]
                lat = (u_c - 0.5) * 2.0
                pt = p + side_r * (lat * w) + rad_r * (arch_profile[ci] * w)
                positions.append(pt)
                normals.append(rad_r)
                uvs.append([u_c, v_coord])
                joints.append(j_tup)
                weights.append(w_tup)

            if i < n - 1:
                r0 = base_v + i * cols_per_row
                r1 = base_v + (i + 1) * cols_per_row
                for ci in range(cols_per_row - 1):
                    indices.extend([r0 + ci, r1 + ci, r0 + ci + 1, r0 + ci + 1, r1 + ci, r1 + ci + 1])

    n_seg = 44
    for s_idx in range(156):
        is_side = s_idx < 34
        is_halo = 118 <= s_idx < 140
        is_wisp = s_idx >= 140

        if is_wisp:
            # Fine Kerala baby hairs & humidity flyaways at temples and nape
            side_sign = 1.0 if (s_idx % 2 == 0) else -1.0
            is_nape_wisp = s_idx >= 150
            az = side_sign * (rng.uniform(2.35, 3.05) if is_nape_wisp else rng.uniform(1.22, 1.54))
            y_start = rng.uniform(1.465, 1.518) if is_nape_wisp else rng.uniform(1.545, 1.592)
            length_y = rng.uniform(0.10, 0.22) if is_nape_wisp else rng.uniform(0.14, 0.28)
            wave_amp = rng.uniform(0.014, 0.024)
            w_base = rng.uniform(0.006, 0.011)
        elif is_side:
            # Side-framing waves emerging behind/below the ear/temple hairline of Fitted cards
            side_sign = 1.0 if (s_idx % 2 == 0) else -1.0
            az = side_sign * rng.uniform(1.42, 2.02)
            y_start = rng.uniform(1.535, 1.595)
            length_y = rng.uniform(0.40, 0.56)
            wave_amp = rng.uniform(0.011, 0.020)
            w_base = rng.uniform(0.022, 0.034)
        elif is_halo:
            az = rng.uniform(-3.14, 3.14)
            if abs(az) < 1.55:
                az = math.copysign(rng.uniform(1.60, 3.14), az if az != 0 else 1.0)
            y_start = rng.uniform(1.560, 1.615)
            length_y = rng.uniform(0.46, 0.60)
            wave_amp = rng.uniform(0.016, 0.026)
            w_base = rng.uniform(0.011, 0.019)
        else:
            layer = s_idx % 3
            az = rng.uniform(-3.14, 3.14)
            if abs(az) < 1.62:
                az = math.copysign(rng.uniform(1.62, 3.14), az if az != 0 else 1.0)
            y_start = rng.uniform(1.562, 1.624) - layer * 0.004
            length_y = rng.uniform(0.52, 0.66) - layer * 0.014
            wave_amp = rng.uniform(0.012, 0.024) * (0.85 + 0.22 * layer)
            w_base = rng.uniform(0.024, 0.042)

        pts = []
        widths = []
        rolls = []
        wave_freq = rng.uniform(3.2, 5.2) if is_wisp else rng.uniform(2.6, 4.0)
        wave_phase = rng.uniform(0, 2 * math.pi)
        layer_off = 0.009 if is_wisp else (0.006 if is_halo else (0.0024 * (s_idx % 3)))

        for i in range(n_seg):
            t = i / float(n_seg - 1)
            y = y_start - t * length_y

            # Root anchored smoothly inside Fitted cards crown shell, flowing naturally down over back
            norm_y = float(np.clip((y - 1.540) / 0.110, 0.0, 1.0))
            skull_arch = math.sqrt(max(0.08, 1.0 - norm_y * norm_y))
            r_skull_x = 0.078 * skull_arch + layer_off
            r_skull_z = 0.086 * skull_arch + layer_off

            body_t = float(smoothstep(1.540, 1.020, y))
            nape_blend = float(smoothstep(1.545, 1.410, y))

            if is_side or is_wisp:
                side_sign = 1.0 if math.sin(az) >= 0 else -1.0
                px_skull = math.sin(az) * r_skull_x
                drape_span = 0.080 if is_wisp else (0.090 + 0.056 * math.sin(body_t * math.pi * 0.68))
                px_drape = side_sign * drape_span
                px = px_skull * (1.0 - nape_blend) + px_drape * nape_blend
                pz_skull = -0.006 + math.cos(az) * r_skull_z
                pz_drape = -0.012 * (1.0 - body_t) - 0.052 * body_t + layer_off
                pz = pz_skull * (1.0 - nape_blend) + pz_drape * nape_blend
            else:
                spread_x = r_skull_x * (1.0 - nape_blend) + (0.095 + 0.068 * math.sin(body_t * math.pi * 0.65) + layer_off) * nape_blend
                px = math.sin(az) * spread_x
                pz_skull = -0.010 + math.cos(az) * r_skull_z
                back_z_surface = -0.084 + 0.032 * float(smoothstep(1.30, 1.04, y)) - 0.010 * math.sin(body_t * math.pi)
                pz_drape = min(-0.082, back_z_surface - 0.018 - layer_off) + math.cos(az) * 0.028
                pz = pz_skull * (1.0 - nape_blend) + pz_drape * nape_blend

            wave_env = float(smoothstep(0.08, 0.30, t)) * (1.0 - 0.06 * t)
            wx = math.sin(t * wave_freq * math.pi + wave_phase) * wave_amp * wave_env
            wz = math.cos(t * wave_freq * math.pi * 0.85 + wave_phase * 1.3) * (wave_amp * 0.54) * wave_env

            pts.append(np.array([px + wx, y, pz + wz], dtype=np.float32))
            root_taper = 0.52 + 0.48 * float(smoothstep(0.0, 0.14, t))
            widths.append(w_base * root_taper * (1.0 - 0.38 * float(smoothstep(0.62, 1.0, t))))
            rolls.append(0.24 * math.sin(t * 5.0 + wave_phase))

        add_strand_ribbon(pts, widths, rolls)

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(joints, dtype=np.uint8),
        np.array(weights, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def generate_skinfit_elastane_maps():
    W, H = 512, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W
    v = yy / H

    # Fine athletic interlock knit: vertical wales + diagonal micro-twill courses
    wale = np.sin(u * 2.0 * math.pi * 64.0)
    course = np.sin(v * 2.0 * math.pi * 96.0 + 0.55 * wale)
    interlock = 0.55 * wale + 0.45 * course

    rng = np.random.default_rng(77)
    fiber_noise = rng.normal(0.0, 1.0, (H, W)).astype(np.float32)
    fiber_noise = gaussian_filter(fiber_noise, sigma=0.7)

    # Rich matte charcoal-plum athletic elastane (#1f1c23 base)
    lum = 1.0 + 0.055 * interlock + 0.025 * fiber_noise
    bc = np.zeros((H, W, 4), dtype=np.uint8)
    bc[:, :, 0] = np.clip(33.0 * lum, 18, 52).astype(np.uint8)
    bc[:, :, 1] = np.clip(30.0 * lum, 16, 48).astype(np.uint8)
    bc[:, :, 2] = np.clip(37.0 * lum, 22, 58).astype(np.uint8)
    bc[:, :, 3] = 255

    # Crisp textile normal map from interlock heightfield
    height_field = 0.65 * interlock + 0.25 * fiber_noise
    dh_dx = np.roll(height_field, -1, axis=1) - np.roll(height_field, 1, axis=1)
    dh_dy = np.roll(height_field, -1, axis=0) - np.roll(height_field, 1, axis=0)
    nm = np.zeros((H, W, 4), dtype=np.uint8)
    nm[:, :, 0] = np.clip(128.0 - dh_dx * 22.0, 18, 238).astype(np.uint8)
    nm[:, :, 1] = np.clip(128.0 - dh_dy * 22.0, 18, 238).astype(np.uint8)
    nm[:, :, 2] = 250
    nm[:, :, 3] = 255

    # ORM: R=knit micro-AO, G=matte technical nylon roughness (~0.60), B=0 non-metal
    mr = np.zeros((H, W, 4), dtype=np.uint8)
    mr[:, :, 0] = np.clip(236.0 + 18.0 * interlock, 200, 255).astype(np.uint8)
    mr[:, :, 1] = np.clip(154.0 - 16.0 * interlock + 8.0 * fiber_noise, 118, 195).astype(np.uint8)
    mr[:, :, 2] = 0
    mr[:, :, 3] = 255

    def to_png(arr):
        buf = io.BytesIO()
        Image.fromarray(arr, mode="RGBA").save(buf, format="PNG", compress_level=4)
        return buf.getvalue()

    return to_png(bc), to_png(mr), to_png(nm)


def extract_skinfit_garment(
    pos, norm, idx, joints, weights, morph_deltas, sdf_vals,
    offset_m=0.0018, band_y_range=(1.132, 1.158),
    bridge_mode="bra", j_dtype=np.uint16
):
    """
    Slice and stitch a watertight contour-hugging skin-fit garment mesh directly along sdf == 0,
    interpolating positions, normals, bone skinning, and ALL body/muscle morph targets.
    """
    tris = idx.reshape(-1, 3).astype(np.int64)
    sdf = sdf_vals.astype(np.float64)

    # Precompute interpolated skinning helper from two vertices
    def lerp_skin(ia, ib, t):
        wmap = {}
        for k in range(4):
            ja = int(joints[ia, k])
            wa = float(weights[ia, k]) * (1.0 - t)
            if wa > 1e-6:
                wmap[ja] = wmap.get(ja, 0.0) + wa
            jb = int(joints[ib, k])
            wb = float(weights[ib, k]) * t
            if wb > 1e-6:
                wmap[jb] = wmap.get(jb, 0.0) + wb
        top4 = sorted(wmap.items(), key=lambda kv: -kv[1])[:4]
        while len(top4) < 4:
            top4.append((0, 0.0))
        s_w = sum(w for _, w in top4) or 1.0
        rj = np.array([j for j, _ in top4], dtype=j_dtype)
        rw = np.array([w / s_w for _, w in top4], dtype=np.float32)
        return rj, rw

    out_verts = []
    out_norms = []
    out_joints = []
    out_weights = []
    out_sdf = []
    out_morphs = [[] for _ in morph_deltas]
    orig_to_new = {}
    edge_to_new = {}
    out_tris = []

    def add_orig(vi):
        if vi in orig_to_new:
            return orig_to_new[vi]
        ni = len(out_verts)
        orig_to_new[vi] = ni
        out_verts.append(pos[vi].copy())
        out_norms.append(norm[vi].copy())
        out_joints.append(joints[vi].astype(j_dtype))
        out_weights.append(weights[vi].astype(np.float32))
        out_sdf.append(float(sdf[vi]))
        for mi, (_, d_arr) in enumerate(morph_deltas):
            out_morphs[mi].append(d_arr[vi].copy())
        return ni

    def add_edge(va, vb):
        key = (va, vb) if va < vb else (vb, va)
        if key in edge_to_new:
            return edge_to_new[key]
        sa, sb = sdf[va], sdf[vb]
        denom = sa - sb
        t = 0.5 if abs(denom) < 1e-12 else np.clip(sa / denom, 0.0, 1.0)
        ni = len(out_verts)
        edge_to_new[key] = ni
        p_lerp = ((1.0 - t) * pos[va] + t * pos[vb]).astype(np.float32)
        n_lerp = ((1.0 - t) * norm[va] + t * norm[vb]).astype(np.float32)
        n_len = float(np.linalg.norm(n_lerp))
        if n_len > 1e-8:
            n_lerp /= n_len
        rj, rw = lerp_skin(va, vb, float(t))
        out_verts.append(p_lerp)
        out_norms.append(n_lerp)
        out_joints.append(rj)
        out_weights.append(rw)
        out_sdf.append(0.0)
        for mi, (_, d_arr) in enumerate(morph_deltas):
            out_morphs[mi].append(((1.0 - t) * d_arr[va] + t * d_arr[vb]).astype(np.float32))
        return ni

    for a, b, c in tris:
        ia, ib, ic = int(a), int(b), int(c)
        ins = [sdf[ia] <= 0.0, sdf[ib] <= 0.0, sdf[ic] <= 0.0]
        cnt = int(ins[0]) + int(ins[1]) + int(ins[2])
        if cnt == 0:
            continue
        if cnt == 3:
            out_tris.append((add_orig(ia), add_orig(ib), add_orig(ic)))
        elif cnt == 1:
            # Rotate so v0 is inside
            if ins[1]:
                ia, ib, ic = ib, ic, ia
            elif ins[2]:
                ia, ib, ic = ic, ia, ib
            out_tris.append((add_orig(ia), add_edge(ia, ib), add_edge(ia, ic)))
        elif cnt == 2:
            # Rotate so v2 is outside
            if not ins[0]:
                ia, ib, ic = ib, ic, ia
            elif not ins[1]:
                ia, ib, ic = ic, ia, ib
            v0 = add_orig(ia)
            v1 = add_orig(ib)
            e02 = add_edge(ia, ic)
            e12 = add_edge(ib, ic)
            out_tris.append((v0, v1, e12))
            out_tris.append((v0, e12, e02))

    g_pos = np.array(out_verts, dtype=np.float32)
    g_norm = np.array(out_norms, dtype=np.float32)
    g_joints = np.array(out_joints, dtype=j_dtype)
    g_weights = np.array(out_weights, dtype=np.float32)
    g_sdf = np.array(out_sdf, dtype=np.float32)
    g_idx = np.array(out_tris, dtype=np.uint32).reshape(-1)
    g_morphs = [(m_name, np.array(lst, dtype=np.float32)) for (m_name, _), lst in zip(morph_deltas, out_morphs)]

    # Smooth outward-biased offset so concave underbust / hip creases bridge tautly without any Z-fighting
    edge_dist = np.maximum(0.0, -g_sdf)
    hem_tuck = smoothstep(0.0, 0.008, edge_dist)
    seam_off = offset_m * (0.78 + 0.22 * hem_tuck)

    y_lo, y_hi = band_y_range
    band_weight = smoothstep(y_lo - 0.002, y_lo + 0.003, g_pos[:, 1]) * (1.0 - smoothstep(y_hi - 0.003, y_hi + 0.003, g_pos[:, 1]))
    band_thickness = band_weight * 0.0012

    rad_xz = np.stack([g_pos[:, 0], np.zeros_like(edge_dist), g_pos[:, 2]], axis=-1)
    rad_len = np.linalg.norm(rad_xz, axis=1, keepdims=True)
    rad_dir = rad_xz / np.maximum(rad_len, 1e-4)
    push_dir = g_norm * 0.68 + rad_dir * 0.32
    push_dir /= np.maximum(np.linalg.norm(push_dir, axis=1, keepdims=True), 1e-6)

    extra_bridge = np.zeros_like(edge_dist)
    if bridge_mode == "bra":
        cup_zone = smoothstep(1.130, 1.158, g_pos[:, 1]) * (1.0 - smoothstep(1.245, 1.285, g_pos[:, 1])) * smoothstep(0.055, 0.125, g_pos[:, 2])
        sternum = np.exp(-0.5 * (g_pos[:, 0] / 0.042) ** 2) * cup_zone
        extra_bridge = cup_zone * 0.0044 + sternum * 0.0040
    elif bridge_mode == "shorts":
        ab_front = smoothstep(0.90, 0.96, g_pos[:, 1]) * smoothstep(0.05, 0.12, g_pos[:, 2])
        cleft = np.exp(-0.5 * (g_pos[:, 0] / 0.028) ** 2) * smoothstep(0.76, 0.80, g_pos[:, 1]) * (1.0 - smoothstep(0.91, 0.96, g_pos[:, 1])) * smoothstep(-0.04, -0.11, g_pos[:, 2])
        extra_bridge = ab_front * 0.0022 + cleft * 0.0046

    g_pos = g_pos + push_dir * (seam_off + band_thickness + extra_bridge)[:, None]

    # 3-pass Taubin-style boundary-only fairing removes every sawtooth triangle stair on straps, scoop neck & boyshort hems
    is_bnd = np.abs(g_sdf) < 1e-5
    bnd_adj = [set() for _ in range(len(g_pos))]
    for ta, tb, tc in out_tris:
        for u_v, w_v in ((ta, tb), (tb, tc), (tc, ta)):
            if is_bnd[u_v] and is_bnd[w_v]:
                bnd_adj[u_v].add(w_v)
                bnd_adj[w_v].add(u_v)
    for _pass in range(3):
        snap_p = g_pos.copy()
        for vi in np.where(is_bnd)[0]:
            nbs = bnd_adj[vi]
            if len(nbs) >= 2:
                avg_p = snap_p[list(nbs)].mean(axis=0)
                g_pos[vi] = snap_p[vi] * 0.45 + avg_p * 0.55

    g_norm = recompute_welded_normals(g_pos, g_idx)

    # Seamless cylindrical interlock-knit UV coordinates
    ang = np.arctan2(g_pos[:, 0], g_pos[:, 2]) / (2.0 * math.pi) + 0.5
    g_uv = np.stack([ang * 8.0, (g_pos[:, 1] - 0.70) * 14.0], axis=-1).astype(np.float32)

    # Clean elastic compression underband & flatlock seam hem relief via vertex COLOR_0
    band_edge = np.exp(-0.5 * ((g_pos[:, 1] - y_hi) / 0.0024) ** 2)
    hem_stitch = np.exp(-0.5 * ((edge_dist - 0.0038) / 0.0020) ** 2)
    c_mul = 1.0 - band_weight * 0.10 + band_edge * 0.09 + hem_stitch * 0.07
    c_mul = np.clip(c_mul, 0.86, 1.14).astype(np.float32)
    g_col = np.stack([c_mul, c_mul * 0.99, c_mul * 1.01], axis=-1).astype(np.float32)

    return g_pos, g_norm, g_uv, g_joints, g_weights, g_col, g_idx, g_morphs


def main():
    print("Loading", SRC_GLB)
    gltf, bin_data = read_glb(SRC_GLB)

    body_mesh = gltf["meshes"][1]
    body_prim = body_mesh["primitives"][0]
    pos = read_acc(gltf, bin_data, body_prim["attributes"]["POSITION"]).astype(np.float32)
    idx = read_acc(gltf, bin_data, body_prim["indices"])
    uv0 = read_acc(gltf, bin_data, body_prim["attributes"]["TEXCOORD_0"]).astype(np.float32)

    print("Computing anatomical sculpt & 24 live morph targets on Fitted body...")
    base_delta, morph_deltas = compute_sculpt_deltas(pos)
    new_pos = (pos + base_delta).astype(np.float32)
    new_norm = recompute_welded_normals(new_pos, idx)

    overwrite_accessor_vec3(gltf, bin_data, body_prim["attributes"]["POSITION"], new_pos)
    overwrite_accessor_vec3(gltf, bin_data, body_prim["attributes"]["NORMAL"], new_norm)

    target_names = body_mesh.setdefault("extras", {}).setdefault("targetNames", [])
    for m_name, m_delta in morph_deltas:
        delta_arr = np.ascontiguousarray(m_delta.astype(np.float32))
        acc_pos = append_accessor(gltf, bin_data, delta_arr, "VEC3", 5126, include_minmax=True)
        body_prim["targets"].append({"POSITION": acc_pos})
        target_names.append(m_name)

    print(f"Fitted body now has {len(body_prim['targets'])} morph targets ({len(target_names)} named).")

    os.makedirs(PREVIEW_DIR, exist_ok=True)
    W_p, H_p = 900, 900
    img_cmp = Image.new("RGB", (W_p, H_p), (20, 22, 26))
    draw_cmp = ImageDraw.Draw(img_cmp)
    for p in new_pos:
        px_i = int(225 + p[0] * 420)
        py_i = int(850 - p[1] * 480)
        if 0 <= px_i < 450 and 0 <= py_i < H_p:
            img_cmp.putpixel((px_i, py_i), (225, 190, 158))
        sx_i = int(675 + p[2] * 420)
        if 450 <= sx_i < W_p and 0 <= py_i < H_p:
            img_cmp.putpixel((sx_i, py_i), (225, 190, 158))
    for y_ref, col, lbl in [(1.055, (255, 120, 120), "waist pinch"), (0.835, (120, 255, 150), "hips widest"), (0.655, (120, 185, 255), "thighs touch / glute flow")]:
        py_ref = int(850 - y_ref * 480)
        draw_cmp.line([(0, py_ref), (W_p, py_ref)], fill=col, width=1)
        draw_cmp.text((12, py_ref - 14), lbl, fill=col)
    img_cmp.save(f"{PREVIEW_DIR}/silhouette_after.png")

    def get_img_bytes(img_idx):
        bv = gltf["bufferViews"][gltf["images"][img_idx]["bufferView"]]
        off = bv.get("byteOffset", 0)
        return bytes(bin_data[off:off + bv["byteLength"]])

    def replace_img_bytes(img_idx, new_bytes):
        bv_idx = append_buffer(gltf, bin_data, new_bytes)
        gltf["images"][img_idx]["bufferView"] = bv_idx
        gltf["images"][img_idx]["mimeType"] = "image/png"

    print("Upgrading 4K skin photophysics (BaseColor, Normal pores, Velvet Matte Roughness)...")
    new_bc, new_mr, new_nm = enhance_skin_textures(
        get_img_bytes(3), get_img_bytes(2), get_img_bytes(4), new_pos, uv0, idx
    )
    replace_img_bytes(3, new_bc)
    replace_img_bytes(2, new_mr)
    replace_img_bytes(4, new_nm)
    Image.open(io.BytesIO(new_bc)).resize((1024, 512)).save(f"{PREVIEW_DIR}/enhanced_skin_bc.png")

    # Dye & tuck Fitted cards hair cap (eliminates gray color & protruding crown updo bun puff!)
    print("Refining Fitted cards crown hair into deep obsidian black and tucking rear bun puff...")
    fc_img = Image.open(io.BytesIO(get_img_bytes(0))).convert("RGBA")
    fc_arr = np.array(fc_img, dtype=np.float32)
    fc_lum = (0.299 * fc_arr[:, :, 0] + 0.587 * fc_arr[:, :, 1] + 0.114 * fc_arr[:, :, 2]) / 255.0
    fc_arr[:, :, 0] = np.clip(4.0 + fc_lum * 10.0, 2, 18)
    fc_arr[:, :, 1] = np.clip(3.0 + fc_lum * 8.0, 2, 15)
    fc_arr[:, :, 2] = np.clip(5.0 + fc_lum * 9.0, 3, 17)
    fc_buf = io.BytesIO()
    Image.fromarray(fc_arr.astype(np.uint8), mode="RGBA").save(fc_buf, format="PNG", optimize=True)
    replace_img_bytes(0, fc_buf.getvalue())

    fc_mesh = gltf["meshes"][0]
    fc_prim = fc_mesh["primitives"][0]
    fc_pos = read_acc(gltf, bin_data, fc_prim["attributes"]["POSITION"]).astype(np.float32).copy()
    bun_mask = smoothstep(-0.078, -0.112, fc_pos[:, 2]) * smoothstep(1.572, 1.618, fc_pos[:, 1])
    fc_pos[:, 2] += bun_mask * (-0.074 - fc_pos[:, 2]) * 0.92
    fc_pos[:, 1] -= bun_mask * np.maximum(0.0, fc_pos[:, 1] - 1.622) * 0.58
    part_mask = (1.0 - smoothstep(0.004, 0.018, np.abs(fc_pos[:, 0]))) * smoothstep(1.585, 1.625, fc_pos[:, 1]) * smoothstep(0.01, 0.06, fc_pos[:, 2])
    fc_pos[:, 1] -= part_mask * 0.0028
    overwrite_accessor_vec3(gltf, bin_data, fc_prim["attributes"]["POSITION"], fc_pos)
    fc_idx = read_acc(gltf, bin_data, fc_prim["indices"])
    overwrite_accessor_vec3(gltf, bin_data, fc_prim["attributes"]["NORMAL"], recompute_welded_normals(fc_pos, fc_idx))

    # Clear Individual brow hairs (+0.6 mm +Z) and Articulated lashes (+1.1 mm +Z) from lid skin clipping
    for mi, dz_off in ((4, 0.0006), (5, 0.0011)):
        if mi < len(gltf["meshes"]):
            mp = gltf["meshes"][mi]["primitives"][0]
            m_pos = read_acc(gltf, bin_data, mp["attributes"]["POSITION"]).astype(np.float32).copy()
            m_pos[:, 2] += dz_off
            overwrite_accessor_vec3(gltf, bin_data, mp["attributes"]["POSITION"], m_pos)

    print("Configuring Character surface PBR parameters & glTF extensions...")
    skin_mat = gltf["materials"][1]
    skin_mat["pbrMetallicRoughness"]["metallicFactor"] = 0.0
    skin_mat["pbrMetallicRoughness"]["roughnessFactor"] = 1.0
    skin_mat["occlusionTexture"] = {"index": 2, "texCoord": 0, "strength": 0.58}
    skin_mat.setdefault("normalTexture", {"index": 4, "texCoord": 0})["scale"] = 1.05
    skin_mat["extensions"] = {
        "KHR_materials_ior": {"ior": 1.39},
        "KHR_materials_specular": {"specularFactor": 0.42},
        "KHR_materials_sheen": {
            "sheenColorFactor": [1.0, 0.90, 0.82],
            "sheenRoughnessFactor": 0.76,
        },
        "KHR_materials_clearcoat": {
            "clearcoatFactor": 0.0,
            "clearcoatRoughnessFactor": 0.42,
        },
    }
    for eye_idx in (2, 3):
        if eye_idx < len(gltf["materials"]):
            em = gltf["materials"][eye_idx]
            em["pbrMetallicRoughness"]["roughnessFactor"] = 0.14
            em["extensions"] = {
                "KHR_materials_ior": {"ior": 1.376},
                "KHR_materials_clearcoat": {
                    "clearcoatFactor": 0.55,
                    "clearcoatRoughnessFactor": 0.04,
                },
            }
    if 6 < len(gltf["materials"]):
        gltf["materials"][6].setdefault("extensions", {}).update({
            "KHR_materials_clearcoat": {
                "clearcoatFactor": 0.45,
                "clearcoatRoughnessFactor": 0.18,
            }
        })

    print("Painting Central Heterochromia eyes (charcoal limbus -> honey -> crystalline blue)...")
    new_eye_r = enhance_eye_texture(get_img_bytes(5), seed=7, cx_norm=0.5135, cy_norm=0.418)
    new_eye_l = enhance_eye_texture(get_img_bytes(6), seed=13, cx_norm=0.4852, cy_norm=0.418)
    replace_img_bytes(5, new_eye_r)
    replace_img_bytes(6, new_eye_l)
    Image.open(io.BytesIO(new_eye_r)).save(f"{PREVIEW_DIR}/enhanced_eye.png")

    teeth_mesh = gltf["meshes"][6]
    teeth_names = teeth_mesh.get("extras", {}).get("targetNames", [])
    if "tongueOut" in teeth_names:
        ti = teeth_names.index("tongueOut")
        t_prim = teeth_mesh["primitives"][0]
        t_acc = t_prim["targets"][ti]["POSITION"]
        t_arr = read_acc(gltf, bin_data, t_acc).copy()
        nz = np.linalg.norm(t_arr, axis=1) > 0.004

        # Find entire disconnected tongue triangle island via BFS so teeth remain pure white
        t_pos = read_acc(gltf, bin_data, t_prim["attributes"]["POSITION"])
        t_idx = read_acc(gltf, bin_data, t_prim["indices"]).reshape(-1, 3).astype(int)
        adj = [set() for _ in range(len(t_pos))]
        for a_i, b_i, c_i in t_idx:
            adj[a_i].update((b_i, c_i))
            adj[b_i].update((a_i, c_i))
            adj[c_i].update((a_i, b_i))
        tongue_vis = set(np.where(nz)[0].tolist())
        q_bfs = list(tongue_vis)
        while q_bfs:
            u_n = q_bfs.pop()
            for w_n in adj[u_n]:
                if w_n not in tongue_vis:
                    tongue_vis.add(w_n)
                    q_bfs.append(w_n)
        t_cols = np.ones((len(t_pos), 3), dtype=np.float32)
        tongue_idx_arr = np.array(sorted(tongue_vis), dtype=np.int64)
        # Rich rosy tongue tone (warmer/deeper along midline & root)
        raphe = np.exp(-0.5 * (t_pos[tongue_idx_arr, 0] / 0.008) ** 2)
        t_cols[tongue_idx_arr, 0] = 0.86 - 0.10 * raphe
        t_cols[tongue_idx_arr, 1] = 0.39 - 0.08 * raphe
        t_cols[tongue_idx_arr, 2] = 0.45 - 0.07 * raphe
        t_prim["attributes"]["COLOR_0"] = append_accessor(
            gltf, bin_data, np.ascontiguousarray(t_cols), "VEC3", 5126
        )

        t_arr[nz] *= 1.65
        t_arr[nz, 2] += 0.004
        t_prim["targets"][ti]["POSITION"] = append_accessor(
            gltf, bin_data, np.ascontiguousarray(t_arr.astype(np.float32)), "VEC3", 5126, include_minmax=True
        )

    joint_names = [gltf["nodes"][j]["name"] for j in gltf["skins"][0]["joints"]]
    h_pos, h_norm, h_uv, h_j, h_w, h_idx = build_long_wavy_hair_mesh(joint_names)
    print(f"Built NilaLongWaves hair: {len(h_pos)} verts, {len(h_idx)//3} tris, min.y={h_pos[:,1].min():.3f}")

    hair_bc_bytes, hair_nm_bytes = generate_hair_strand_texture()
    img_hair_bc_idx = len(gltf["images"])
    gltf["images"].append({"mimeType": "image/png", "bufferView": append_buffer(gltf, bin_data, hair_bc_bytes), "name": "NilaWavesBaseColor"})
    img_hair_nm_idx = len(gltf["images"])
    gltf["images"].append({"mimeType": "image/png", "bufferView": append_buffer(gltf, bin_data, hair_nm_bytes), "name": "NilaWavesNormal"})

    tex_hair_bc_idx = len(gltf["textures"])
    gltf["textures"].append({"source": img_hair_bc_idx, "sampler": 0})
    tex_hair_nm_idx = len(gltf["textures"])
    gltf["textures"].append({"source": img_hair_nm_idx, "sampler": 0})

    mat_hair_idx = len(gltf["materials"])
    gltf["materials"].append({
        "name": "Nila Long Waves",
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": tex_hair_bc_idx, "texCoord": 0},
            "metallicFactor": 0.0,
            "roughnessFactor": 0.48,
        },
        "normalTexture": {"index": tex_hair_nm_idx, "texCoord": 0},
        "alphaMode": "BLEND",
        "doubleSided": True,
    })

    acc_h_pos = append_accessor(gltf, bin_data, h_pos, "VEC3", 5126, target=34962, include_minmax=True)
    acc_h_norm = append_accessor(gltf, bin_data, h_norm, "VEC3", 5126, target=34962)
    acc_h_uv = append_accessor(gltf, bin_data, h_uv, "VEC2", 5126, target=34962)
    acc_h_j = append_accessor(gltf, bin_data, h_j, "VEC4", 5121, target=34962)
    acc_h_w = append_accessor(gltf, bin_data, h_w, "VEC4", 5126, target=34962)
    acc_h_idx = append_accessor(gltf, bin_data, h_idx, "SCALAR", 5125, target=34963)

    hair_mesh_idx = len(gltf["meshes"])
    gltf["meshes"].append({
        "name": "NilaLongWaves",
        "primitives": [{
            "attributes": {
                "POSITION": acc_h_pos,
                "NORMAL": acc_h_norm,
                "TEXCOORD_0": acc_h_uv,
                "JOINTS_0": acc_h_j,
                "WEIGHTS_0": acc_h_w,
            },
            "indices": acc_h_idx,
            "material": mat_hair_idx,
        }]
    })

    hair_node_idx = len(gltf["nodes"])
    gltf["nodes"].append({
        "name": "NilaLongWaves",
        "mesh": hair_mesh_idx,
        "skin": 0,
    })
    gltf["nodes"][0]["children"].append(hair_node_idx)

    # Embedded Skin-Fit Thin Layer Activewear (Sports Bra + Boyshorts) hugging body sculpt & all muscle/body morphs
    print("Constructing thin-layer Skinfit_SportsBra and Skinfit_Boyshorts...")
    j_acc_idx = body_prim["attributes"]["JOINTS_0"]
    j_ctype = gltf["accessors"][j_acc_idx]["componentType"]
    j_dtype = np.uint16 if j_ctype == 5123 else np.uint8
    body_joints = read_acc(gltf, bin_data, j_acc_idx)
    body_weights = read_acc(gltf, bin_data, body_prim["attributes"]["WEIGHTS_0"]).astype(np.float32)

    arm_joint_names = {
        "mixamorigLeftArm", "mixamorigRightArm",
        "mixamorigLeftForeArm", "mixamorigRightForeArm",
    }
    arm_j_indices = [
        i for i, n in enumerate(joint_names)
        if n in arm_joint_names or "Hand" in n
    ]
    arm_w = np.zeros(len(new_pos), dtype=np.float32)
    for k in range(4):
        in_arm = np.isin(body_joints[:, k], arm_j_indices)
        arm_w += np.where(in_arm, body_weights[:, k], 0.0)

    bx = new_pos[:, 0]
    by = new_pos[:, 1]
    bz = new_pos[:, 2]
    b_absx = np.abs(bx)
    fz_bra = smoothstep(-0.025, 0.035, bz)

    bra_bot = 1.124 - by
    bra_neck_front = 1.258 + 0.174 * smoothstep(0.030, 0.088, b_absx)
    bra_neck_back = 1.236 + 0.196 * smoothstep(0.026, 0.086, b_absx)
    bra_top_lim = fz_bra * bra_neck_front + (1.0 - fz_bra) * bra_neck_back
    bra_top = by - bra_top_lim
    back_taper = (1.0 - fz_bra) * smoothstep(1.21, 1.30, by) * (1.0 - smoothstep(1.32, 1.38, by)) * 0.020
    bra_outer_x = 0.154 - 0.026 * smoothstep(1.18, 1.33, by) - back_taper
    bra_outer = b_absx - bra_outer_x
    bra_arm_exc = (arm_w - 0.125) * 0.28
    bra_sdf = np.maximum(np.maximum(bra_bot, bra_top), np.maximum(bra_outer, bra_arm_exc))

    fz_back = smoothstep(-0.015, -0.085, bz)
    waist_y = 0.986 + 0.005 * smoothstep(0.06, 0.14, b_absx)
    shorts_top = by - waist_y
    shorts_bot_y = 0.734 + 0.024 * smoothstep(0.04, 0.155, b_absx) * (1.0 - 0.74 * fz_back)
    shorts_bot = shorts_bot_y - by
    shorts_arm_exc = (arm_w - 0.075) * 0.28
    shorts_sdf = np.maximum(np.maximum(shorts_top, shorts_bot), shorts_arm_exc)

    el_bc_bytes, el_mr_bytes, el_nm_bytes = generate_skinfit_elastane_maps()
    img_el_bc = len(gltf["images"])
    gltf["images"].append({"mimeType": "image/png", "bufferView": append_buffer(gltf, bin_data, el_bc_bytes), "name": "SkinfitElastaneBaseColor"})
    img_el_mr = len(gltf["images"])
    gltf["images"].append({"mimeType": "image/png", "bufferView": append_buffer(gltf, bin_data, el_mr_bytes), "name": "SkinfitElastaneORM"})
    img_el_nm = len(gltf["images"])
    gltf["images"].append({"mimeType": "image/png", "bufferView": append_buffer(gltf, bin_data, el_nm_bytes), "name": "SkinfitElastaneNormal"})

    sampler_repeat_idx = len(gltf.setdefault("samplers", []))
    gltf["samplers"].append({
        "magFilter": 9729,
        "minFilter": 9987,
        "wrapS": 10497,
        "wrapT": 10497,
    })

    tex_el_bc = len(gltf["textures"])
    gltf["textures"].append({"source": img_el_bc, "sampler": sampler_repeat_idx})
    tex_el_mr = len(gltf["textures"])
    gltf["textures"].append({"source": img_el_mr, "sampler": sampler_repeat_idx})
    tex_el_nm = len(gltf["textures"])
    gltf["textures"].append({"source": img_el_nm, "sampler": sampler_repeat_idx})

    mat_skinfit_idx = len(gltf["materials"])
    gltf["materials"].append({
        "name": "Skinfit Elastane",
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": tex_el_bc, "texCoord": 0},
            "metallicRoughnessTexture": {"index": tex_el_mr, "texCoord": 0},
            "metallicFactor": 0.0,
            "roughnessFactor": 1.0,
        },
        "normalTexture": {"index": tex_el_nm, "texCoord": 0, "scale": 0.85},
        "occlusionTexture": {"index": tex_el_mr, "texCoord": 0, "strength": 0.45},
        "doubleSided": True,
        "extensions": {
            "KHR_materials_sheen": {
                "sheenColorFactor": [0.24, 0.22, 0.28],
                "sheenRoughnessFactor": 0.72,
            }
        },
    })

    for g_name, g_sdf, g_off, g_band, g_bridge in [
        ("Skinfit_SportsBra", bra_sdf, 0.0052, (1.124, 1.154), "bra"),
        ("Skinfit_Boyshorts", shorts_sdf, 0.0048, (0.948, 0.982), "shorts"),
    ]:
        gp, gn, guv, gj, gw, gcol, gidx, g_morphs = extract_skinfit_garment(
            new_pos, new_norm, idx, body_joints, body_weights, morph_deltas,
            g_sdf, offset_m=g_off, band_y_range=g_band, bridge_mode=g_bridge, j_dtype=j_dtype
        )
        print(f"Built {g_name}: {len(gp)} verts, {len(gidx)//3} tris, {len(g_morphs)} morphs")
        g_prim = {
            "attributes": {
                "POSITION": append_accessor(gltf, bin_data, gp, "VEC3", 5126, target=34962, include_minmax=True),
                "NORMAL": append_accessor(gltf, bin_data, gn, "VEC3", 5126, target=34962),
                "TEXCOORD_0": append_accessor(gltf, bin_data, guv, "VEC2", 5126, target=34962),
                "COLOR_0": append_accessor(gltf, bin_data, gcol, "VEC3", 5126, target=34962),
                "JOINTS_0": append_accessor(gltf, bin_data, gj, "VEC4", j_ctype, target=34962),
                "WEIGHTS_0": append_accessor(gltf, bin_data, gw, "VEC4", 5126, target=34962),
            },
            "indices": append_accessor(gltf, bin_data, gidx, "SCALAR", 5125, target=34963),
            "material": mat_skinfit_idx,
            "targets": [],
        }
        g_tnames = []
        for mn, md in g_morphs:
            acc_m = append_accessor(gltf, bin_data, np.ascontiguousarray(md.astype(np.float32)), "VEC3", 5126, include_minmax=True)
            g_prim["targets"].append({"POSITION": acc_m})
            g_tnames.append(mn)

        g_mesh_idx = len(gltf["meshes"])
        gltf["meshes"].append({
            "name": g_name,
            "primitives": [g_prim],
            "extras": {"targetNames": g_tnames},
        })
        g_node_idx = len(gltf["nodes"])
        gltf["nodes"].append({
            "name": g_name,
            "mesh": g_mesh_idx,
            "skin": 0,
        })
        gltf["nodes"][0]["children"].append(g_node_idx)

    ext_used = set(gltf.get("extensionsUsed", []))
    ext_used.update([
        "KHR_materials_anisotropy",
        "KHR_materials_ior",
        "KHR_materials_specular",
        "KHR_materials_sheen",
        "KHR_materials_clearcoat",
    ])
    gltf["extensionsUsed"] = sorted(ext_used)

    print("\n--- Post-Sculpt Body Profile ---")
    for y_val in [0.49, 0.57, 0.65, 0.73, 0.81, 0.85, 0.93, 1.05, 1.21]:
        m = (np.abs(new_pos[:, 1] - y_val) < 0.012) & (np.abs(new_pos[:, 0]) < 0.24)
        if m.sum() > 10:
            pts = new_pos[m]
            l_pts = pts[pts[:, 0] > 0.0005]
            r_pts = pts[pts[:, 0] < -0.0005]
            gap = (l_pts[:, 0].min() - r_pts[:, 0].max()) if (len(l_pts) and len(r_pts)) else 0.0
            print(f"y={y_val:.2f}m | W={pts[:,0].max()-pts[:,0].min():.4f} | Z=[{pts[:,2].min():+.4f},{pts[:,2].max():+.4f}] | innerGap={gap:+.4f}")

    write_glb(DST_GLB, gltf, bin_data)
    print(f"\nWrote upgraded GLB: {DST_GLB} ({os.path.getsize(DST_GLB)/(1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
