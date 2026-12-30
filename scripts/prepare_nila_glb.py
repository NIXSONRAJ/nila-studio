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

    # 1. Waist pinch: y ~ 1.055m -> narrow lateral X, smooth natural transition
    w_band = gauss_band(y, 1.055, 0.062) * torso_mask
    d_waist = np.zeros_like(pos)
    d_waist[:, 0] = -x * 0.132 * w_band
    front_core = smoothstep(-0.02, 0.08, z)
    back_lumbar = smoothstep(0.02, -0.06, z)
    d_waist[:, 2] = (-0.007 * front_core + 0.005 * back_lumbar) * w_band

    # 2. Hip width (Hips widest): y ~ 0.840m -> wide iliac/trochanter curve
    h_band = gauss_band(y, 0.840, 0.080) * torso_mask * (1.0 - smoothstep(0.94, 1.01, y))
    lat_factor = smoothstep(0.035, 0.145, absx)
    d_hips = np.zeros_like(pos)
    d_hips[:, 0] = signx * 0.029 * h_band * lat_factor

    # 3. Thighs thick & touching: y in [0.46, 0.78]
    t_band = gauss_band(y, 0.645, 0.105) * (1.0 - smoothstep(0.75, 0.83, y)) * smoothstep(0.41, 0.51, y) * leg_mask
    medial = (1.0 - smoothstep(0.004, 0.084, absx)) * smoothstep(0.002, 0.010, absx)
    desired_inward = 0.012 * t_band * medial
    max_safe_inward = np.maximum(0.0, absx - 0.0014)
    inward_push = np.minimum(desired_inward, max_safe_inward)

    outer_thigh = smoothstep(0.08, 0.17, absx) * (1.0 - smoothstep(0.71, 0.80, y))
    front_quad = smoothstep(0.01, 0.10, z) * smoothstep(0.02, 0.09, absx)
    d_thighs = np.zeros_like(pos)
    d_thighs[:, 0] = -signx * inward_push + signx * 0.006 * t_band * outer_thigh
    d_thighs[:, 2] = 0.009 * t_band * front_quad

    # 4. Side glute curve flowing smoothly into back of thigh
    back_mask = smoothstep(-0.01, -0.09, z) * torso_mask
    glute_peak = gauss_band(y, 0.835, 0.068) * back_mask
    ham_bridge = gauss_band(y, 0.725, 0.088) * smoothstep(-0.015, -0.085, z) * leg_mask
    lower_ham = gauss_band(y, 0.585, 0.078) * smoothstep(-0.01, -0.06, z) * leg_mask
    glute_lat = 1.0 - smoothstep(0.11, 0.19, absx)
    d_glutes = np.zeros_like(pos)
    d_glutes[:, 2] = (-0.017 * glute_peak - 0.022 * ham_bridge - 0.011 * lower_ham) * glute_lat
    d_glutes[:, 1] = 0.007 * glute_peak * glute_lat

    # 5. Bust volume (natural teardrop)
    bust_x = gauss_band(absx, 0.072, 0.048)
    bust_y = gauss_band(y, 1.195, 0.052)
    bust_z = smoothstep(0.075, 0.145, z)
    bust_mask = bust_x * bust_y * bust_z * torso_mask
    d_bust = np.zeros_like(pos)
    d_bust[:, 2] = 0.014 * bust_mask
    d_bust[:, 1] = -0.004 * bust_mask * smoothstep(1.22, 1.15, y)

    # 6. Shoulder breadth
    sh_band = gauss_band(y, 1.35, 0.058) * smoothstep(0.11, 0.19, absx) * (1.0 - smoothstep(0.22, 0.30, absx))
    d_shoulders = np.zeros_like(pos)
    d_shoulders[:, 0] = signx * 0.014 * sh_band

    # 7. Muscle tone
    ab_mid = gauss_band(absx, 0.0, 0.014) * gauss_band(y, 1.03, 0.08) * smoothstep(0.06, 0.12, z)
    ab_side = gauss_band(absx, 0.048, 0.016) * gauss_band(y, 1.03, 0.08) * smoothstep(0.06, 0.12, z)
    d_tone = np.zeros_like(pos)
    d_tone[:, 2] = -0.0045 * ab_mid + 0.0035 * ab_side

    # 8. Sports bra lift & compression (strong unmistakable lift + underband compression)
    underband = gauss_band(y, 1.116, 0.012) * torso_mask * smoothstep(0.01, 0.11, z)
    d_sports_bra = np.zeros_like(pos)
    d_sports_bra[:, 1] = 0.022 * bust_mask
    d_sports_bra[:, 2] = -0.017 * bust_mask - 0.0065 * underband
    d_sports_bra[:, 0] = -signx * 0.008 * bust_mask

    # 9. Normal bra / bralette natural gravity drape (unpadded teardrop settle + bounce headroom)
    lower_pole = bust_mask * smoothstep(1.23, 1.145, y)
    upper_pole = bust_mask * smoothstep(1.18, 1.26, y)
    d_normal_bra = np.zeros_like(pos)
    d_normal_bra[:, 1] = -0.012 * bust_mask
    d_normal_bra[:, 2] = 0.011 * lower_pole - 0.005 * upper_pole

    # 10. Compression leggings: lifts glutes, streamlines hips/outer thighs
    d_leggings = np.zeros_like(pos)
    d_leggings[:, 1] = 0.019 * glute_peak * glute_lat
    d_leggings[:, 2] = 0.010 * glute_peak * glute_lat - 0.009 * ham_bridge * glute_lat
    d_leggings[:, 0] = -signx * 0.007 * (t_band * outer_thigh + h_band * lat_factor)

    # 11. Fitted shorts under-glute fold & tissue bulge
    hem_indent = gauss_band(y, 0.766, 0.011) * leg_mask * smoothstep(0.02, 0.12, absx)
    hem_bulge = gauss_band(y, 0.734, 0.016) * leg_mask * smoothstep(-0.02, -0.10, z)
    d_shorts_fold = np.zeros_like(pos)
    d_shorts_fold[:, 2] = 0.0065 * hem_indent - 0.012 * hem_bulge
    d_shorts_fold[:, 0] = -signx * 0.0055 * hem_indent + signx * 0.004 * hem_bulge
    d_shorts_fold[:, 1] = -0.007 * hem_bulge

    # 12. Waistband skin indentation & subtle displaced rim
    wb_indent = gauss_band(y, 0.975, 0.012) * torso_mask
    wb_puff = (gauss_band(y, 1.003, 0.012) + gauss_band(y, 0.946, 0.012)) * torso_mask
    d_waistband = np.zeros_like(pos)
    rad = np.sqrt(x * x + z * z) + 1e-6
    d_waistband[:, 0] = (-0.0075 * wb_indent + 0.0028 * wb_puff) * (x / rad)
    d_waistband[:, 2] = (-0.0075 * wb_indent + 0.0028 * wb_puff) * (z / rad)

    # 13. Breathing chest expansion
    chest_breathe = gauss_band(y, 1.24, 0.09) * torso_mask * smoothstep(-0.02, 0.12, z)
    d_breathe = np.zeros_like(pos)
    d_breathe[:, 2] = 0.0085 * chest_breathe
    d_breathe[:, 1] = 0.005 * chest_breathe

    # 14. Exertion flex
    d_exert = np.zeros_like(pos)
    d_exert[:, 2] = 0.007 * t_band * front_quad - 0.005 * w_band * front_core
    d_exert[:, 0] = signx * 0.004 * t_band * outer_thigh

    # Organic micro-asymmetry (< 0.8 mm)
    asym = np.zeros_like(pos)
    face_asym = smoothstep(1.45, 1.58, y) * gauss_band(x, 0.035, 0.025) * smoothstep(0.03, 0.09, z)
    asym[:, 1] = 0.0007 * face_asym
    asym[:, 2] = 0.0005 * face_asym

    base_delta = (
        0.82 * d_waist
        + 0.85 * d_hips
        + 0.88 * d_thighs
        + 0.90 * d_glutes
        + 0.42 * d_bust
        + 0.50 * d_tone
        + asym
    )

    morph_deltas = [
        ("body_waist_pinch", d_waist * 1.15),
        ("body_hip_width", d_hips * 1.25),
        ("body_thigh_fullness", d_thighs * 1.25),
        ("body_glute_flow", d_glutes * 1.20),
        ("body_bust_volume", d_bust * 1.35),
        ("body_shoulders", d_shoulders * 1.25),
        ("body_muscle_tone", d_tone * 1.50),
        ("phys_sports_bra_lift", d_sports_bra),
        ("phys_normal_bra_drop", d_normal_bra),
        ("phys_leggings_glute_lift", d_leggings),
        ("phys_shorts_glute_fold", d_shorts_fold),
        ("phys_waistband_indent", d_waistband),
        ("phys_breathe_expand", d_breathe),
        ("phys_exertion_flex", d_exert),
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

    # Clean baked undergarment/tan-line seams on torso, underbust, waist, clavicle, and arms
    # while masking strictly to valid skin UVs so island borders never bleed dark pixels.
    mask_f = mask.astype(np.float32)
    den = np.maximum(gaussian_filter(mask_f, sigma=18.0), 1e-4)
    bc_smooth = np.stack([gaussian_filter(bc[:, :, c] * mask_f, sigma=18.0) / den for c in range(3)], axis=-1)

    den_nm = np.maximum(gaussian_filter(mask_f, sigma=5.0), 1e-4)
    nm_smooth = np.stack([gaussian_filter(nm[:, :, c] * mask_f, sigma=5.0) / den_nm for c in range(3)], axis=-1)

    torso_clean_zone = mask & (py > 0.72) & (py < 1.47) & (absx < 0.24)
    upper_strap_zone = mask & (py >= 1.24) & (py <= 1.47) & (absx >= 0.030) & (absx <= 0.165)
    midriff_band = mask & (((py >= 0.94) & (py <= 1.03)) | ((py >= 1.09) & (py <= 1.16))) & (absx < 0.20)
    limb_clean_zone = mask & ((py < 0.92) | (absx > 0.21))
    seam_clean = torso_clean_zone | limb_clean_zone

    # Preserve navel recess and bust contour
    preserve_navel = np.exp(-0.5 * (absx / 0.018) ** 2) * np.exp(-0.5 * ((py - 1.035) / 0.022) ** 2)
    preserve_bust = np.exp(-0.5 * ((absx - 0.085) / 0.042) ** 2) * np.exp(-0.5 * ((py - 1.195) / 0.042) ** 2) * smoothstep(0.08, 0.13, pz)
    preserve_zone = np.clip(preserve_navel + preserve_bust, 0.0, 1.0)

    nm_dx = np.abs(nm[:, :, 0] - 128.0) + np.abs(nm[:, :, 1] - 128.0)
    strap_ridge = seam_clean & (nm_dx > 9.0)
    bc_diff = np.abs(bc[:, :, :3] - bc_smooth).mean(axis=-1)
    tan_band = (upper_strap_zone | midriff_band | limb_clean_zone) & (bc_diff > 3.2)

    strap_mask = gaussian_filter((strap_ridge | tan_band).astype(np.float32), sigma=4.5)
    strap_mask = np.clip(np.maximum(strap_mask * 1.9, (upper_strap_zone | midriff_band).astype(np.float32) * 0.85), 0.0, 1.0) * seam_clean.astype(np.float32) * (1.0 - preserve_zone * 0.85)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - strap_mask[..., None]) + bc_smooth * strap_mask[..., None]

    blend_nm = np.clip(seam_clean.astype(np.float32) * 0.55 + strap_mask * 0.45, 0.0, 1.0) * (1.0 - preserve_zone * 0.7)
    nm[:, :, :3] = nm[:, :, :3] * (1.0 - blend_nm[..., None]) + nm_smooth * blend_nm[..., None]

    # Natural dark hair-root scalp under Baked_hair_cards so partings and temples never expose pale skin
    scalp_crown = smoothstep(1.602, 1.616, py) * (1.0 - smoothstep(0.066, 0.082, pz))
    scalp_back = smoothstep(1.485, 1.515, py) * (1.0 - smoothstep(-0.010, 0.024, pz))
    scalp_temple = smoothstep(1.535, 1.565, py) * smoothstep(0.055, 0.072, absx) * (1.0 - smoothstep(0.020, 0.048, pz))
    scalp_mask = np.clip(np.maximum(scalp_crown, np.maximum(scalp_back, scalp_temple)), 0.0, 1.0) * mask.astype(np.float32)

    skin_zone = mask & (luma > 0.30) & (scalp_mask < 0.45)

    # Fair Indian Golden-Porcelain Complexion shift (preserve natural tonal modeling!)
    warm_gain = np.array([1.06, 1.07, 1.04], dtype=np.float32)
    bc_lit = np.clip(bc[:, :, :3] * warm_gain[None, None, :], 0, 255)
    s_blend = np.clip((luma - 0.30) / 0.25, 0.0, 1.0) * mask.astype(np.float32) * (1.0 - scalp_mask)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - s_blend[..., None]) + bc_lit * s_blend[..., None]

    scalp_root = np.array([22.0, 17.0, 16.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - scalp_mask[..., None] * 0.90) + scalp_root[None, None, :] * (scalp_mask[..., None] * 0.90)

    # Subtle vascular hemoglobin flush (natural life warmth, never chalky/over-red)
    cheek_blush = (
        np.exp(-0.5 * ((absx - 0.042) / 0.016) ** 2)
        * np.exp(-0.5 * ((py - 1.515) / 0.017) ** 2)
        * smoothstep(0.055, 0.088, pz)
    )
    nose_blush = (
        np.exp(-0.5 * (absx / 0.013) ** 2)
        * np.exp(-0.5 * ((py - 1.525) / 0.012) ** 2)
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
    ) * 0.40
    knee_blush = (
        np.exp(-0.5 * ((py - 0.47) / 0.032) ** 2)
        * (1.0 - smoothstep(0.10, 0.18, absx))
        * smoothstep(0.02, 0.06, pz)
    ) * 0.40
    clavicle_blush = (
        np.exp(-0.5 * ((py - 1.335) / 0.025) ** 2)
        * np.exp(-0.5 * ((absx - 0.065) / 0.045) ** 2)
        * smoothstep(0.03, 0.07, pz)
    ) * 0.35

    total_blush = np.clip(
        (cheek_blush * 0.18 + nose_blush * 0.14 + ear_blush * 0.18 + knuckle_blush * 0.12 + knee_blush * 0.12 + clavicle_blush * 0.10),
        0.0, 0.24
    ) * skin_zone.astype(np.float32)
    blush_target = np.array([204.0, 122.0, 108.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - total_blush[..., None]) + blush_target[None, None, :] * total_blush[..., None]

    # Naturally rosy soft lips
    lip_mask = (
        np.exp(-0.5 * (absx / 0.024) ** 2)
        * np.exp(-0.5 * ((py - 1.488) / 0.0085) ** 2)
        * smoothstep(0.082, 0.098, pz)
        * mask.astype(np.float32)
        * smoothstep(0.14, 0.30, luma)
    )
    lip_tint = np.array([178.0, 92.0, 88.0], dtype=np.float32)
    bc[:, :, :3] = bc[:, :, :3] * (1.0 - 0.42 * lip_mask[..., None]) + lip_tint[None, None, :] * (0.42 * lip_mask[..., None])

    # Subtle organic beauty marks / moles
    moles = [
        (-0.038, 1.512, 0.082, 0.0016, 0.48),
        (0.052, 1.330, 0.068, 0.0020, 0.42),
        (-0.295, 1.145, 0.015, 0.0022, 0.40),
    ]
    for mx, my, mz, mr_rad, strength in moles:
        d2 = (px - mx) ** 2 + (py - my) ** 2 + (pz - mz) ** 2
        m_w = np.exp(-0.5 * d2 / (mr_rad ** 2)) * skin_zone.astype(np.float32) * strength
        bc[:, :, :3] *= (1.0 - m_w[..., None] * 0.60)

    # Fine microscopic dermal pores (high frequency, smooth velvety finish — never coarse craters)
    rng = np.random.default_rng(42)
    tile_sz = 1024
    n1 = rng.normal(0.0, 1.0, (tile_sz, tile_sz)).astype(np.float32)
    fine_pores = gaussian_filter(n1, sigma=0.55, mode="wrap") - gaussian_filter(n1, sigma=1.15, mode="wrap")
    pits = np.clip(fine_pores, -1.8, 0.25)
    pore_tile = pits / (pits.std() + 1e-6)

    pore_h = np.tile(pore_tile, (H // tile_sz, W // tile_sz))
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
    pore_amp = (0.20 + 0.35 * face_mask + 0.45 * t_zone + 0.25 * cheek_zone) * skin_zone.astype(np.float32)
    lip_grooves = np.sin(px * 950.0) * 0.32 * lip_mask

    total_h = pore_h * pore_amp + lip_grooves
    dh_dx = np.roll(total_h, -1, axis=1) - np.roll(total_h, 1, axis=1)
    dh_dy = np.roll(total_h, -1, axis=0) - np.roll(total_h, 1, axis=0)
    strength = 2.6
    nm[:, :, 0] = np.clip(nm[:, :, 0] - dh_dx * strength, 0, 255)
    nm[:, :, 1] = np.clip(nm[:, :, 1] - dh_dy * strength, 0, 255)

    base_rough = np.full((H, W), 126.0, dtype=np.float32)
    base_rough = base_rough * (1.0 - cheek_zone * 0.85) + 148.0 * (cheek_zone * 0.85)
    base_rough = base_rough * (1.0 - t_zone * 0.90) + 86.0 * (t_zone * 0.90)
    base_rough = base_rough * (1.0 - lip_mask * 0.95) + 60.0 * (lip_mask * 0.95)
    base_rough = base_rough * (1.0 - scalp_mask * 0.85) + 195.0 * (scalp_mask * 0.85)
    base_rough = np.clip(base_rough - pore_h * 3.0, 52.0, 210.0)

    rough_blend = np.clip(skin_zone.astype(np.float32) * 0.84 + scalp_mask * 0.85, 0.0, 1.0)
    mr[:, :, 1] = mr[:, :, 1] * (1.0 - rough_blend) + base_rough * rough_blend
    mr[:, :, 2] = 0.0

    out_bc = io.BytesIO()
    Image.fromarray(np.clip(bc, 0, 255).astype(np.uint8), mode="RGBA").save(out_bc, format="PNG", compress_level=3)
    out_mr = io.BytesIO()
    Image.fromarray(np.clip(mr, 0, 255).astype(np.uint8), mode="RGBA").save(out_mr, format="PNG", compress_level=3)
    out_nm = io.BytesIO()
    Image.fromarray(np.clip(nm, 0, 255).astype(np.uint8), mode="RGBA").save(out_nm, format="PNG", compress_level=3)

    return out_bc.getvalue(), out_mr.getvalue(), out_nm.getvalue()


def enhance_eye_texture(eye_bytes, seed=7):
    im = Image.open(io.BytesIO(eye_bytes)).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    H, W = arr.shape[:2]
    cx, cy = W * 0.5, H * 0.5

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

    t = (r - 68.0) / (194.0 - 68.0)
    iris_mask = smoothstep(64.0, 72.0, r) * (1.0 - smoothstep(186.0, 198.0, r))
    pupil_mask = 1.0 - smoothstep(65.0, 72.0, r)

    # Realistic natural biological iris palette (never cartoon neon)
    col_blue = np.array([62.0, 102.0, 132.0], dtype=np.float32)
    col_ice = np.array([118.0, 162.0, 188.0], dtype=np.float32)
    col_honey = np.array([162.0, 112.0, 44.0], dtype=np.float32)
    col_amber = np.array([114.0, 70.0, 26.0], dtype=np.float32)
    col_charcoal = np.array([15.0, 17.0, 21.0], dtype=np.float32)

    t_wavy = t + 0.055 * bundles + 0.02 * fibers
    w_honey = smoothstep(0.26, 0.46, t_wavy) * (1.0 - smoothstep(0.72, 0.88, t_wavy))
    w_limbus = smoothstep(0.70, 0.86, t_wavy)
    w_blue = np.clip(1.0 - w_honey - w_limbus, 0.0, 1.0)

    fleck = np.clip(0.5 + 0.5 * fibers + 0.35 * np.sin(r * 0.25 + bundles * 6.0), 0.0, 1.0)
    blue_mix = col_blue[None, None, :] * (1.0 - 0.55 * fleck[..., None]) + col_ice[None, None, :] * (0.55 * fleck[..., None])
    honey_mix = col_amber[None, None, :] * (1.0 - 0.65 * fleck[..., None]) + col_honey[None, None, :] * (0.65 * fleck[..., None])

    iris_rgb = (
        blue_mix * w_blue[..., None]
        + honey_mix * w_honey[..., None]
        + col_charcoal[None, None, :] * w_limbus[..., None]
    )

    collarette = np.exp(-0.5 * ((t_wavy - 0.34) / 0.04) ** 2) * 0.24
    iris_rgb *= (1.0 - collarette[..., None])

    pupil_rgb = np.array([6.0, 6.0, 8.0], dtype=np.float32)

    sclera_mask = smoothstep(194.0, 210.0, r)
    sclera_rgb = np.clip(arr[:, :, :3] * np.array([1.02, 1.03, 1.03], dtype=np.float32), 0, 232)

    out_rgb = arr[:, :, :3].copy()
    out_rgb = out_rgb * (1.0 - sclera_mask[..., None]) + sclera_rgb * sclera_mask[..., None]
    out_rgb = out_rgb * (1.0 - iris_mask[..., None]) + iris_rgb * iris_mask[..., None]
    out_rgb = out_rgb * (1.0 - pupil_mask[..., None]) + pupil_rgb[None, None, :] * pupil_mask[..., None]

    # Subtle natural upper-eyelid ambient shadow on top quadrant of eyeball
    lid_shadow = 1.0 - 0.24 * (1.0 - smoothstep(cy - 180.0, cy - 35.0, yy))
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

    for _ in range(260):
        u0 = rng.uniform(0.06, 0.94)
        freq = rng.uniform(1.8, 3.8)
        phase = rng.uniform(0, 2 * math.pi)
        amp = rng.uniform(0.008, 0.022) * (0.20 + 0.80 * v[:, 0])
        width = rng.uniform(0.0035, 0.0095) * (1.0 - 0.35 * np.maximum(0.0, v[:, 0] - 0.72))
        center = u0 + amp * np.sin(v[:, 0] * freq * math.pi + phase)
        dist = np.abs(u - center[:, None]) / width[:, None]
        s = np.exp(-0.5 * (dist ** 2)) * rng.uniform(0.55, 1.0)
        alpha = np.maximum(alpha, s)
        strand_val += s * rng.uniform(0.6, 1.15)

    edge_fade = smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.84, 1.0, u))
    tip_noise = 0.74 + 0.26 * np.sin(u * 52.0 + 0.7) * np.cos(u * 89.0)
    tip_fade = 1.0 - smoothstep(0.76 * tip_noise, 1.0, v)
    root_fade = smoothstep(0.0, 0.05, v)
    alpha = np.clip(alpha * edge_fade * tip_fade * root_fade * 1.15, 0.0, 1.0)

    shade = np.clip(strand_val / (strand_val.max() + 1e-6), 0.0, 1.0)
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(12 + 34 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(10 + 26 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(12 + 24 * shade, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    dx = np.roll(shade, -1, axis=1) - np.roll(shade, 1, axis=1)
    dy = np.roll(shade, -1, axis=0) - np.roll(shade, 1, axis=0)
    nm = np.zeros((H, W, 4), dtype=np.uint8)
    nm[:, :, 0] = np.clip(128 - dx * 95.0, 0, 255).astype(np.uint8)
    nm[:, :, 1] = np.clip(128 - dy * 30.0, 0, 255).astype(np.uint8)
    nm[:, :, 2] = 248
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

    n_seg = 40
    for s_idx in range(110):
        is_side = s_idx < 28
        is_halo = s_idx >= 94

        if is_side:
            # Side-framing waves emerging behind/below the ear/temple hairline of Baked hair cards
            side_sign = 1.0 if (s_idx % 2 == 0) else -1.0
            az = side_sign * rng.uniform(1.48, 2.05)
            y_start = rng.uniform(1.535, 1.595)
            length_y = rng.uniform(0.36, 0.52)
            wave_amp = rng.uniform(0.010, 0.018)
            w_base = rng.uniform(0.024, 0.036)
        elif is_halo:
            az = rng.uniform(-3.14, 3.14)
            if abs(az) < 1.55:
                az = math.copysign(rng.uniform(1.60, 3.14), az if az != 0 else 1.0)
            y_start = rng.uniform(1.555, 1.615)
            length_y = rng.uniform(0.42, 0.56)
            wave_amp = rng.uniform(0.014, 0.024)
            w_base = rng.uniform(0.012, 0.020)
        else:
            layer = s_idx % 3
            az = rng.uniform(-3.14, 3.14)
            if abs(az) < 1.62:
                az = math.copysign(rng.uniform(1.62, 3.14), az if az != 0 else 1.0)
            y_start = rng.uniform(1.560, 1.622) - layer * 0.004
            length_y = rng.uniform(0.50, 0.62) - layer * 0.012
            wave_amp = rng.uniform(0.012, 0.022) * (0.85 + 0.2 * layer)
            w_base = rng.uniform(0.028, 0.044)

        pts = []
        widths = []
        rolls = []
        wave_freq = rng.uniform(2.8, 4.2)
        wave_phase = rng.uniform(0, 2 * math.pi)
        layer_off = 0.006 if is_halo else (0.0025 * (s_idx % 3))

        for i in range(n_seg):
            t = i / float(n_seg - 1)
            y = y_start - t * length_y

            # Root anchored smoothly inside Baked hair cards nape/crown shell, flowing out cleanly past shoulders
            norm_y = float(np.clip((y - 1.540) / 0.110, 0.0, 1.0))
            skull_arch = math.sqrt(max(0.08, 1.0 - norm_y * norm_y))
            r_skull_x = 0.078 * skull_arch + layer_off
            r_skull_z = 0.086 * skull_arch + layer_off

            body_t = float(smoothstep(1.540, 1.020, y))
            nape_blend = float(smoothstep(1.545, 1.410, y))

            if is_side:
                side_sign = 1.0 if math.sin(az) >= 0 else -1.0
                px_skull = math.sin(az) * r_skull_x
                px_drape = side_sign * (0.092 + 0.058 * math.sin(body_t * math.pi * 0.68))
                px = px_skull * (1.0 - nape_blend) + px_drape * nape_blend
                pz_skull = -0.006 + math.cos(az) * r_skull_z
                pz_drape = -0.015 * (1.0 - body_t) - 0.055 * body_t + layer_off
                pz = pz_skull * (1.0 - nape_blend) + pz_drape * nape_blend
            else:
                spread_x = r_skull_x * (1.0 - nape_blend) + (0.096 + 0.068 * math.sin(body_t * math.pi * 0.65) + layer_off) * nape_blend
                px = math.sin(az) * spread_x
                pz_skull = -0.010 + math.cos(az) * r_skull_z
                back_z_surface = -0.084 + 0.032 * float(smoothstep(1.30, 1.04, y))
                pz_drape = min(-0.082, back_z_surface - 0.018 - layer_off) + math.cos(az) * 0.028
                pz = pz_skull * (1.0 - nape_blend) + pz_drape * nape_blend

            wave_env = float(smoothstep(0.08, 0.32, t)) * (1.0 - 0.08 * t)
            wx = math.sin(t * wave_freq * math.pi + wave_phase) * wave_amp * wave_env
            wz = math.cos(t * wave_freq * math.pi * 0.85 + wave_phase * 1.3) * (wave_amp * 0.54) * wave_env

            pts.append(np.array([px + wx, y, pz + wz], dtype=np.float32))
            root_taper = 0.55 + 0.45 * float(smoothstep(0.0, 0.14, t))
            widths.append(w_base * root_taper * (1.0 - 0.25 * float(smoothstep(0.65, 1.0, t))))
            rolls.append(0.22 * math.sin(t * 5.0 + wave_phase))

        add_strand_ribbon(pts, widths, rolls)

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(joints, dtype=np.uint8),
        np.array(weights, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def main():
    print("Loading", SRC_GLB)
    gltf, bin_data = read_glb(SRC_GLB)

    body_mesh = gltf["meshes"][1]
    body_prim = body_mesh["primitives"][0]
    pos = read_acc(gltf, bin_data, body_prim["attributes"]["POSITION"]).astype(np.float32)
    idx = read_acc(gltf, bin_data, body_prim["indices"])
    uv0 = read_acc(gltf, bin_data, body_prim["attributes"]["TEXCOORD_0"]).astype(np.float32)

    print("Computing anatomical sculpt & 14 live morph targets on Fitted body...")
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

    print("Upgrading 4K skin photophysics (BaseColor, Normal pores, Regional Roughness)...")
    new_bc, new_mr, new_nm = enhance_skin_textures(
        get_img_bytes(3), get_img_bytes(2), get_img_bytes(4), new_pos, uv0, idx
    )
    replace_img_bytes(3, new_bc)
    replace_img_bytes(2, new_mr)
    replace_img_bytes(4, new_nm)
    Image.open(io.BytesIO(new_bc)).resize((1024, 512)).save(f"{PREVIEW_DIR}/enhanced_skin_bc.png")

    print("Painting Central Heterochromia eyes (charcoal limbus -> honey -> crystalline blue)...")
    new_eye_r = enhance_eye_texture(get_img_bytes(5), seed=7)
    new_eye_l = enhance_eye_texture(get_img_bytes(6), seed=13)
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
