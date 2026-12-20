"""Generate seamless one-piece porcelain-white Female & Male 9-head mannequins
with natural subtle contrapposto stance, exact mesh-measured 36-sector torso SDF
colliders, crisp 5-toe feet, AND two seamless one-piece translucent ghost hands
(open + pinch) with exact pinch-tip offset metadata.

Blender convention: X right(+), Y back(+) / front(-Y), Z up(+), feet flat at Z=0.0.
glTF Y-up export maps: (bx, by, bz) -> (bx, bz, -by) -> facing +Z in Three.js.
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets"))
os.makedirs(OUT_DIR, exist_ok=True)


def b2g(pt):
    return [round(float(pt[0]), 5), round(float(pt[2]), 5), round(float(-pt[1]), 5)]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def catmull_rom(p0, p1, p2, p3, t):
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def sample_by_axis(keys, values):
    def interp_at(z):
        if z <= keys[0][0]:
            return keys[0]
        if z >= keys[-1][0]:
            return keys[-1]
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
        vals = [z]
        for d in range(1, len(k1)):
            vals.append(catmull_rom(k0[d], k1[d], k2[d], k3[d], t))
        return tuple(vals)

    return [interp_at(v) for v in values]


def make_tube_mesh(name, rings, close_bottom=True, close_top=True, mat=None):
    bm = bmesh.new()
    ring_len = len(rings[0])
    vrings = [[bm.verts.new(Vector(p)) for p in r] for r in rings]
    for i in range(len(vrings) - 1):
        r0, r1 = vrings[i], vrings[i + 1]
        for j in range(ring_len):
            jn = (j + 1) % ring_len
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    if close_bottom:
        c = sum((v.co for v in vrings[0]), Vector()) / ring_len
        cv = bm.verts.new(c)
        for j in range(ring_len):
            bm.faces.new((vrings[0][(j + 1) % ring_len], vrings[0][j], cv))
    if close_top:
        c = sum((v.co for v in vrings[-1]), Vector()) / ring_len
        cv = bm.verts.new(c)
        for j in range(ring_len):
            bm.faces.new((vrings[-1][j], vrings[-1][(j + 1) % ring_len], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_materials():
    porcelain = bpy.data.materials.new("MannequinPorcelain")
    porcelain.use_nodes = True
    bsdf = porcelain.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.946, 0.956, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.24
        bsdf.inputs["Coat Roughness"].default_value = 0.16

    ghost = bpy.data.materials.new("GhostHand")
    ghost.use_nodes = True
    bsdf_g = ghost.node_tree.nodes.get("Principled BSDF")
    bsdf_g.inputs["Base Color"].default_value = (0.78, 0.82, 0.86, 1.0)
    bsdf_g.inputs["Roughness"].default_value = 0.32
    bsdf_g.inputs["Alpha"].default_value = 0.42
    return porcelain, ghost


def make_detailed_foot(name_prefix, side, ankle_x, ankle_y_shift, scale_len, scale_w, scale_h, mat):
    """High-craft sculpted porcelain foot with Achilles heel contour, asymmetric
    ankle malleoli (inner higher than outer), dorsal instep arch, metatarsal
    forefoot pad, and 5 anatomically articulated toes with rounded pads &
    minimalist nail planes. All parts fuse seamlessly under masked VoxelRemesh."""
    objs = []
    # Foot profile (Blender -Y = toes forward, +Y = heel back, +Z = up; gently rounded forefoot shelf!)
    keys = [
        (-0.104 * scale_len, side * 0.004 * scale_w, 0.0145 * scale_h, 0.040 * scale_w, 0.0155 * scale_h, 0.0132 * scale_h),
        (-0.088 * scale_len, side * 0.004 * scale_w, 0.0210 * scale_h, 0.045 * scale_w, 0.0215 * scale_h, 0.0192 * scale_h),
        (-0.064 * scale_len, side * 0.003 * scale_w, 0.0298 * scale_h, 0.042 * scale_w, 0.0300 * scale_h, 0.0268 * scale_h),
        (-0.038 * scale_len, side * 0.001 * scale_w, 0.0380 * scale_h, 0.035 * scale_w, 0.0370 * scale_h, 0.0288 * scale_h),
        (-0.004 * scale_len, 0.0,                     0.0422 * scale_h, 0.033 * scale_w, 0.0422 * scale_h, 0.0355 * scale_h),
        (0.026 * scale_len,  0.0,                     0.0365 * scale_h, 0.029 * scale_w, 0.0355 * scale_h, 0.0300 * scale_h),
        (0.048 * scale_len,  0.0,                     0.0310 * scale_h, 0.021 * scale_w, 0.0255 * scale_h, 0.0205 * scale_h),
    ]
    ys = [keys[0][0] + (keys[-1][0] - keys[0][0]) * i / 18.0 for i in range(19)]
    prof = sample_by_axis(keys, ys)
    rings = []
    for (y, cxl, cz, rx, rzt, rzb) in prof:
        ring = []
        for j in range(28):
            ang = 2.0 * math.pi * j / 28
            ca, sa = math.cos(ang), math.sin(ang)
            rz = rzt if sa > 0 else rzb
            # Sculpted medial longitudinal arch (lifted inside midfoot)
            arch_lift = 0.0
            if sa < -0.18 and (-0.088 * scale_len < y < -0.008 * scale_len) and (ca * side < 0.0):
                ym = math.sin(math.pi * (y + 0.088 * scale_len) / (0.080 * scale_len))
                arch_lift = 0.013 * scale_h * ym * (-sa) * abs(ca)
            # Subtle dorsal instep crest / extensor ridge
            dorsal_crest = 0.0
            if sa > 0.35 and (-0.095 * scale_len < y < 0.005 * scale_len):
                ym = math.sin(math.pi * (y + 0.095 * scale_len) / (0.100 * scale_len))
                dorsal_crest = 0.0042 * scale_h * ym * (sa ** 1.6) * math.exp(-(((ca + side * 0.18) / 0.55) ** 2))
            # Flatten heel/forefoot bottom softly so feet plant solidly on floor Z=0
            z = cz + rz * sa + arch_lift + dorsal_crest
            if sa < -0.45 and y > -0.102 * scale_len:
                z = max(0.001, z * (0.94 if arch_lift < 0.002 else 1.0))
            z = max(0.001, z)
            ring.append(Vector((ankle_x + cxl + rx * ca, y + ankle_y_shift, z)))
        rings.append(ring)
    objs.append(make_tube_mesh(f"{name_prefix}_Body", rings, True, True, mat))

    # Asymmetric ankle malleoli (soft subtle sculptural bumps, NOT sharp bulbs!)
    medial_dir = -side
    for bone_name, bx_off, by_off, bz_off, br in [
        ("MedMalleolus", medial_dir * 0.021 * scale_w, 0.000 * scale_len, 0.082 * scale_h, 0.0128 * scale_w),
        ("LatMalleolus", side * 0.021 * scale_w,       0.009 * scale_len, 0.072 * scale_h, 0.0122 * scale_w),
    ]:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=br, location=(ankle_x + bx_off, ankle_y_shift + by_off, bz_off))
        bm_obj = bpy.context.active_object
        bm_obj.name = f"{name_prefix}_{bone_name}"
        bm_obj.scale = (0.72, 1.12, 1.32)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bm_obj.data.materials.append(mat)
        objs.append(bm_obj)

    # Soft rounded Achilles tendon blending gently into back heel (no sharp fin!)
    ach_rings = []
    for k in range(6):
        t = k / 5.0
        az = (0.032 + t * 0.088) * scale_h
        ay = (0.038 - t * 0.012) * scale_len + ankle_y_shift
        aw = (0.018 - t * 0.005) * scale_w
        ad = (0.013 - t * 0.003) * scale_h
        ach_rings.append([Vector((ankle_x + aw * math.cos(2 * math.pi * j / 12), ay + ad * math.sin(2 * math.pi * j / 12), az)) for j in range(12)])
    objs.append(make_tube_mesh(f"{name_prefix}_Achilles", ach_rings, True, True, mat))

    # 5 plump, crisp, well-separated sculpted toes with subtle porcelain toenail plates!
    # Slightly wider 2-3 spacing eliminates any base webbing on female foot under VoxelRemesh.
    # (medial_offset, base_y, length, r_width, r_height, splay_rad, tip_drop, curl_in)
    toe_specs = [
        (0.0315, -0.093, 0.052, 0.0108, 0.0100,  0.01, 0.0014,  0.02),  # Hallux (broad natural big toe)
        (0.0074, -0.096, 0.050, 0.0072, 0.0085, -0.01, 0.0022,  0.00),  # 2nd toe
        (-0.0124,-0.094, 0.044, 0.0066, 0.0079, -0.03, 0.0026, -0.03),  # 3rd toe
        (-0.0298,-0.090, 0.037, 0.0061, 0.0072, -0.05, 0.0024, -0.06),  # 4th toe
        (-0.0448,-0.084, 0.029, 0.0054, 0.0064, -0.08, 0.0020, -0.10),  # Pinky toe (gentle inward curl)
    ]
    for ti, (m_off, yb, tlen, rw, rh, fan, drop, curl_in) in enumerate(toe_specs):
        bx = ankle_x + side * 0.004 * scale_w + medial_dir * m_off * scale_w
        by = yb * scale_len + ankle_y_shift
        t_rings = []
        steps = 10
        tip_pt = None
        for k in range(steps + 1):
            t = k / steps
            # Graceful anatomical claw-gentle dorsal arch + joint swell at middle phalanx
            arch_z = math.sin(t * math.pi * 0.88) * 0.0042 * scale_h
            joint_swell = 1.0 + 0.09 * math.exp(-(((t - 0.42) / 0.14) ** 2))
            base_web = 1.24 if k == 0 else (1.06 if k == 1 else 1.0)
            tip_pad = 0.86 if k == steps else (1.08 if k == steps - 1 else 1.0)
            cz = max(rh * 0.72 * scale_h, (0.0148 * scale_h) * (1.0 - 0.22 * t) + arch_z - drop * t * t)
            rx = rw * scale_w * base_web * joint_swell * tip_pad
            rz = rh * scale_h * base_web * joint_swell * (0.82 if k == steps else 1.0)
            cx = bx + medial_dir * (math.sin(fan) * t + curl_in * t * t) * tlen * scale_len
            cy = by - math.cos(fan) * t * tlen * scale_len
            ring = []
            for j in range(16):
                ang = 2.0 * math.pi * j / 16
                ca, sa = math.cos(ang), math.sin(ang)
                z = cz + rz * sa * (0.64 if sa < 0 else 1.04)
                # Crisp subtle porcelain toenail bed plane on upper distal tip
                if t > 0.50 and sa > 0.42:
                    nail_t = (t - 0.50) / 0.50
                    z -= 0.0022 * scale_h * (sa - 0.42) * math.sin(nail_t * math.pi * 0.94)
                z = max(0.001, z)
                ring.append(Vector((cx + rx * ca, cy, z)))
            t_rings.append(ring)
            if k == steps:
                tip_pt = Vector((cx, cy, cz))
        objs.append(make_tube_mesh(f"{name_prefix}_Toe_{ti}", t_rings, True, True, mat))
        # Rounded fleshy toe tip pad sphere (zero blunt tube cap!)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=max(0.004, rw * scale_w * 0.84), location=tip_pt)
        cap = bpy.context.active_object
        cap.name = f"{name_prefix}_ToeTip_{ti}"
        cap.scale = (1.0, 0.92, (rh / rw) * 0.82)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        cap.data.materials.append(mat)
        objs.append(cap)
    return objs


def make_hand(name_prefix, side, wrist_pt, wrist_tan, scale_hand, mat):
    """High-craft sculpted porcelain hand with tapered wrist, palm hollow, fleshy
    thenar & hypothenar pads, metacarpal knuckle ridge, 5 articulated 3-phalanx
    fingers with MCP/PIP/DIP joint swells, subtle dorsal nail planes, and rounded
    fingertip pads. Fuses seamlessly into the mannequin arm under masked VoxelRemesh."""
    objs = []
    fwd = wrist_tan.normalized()
    out_n = Vector((side * 0.52, -0.80, 0.26)).normalized()
    palm_n = (out_n - fwd * out_n.dot(fwd)).normalized()
    side_v = palm_n.cross(fwd).normalized()
    if side_v.y > 0:
        side_v = -side_v
        palm_n = fwd.cross(side_v).normalized()

    s = scale_hand

    # Sculpted wrist (matched flush to forearm end radius -> ZERO step/crease!) -> concave palm -> knuckle bridge
    palm_rings = []
    w_r = 0.0245 if s > 1.0 else 0.0195
    for (df, wu, tn, su, cup) in [
        (-0.048 * s, w_r * 0.96, w_r * 0.90, 0.0,       0.0),
        (-0.018 * s, 0.022 * s,  0.018 * s,  0.0,       0.0),
        (0.004 * s,  0.027 * s,  0.016 * s,  0.002 * s, 0.001 * s),
        (0.028 * s,  0.036 * s,  0.014 * s,  0.004 * s, 0.003 * s),
        (0.056 * s,  0.041 * s,  0.012 * s,  0.004 * s, 0.004 * s),
        (0.080 * s,  0.039 * s,  0.0115 * s, 0.003 * s, 0.003 * s),
        (0.092 * s,  0.033 * s,  0.0095 * s, 0.001 * s, 0.001 * s),
    ]:
        pc = wrist_pt + fwd * df + side_v * su
        ring = []
        for j in range(20):
            ang = 2.0 * math.pi * j / 20
            ca, sa = math.cos(ang), math.sin(ang)
            # Gentle concave palm interior + subtle dorsal fullness
            palm_cup = -cup * (1.0 - abs(ca)) * (sa if sa > 0 else 0.0)
            ring.append(pc + side_v * (wu * ca) + palm_n * (tn * sa + palm_cup))
        palm_rings.append(ring)
    objs.append(make_tube_mesh(f"{name_prefix}_Palm", palm_rings, True, True, mat))

    # Subtle palm muscle pads (tucked snugly flush inside palm — soft organic fullness, NO bulging balls!)
    for pad_name, pf, ps, pp, pr, pscale in [
        ("Thenar",     0.032 * s,  0.019 * s, -0.003 * s, 0.0155 * s, (0.98, 0.56, 1.48)),
        ("Hypothenar", 0.036 * s, -0.017 * s, -0.001 * s, 0.0115 * s, (0.82, 0.44, 1.48)),
    ]:
        loc = wrist_pt + fwd * pf + side_v * ps + palm_n * pp
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=pr, location=loc)
        pad = bpy.context.active_object
        pad.name = f"{name_prefix}_{pad_name}"
        pad.scale = pscale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        pad.data.materials.append(mat)
        objs.append(pad)

    def cubic_bezier(p0, p1, p2, p3, t):
        mt = 1.0 - t
        return (mt**3) * p0 + 3 * (mt**2) * t * p1 + 3 * mt * (t**2) * p2 + (t**3) * p3

    # 5 graceful sculpted human fingers (poised runway micro-curl cascade, crisp nail beds!)
    # (base_f, base_s, base_p, length, r_base, r_tip, spread, curl1, curl2, is_thumb)
    finger_specs = [
        (0.028,  0.026, -0.006, 0.060, 0.0118, 0.0076,  0.48, 0.18, 0.30, True),   # Thumb (graceful opposition)
        (0.080,  0.028,  0.001, 0.076, 0.0094, 0.0060,  0.11, 0.22, 0.40, False),  # Index (poised subtle curve)
        (0.086,  0.009,  0.002, 0.085, 0.0096, 0.0062,  0.02, 0.30, 0.52, False),  # Middle
        (0.083, -0.011,  0.001, 0.079, 0.0090, 0.0057, -0.07, 0.38, 0.62, False),  # Ring
        (0.075, -0.028, -0.001, 0.062, 0.0079, 0.0050, -0.17, 0.46, 0.72, False),  # Pinky
    ]
    for fi, (bf, bs, bp, flen, rb, rt, spread, curl1, curl2, is_thumb) in enumerate(finger_specs):
        p0 = wrist_pt + fwd * (bf * s) + side_v * (bs * s) + palm_n * (bp * s)
        fdir = (fwd * math.cos(spread) + side_v * math.sin(spread)).normalized()
        if is_thumb:
            fdir = (fdir - palm_n * 0.34).normalized()
        L = flen * s
        # Sculpted MCP knuckle bump seated flush at palm edge
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=rb * s * 1.12, location=p0)
        knuck = bpy.context.active_object
        knuck.name = f"{name_prefix}_MCP_{fi}"
        knuck.data.materials.append(mat)
        objs.append(knuck)

        p1 = p0 + fdir * (L * 0.36) - palm_n * (L * 0.04 * curl1)
        p2 = p1 + fdir * (L * 0.34) - palm_n * (L * 0.24 * curl1)
        p3 = p2 + fdir * (L * 0.30) - palm_n * (L * 0.34 * curl2) + (side_v * (-0.006 * s) if is_thumb else Vector())

        steps = 12
        f_rings = []
        tip_pt = None
        for k in range(steps + 1):
            t = k / float(steps)
            fc = cubic_bezier(p0, p1, p2, p3, t)
            t_prev = max(0.0, t - 0.04)
            t_next = min(1.0, t + 0.04)
            cur_dir = (cubic_bezier(p0, p1, p2, p3, t_next) - cubic_bezier(p0, p1, p2, p3, t_prev)).normalized()
            u = cur_dir.cross(palm_n).normalized()
            v = cur_dir.cross(u).normalized()
            # Natural anatomical phalanx swells at PIP (~0.40) and DIP (~0.74)
            pip = 0.095 * math.exp(-(((t - 0.40) / 0.10) ** 2))
            dip = 0.065 * math.exp(-(((t - 0.74) / 0.09) ** 2))
            r = (rb + (rt - rb) * (t ** 0.90)) * s * (1.0 + pip + dip)
            ring = []
            for j in range(12):
                ang = 2.0 * math.pi * j / 12
                ca, sa = math.cos(ang), math.sin(ang)
                # Slightly wider horizontally + crisp subtle dorsal fingernail bed bevel near tip
                n_flat = 0.0
                if t > 0.72 and sa > 0.30:
                    n_flat = -0.26 * r * (sa - 0.30)
                ring.append(fc + u * (r * 1.04 * ca) + v * (r * 0.94 * sa + n_flat))
            f_rings.append(ring)
            if k == steps:
                tip_pt = fc
        objs.append(make_tube_mesh(f"{name_prefix}_Finger_{fi}", f_rings, True, True, mat))
        # Rounded fingertip pad sphere
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=rt * s * 0.98, location=tip_pt)
        tip_cap = bpy.context.active_object
        tip_cap.name = f"{name_prefix}_Tip_{fi}"
        tip_cap.data.materials.append(mat)
        objs.append(tip_cap)
    return objs


def measure_exact_torso_slices(body_obj, y_min, y_max, steps=36, sectors=36):
    """Sample ACTUAL exported mesh vertices into a 36-sector radial SDF table per height slice!
    Ensures cloth collides with the REAL sculpted porcelain surface to ±1-2mm (ZERO hip/chest/glute clipping!)."""
    verts_g = []
    # Convert Blender Z-up vertices to glTF Y-up: (bx, bz, -by)
    for v in body_obj.data.vertices:
        gx, gy, gz = v.co.x, v.co.z, -v.co.y
        if y_min - 0.04 <= gy <= y_max + 0.04 and abs(gx) < 0.24:
            verts_g.append((gx, gy, gz))

    slices = []
    for i in range(steps):
        y = y_min + (y_max - y_min) * (i / (steps - 1))
        band = 0.022
        cx_acc, cz_acc, cnt = 0.0, 0.0, 0
        # Narrow band around y excluding separated arms (use rough x bound)
        pts = [p for p in verts_g if abs(p[1] - y) <= band and abs(p[0]) < (0.195 if y < 1.38 else 0.24)]
        if len(pts) < 12:
            continue
        # Center estimation from min/max X and Z inside band
        xs = [p[0] for p in pts]
        zs = [p[2] for p in pts]
        cx = 0.5 * (min(xs) + max(xs))
        cz = 0.5 * (min(zs) + max(zs))
        # Clamp cx slightly so slight torso weight shift is preserved without skewing arm outliers
        if abs(cx) > 0.03:
            cx = 0.0

        # 36 angular sectors (angle = atan2(dx, dz), 0 = front +Z, pi/2 = +X, pi = back -Z)
        radii = [0.0] * sectors
        for (px, py, pz) in pts:
            dx = px - cx
            dz = pz - cz
            r = math.hypot(dx, dz)
            # Filter out stray upper-arm inner vertices on female/male high waist/chest bands
            if r > 0.245:
                continue
            ang = math.atan2(dx, dz)
            if ang < 0:
                ang += 2.0 * math.pi
            si = int((ang / (2.0 * math.pi)) * sectors) % sectors
            if r > radii[si]:
                radii[si] = r

        # Fill any empty sector from neighbors
        for _ in range(4):
            for si in range(sectors):
                if radii[si] < 0.01:
                    prev_r = radii[(si - 1) % sectors]
                    next_r = radii[(si + 1) % sectors]
                    radii[si] = max(prev_r, next_r) * 0.96

        # Smooth slightly across neighbors (preserve peaks!)
        smoothed = []
        for si in range(sectors):
            p = radii[(si - 1) % sectors]
            c = radii[si]
            n = radii[(si + 1) % sectors]
            smoothed.append(round(max(c, 0.25 * p + 0.5 * c + 0.25 * n), 5))

        # Backwards-compatible summary fields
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


def build_gendered_mannequin(gender="female"):
    clear_scene()
    porcelain, _ = make_materials()
    is_male = (gender == "male")

    if not is_male:
        height = 1.800
        # Refined 8.5-9 head runway proportions: balanced head/neck, sculpted shoulders, smoother hourglass S-curve!
        torso_keys = [
            (0.840, 0.064, 0.056, 0.068, 0.004),
            (0.878, 0.130, 0.080, 0.106, 0.003),
            (0.928, 0.170, 0.094, 0.120, 0.001),
            (0.976, 0.176, 0.096, 0.118, -0.002),
            (1.028, 0.152, 0.088, 0.096, -0.005),
            (1.080, 0.122, 0.079, 0.078, -0.006),
            (1.128, 0.111, 0.077, 0.074, -0.005),
            (1.182, 0.122, 0.082, 0.080, -0.003),
            (1.230, 0.138, 0.090, 0.088, -0.002),
            (1.280, 0.154, 0.102, 0.094, -0.001),
            (1.330, 0.162, 0.108, 0.096, 0.001),
            (1.384, 0.164, 0.100, 0.096, 0.003),
            (1.438, 0.182, 0.084, 0.092, 0.006),
            (1.474, 0.146, 0.068, 0.074, 0.008),
            (1.502, 0.074, 0.054, 0.056, 0.006),
            (1.522, 0.048, 0.044, 0.046, 0.004),
            (1.564, 0.042, 0.041, 0.043, 0.002),
            (1.608, 0.041, 0.041, 0.042, 0.000),
            (1.628, 0.040, 0.042, 0.042, -0.002),
        ]
        head_keys = [
            (1.588, 0.036, 0.042, 0.040, -0.002),
            (1.610, 0.051, 0.066, 0.050, -0.011),
            (1.642, 0.066, 0.086, 0.070, -0.008),
            (1.682, 0.073, 0.094, 0.088, -0.003),
            (1.722, 0.076, 0.096, 0.097, 0.002),
            (1.758, 0.070, 0.086, 0.090, 0.005),
            (1.786, 0.051, 0.061, 0.065, 0.006),
            (1.800, 0.017, 0.022, 0.024, 0.005),
        ]
        # Graceful runway stance: stronger sculpted quad sweep & calf contour
        leg_keys_fn = lambda side: [
            (0.036, side * 0.074 + (0.008 if side > 0 else 0.0), (-0.032 if side > 0 else 0.012) - 0.008, 0.031, 0.045, 0.036),
            (0.082, side * 0.072 + (0.008 if side > 0 else 0.0), (-0.032 if side > 0 else 0.012) + 0.002, 0.028, 0.033, 0.032),
            (0.165, side * 0.072 + (0.006 if side > 0 else 0.0), (-0.026 if side > 0 else 0.010) + 0.004, 0.032, 0.034, 0.035),
            (0.285, side * 0.073 + (0.004 if side > 0 else 0.0), (-0.018 if side > 0 else 0.008) + 0.006, 0.044, 0.042, 0.050),
            (0.415, side * 0.076, (-0.012 if side > 0 else 0.006) + 0.007, 0.054, 0.051, 0.064),
            (0.510, side * 0.072, (-0.012 if side > 0 else 0.004) - 0.001, 0.045, 0.048, 0.048),
            (0.568, side * 0.072, (-0.018 if side > 0 else 0.003) - 0.005, 0.049, 0.053, 0.050),
            (0.675, side * 0.078, (-0.010 if side > 0 else 0.002) - 0.004, 0.062, 0.066, 0.065),
            (0.790, side * 0.088, (-0.004 if side > 0 else 0.001) + 0.000, 0.077, 0.081, 0.084),
            (0.880, side * 0.095,  0.002, 0.088, 0.088, 0.098),
            (0.950, side * 0.091,  0.002, 0.091, 0.089, 0.104),
            (1.000, side * 0.076,  0.000, 0.080, 0.078, 0.084),
        ]
        # Poised natural arm angle (first node tucked deep inside torso shoulder so ZERO cap disc pokes out!)
        arm_path_fn = lambda side: [
            (side * 0.118, 0.008, 1.410, 0.048),
            (side * 0.172, 0.008, 1.396, 0.046),
            (side * 0.220, 0.011, 1.344, 0.041),
            (side * 0.264, 0.016, 1.258, 0.036),
            (side * 0.300, 0.016, 1.168, 0.031),
            (side * 0.340,-0.002, 1.074, 0.027),
            (side * 0.376,-0.022, 0.986, 0.023),
            (side * 0.402,-0.036, 0.922, 0.019),
        ]
        foot_scale = (0.98, 0.94, 0.96)
        hand_scale = 0.94
        ankle_x = 0.072
        ankle_y_fn = lambda side: (-0.032 if side > 0 else 0.012)
        head_cap_r = (0.070, 0.067)
        waist_y, hip_y, chest_y, shoulder_y, neck_y = 1.128, 0.976, 1.320, 1.438, 1.502
    else:
        height = 1.890
        # Heroic sculpted male proportions: sloped traps, broader squared shoulders, V-taper, fuller glutes & quads!
        torso_keys = [
            (0.870, 0.068, 0.060, 0.068, 0.002),
            (0.910, 0.130, 0.082, 0.102, 0.002),
            (0.960, 0.160, 0.096, 0.118, 0.001),
            (1.015, 0.163, 0.098, 0.112, -0.001),
            (1.080, 0.146, 0.094, 0.098, -0.002),
            (1.142, 0.140, 0.094, 0.094, -0.002),
            (1.215, 0.160, 0.104, 0.102, -0.001),
            (1.295, 0.188, 0.118, 0.114, 0.000),
            (1.375, 0.218, 0.130, 0.124, 0.001),
            (1.440, 0.232, 0.122, 0.124, 0.003),
            (1.495, 0.242, 0.104, 0.116, 0.005),
            (1.530, 0.192, 0.088, 0.098, 0.007),
            (1.556, 0.112, 0.072, 0.078, 0.006),
            (1.576, 0.064, 0.058, 0.062, 0.004),
            (1.622, 0.055, 0.053, 0.055, 0.002),
            (1.674, 0.053, 0.052, 0.054, 0.000),
            (1.706, 0.050, 0.051, 0.052, -0.002),
        ]
        head_keys = [
            (1.666, 0.046, 0.052, 0.050, -0.003),
            (1.694, 0.061, 0.076, 0.062, -0.012),
            (1.732, 0.071, 0.092, 0.078, -0.009),
            (1.776, 0.077, 0.099, 0.095, -0.003),
            (1.816, 0.079, 0.101, 0.103, 0.002),
            (1.854, 0.072, 0.090, 0.094, 0.005),
            (1.878, 0.052, 0.066, 0.070, 0.006),
            (1.890, 0.019, 0.023, 0.025, 0.005),
        ]
        leg_keys_fn = lambda side: [
            (0.038, side * 0.088, (-0.018 if side > 0 else 0.008) - 0.008, 0.039, 0.054, 0.043),
            (0.086, side * 0.086, (-0.018 if side > 0 else 0.008) + 0.002, 0.035, 0.040, 0.039),
            (0.175, side * 0.086, (-0.014 if side > 0 else 0.006) + 0.004, 0.040, 0.041, 0.042),
            (0.300, side * 0.088, (-0.010 if side > 0 else 0.005) + 0.006, 0.051, 0.049, 0.058),
            (0.435, side * 0.090, (-0.006 if side > 0 else 0.004) + 0.008, 0.063, 0.059, 0.074),
            (0.540, side * 0.086, (-0.006 if side > 0 else 0.003) - 0.001, 0.054, 0.056, 0.055),
            (0.600, side * 0.086, (-0.010 if side > 0 else 0.002) - 0.006, 0.058, 0.061, 0.058),
            (0.715, side * 0.088, (-0.005 if side > 0 else 0.001) - 0.004, 0.073, 0.076, 0.074),
            (0.825, side * 0.093,  0.000, 0.084, 0.088, 0.089),
            (0.915, side * 0.093,  0.002, 0.088, 0.089, 0.098),
            (0.985, side * 0.088,  0.002, 0.088, 0.087, 0.096),
            (1.035, side * 0.076,  0.000, 0.076, 0.076, 0.080),
        ]
        arm_path_fn = lambda side: [
            (side * 0.162, 0.008, 1.454, 0.062),
            (side * 0.232, 0.008, 1.442, 0.060),
            (side * 0.288, 0.012, 1.380, 0.053),
            (side * 0.332, 0.018, 1.292, 0.048),
            (side * 0.368, 0.019, 1.196, 0.042),
            (side * 0.408, 0.004, 1.096, 0.038),
            (side * 0.444,-0.018, 1.002, 0.031),
            (side * 0.470,-0.034, 0.938, 0.025),
        ]
        foot_scale = (1.14, 1.09, 1.08)
        hand_scale = 1.10
        ankle_x = 0.088
        ankle_y_fn = lambda side: (-0.018 if side > 0 else 0.008)
        head_cap_r = (0.074, 0.071)
        waist_y, hip_y, chest_y, shoulder_y, neck_y = 1.142, 1.015, 1.385, 1.495, 1.564

    # Build Torso with high angular resolution
    z_min, z_max = torso_keys[0][0], torso_keys[-1][0]
    z_torso = [z_min + (z_max - z_min) * i / 48.0 for i in range(49)]
    torso_prof = sample_by_axis(torso_keys, z_torso)
    ring_segs = 64
    torso_rings = []
    for (z, rx, ryf, ryb, cy) in torso_prof:
        ring = []
        # Very gentle natural contrapposto hip shift (subtle living elegance!)
        sway_x = -0.008 * math.sin(math.pi * (z - z_min) / (z_max - z_min)) if not is_male else 0.0
        for j in range(ring_segs):
            ang = 2.0 * math.pi * j / ring_segs
            ca, sa = math.cos(ang), math.sin(ang)
            ry = ryf if sa < 0 else ryb
            x = rx * ca + sway_x
            y = cy + ry * sa
            if not is_male:
                # Natural silky teardrop D-cup bust (softer upper chest slope & rounder lower transition — zero shelf!)
                if sa < 0 and 1.215 < z < 1.462:
                    t_z = (z - 1.215) / (1.462 - 1.215)
                    vert = (t_z ** 0.92) * ((1.0 - t_z) ** 1.28) * 4.10
                    lat = math.exp(-(((abs(ca) - 0.42) / 0.42) ** 2))
                    y -= 0.070 * vert * lat * ((-sa) ** 1.08)
                    x += (0.020 if ca > 0 else -0.020) * vert * math.exp(-(((abs(ca) - 0.62) / 0.40) ** 2)) * (-sa)
                # Smoother glute curve flowing continuously into upper hamstrings (no abrupt ball shelf!)
                if sa > 0 and 0.840 < z < 1.075:
                    zt = math.sin(math.pi * (z - 0.840) / 0.235) ** 1.15
                    y += 0.022 * zt * (sa ** 1.25) * (1.0 - 0.14 * math.exp(-((ca / 0.15) ** 2)))
                if sa < 0 and 1.04 < z < 1.19:
                    y += 0.005 * math.sin(math.pi * (z - 1.04) / 0.15) * ((-sa) ** 1.6)
                # Subtle collarbone ridge across upper chest
                if sa < 0 and 1.425 < z < 1.478:
                    y -= 0.006 * math.sin(math.pi * (z - 1.425) / 0.053) * math.exp(-(((abs(ca) - 0.44) / 0.28) ** 2)) * (-sa)
            else:
                # Defined pectoral chest planes + smooth subtle abdominal line + fuller athletic glutes!
                if sa < 0 and 1.310 < z < 1.488:
                    zt = math.sin(math.pi * (z - 1.310) / 0.178)
                    y -= 0.022 * zt * math.exp(-(((abs(ca) - 0.42) / 0.34) ** 2)) * ((-sa) ** 1.18)
                    y += 0.005 * math.exp(-((ca / 0.10) ** 2)) * zt * (-sa)
                if sa < 0 and 1.075 < z < 1.30:
                    zt = math.sin(math.pi * (z - 1.075) / 0.225)
                    y -= 0.006 * math.exp(-(((abs(ca) - 0.25) / 0.20) ** 2)) * zt * (-sa)
                    y += 0.004 * math.exp(-((ca / 0.10) ** 2)) * zt * (-sa)
                if sa > 0 and 1.31 < z < 1.52:
                    y += 0.013 * math.sin(math.pi * (z - 1.31) / 0.21) * math.exp(-(((abs(ca) - 0.40) / 0.30) ** 2)) * sa
                if sa > 0 and 0.870 < z < 1.090:
                    zt = math.sin(math.pi * (z - 0.870) / 0.220) ** 1.15
                    y += 0.020 * zt * (sa ** 1.25) * (1.0 - 0.14 * math.exp(-((ca / 0.14) ** 2)))
            ring.append(Vector((x, y, z)))
        torso_rings.append(ring)

    body_parts = [make_tube_mesh("Torso", torso_rings, True, True, porcelain)]

    # Smooth rounded pelvic cradle bridging torso bottom into inner thighs (ZERO flat horizontal crotch cut!)
    pelvis_z = 0.874 if not is_male else 0.902
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.088 if not is_male else 0.092, location=(0.0, 0.008, pelvis_z))
    pelvis_cap = bpy.context.active_object
    pelvis_cap.name = "PelvisCradle"
    pelvis_cap.scale = (0.98, 0.92, 0.62)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    pelvis_cap.data.materials.append(porcelain)
    body_parts.append(pelvis_cap)

    # Flush rounded deltoid shoulder bridges (liquid-smooth clavicle -> deltoid -> bicep transition!)
    for side in (-1, 1):
        sh_x = side * (0.166 if not is_male else 0.220)
        sh_z = 1.416 if not is_male else 1.464
        sh_r = 0.052 if not is_male else 0.066
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=sh_r, location=(sh_x, 0.008, sh_z))
        delt = bpy.context.active_object
        delt.name = f"Deltoid_{'R' if side < 0 else 'L'}"
        delt.scale = (1.06, 0.92, 0.96)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        delt.data.materials.append(porcelain)
        body_parts.append(delt)

    hz0, hz1 = head_keys[0][0], head_keys[-1][0]
    hprof = sample_by_axis(head_keys, [hz0 + (hz1 - hz0) * i / 16.0 for i in range(17)])
    h_rings = []
    for (z, rx, ryf, ryb, cy) in hprof:
        ring = []
        for j in range(32):
            ang = 2.0 * math.pi * j / 32
            ca, sa = math.cos(ang), math.sin(ang)
            sq = 1.0 + (0.08 * (abs(ca) ** 1.4) if (is_male and sa < -0.2 and hz0 + 0.03 < z < hz0 + 0.08) else 0.0)
            ring.append(Vector((rx * ca * sq, cy + (ryf if sa < 0 else ryb) * sa, z)))
        h_rings.append(ring)
    body_parts.append(make_tube_mesh("Head", h_rings, True, True, porcelain))

    colliders = []
    toe_and_hand_parts = []
    for side in (-1, 1):
        side_name = "R" if side < 0 else "L"
        lk = leg_keys_fn(side)
        lz0, lz1 = lk[0][0], lk[-1][0]
        lprof = sample_by_axis(lk, [lz0 + (lz1 - lz0) * i / 22.0 for i in range(23)])
        l_rings = [[Vector((cx + rx * math.cos(2 * math.pi * j / 28), cy + (ryf if math.sin(2 * math.pi * j / 28) < 0 else ryb) * math.sin(2 * math.pi * j / 28), z)) for j in range(28)] for (z, cx, cy, rx, ryf, ryb) in lprof]
        body_parts.append(make_tube_mesh(f"Leg_{side_name}", l_rings, True, True, porcelain))

        ay_sh = ankle_y_fn(side)
        ax_sh = side * ankle_x + (0.008 if (side > 0 and not is_male) else 0.0)
        foot_objs = make_detailed_foot(f"Foot_{side_name}", side, ax_sh, ay_sh, foot_scale[0], foot_scale[1], foot_scale[2], porcelain)
        body_parts.extend(foot_objs)

        sample_idx = [11, 9, 8, 7, 6, 4, 3, 2, 1]
        for k in range(len(sample_idx) - 1):
            p0, p1 = lk[sample_idx[k]], lk[sample_idx[k + 1]]
            colliders.append({
                "name": f"leg_{side_name}_{k}", "type": "capsule",
                "a": b2g((p0[1], p0[2], p0[0])), "b": b2g((p1[1], p1[2], p1[0])),
                "ra": round(max(p0[3], p0[4]) * 1.01, 4), "rb": round(max(p1[3], p1[4]) * 1.01, 4),
            })
        colliders.append({
            "name": f"foot_{side_name}_heel", "type": "capsule",
            "a": b2g((ax_sh, 0.025 * foot_scale[0] + ay_sh, 0.032 * foot_scale[2])),
            "b": b2g((ax_sh, -0.105 * foot_scale[0] + ay_sh, 0.026 * foot_scale[2])),
            "ra": round(0.032 * foot_scale[1], 4), "rb": round(0.038 * foot_scale[1], 4),
        })
        colliders.append({
            "name": f"foot_{side_name}_fore", "type": "capsule",
            "a": b2g((ax_sh, -0.105 * foot_scale[0] + ay_sh, 0.022 * foot_scale[2])),
            "b": b2g((ax_sh, -0.172 * foot_scale[0] + ay_sh, 0.015 * foot_scale[2])),
            "ra": round(0.035 * foot_scale[1], 4), "rb": round(0.022 * foot_scale[1], 4),
        })

        ap = arm_path_fn(side)
        pts = [Vector(p[:3]) for p in ap]
        rads = [p[3] for p in ap]
        dense_pts, dense_rads = [], []
        for i in range(len(pts) - 1):
            for s in range(3):
                t = s / 3.0
                dense_pts.append(catmull_rom(pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)], t))
                dense_rads.append(catmull_rom(rads[max(0, i - 1)], rads[i], rads[i + 1], rads[min(len(rads) - 1, i + 2)], t))
        dense_pts.append(pts[-1]); dense_rads.append(rads[-1])
        a_rings = []
        for i, c in enumerate(dense_pts):
            tang = (dense_pts[min(len(dense_pts) - 1, i + 1)] - dense_pts[max(0, i - 1)]).normalized()
            u = tang.cross(Vector((0, 1, 0))).normalized()
            v = tang.cross(u).normalized()
            r = dense_rads[i]
            a_rings.append([c + u * (r * math.cos(2 * math.pi * j / 20)) + v * (r * 0.96 * math.sin(2 * math.pi * j / 20)) for j in range(20)])
        body_parts.append(make_tube_mesh(f"Arm_{side_name}", a_rings, True, True, porcelain))

        h_objs = make_hand(f"Hand_{side_name}", side, pts[-1], (pts[-1] - pts[-2]).normalized(), hand_scale, porcelain)
        body_parts.extend(h_objs)

        for i in [0, 2, 4, 6]:
            p0, p1 = ap[i][:3], ap[min(i + 2, len(ap) - 1)][:3]
            colliders.append({
                "name": f"arm_{side_name}_{i}", "type": "capsule",
                "a": b2g(p0), "b": b2g(p1),
                "ra": round(ap[i][3], 4), "rb": round(ap[min(i + 2, len(ap) - 1)][3], 4),
            })

    colliders.append({
        "name": "head", "type": "capsule",
        "a": b2g((0.0, 0.000, hz0 + 0.075)), "b": b2g((0.0, 0.004, hz1 - 0.078)),
        "ra": head_cap_r[0], "rb": head_cap_r[1],
    })

    # Seamless ONE-PIECE head-to-toe sculptural remesh with masked smoothing & adaptive decimation!
    bpy.ops.object.select_all(action='DESELECT')
    for o in body_parts: o.select_set(True)
    bpy.context.view_layer.objects.active = body_parts[0]
    bpy.ops.object.join()
    body = bpy.context.active_object
    body.name = f"Mannequin_{gender}_SeamlessBody"

    rem = body.modifiers.new("VoxelRemesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = 0.0021 if is_male else 0.0020
    rem.adaptivity = 0.0
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier="VoxelRemesh")

    # Mask hands & toes with a smooth linear wrist/ankle fade band (ZERO crease ring at wrist!)
    vg_body = body.vertex_groups.new(name="BodySmooth")
    vg_ext = body.vertex_groups.new(name="Extremity")
    ext_hand_x = 0.39 if is_male else 0.34
    ext_hand_z = 0.96 if is_male else 0.945
    for v in body.data.vertices:
        co = v.co
        w_ext = 0.0
        if abs(co.x) > ext_hand_x - 0.04 and 0.72 < co.z < ext_hand_z + 0.04:
            fx = max(0.0, min(1.0, (abs(co.x) - (ext_hand_x - 0.04)) / 0.05))
            fz = max(0.0, min(1.0, ((ext_hand_z + 0.04) - co.z) / 0.05))
            w_ext = max(w_ext, fx * fz)
        if co.z < 0.088 and co.y < -0.028:
            ftz = max(0.0, min(1.0, (0.088 - co.z) / 0.032))
            fty = max(0.0, min(1.0, (-0.028 - co.y) / 0.032))
            w_ext = max(w_ext, ftz * fty)
        if w_ext > 0.001:
            vg_ext.add([v.index], w_ext, 'REPLACE')
        if 1.0 - w_ext > 0.001:
            vg_body.add([v.index], 1.0 - w_ext, 'REPLACE')

    sm_body = body.modifiers.new("PorcelainSmoothBody", 'SMOOTH')
    sm_body.factor = 0.68
    sm_body.iterations = 22
    sm_body.vertex_group = "BodySmooth"
    bpy.ops.object.modifier_apply(modifier="PorcelainSmoothBody")

    sm_ext = body.modifiers.new("CrispSmoothExt", 'SMOOTH')
    sm_ext.factor = 0.48
    sm_ext.iterations = 7
    sm_ext.vertex_group = "Extremity"
    bpy.ops.object.modifier_apply(modifier="CrispSmoothExt")

    dec_body = body.modifiers.new("OptimizeBody", 'DECIMATE')
    dec_body.ratio = 0.20
    dec_body.vertex_group = "BodySmooth"
    bpy.ops.object.modifier_apply(modifier="OptimizeBody")

    for p in body.data.polygons: p.use_smooth = True

    # EXACT mesh-measured 36-sector torso SDF slices (computed AFTER remesh/smooth/decimate!)
    torso_slices = measure_exact_torso_slices(body, z_min, z_max - 0.08, steps=38, sectors=36)

    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body

    out_glb = os.path.join(OUT_DIR, f"mannequin_{gender}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb, use_selection=True, export_format='GLB',
        export_yup=True, export_apply=True, export_materials='EXPORT',
    )

    coll_path = os.path.join(OUT_DIR, f"colliders_{gender}.json")
    manifest = {
        "gender": gender, "units": "meters", "coordinateSystem": "glTF_Y_up_facing_plus_Z",
        "floorY": 0.0, "height": round(height, 4),
        "waistY": waist_y, "hipY": hip_y, "chestY": chest_y, "shoulderY": shoulder_y, "neckY": neck_y,
        "torsoSlices": torso_slices, "capsules": colliders,
    }
    with open(coll_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"[{gender}] GLB: {os.path.getsize(out_glb)//1024} KB, exact slices={len(torso_slices)}, capsules={len(colliders)}")


def build_seamless_ghost_hand_pose(pose_name, mat):
    """Build a SINGLE SEAMLESS ONE-PIECE sculpted right hand (voxel-remeshed + smoothed, ZERO stick segments!).
    Palm interior faces -Y in Blender (+Z in glTF); O-pinch window is visible cleanly from ±X side profile.
    Returns (pinch_tip_gltf_xyz)."""
    clear_scene()
    _, ghost_mat = make_materials()
    parts = []

    # Sculpted forearm cuff + fleshy palm tapering smoothly from wrist to knuckles
    palm_sections = [
        (-0.128, 0.000, 0.003, 0.033, 0.024),
        (-0.088, 0.000, 0.001, 0.030, 0.022),
        (-0.044, 0.000, 0.000, 0.029, 0.020),
        (-0.012, 0.003, 0.000, 0.037, 0.019),
        (0.022,  0.004, 0.000, 0.045, 0.017),
        (0.056,  0.001, 0.000, 0.043, 0.015),
        (0.076, -0.001,-0.001, 0.037, 0.013),
    ]
    prings = [[Vector((cx + rx * math.cos(2 * math.pi * j / 24), cy + ry * math.sin(2 * math.pi * j / 24), z)) for j in range(24)] for (z, cx, cy, rx, ry) in palm_sections]
    parts.append(make_tube_mesh("Palm", prings, True, True, ghost_mat))

    # Thenar muscle pad at thumb base (fleshy natural silhouette matching reference frame_05)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=14, radius=0.027, location=(0.024, -0.010, 0.002))
    thenar = bpy.context.active_object
    thenar.scale = (0.95, 0.82, 1.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(thenar)

    is_pinch = (pose_name == "pinch")

    def cubic_bezier(p0, p1, p2, p3, t):
        mt = 1.0 - t
        return (mt**3) * p0 + 3 * (mt**2) * t * p1 + 3 * mt * (t**2) * p2 + (t**3) * p3

    def add_bezier_finger(name, p0, p1, p2, p3, r_base, r_tip, steps=16):
        pts = [cubic_bezier(Vector(p0), Vector(p1), Vector(p2), Vector(p3), i / float(steps)) for i in range(steps + 1)]
        rads = [r_base + (r_tip - r_base) * (i / float(steps)) ** 0.82 for i in range(steps + 1)]
        rings = []
        for i, c in enumerate(pts):
            tang = (pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            ref = Vector((1, 0, 0)) if abs(tang.x) < 0.85 else Vector((0, 0, 1))
            u = tang.cross(ref).normalized()
            v = tang.cross(u).normalized()
            r = rads[i]
            rings.append([c + u * (r * math.cos(2 * math.pi * j / 14)) + v * (r * 0.94 * math.sin(2 * math.pi * j / 14)) for j in range(14)])
        parts.append(make_tube_mesh(name, rings, True, True, ghost_mat))
        # Rounded fingertip cap sphere for organic human fingertips (zero blunt flat ends!)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=r_tip * 0.98, location=pts[-1])
        cap = bpy.context.active_object
        parts.append(cap)
        return pts[-1]

    if is_pinch:
        # True graceful O-pinch silhouette matching reference frame_05.jpg!
        # Subtle 4 mm pinch gap between rounded tips so voxel remesh keeps clean distinct fingertips right on the ring edge!
        meet = Vector((0.024, -0.080, 0.056))
        thumb_tip = add_bezier_finger(
            "Thumb",
            (0.028, -0.008, 0.004),
            (0.042, -0.036, 0.012),
            (0.034, -0.064, 0.032),
            meet + Vector((0.000, 0.004, -0.010)),
            0.0142, 0.0088,
        )
        index_tip = add_bezier_finger(
            "Index",
            (0.026, -0.002, 0.068),
            (0.028, -0.008, 0.114),
            (0.026, -0.058, 0.112),
            meet + Vector((0.000, -0.002, 0.010)),
            0.0108, 0.0072,
        )
        # Middle, ring, pinky relaxed & slightly lower behind index arch (matches frame_05.jpg)
        add_bezier_finger(
            "Middle",
            (0.006, 0.002, 0.072),
            (0.006, -0.006, 0.118),
            (0.004, -0.054, 0.118),
            (0.003, -0.088, 0.088),
            0.0106, 0.0068,
        )
        add_bezier_finger(
            "Ring",
            (-0.014, 0.001, 0.068),
            (-0.016, -0.006, 0.106),
            (-0.017, -0.046, 0.108),
            (-0.018, -0.074, 0.082),
            0.0098, 0.0062,
        )
        add_bezier_finger(
            "Pinky",
            (-0.032, -0.001, 0.060),
            (-0.036, -0.006, 0.090),
            (-0.038, -0.034, 0.094),
            (-0.038, -0.056, 0.074),
            0.0086, 0.0056,
        )
        pinch_tip = (thumb_tip + index_tip) * 0.5
    else:
        thumb_tip = add_bezier_finger(
            "Thumb",
            (0.028, -0.008, 0.006),
            (0.058, -0.022, 0.024),
            (0.068, -0.036, 0.046),
            (0.062, -0.052, 0.068),
            0.0140, 0.0088,
        )
        index_tip = add_bezier_finger(
            "Index",
            (0.026, -0.002, 0.068),
            (0.030, -0.006, 0.110),
            (0.032, -0.018, 0.140),
            (0.030, -0.034, 0.156),
            0.0108, 0.0070,
        )
        add_bezier_finger(
            "Middle",
            (0.006, 0.002, 0.074),
            (0.006, -0.002, 0.120),
            (0.005, -0.014, 0.154),
            (0.004, -0.030, 0.170),
            0.0106, 0.0068,
        )
        add_bezier_finger(
            "Ring",
            (-0.014, 0.001, 0.070),
            (-0.018, -0.004, 0.112),
            (-0.020, -0.016, 0.142),
            (-0.022, -0.030, 0.156),
            0.0098, 0.0063,
        )
        add_bezier_finger(
            "Pinky",
            (-0.032, -0.001, 0.062),
            (-0.040, -0.006, 0.094),
            (-0.044, -0.016, 0.118),
            (-0.046, -0.028, 0.130),
            0.0086, 0.0056,
        )
        pinch_tip = (thumb_tip + index_tip) * 0.5

    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    hand = bpy.context.active_object
    hand.name = f"GhostHandSeamless_{pose_name}"

    rem = hand.modifiers.new("VoxelRemesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = 0.0022
    rem.use_smooth_shade = True
    sm = hand.modifiers.new("Smooth", 'SMOOTH')
    sm.factor = 0.65
    sm.iterations = 14
    dec = hand.modifiers.new("Optimize", 'DECIMATE')
    dec.ratio = 0.25
    bpy.ops.object.modifier_apply(modifier="VoxelRemesh")
    bpy.ops.object.modifier_apply(modifier="Smooth")
    bpy.ops.object.modifier_apply(modifier="Optimize")
    for p in hand.data.polygons: p.use_smooth = True

    out_path = os.path.join(OUT_DIR, f"ghost_hand_{pose_name}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, use_selection=True, export_format='GLB', export_yup=True, export_apply=True, export_materials='EXPORT')
    print(f"[ghost_hand_{pose_name}] {os.path.getsize(out_path)//1024} KB, verts={len(hand.data.vertices)}, tip={b2g(pinch_tip)}")
    return b2g(pinch_tip)


if __name__ == "__main__":
    build_gendered_mannequin("female")
    tip_open = build_seamless_ghost_hand_pose("open", None)
    tip_pinch = build_seamless_ghost_hand_pose("pinch", None)
    with open(os.path.join(OUT_DIR, "ghost_hand_meta.json"), "w", encoding="utf-8") as f:
        json.dump({"openTip": tip_open, "pinchTip": tip_pinch}, f, indent=2)
