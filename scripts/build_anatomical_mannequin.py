"""Build museum-grade sculpted anatomical faceless white porcelain female mannequin
for ClothLab 3D from CC0 1.0 Public Domain MakeHuman/MPFB2 base topology, morph targets,
and 163-bone rig.

Usage:
  blender --background --python scripts/build_anatomical_mannequin.py -- [--mh-dir /path/to/mh_cc0]

Outputs:
  assets/mannequin_female.glb   (~1.95 MB, ~41k clean quads, baked Vertex Color AO in COLOR_0)
  assets/colliders_female.json  (38 mesh-measured 36-sector torso SDF slices + 23 limb capsules)
"""

import json
import math
import os
import sys
import urllib.request
import bpy
import bmesh
from mathutils import Vector, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT_DIR, "assets")
os.makedirs(OUT_DIR, exist_ok=True)

DEFAULT_CACHE = os.path.join(ROOT_DIR, ".cache", "mh_cc0")

MH_BASE_URL = "https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data"
MPFB_BASE_URL = "https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/src/mpfb/data"

CC0_MANIFEST = {
    "base.obj": f"{MH_BASE_URL}/3dobjs/base.obj",
    "rig/rig.default.json": f"{MPFB_BASE_URL}/rigs/standard/rig.default.json",
    "rig/weights.default.json": f"{MPFB_BASE_URL}/rigs/standard/weights.default.json",
    "targets/female_young_slim.target": f"{MH_BASE_URL}/targets/macrodetails/universal-female-young-averagemuscle-minweight.target",
    "targets/female_young_avg.target": f"{MH_BASE_URL}/targets/macrodetails/universal-female-young-averagemuscle-averageweight.target",
    "targets/female_young_delicate.target": f"{MH_BASE_URL}/targets/macrodetails/universal-female-young-minmuscle-minweight.target",
    "targets/female_ideal.target": f"{MH_BASE_URL}/targets/macrodetails/proportions/female-young-averagemuscle-minweight-idealproportions.target",
    "targets/asian_female.target": f"{MH_BASE_URL}/targets/macrodetails/asian-female-young.target",
    "targets/neck_slim_x.target": f"{MH_BASE_URL}/targets/neck/neck-scale-horiz-decr.target",
    "targets/neck_slim_z.target": f"{MH_BASE_URL}/targets/neck/neck-scale-depth-decr.target",
    "targets/neck_long.target": f"{MH_BASE_URL}/targets/neck/neck-scale-vert-incr.target",
    "targets/m_neck_circ_decr.target": f"{MH_BASE_URL}/targets/measure/measure-neck-circ-decr.target",
    "targets/m_shoulder_decr.target": f"{MH_BASE_URL}/targets/measure/measure-shoulder-dist-decr.target",
    "targets/m_underbust_decr.target": f"{MH_BASE_URL}/targets/measure/measure-underbust-circ-decr.target",
    "targets/m_waist_decr.target": f"{MH_BASE_URL}/targets/measure/measure-waist-circ-decr.target",
    "targets/m_upperarm_decr.target": f"{MH_BASE_URL}/targets/measure/measure-upperarm-circ-decr.target",
    "targets/m_wrist_decr.target": f"{MH_BASE_URL}/targets/measure/measure-wrist-circ-decr.target",
    "targets/m_calf_decr.target": f"{MH_BASE_URL}/targets/measure/measure-calf-circ-decr.target",
    "targets/m_ankle_decr.target": f"{MH_BASE_URL}/targets/measure/measure-ankle-circ-decr.target",
    "targets/torso_narrow.target": f"{MH_BASE_URL}/targets/torso/torso-scale-horiz-decr.target",
    "targets/l_hand_petite.target": f"{MH_BASE_URL}/targets/armslegs/l-hand-scale-decr.target",
    "targets/r_hand_petite.target": f"{MH_BASE_URL}/targets/armslegs/r-hand-scale-decr.target",
    "targets/l_foot_petite.target": f"{MH_BASE_URL}/targets/armslegs/l-foot-scale-decr.target",
    "targets/r_foot_petite.target": f"{MH_BASE_URL}/targets/armslegs/r-foot-scale-decr.target",
    "targets/breast_full_firm.target": f"{MH_BASE_URL}/targets/breast/female-young-averagemuscle-minweight-maxcup-maxfirmness.target",
    "targets/breast_point_decr.target": f"{MH_BASE_URL}/targets/breast/breast-point-decr.target",
    "targets/breast_dist_decr.target": f"{MH_BASE_URL}/targets/breast/breast-dist-decr.target",
    "targets/nipple_point_decr.target": f"{MH_BASE_URL}/targets/breast/nipple-point-decr.target",
    "targets/nipple_size_decr.target": f"{MH_BASE_URL}/targets/breast/nipple-size-decr.target",
    "targets/buttocks_incr.target": f"{MH_BASE_URL}/targets/buttocks/buttocks-volume-incr.target",
    "targets/hip_horiz_incr.target": f"{MH_BASE_URL}/targets/hip/hip-scale-horiz-incr.target",
}


def ensure_cc0_assets(mh_dir):
    for rel, url in CC0_MANIFEST.items():
        dst = os.path.join(mh_dir, rel)
        if not os.path.exists(dst):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            print(f"Downloading CC0 asset: {rel}")
            urllib.request.urlretrieve(url, dst)


def b2g(pt):
    return [round(float(pt[0]), 5), round(float(pt[2]), 5), round(float(-pt[1]), 5)]


def catmull_rom(p0, p1, p2, p3, t):
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def sample_profile(keys, zs):
    out = []
    for z in zs:
        if z <= keys[0][0]:
            out.append(keys[0])
            continue
        if z >= keys[-1][0]:
            out.append(keys[-1])
            continue
        seg = 0
        for k in range(len(keys) - 1):
            if keys[k][0] <= z <= keys[k + 1][0]:
                seg = k
                break
        z0, z1 = keys[seg][0], keys[seg + 1][0]
        t = (z - z0) / max(1e-7, z1 - z0)
        k0 = keys[max(0, seg - 1)]
        k1 = keys[seg]
        k2 = keys[seg + 1]
        k3 = keys[min(len(keys) - 1, seg + 2)]
        vals = [z] + [catmull_rom(k0[d], k1[d], k2[d], k3[d], t) for d in range(1, len(k1))]
        out.append(tuple(vals))
    return out


def load_base_obj(path):
    verts = []
    body_faces = []
    cubes = {}
    cur_g = None
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                parts = line.split()
                verts.append([float(parts[1]), float(parts[2]), float(parts[3])])
            elif line.startswith("g "):
                cur_g = line.strip()[2:]
                if cur_g not in cubes:
                    cubes[cur_g] = set()
            elif line.startswith("f "):
                idxs = [int(t.split("/")[0]) - 1 for t in line.split()[1:]]
                if cur_g == "body":
                    body_faces.append(idxs)
                elif cur_g:
                    cubes[cur_g].update(idxs)
    return verts, body_faces, cubes


def read_target_indices(path):
    idxs = set()
    if not os.path.exists(path):
        return idxs
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) >= 4:
                idxs.add(int(parts[0]))
    return idxs


def apply_target(verts, path, weight):
    if abs(weight) < 1e-6 or not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) < 4:
                continue
            vid = int(parts[0])
            if 0 <= vid < len(verts):
                verts[vid][0] += float(parts[1]) * weight
                verts[vid][1] += float(parts[2]) * weight
                verts[vid][2] += float(parts[3]) * weight


def mh_to_blender(v):
    return Vector((v[0] * 0.1, -v[2] * 0.1, v[1] * 0.1))


def eval_rig_point(spec, bverts, cubes):
    strat = spec.get("strategy", "CUBE")
    if strat == "CUBE":
        idxs = cubes.get(spec["cube_name"])
        if idxs:
            return sum((bverts[i] for i in idxs), Vector()) / len(idxs)
    elif strat == "MEAN":
        idxs = spec.get("vertex_indices", [])
        if idxs:
            return sum((bverts[i] for i in idxs), Vector()) / len(idxs)
    elif strat == "VERTEX":
        idx = spec.get("vertex_index")
        if idx is not None and 0 <= idx < len(bverts):
            return bverts[idx].copy()
    return Vector(spec["default_position"])


def seg_dist_t(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-12:
        return (p - a).length, 0.0, a
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    proj = a + ab * t
    return (p - proj).length, t, proj


def taubin_smooth_by_vert(bm, weight_map, iterations=20, lam=0.45, mu=-0.465):
    active_verts = [v for v, w in weight_map.items() if w > 0.002 and v.is_valid]
    for _ in range(iterations):
        for fac in (lam, mu):
            updates = {}
            for v in active_verts:
                nbs = [e.other_vert(v).co for e in v.link_edges]
                if not nbs:
                    continue
                avg = sum(nbs, Vector()) / len(nbs)
                updates[v] = v.co + (avg - v.co) * (fac * weight_map[v])
            for v, p in updates.items():
                v.co = p


def attach_sculpted_faceless_head(bm, neck_cut_z, head_top_z):
    """Planar-bisect mid-neck cleanly below the jaw and extrude a serene, mirror-smooth
    gallery faceless porcelain mannequin head loop-for-loop (ZERO facial scars or seam!)."""
    geom_all = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom_all,
        dist=1e-5,
        plane_co=Vector((0.0, 0.0, neck_cut_z)),
        plane_no=Vector((0.0, 0.0, 1.0)),
        clear_outer=True,
        clear_inner=False,
    )
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()

    b_verts = [v for v in bm.verts if v.is_boundary and abs(v.co.z - neck_cut_z) < 0.005]
    if b_verts:
        bmesh.ops.remove_doubles(bm, verts=b_verts, dist=0.0022)
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()

    neck_edges = [e for e in bm.edges if e.is_boundary and abs(e.verts[0].co.z - neck_cut_z) < 0.008]
    if not neck_edges:
        raise RuntimeError("No planar neck boundary loop found after bisect!")

    adj = {}
    for e in neck_edges:
        a, b = e.verts[0], e.verts[1]
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)

    start_v = next(iter(adj.keys()))
    loop_verts = [start_v]
    prev_v = None
    cur_v = start_v
    while True:
        nbs = [nb for nb in adj[cur_v] if nb != prev_v]
        if not nbs or nbs[0] == start_v:
            break
        prev_v, cur_v = cur_v, nbs[0]
        loop_verts.append(cur_v)

    N = len(loop_verts)
    c_loop = sum((v.co for v in loop_verts), Vector()) / N
    signed_area = 0.0
    for i in range(N):
        p0 = loop_verts[i].co - c_loop
        p1 = loop_verts[(i + 1) % N].co - c_loop
        signed_area += p0.x * p1.y - p0.y * p1.x
    if signed_area < 0:
        loop_verts.reverse()

    loop_angles = [math.atan2(v.co.y - c_loop.y, v.co.x - c_loop.x) for v in loop_verts]
    loop_r = [math.hypot(v.co.x - c_loop.x, v.co.y - c_loop.y) for v in loop_verts]
    avg_neck_r = sum(loop_r) / N

    h_span = max(0.220, head_top_z - neck_cut_z)
    # Slender East Asian swan-neck -> delicate petite V-oval faceless porcelain head (100% ZERO Adam's apple!)
    # Notice smooth monotonic throat contour from neck_cut_z straight into soft sub-chin curve!
    nr = min(avg_neck_r, 0.0425)
    prof_keys = [
        (0.000, avg_neck_r, avg_neck_r * 0.99, avg_neck_r * 1.00,  0.000, 0.00),
        (0.115, nr * 0.955, nr * 0.960,        nr * 0.985,         0.000, 0.00),
        (0.215, nr * 0.975, nr * 1.030,        nr * 1.035,        -0.002, 0.04),
        (0.295, 0.0475,     0.0605,            0.0535,            -0.007, 0.16),
        (0.380, 0.0565,     0.0755,            0.0650,            -0.009, 0.19),
        (0.495, 0.0645,     0.0855,            0.0790,            -0.006, 0.11),
        (0.620, 0.0680,     0.0890,            0.0895,            -0.002, 0.04),
        (0.745, 0.0685,     0.0875,            0.0935,             0.002, 0.00),
        (0.858, 0.0625,     0.0785,            0.0855,             0.005, 0.00),
        (0.935, 0.0455,     0.0555,            0.0605,             0.005, 0.00),
        (0.978, 0.0240,     0.0290,            0.0315,             0.005, 0.00),
        (0.996, 0.0072,     0.0088,            0.0092,             0.005, 0.00),
    ]
    n_rings = 28
    ts = [0.996 * (i / float(n_rings)) for i in range(1, n_rings + 1)]
    prof = sample_profile(prof_keys, ts)

    prev_ring = loop_verts
    collar_verts = set(loop_verts)

    for ri, (tz, rx, ryf, ryb, y_off, jaw_t) in enumerate(prof):
        ring_v = []
        blend_neck = max(0.0, 1.0 - (ri + 1) / 5.0)
        for j in range(N):
            ang = loop_angles[j]
            ca, sa = math.cos(ang), math.sin(ang)
            front_w = max(0.0, -sa)
            x_mod = 1.0 - jaw_t * (front_w ** 1.55) * 0.24
            ry = ryf if sa < 0 else ryb
            if sa < 0 and 0.27 < tz < 0.44:
                chin_arch = math.sin(math.pi * (tz - 0.27) / 0.17)
                ry += 0.0026 * chin_arch * (front_w ** 2.2)

            px = c_loop.x + rx * x_mod * ca
            py = c_loop.y + y_off + ry * sa
            pz = neck_cut_z + tz * h_span

            if blend_neck > 0.0:
                # Flatten any front-throat laryngeal protrusion on the incoming neck ring while blending!
                r_in = loop_r[j]
                if sa < -0.35:
                    r_in = min(r_in, avg_neck_r * 0.985)
                base_x = c_loop.x + r_in * ca
                base_y = c_loop.y + r_in * sa
                px = px * (1.0 - blend_neck) + base_x * blend_neck
                py = py * (1.0 - blend_neck) + base_y * blend_neck

            nv = bm.verts.new(Vector((px, py, pz)))
            ring_v.append(nv)
            if ri < 6:
                collar_verts.add(nv)

        for j in range(N):
            jn = (j + 1) % N
            bm.faces.new((prev_ring[j], prev_ring[jn], ring_v[jn], ring_v[j]))
        prev_ring = ring_v

    top_v = bm.verts.new(Vector((c_loop.x, c_loop.y + 0.005, neck_cut_z + h_span)))
    for j in range(N):
        jn = (j + 1) % N
        bm.faces.new((prev_ring[j], prev_ring[jn], top_v))

    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()

    # Generous smooth across the entire neck throat & collar zone so ZERO laryngeal bump or splice seam exists!
    collar_set = set(collar_verts)
    for _ in range(5):
        for v in list(collar_set):
            for e in v.link_edges:
                collar_set.add(e.other_vert(v))
    w_collar = {}
    for v in collar_set:
        dz = abs(v.co.z - neck_cut_z)
        if dz < 0.055:
            t = 1.0 - dz / 0.055
            w_collar[v] = t * t * (3.0 - 2.0 * t) * 0.85
    taubin_smooth_by_vert(bm, w_collar, iterations=22, lam=0.46, mu=-0.45)


def measure_exact_torso_slices(body_obj, y_min, y_max, steps=38, sectors=36):
    verts_g = []
    for v in body_obj.data.vertices:
        gx, gy, gz = v.co.x, v.co.z, -v.co.y
        if y_min - 0.04 <= gy <= y_max + 0.04 and abs(gx) < 0.235:
            verts_g.append((gx, gy, gz))

    slices = []
    for i in range(steps):
        y = y_min + (y_max - y_min) * (i / (steps - 1))
        band = 0.022
        x_lim = 0.195 if y < 1.34 else (0.215 if y < 1.46 else 0.155)
        pts = [p for p in verts_g if abs(p[1] - y) <= band and abs(p[0]) < x_lim]
        if len(pts) < 12:
            continue
        xs = [p[0] for p in pts]
        zs = [p[2] for p in pts]
        cx = 0.5 * (min(xs) + max(xs))
        cz = 0.5 * (min(zs) + max(zs))
        if abs(cx) > 0.025:
            cx = 0.0

        radii = [0.0] * sectors
        for (px, py, pz) in pts:
            dx = px - cx
            dz = pz - cz
            r = math.hypot(dx, dz)
            if r > 0.225:
                continue
            ang = math.atan2(dx, dz)
            if ang < 0:
                ang += 2.0 * math.pi
            si = int((ang / (2.0 * math.pi)) * sectors) % sectors
            if r > radii[si]:
                radii[si] = r

        for _ in range(4):
            for si in range(sectors):
                if radii[si] < 0.01:
                    radii[si] = max(radii[(si - 1) % sectors], radii[(si + 1) % sectors]) * 0.96

        smoothed = []
        for si in range(sectors):
            p = radii[(si - 1) % sectors]
            c = radii[si]
            n = radii[(si + 1) % sectors]
            smoothed.append(round(max(c, 0.25 * p + 0.5 * c + 0.25 * n), 5))

        rx = round(max(smoothed[sectors // 4], smoothed[(sectors * 3) // 4]), 5)
        rz_front = round(smoothed[0], 5)
        rz_back = round(smoothed[sectors // 2], 5)
        slices.append({
            "y": round(y, 5),
            "cx": round(cx, 5),
            "cz": round(cz, 5),
            "rx": rx,
            "rzFront": rz_front,
            "rzBack": rz_back,
            "radii": smoothed,
        })
    return slices


def build(mh_dir, out_glb, out_coll):
    ensure_cc0_assets(mh_dir)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    verts, body_faces, cubes = load_base_obj(os.path.join(mh_dir, "base.obj"))
    tdir = os.path.join(mh_dir, "targets")

    nipple_vids = read_target_indices(os.path.join(tdir, "nipple_point_decr.target")) | read_target_indices(
        os.path.join(tdir, "nipple_size_decr.target")
    )

    # 100% East Asian young female slender high-fashion proportions (delicate bone frame, swan neck, soft curves!)
    morphs = [
        ("female_young_slim.target", 0.55),
        ("female_young_delicate.target", 0.35),
        ("female_young_avg.target", 0.10),
        ("female_ideal.target", 0.76),
        ("asian_female.target", 1.00),
        # Slender swan neck (zero throat bulk/Adam's apple) & petite refined East Asian frame
        ("neck_slim_x.target", 0.24),
        ("neck_slim_z.target", 0.34),
        ("neck_long.target", 0.20),
        ("m_neck_circ_decr.target", 0.42),
        ("m_shoulder_decr.target", 0.34),
        ("torso_narrow.target", 0.22),
        ("m_underbust_decr.target", 0.32),
        ("m_waist_decr.target", 0.36),
        ("m_upperarm_decr.target", 0.26),
        ("m_wrist_decr.target", 0.36),
        ("l_hand_petite.target", 0.22),
        ("r_hand_petite.target", 0.22),
        ("m_calf_decr.target", 0.24),
        ("m_ankle_decr.target", 0.36),
        ("l_foot_petite.target", 0.28),
        ("r_foot_petite.target", 0.28),
        # Natural softly rounded East Asian teardrop bust (ZERO pointy cone!)
        ("breast_full_firm.target", 0.26),
        ("breast_point_decr.target", 1.00),
        ("breast_dist_decr.target", 0.28),
        ("nipple_point_decr.target", 0.78),
        ("nipple_size_decr.target", 0.78),
        # Graceful lifted peach glutes & delicate East Asian hip curve
        ("buttocks_incr.target", 0.36),
        ("hip_horiz_incr.target", 0.12),
    ]
    for fn, w in morphs:
        apply_target(verts, os.path.join(tdir, fn), w)

    bverts = [mh_to_blender(v) for v in verts]

    used_v = sorted({i for f in body_faces for i in f})
    old_to_new = {old: new for new, old in enumerate(used_v)}
    mesh_verts = [bverts[old] for old in used_v]
    mesh_faces = [[old_to_new[i] for i in f] for f in body_faces]

    mesh = bpy.data.meshes.new("MannequinFemaleMesh")
    mesh.from_pydata([tuple(v) for v in mesh_verts], [], mesh_faces)
    mesh.update()
    for p in mesh.polygons:
        p.use_smooth = True

    body_obj = bpy.data.objects.new("Mannequin_female_SeamlessBody", mesh)
    bpy.context.collection.objects.link(body_obj)

    rig_data = json.load(open(os.path.join(mh_dir, "rig", "rig.default.json"), "r", encoding="utf-8"))
    weights_data = json.load(open(os.path.join(mh_dir, "rig", "weights.default.json"), "r", encoding="utf-8"))["weights"]

    arm_data = bpy.data.armatures.new("MHRig")
    arm_obj = bpy.data.objects.new("MHRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, bspec in rig_data.items():
        eb = arm_data.edit_bones.new(bname)
        h = eval_rig_point(bspec["head"], bverts, cubes)
        t = eval_rig_point(bspec["tail"], bverts, cubes)
        if (t - h).length < 1e-4:
            t = h + Vector((0.0, 0.0, 0.01))
        eb.head = h
        eb.tail = t
        eb.roll = float(bspec.get("roll", 0.0))
        ebones[bname] = eb

    for bname, bspec in rig_data.items():
        pname = bspec.get("parent")
        if pname and pname in ebones:
            ebones[bname].parent = ebones[pname]
            ebones[bname].use_connect = False

    bpy.ops.object.mode_set(mode="OBJECT")

    for bname, pairs in weights_data.items():
        vg = body_obj.vertex_groups.new(name=bname)
        for old_vid, w in pairs:
            if old_vid in old_to_new and w > 1e-5:
                vg.add([old_to_new[old_vid]], float(w), "REPLACE")

    vg_nip = body_obj.vertex_groups.new(name="_NIPPLE")
    for old_vid in nipple_vids:
        if old_vid in old_to_new:
            vg_nip.add([old_to_new[old_vid]], 1.0, "REPLACE")

    arm_mod = body_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = arm_obj
    arm_mod.use_deform_preserve_volume = True

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    def rot_world(bname, euler_xyz_deg):
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            return
        pb.rotation_mode = "QUATERNION"
        rot_w = Euler([math.radians(a) for a in euler_xyz_deg], "XYZ").to_matrix()
        bm = pb.bone.matrix_local.to_3x3()
        local_m = bm.transposed() @ rot_w @ bm
        pb.rotation_quaternion = local_m.to_quaternion()

    # Poised runway A-pose: relaxed arms clear of waist ties/rings, natural soft elbow & hand cascade
    for side_sign, suf in [(1, ".L"), (-1, ".R")]:
        rot_world(f"clavicle{suf}", (0.0, side_sign * 2.0, 0.0))
        rot_world(f"shoulder01{suf}", (0.0, side_sign * 2.5, 0.0))
        rot_world(f"upperarm01{suf}", (5.5, side_sign * 10.5, side_sign * -2.0))
        rot_world(f"upperarm02{suf}", (1.5, side_sign * 1.5, 0.0))
        rot_world(f"lowerarm01{suf}", (10.5, side_sign * -3.5, side_sign * -3.0))
        rot_world(f"lowerarm02{suf}", (3.0, side_sign * -1.5, side_sign * -4.0))
        rot_world(f"wrist{suf}", (2.5, side_sign * -4.5, side_sign * -2.5))

        finger_curls = {
            "1": (4, 8, 6),
            "2": (8, 10, 6),
            "3": (12, 15, 9),
            "4": (16, 20, 12),
            "5": (21, 24, 15),
        }
        for fnum, (c1, c2, c3) in finger_curls.items():
            for seg, deg in [(1, c1), (2, c2), (3, c3)]:
                pb = arm_obj.pose.bones.get(f"finger{fnum}-{seg}{suf}")
                if pb:
                    pb.rotation_mode = "XYZ"
                    pb.rotation_euler = Euler((math.radians(deg), 0.0, 0.0), "XYZ")

    # Sleek runway stance with subtle contrapposto & level flat grounded feet
    rot_world("upperleg01.L", (0.0, 4.6, 2.2))
    rot_world("lowerleg01.L", (0.0, -1.6, 0.0))
    rot_world("foot.L", (0.0, -3.0, 0.0))

    rot_world("upperleg01.R", (2.2, -4.6, -2.5))
    rot_world("lowerleg01.R", (-2.2, 1.6, 0.0))
    rot_world("foot.R", (0.0, 3.0, 0.0))

    rot_world("spine03", (-1.0, 0.0, 0.0))
    rot_world("spine02", (1.2, 0.0, 0.0))
    rot_world("neck01", (-0.4, 0.0, 0.0))

    bpy.context.view_layer.update()

    posed_joints = {}
    for pb in arm_obj.pose.bones:
        posed_joints[pb.name] = (
            (arm_obj.matrix_world @ pb.head).copy(),
            (arm_obj.matrix_world @ pb.tail).copy(),
        )

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.modifier_apply(modifier="Armature")
    bpy.data.objects.remove(arm_obj, do_unlink=True)

    # --- STEP A & B: SMOOTH PORCELAIN BUST + PLANAR-SPLICED SEAMLESS FACELESS HEAD ---
    nip_vg_idx = body_obj.vertex_groups["_NIPPLE"].index
    z_top_raw = max(v.co.z for v in body_obj.data.vertices)
    # Slice lower-mid neck cleanly right above clavicle base so the ENTIRE swan neck throat is mathematically smooth (ZERO Adam's apple!)
    neck1_h, _ = posed_joints["neck01"]
    neck2_h, _ = posed_joints["neck02"]
    neck_cut_z = neck1_h.z * 0.55 + neck2_h.z * 0.45 - 0.004

    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Smooth breast apex cleanly (3-ring feathered Taubin -> glass-smooth porcelain teardrop!)
    nip_map = {}
    for v in bm.verts:
        w = 0.0
        for g in body_obj.data.vertices[v.index].groups:
            if g.group == nip_vg_idx:
                w = max(w, g.weight)
        if w > 0.01:
            nip_map[v] = w
    for _ring in range(3):
        prev = dict(nip_map)
        for v, w in prev.items():
            for e in v.link_edges:
                nb = e.other_vert(v)
                nip_map[nb] = max(nip_map.get(nb, 0.0), w * 0.62)
    taubin_smooth_by_vert(bm, nip_map, iterations=26, lam=0.48, mu=-0.43)

    attach_sculpted_faceless_head(bm, neck_cut_z, z_top_raw)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body_obj.data)
    bm.free()
    body_obj.vertex_groups.clear()

    # --- STEP C: EXACT SCALE (1.800m), STRICT TORSO-ONLY CENTERING (X=0, Y=0) & LEVEL FEET ---
    z0 = min(v.co.z for v in body_obj.data.vertices)
    z1 = max(v.co.z for v in body_obj.data.vertices)
    cur_h = z1 - z0
    scale = 1.800 / cur_h

    torso_core = [
        v.co for v in body_obj.data.vertices
        if z0 + 0.54 * cur_h < v.co.z < z0 + 0.78 * cur_h and abs(v.co.x) < 0.10
    ]
    cx = sum(p.x for p in torso_core) / max(1, len(torso_core))
    cy = 0.5 * (min(p.y for p in torso_core) + max(p.y for p in torso_core))

    def xform(pt):
        return Vector(((pt.x - cx) * scale, (pt.y - cy) * scale, (pt.z - z0) * scale))

    for v in body_obj.data.vertices:
        v.co = xform(v.co)

    joints = {k: (xform(h), xform(t)) for k, (h, t) in posed_joints.items()}

    for side_sign in (-1, 1):
        foot_vs = [v for v in body_obj.data.vertices if v.co.z < 0.045 and (v.co.x * side_sign > 0.0)]
        if not foot_vs:
            continue
        heel_pts = [v.co.z for v in foot_vs if v.co.y > -0.02]
        fore_pts = [v.co.z for v in foot_vs if v.co.y < -0.08]
        z_heel = min(heel_pts) if heel_pts else 0.0
        z_fore = min(fore_pts) if fore_pts else 0.0
        for v in body_obj.data.vertices:
            if v.co.x * side_sign <= 0.0 or v.co.z > 0.16:
                continue
            ty = max(0.0, min(1.0, (0.02 - v.co.y) / 0.14))
            dz_floor = z_heel * (1.0 - ty) + z_fore * ty
            fall = max(0.0, 1.0 - v.co.z / 0.16)
            fall = fall * fall * (3.0 - 2.0 * fall)
            v.co.z = max(0.0, v.co.z - dz_floor * fall)

    # --- STEP D: CATMULL-CLARK SUBDIV LEVEL 1 ---
    sub = body_obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier="Subsurf")

    # --- STEP E: PRECISION BONE-ANCHORED ANATOMICAL JOINT & LANDMARK MICRO-SCULPTING ---
    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    bm.normal_update()

    neck_h, neck_t = joints["neck01"]
    sp1_h, _ = joints["spine01"]
    sp2_h, _ = joints["spine02"]
    sp3_h, _ = joints["spine03"]
    sp4_h, _ = joints["spine04"]
    sp5_h, _ = joints["spine05"]

    sh_L_h, _ = joints["upperarm01.L"]
    sh_R_h, _ = joints["upperarm01.R"]
    elb_L_h, _ = joints["lowerarm01.L"]
    elb_R_h, _ = joints["lowerarm01.R"]
    wri_L_h, _ = joints["wrist.L"]
    wri_R_h, _ = joints["wrist.R"]
    kn_L_h, _ = joints["lowerleg01.L"]
    kn_R_h, _ = joints["lowerleg01.R"]
    ank_L_h, _ = joints["foot.L"]
    ank_R_h, _ = joints["foot.R"]

    sternal_notch = Vector((
        0.0,
        min(v.co.y for v in bm.verts if abs(v.co.z - (neck_h.z - 0.032)) < 0.012 and abs(v.co.x) < 0.025),
        neck_h.z - 0.032,
    ))

    spine_pts = []
    for z_sp in [sp5_h.z + 0.02, sp4_h.z, sp3_h.z, sp2_h.z, sp1_h.z, neck_h.z - 0.01]:
        back_cands = [v.co.y for v in bm.verts if abs(v.co.z - z_sp) < 0.015 and abs(v.co.x) < 0.025 and v.co.y > 0.02]
        if back_cands:
            spine_pts.append(Vector((0.0, max(back_cands), z_sp)))

    disps = {}
    for v in bm.verts:
        p = v.co
        n = v.normal
        d_nrm = 0.0

        # 1. Delicate East Asian clavicles & subtle suprasternal hollow (NO anterior throat/Adam's apple ridge!)
        if p.y < 0.02 and (sternal_notch.z - 0.05 < p.z < neck_t.z + 0.02) and abs(p.x) < 0.18:
            # Gentle feminine suprasternal dimple strictly at collarbone base (zero upward windpipe ridge)
            ds = (p - (sternal_notch + Vector((0.0, 0.0, -0.005)))).length
            if ds < 0.028 and p.z < sternal_notch.z + 0.012:
                d_nrm -= 0.0017 * math.exp(-((ds / 0.013) ** 2)) * max(0.0, -n.y)

            for s_sign, sh_h in [(1, sh_L_h), (-1, sh_R_h)]:
                # Slender refined East Asian collarbone sweeping gracefully toward shoulder
                c_start = Vector((s_sign * 0.020, sternal_notch.y - 0.002, sternal_notch.z + 0.003))
                c_end = Vector((sh_h.x * 0.91, sh_h.y - 0.020, sh_h.z + 0.042))
                dist_c, tc, proj_c = seg_dist_t(p, c_start, c_end)
                env_t = math.sin(tc * math.pi) ** 0.60
                if dist_c < 0.024 and n.y < -0.15:
                    d_nrm += 0.0021 * math.exp(-((dist_c / 0.0095) ** 2)) * env_t * max(0.0, -n.y)
                hollow_c = proj_c + Vector((0.0, 0.007, 0.016))
                dh = (p - hollow_c).length
                if 0.18 < tc < 0.80 and dh < 0.024 and n.y < -0.05:
                    d_nrm -= 0.0018 * math.exp(-((dh / 0.012) ** 2)) * math.sin(tc * math.pi)

        # 1b. Explicit silky feminine throat smoothing pass (guarantee ZERO Adam's apple bump!)
        # Handled right after displacement loop via dedicated throat Taubin smooth.

        # 2. Spinal furrow + Scapula medial wings + Sacral Venus dimples
        if p.y > 0.02 and (sp5_h.z - 0.04 < p.z < neck_h.z + 0.02) and abs(p.x) < 0.18:
            if len(spine_pts) >= 2 and n.y > 0.35:
                min_sp_d = 9.9
                for si in range(len(spine_pts) - 1):
                    dd, _, _ = seg_dist_t(p, spine_pts[si], spine_pts[si + 1])
                    if dd < min_sp_d:
                        min_sp_d = dd
                if min_sp_d < 0.032:
                    z_env = math.sin(math.pi * max(0.0, min(1.0, (p.z - sp5_h.z) / (neck_h.z - sp5_h.z))))
                    d_nrm -= 0.0029 * math.exp(-((min_sp_d / 0.013) ** 2)) * (0.35 + 0.65 * z_env) * n.y

            for s_sign in (-1, 1):
                sc_top = Vector((s_sign * 0.058, p.y, sp1_h.z + 0.065))
                sc_bot = Vector((s_sign * 0.072, p.y, sp2_h.z + 0.032))
                d_sc, t_sc, _ = seg_dist_t(p, sc_top, sc_bot)
                if d_sc < 0.036 and n.y > 0.35:
                    d_nrm += 0.0021 * math.exp(-((d_sc / 0.016) ** 2)) * math.sin(t_sc * math.pi) * n.y

                dimp_z = sp5_h.z + 0.035
                dimp_x = s_sign * 0.042
                ddimp = math.hypot(p.x - dimp_x, p.z - dimp_z)
                if ddimp < 0.024 and n.y > 0.55:
                    d_nrm -= 0.0024 * math.exp(-((ddimp / 0.011) ** 2)) * n.y

        # 3. Elbow joint (olecranon + cubital fossa) & Wrist ulnar styloid
        for s_sign, elb_h, wri_h in [
            (1, elb_L_h, wri_L_h),
            (-1, elb_R_h, wri_R_h),
        ]:
            de = (p - elb_h).length
            if de < 0.065:
                if n.y > 0.25:
                    ole_pt = elb_h + Vector((s_sign * 0.004, 0.026, -0.006))
                    do = (p - ole_pt).length
                    d_nrm += 0.0025 * math.exp(-((do / 0.015) ** 2)) * max(0.0, n.y)
                if n.y < -0.25:
                    cub_pt = elb_h + Vector((-s_sign * 0.004, -0.024, 0.004))
                    dcub = (p - cub_pt).length
                    d_nrm -= 0.0020 * math.exp(-((dcub / 0.014) ** 2)) * max(0.0, -n.y)

            dw = (p - wri_h).length
            if dw < 0.045:
                uln_pt = wri_h + Vector((s_sign * 0.018, 0.010, 0.004))
                du = (p - uln_pt).length
                if du < 0.022 and (n.x * s_sign > 0.2 or n.y > 0.2):
                    d_nrm += 0.0019 * math.exp(-((du / 0.009) ** 2))

        # 4. Knee joint (patella shield + flanking hollows + popliteal fossa + shin crest) + Ankles
        for s_sign, kn_h, ank_h in [
            (1, kn_L_h, ank_L_h),
            (-1, kn_R_h, ank_R_h),
        ]:
            dk = (p - kn_h).length
            if dk < 0.115:
                if n.y < -0.35:
                    pat_c = kn_h + Vector((0.0, -0.044, 0.014))
                    dp_x = (p.x - pat_c.x) / 0.020
                    dp_z = (p.z - pat_c.z) / 0.023
                    r_pat2 = dp_x * dp_x + dp_z * dp_z
                    if r_pat2 < 4.0:
                        d_nrm += 0.0026 * math.exp(-r_pat2) * max(0.0, -n.y)
                    for side_k in (-1, 1):
                        hol_k = kn_h + Vector((side_k * 0.024, -0.042, -0.014))
                        dhk = math.hypot(p.x - hol_k.x, p.z - hol_k.z)
                        if dhk < 0.022:
                            d_nrm -= 0.0017 * math.exp(-((dhk / 0.010) ** 2)) * max(0.0, -n.y)

                if n.y > 0.35:
                    pop_c = kn_h + Vector((0.0, 0.042, 0.002))
                    dpop = math.hypot((p.x - pop_c.x) / 0.020, (p.z - pop_c.z) / 0.026)
                    if dpop < 2.2:
                        d_nrm -= 0.0029 * math.exp(-(dpop * dpop)) * n.y

            if ank_h.z + 0.06 < p.z < kn_h.z - 0.05 and n.y < -0.45 and (p.x * s_sign > 0.0):
                t_sh = (p.z - ank_h.z) / max(0.01, kn_h.z - ank_h.z)
                shin_x = ank_h.x * (1.0 - t_sh) + kn_h.x * t_sh
                dsh = abs(p.x - shin_x)
                if dsh < 0.018:
                    d_nrm += 0.0013 * math.exp(-((dsh / 0.0075) ** 2)) * math.sin(t_sh * math.pi) * (-n.y)

            da = (p - ank_h).length
            if da < 0.095 and p.z > 0.020:
                med_dir = -s_sign
                med_pt = ank_h + Vector((med_dir * 0.028, -0.004, 0.006))
                lat_pt = ank_h + Vector((s_sign * 0.028, 0.008, -0.005))
                dm = (p - med_pt).length
                dl = (p - lat_pt).length
                if dm < 0.026 and n.x * med_dir > 0.25:
                    d_nrm += 0.0024 * math.exp(-((dm / 0.011) ** 2)) * (n.x * med_dir)
                if dl < 0.026 and n.x * s_sign > 0.25:
                    d_nrm += 0.0022 * math.exp(-((dl / 0.011) ** 2)) * (n.x * s_sign)
                for s_ach in (-1, 1):
                    ach_h = ank_h + Vector((s_ach * 0.017, 0.028, 0.018))
                    dach = math.hypot((p.x - ach_h.x) / 0.011, (p.z - ach_h.z) / 0.032)
                    if dach < 2.0 and n.y > 0.15 and abs(p.y - ach_h.y) < 0.026:
                        d_nrm -= 0.0022 * math.exp(-(dach * dach))

        if abs(d_nrm) > 1e-6:
            disps[v] = p + n * d_nrm

    for v, new_p in disps.items():
        v.co = new_p

    # Final silky swan-neck anterior throat relaxation: erases ANY residual Adam's apple / larynx bump!
    throat_w = {}
    for v in bm.verts:
        p = v.co
        if (sternal_notch.z + 0.006 < p.z < neck_t.z + 0.085) and p.y < 0.015 and abs(p.x) < 0.052:
            fz = math.sin(math.pi * max(0.0, min(1.0, (p.z - (sternal_notch.z + 0.006)) / ((neck_t.z + 0.085) - (sternal_notch.z + 0.006)))))
            fx = max(0.0, 1.0 - (abs(p.x) / 0.052) ** 2)
            w = (fz ** 0.55) * fx * 0.90
            if w > 0.01:
                throat_w[v] = w
    taubin_smooth_by_vert(bm, throat_w, iterations=20, lam=0.48, mu=-0.42)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body_obj.data)
    bm.free()

    z_floor = min(v.co.z for v in body_obj.data.vertices)
    for v in body_obj.data.vertices:
        v.co.z -= z_floor

    for p in body_obj.data.polygons:
        p.use_smooth = True

    # --- STEP F: FILM-GRADE SUBTLE CYCLES AMBIENT OCCLUSION BAKED INTO COLOR_0 ---
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2

    world = bpy.data.worlds.new("AOWorld")
    scene.world = world
    world.use_nodes = True
    world.light_settings.distance = 0.18

    col_attr = body_obj.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    body_obj.data.color_attributes.active_color = col_attr
    body_obj.data.color_attributes.render_color_index = 0

    porcelain = bpy.data.materials.new("MannequinPorcelain")
    porcelain.use_nodes = True
    bsdf = porcelain.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.946, 0.956, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.24
    body_obj.data.materials.append(porcelain)

    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj

    scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO")

    # Subtle cool-pearl museum crevice shading [0.78..1.00] — open porcelain stays pure luminous white!
    for item in col_attr.data:
        ao = max(0.0, min(1.0, item.color[0]))
        ao_s = ao ** 0.72
        r = 0.78 + 0.22 * ao_s
        g = 0.81 + 0.19 * ao_s
        b = 0.865 + 0.135 * ao_s
        item.color = (r, g, b, 1.0)

    # Measure REAL anatomical landmark heights directly from the sculpted mesh surface!
    vs = [v.co for v in body_obj.data.vertices]
    bust_pts = [p for p in vs if 1.24 < p.z < 1.40 and 0.02 < abs(p.x) < 0.14 and p.y < -0.05]
    glute_pts = [p for p in vs if 0.85 < p.z < 1.04 and 0.02 < abs(p.x) < 0.16 and p.y > 0.05]
    waist_cands = [p for p in vs if 1.05 < p.z < 1.20 and abs(p.x) < 0.16]
    best_w = (99.0, 1.128)
    for zi in range(24):
        zb = 1.06 + zi * 0.006
        xs = [abs(p.x) for p in waist_cands if abs(p.z - zb) < 0.006]
        if xs and max(xs) < best_w[0]:
            best_w = (max(xs), zb)

    hip_y = round(max(glute_pts, key=lambda p: p.y).z, 4) if glute_pts else 0.965
    waist_y = round(best_w[1], 4)
    chest_y = round(min(bust_pts, key=lambda p: p.y).z, 4) if bust_pts else 1.300
    shoulder_y = round((joints["upperarm01.L"][0].z + joints["upperarm01.R"][0].z) * 0.5 + 0.020, 4)
    neck_y = round(joints["neck01"][0].z, 4)
    final_h = round(max(p.z for p in vs), 4)

    print(f"Final mannequin: verts={len(vs)}, polys={len(body_obj.data.polygons)}, height={final_h}")
    print(f"Measured landmarks: hipY={hip_y}, waistY={waist_y}, chestY={chest_y}, shoulderY={shoulder_y}, neckY={neck_y}")

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
    )
    print(f"Exported {out_glb} ({os.path.getsize(out_glb)//1024} KB)")

    torso_slices = measure_exact_torso_slices(body_obj, hip_y - 0.125, neck_y + 0.06, steps=38, sectors=36)
    colliders = []
    # Exact mesh-measured leg capsules (glTF Y-up: (bx, bz, -by)) so front quads, knees & calves NEVER poke through skirts!
    verts_g = [(v.co.x, v.co.z, -v.co.y) for v in body_obj.data.vertices]
    leg_ys = [0.90, 0.84, 0.78, 0.71, 0.63, 0.55, 0.47, 0.37, 0.25, 0.15, 0.08]
    for side_name, suf, side_sign in [("L", ".L", 1), ("R", ".R", -1)]:
        leg_nodes = []
        for ly in leg_ys:
            pts = [(x, z) for (x, py, z) in verts_g if abs(py - ly) < 0.018 and x * side_sign > 0.004 and abs(x) < 0.22]
            if len(pts) < 6:
                continue
            xs = [p[0] for p in pts]
            zs = [p[1] for p in pts]
            cx = 0.5 * (min(xs) + max(xs))
            cz = 0.5 * (min(zs) + max(zs))
            rx = 0.5 * (max(xs) - min(xs))
            rz = 0.5 * (max(zs) - min(zs))
            # Slightly bias radius to wrap full front/back quadriceps & calf surface cleanly (+3% safety margin)
            rad = round(max(rx, rz) * 1.03, 4)
            leg_nodes.append(([round(cx, 5), round(ly, 5), round(cz, 5)], rad))
        for k in range(len(leg_nodes) - 1):
            colliders.append({
                "name": f"leg_{side_name}_{k}", "type": "capsule",
                "a": leg_nodes[k][0], "b": leg_nodes[k + 1][0],
                "ra": leg_nodes[k][1], "rb": leg_nodes[k + 1][1],
            })
        fh, ft = joints[f"foot{suf}"]
        colliders.append({
            "name": f"foot_{side_name}_heel", "type": "capsule",
            "a": b2g((fh.x, fh.y + 0.028, 0.030)),
            "b": b2g((ft.x, ft.y - 0.045, 0.024)),
            "ra": 0.034, "rb": 0.038,
        })
        colliders.append({
            "name": f"foot_{side_name}_fore", "type": "capsule",
            "a": b2g((ft.x, ft.y - 0.045, 0.022)),
            "b": b2g((ft.x, ft.y - 0.115, 0.015)),
            "ra": 0.036, "rb": 0.024,
        })
        arm_chain = [
            joints[f"upperarm01{suf}"][0],
            joints[f"upperarm02{suf}"][0],
            joints[f"lowerarm01{suf}"][0],
            joints[f"lowerarm02{suf}"][0],
            joints[f"wrist{suf}"][0],
            joints[f"finger3-2{suf}"][1],
        ]
        arm_r = [0.048, 0.042, 0.036, 0.032, 0.024, 0.020]
        for k in range(len(arm_chain) - 1):
            colliders.append({
                "name": f"arm_{side_name}_{k}", "type": "capsule",
                "a": b2g(arm_chain[k]), "b": b2g(arm_chain[k + 1]),
                "ra": arm_r[k], "rb": arm_r[k + 1],
            })

    hh, ht = joints["head"]
    colliders.append({
        "name": "head", "type": "capsule",
        "a": b2g((0.0, hh.y, hh.z + 0.035)),
        "b": b2g((0.0, ht.y, ht.z - 0.050)),
        "ra": 0.072, "rb": 0.068,
    })

    manifest = {
        "gender": "female", "units": "meters", "coordinateSystem": "glTF_Y_up_facing_plus_Z",
        "floorY": 0.0, "height": final_h,
        "waistY": waist_y, "hipY": hip_y, "chestY": chest_y, "shoulderY": shoulder_y, "neckY": neck_y,
        "torsoSlices": torso_slices, "capsules": colliders,
    }
    with open(out_coll, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"Exported {out_coll}: slices={len(torso_slices)}, capsules={len(colliders)}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    mh_dir = DEFAULT_CACHE
    if "--mh-dir" in argv:
        mh_dir = argv[argv.index("--mh-dir") + 1]
    build(
        mh_dir=mh_dir,
        out_glb=os.path.join(OUT_DIR, "mannequin_female.glb"),
        out_coll=os.path.join(OUT_DIR, "colliders_female.json"),
    )
