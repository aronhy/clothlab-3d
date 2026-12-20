"""Pass 2: High-craft delicate BJD/fashion sculpted face (with 6 glTF Shape Keys),
4 silky VoxelRemeshed + Smooth stylized hairstyles (NO sausage tubes, NO open holes,
high natural hairline!), and exact socket metadata for ClothLab 3D.

Blender coords: X right(+), Y back(+) / front(-Y), Z up(+).
glTF Y-up export maps: (bx, by, bz) -> (bx, bz, -by) -> facing +Z in Three.js.
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets"))
PREVIEW_DIR = "/Users/hy/.gemini/antigravity/brain/616dc1a7-e122-4ed8-a5b7-135645161269/scratch"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def b2g(pt):
    return [round(float(pt[0]), 5), round(float(pt[2]), 5), round(float(-pt[1]), 5)]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def gauss(d, s):
    return math.exp(-((d / s) ** 2))


def smoothstep(e0, e1, x):
    if e0 > e1:
        return 1.0 - smoothstep(e1, e0, x)
    t = max(0.0, min(1.0, (x - e0) / max(1e-7, e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def make_mat(name, color, roughness=0.26, metalness=0.0, coat=0.20):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.18
    return m


# Smooth closed analytic female cranial + face silhouette (matches mannequin neck at z=1.588..1.608)
HEAD_CY = 0.002
HEAD_CZ = 1.704
HEAD_RX = 0.0755
HEAD_RYF = 0.0940
HEAD_RYB = 0.0985
HEAD_RZ_TOP = 0.104
HEAD_RZ_BOT = 0.112


def base_head_point(phi, theta):
    """phi in [0..pi] from crown (0) to neck base (pi); theta in [0..2pi], -pi/2 is front (-Y)."""
    sp, cp = math.sin(phi), math.cos(phi)
    ct, st = math.cos(theta), math.sin(theta)
    # Soft natural egg cranium (narrower gentle jaw below equator, full round top dome!)
    jaw_t = max(0.0, -cp)
    rx = HEAD_RX * (1.0 - 0.18 * (jaw_t ** 1.45))
    ry = (HEAD_RYF if st < 0 else HEAD_RYB) * (1.0 - 0.10 * (jaw_t ** 1.7) * max(0.0, st))
    rz = HEAD_RZ_TOP if cp >= 0 else HEAD_RZ_BOT
    bx = rx * sp * ct
    by = HEAD_CY + ry * sp * st
    bz = HEAD_CZ + rz * cp

    # Blend bottom pole smoothly into the exact neck cylinder of mannequin_female.glb (z=1.588, r=0.041)
    # Wider smooth blend eliminates any horizontal jaw/neck shadow step!
    neck_t = smoothstep(1.636, 1.588, bz)
    if neck_t > 0.0:
        nt = neck_t ** 1.25
        bx = bx * (1.0 - nt) + (0.0408 * ct) * nt
        by = by * (1.0 - nt) + (-0.001 + 0.0418 * st) * nt
        bz = bz * (1.0 - nt) + 1.588 * nt
    return bx, by, bz


def sculpt_face(bx, by, bz):
    """Delicate East-Asian / BJD high-fashion porcelain face — soft button nose, almond sockets, rosebud lips."""
    if by >= 0.015 or bz < 1.596:
        return bx, by, bz
    dist_xz = math.hypot(bx, by - HEAD_CY)
    front_w = max(0.0, -(by - HEAD_CY) / max(0.02, dist_xz))
    fw = front_w ** 1.65
    neck_m = smoothstep(1.598, 1.616, bz)

    # Smooth delicate V-oval cheek/jaw taper (NO hollow pinch!)
    jaw_m = smoothstep(1.700, 1.615, bz) * (front_w ** 0.7) * neck_m
    bx *= 1.0 - 0.088 * (jaw_m ** 1.35)
    # Soft rounded chin forward slightly
    by -= 0.0055 * gauss(bx, 0.025) * gauss(bz - 1.622, 0.017) * fw * neck_m
    if bz < 1.622:
        tuck = smoothstep(1.622, 1.594, bz) * fw
        by += 0.004 * tuck

    # Soft youthful cheeks (avoid hollow shadows under cheekbones!)
    by -= 0.0068 * gauss(abs(bx) - 0.036, 0.021) * gauss(bz - 1.662, 0.024) * (front_w ** 1.0)

    # Gentle almond eye sockets (subtle so glossy eyes nest naturally without sinking!)
    ex = abs(bx) - 0.0275
    by += 0.0046 * gauss(ex, 0.0165) * gauss(bz - 1.693, 0.0120) * fw
    brow_z = 1.714 + 0.0028 * gauss(abs(bx) - 0.028, 0.018)
    by -= 0.0028 * gauss(abs(bx) - 0.027, 0.022) * gauss(bz - brow_z, 0.009) * fw

    # Petite refined button nose (~8mm smooth slope from glabella)
    bridge = 0.0042 * gauss(bx, 0.0085) * gauss(bz - 1.683, 0.019) * (front_w ** 2)
    tip = 0.0082 * gauss(bx, 0.0095) * gauss(bz - 1.663, 0.0110) * (front_w ** 2)
    alae = 0.0034 * gauss(abs(bx) - 0.0110, 0.0070) * gauss(bz - 1.660, 0.0070) * (front_w ** 2)
    subn = -0.0014 * gauss(bx, 0.010) * gauss(bz - 1.652, 0.0055) * (front_w ** 2)
    by -= (bridge + tip + alae + subn)

    # Delicate sculpted rosebud lips
    upper_lip = 0.0038 * gauss(bx, 0.0150) * gauss(bz - (1.6415 + 0.0010 * gauss(abs(bx) - 0.0055, 0.004) - 0.0008 * gauss(bx, 0.003)), 0.0044) * (front_w ** 2)
    lip_seam = -0.0016 * gauss(bx, 0.0158) * gauss(bz - 1.6368, 0.0022) * (front_w ** 2)
    lower_lip = 0.0046 * gauss(bx, 0.0138) * gauss(bz - 1.6315, 0.0052) * (front_w ** 2)
    mento = -0.0016 * gauss(bx, 0.014) * gauss(bz - 1.6245, 0.0055) * (front_w ** 2)
    by -= (upper_lip + lip_seam + lower_lip + mento)

    return bx, by, bz


def build_sculpted_head_glb():
    clear_scene()
    mat = make_mat("SculptHead", (0.94, 0.946, 0.956), roughness=0.25, coat=0.22)

    n_phi = 52
    n_theta = 72
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Top apex vertex (completely smooth rounded dome!)
    apex_pt = Vector((0.0, HEAD_CY, HEAD_CZ + HEAD_RZ_TOP))
    v_apex = bm.verts.new(apex_pt)

    vrings = []
    for i in range(1, n_phi):
        t = i / n_phi
        phi = t * (math.pi * 0.89)  # stops smoothly right into neck base (z=1.588)
        ring = []
        for j in range(n_theta):
            theta = 2.0 * math.pi * j / n_theta
            bx, by, bz = base_head_point(phi, theta)
            bx, by, bz = sculpt_face(bx, by, bz)
            # Subtle graceful ears tucked cleanly on sides
            ct, st = math.cos(theta), math.sin(theta)
            if abs(ct) > 0.78 and 1.656 < bz < 1.712 and abs(st) < 0.42:
                s_sign = 1.0 if ct >= 0 else -1.0
                ear_w = gauss(bz - 1.682, 0.018) * gauss(st - 0.14, 0.14) * smoothstep(0.78, 0.96, abs(ct))
                bx += s_sign * 0.0095 * ear_w
                by += 0.0035 * ear_w
            ring.append(bm.verts.new(Vector((bx, by, bz))))
        vrings.append(ring)

    # Top fan cap
    for j in range(n_theta):
        jn = (j + 1) % n_theta
        f = bm.faces.new((v_apex, vrings[0][jn], vrings[0][j]))
        for loop in f.loops:
            vx, vy, vz = loop.vert.co
            u = 0.5 + math.atan2(vx, -vy) / (2.0 * math.pi)
            vv = (vz - 1.588) / 0.220
            loop[uv_layer].uv = (u, vv)

    # Body quads
    for i in range(len(vrings) - 1):
        r0, r1 = vrings[i], vrings[i + 1]
        for j in range(n_theta):
            jn = (j + 1) % n_theta
            f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            for loop in f.loops:
                vx, vy, vz = loop.vert.co
                u = 0.5 + math.atan2(vx, -vy) / (2.0 * math.pi)
                vv = (vz - 1.588) / 0.220
                loop[uv_layer].uv = (u, vv)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("SculptHeadMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("SculptHead", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True

    # Smooth subdivision level 1 + apply? No, keep vertex count compact and crisp (~3.7k verts) with Shape Keys!
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_slim = obj.shape_key_add(name="slimFace", from_mix=False)
    sk_chin = obj.shape_key_add(name="chinSharp", from_mix=False)
    sk_cheek = obj.shape_key_add(name="cheekFull", from_mix=False)
    sk_nose = obj.shape_key_add(name="noseHeight", from_mix=False)
    sk_lip = obj.shape_key_add(name="lipFull", from_mix=False)
    sk_brow = obj.shape_key_add(name="browArch", from_mix=False)

    for idx, v in enumerate(mesh.vertices):
        x, y, z = v.co.x, v.co.y, v.co.z
        front_w = max(0.0, -(y - HEAD_CY) / max(0.02, math.hypot(x, y - HEAD_CY)))
        neck_m = smoothstep(1.596, 1.618, z)
        side_s = 1.0 if x >= 0 else -1.0

        w_slim = gauss(z - 1.648, 0.036) * neck_m * min(1.0, abs(x) / 0.042)
        sk_slim.data[idx].co = Vector((x * (1.0 - 0.14 * w_slim), y + 0.002 * w_slim * front_w, z))

        w_chin = gauss(x, 0.026) * gauss(z - 1.618, 0.019) * (front_w ** 1.3) * neck_m
        sk_chin.data[idx].co = Vector((x * (1.0 - 0.16 * w_chin), y - 0.007 * w_chin, z - 0.011 * w_chin))

        w_chk = gauss(abs(x) - 0.038, 0.019) * gauss(z - 1.666, 0.022) * (front_w ** 0.9) * neck_m
        sk_cheek.data[idx].co = Vector((x + side_s * 0.0085 * w_chk, y - 0.0068 * w_chk, z + 0.001 * w_chk))

        w_br = gauss(x, 0.009) * gauss(z - 1.682, 0.020) * (front_w ** 2)
        w_tip = gauss(x, 0.010) * gauss(z - 1.663, 0.011) * (front_w ** 2)
        sk_nose.data[idx].co = Vector((x * (1.0 - 0.05 * w_tip), y - (0.0055 * w_br + 0.0080 * w_tip), z))

        w_lu = gauss(x, 0.015) * gauss(z - 1.6412, 0.005) * (front_w ** 2)
        w_ll = gauss(x, 0.014) * gauss(z - 1.6315, 0.006) * (front_w ** 2)
        sk_lip.data[idx].co = Vector((x, y - (0.0045 * w_lu + 0.0055 * w_ll), z + (0.0018 * w_lu - 0.0022 * w_ll)))

        w_brow = gauss(abs(x) - 0.028, 0.018) * gauss(z - 1.714, 0.011) * (front_w ** 1.4)
        sk_brow.data[idx].co = Vector((x, y - 0.0015 * w_brow, z + 0.0065 * w_brow))

    out_path = os.path.join(OUT_DIR, "face_sculpt.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_morph=True,
        export_morph_normal=True,
        export_apply=False,
        export_yup=True,
    )

    # Exact eye socket surface center (ray-sample our exact sculpt function at x=0.0275, z=1.693)
    phi_e = math.acos(max(-0.99, min(0.99, (1.693 - HEAD_CZ) / HEAD_RZ_BOT)))
    sin_p = math.sin(phi_e)
    ct_e = max(-0.99, min(0.99, 0.0275 / (HEAD_RX * sin_p)))
    theta_e = -math.acos(ct_e)  # front (-Y)
    ex, ey, ez = sculpt_face(*base_head_point(phi_e, theta_e))

    # Also exact nose tip / lip center for verification
    meta = {
        "eyeSocketRight": b2g((ex, ey + 0.0022, ez)),
        "eyeSocketLeft": b2g((-ex, ey + 0.0022, ez)),
        "eyeSurfaceZ": round(-ey, 5),
        "browCenterY": 1.714,
        "lipCenterY": 1.637,
        "headPivot": b2g((0.0, HEAD_CY, HEAD_CZ)),
        "headMinY": 1.588,
        "headMaxY": 1.808,
        "shapeKeys": ["slimFace", "chinSharp", "cheekFull", "noseHeight", "lipFull", "browArch"],
    }
    with open(os.path.join(OUT_DIR, "avatar_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print(f"EXPORTED {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")
    print("AVATAR_META:", json.dumps(meta))
    return out_path, meta


def make_smooth_dome_obj(name, scale_xyz=(1.06, 1.07, 1.11), loc=(0.0, 0.007, 1.723), cut_front_z=1.734, cut_back_z=1.608):
    """Create a closed lush sculpted hair dome completely enveloping cranium with zero parting gap."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=44, ring_count=32, radius=0.088, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    for v in obj.data.vertices:
        x = v.co.x * scale_xyz[0]
        y = v.co.y * scale_xyz[1]
        z = v.co.z * scale_xyz[2]
        wz = loc[2] + z
        if y < 0.012:
            side_arch = math.cos(min(math.pi * 0.5, abs(x) / 0.072 * 1.15))
            target_low = cut_front_z - 0.036 * (1.0 - side_arch)
            if wz < target_low:
                z += (target_low - wz) * 0.96
                y += 0.010 * smoothstep(target_low, target_low - 0.05, wz)
        elif wz < cut_back_z:
            z = (cut_back_z - loc[2]) + (wz - cut_back_z) * 0.16
        v.co = Vector((x, y, z))
    return obj


def make_strand_obj(name, pts, widths, thicknesses, seg_ring=14):
    """Smooth almond-section tapered hair lock object (subdivided smoothly)."""
    bm = bmesh.new()
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        tang = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        rad = Vector((p.x, p.y - 0.004, 0.0))
        rad = rad.normalized() if rad.length > 1e-4 else Vector((0, -1, 0))
        side = tang.cross(rad)
        side = side.normalized() if side.length > 1e-4 else tang.cross(Vector((1, 0, 0))).normalized()
        out_n = side.cross(tang).normalized()
        w, th = widths[i], thicknesses[i]
        ring = []
        for j in range(seg_ring):
            a = 2.0 * math.pi * j / seg_ring
            ring.append(bm.verts.new(p + side * (math.cos(a) * w) + out_n * (math.sin(a) * th)))
        rings.append(ring)
    for i in range(n - 1):
        for j in range(seg_ring):
            jn = (j + 1) % seg_ring
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
    # Smooth closed rounded tips
    for end_ring, rev in [(rings[0], True), (rings[-1], False)]:
        c = sum((v.co for v in end_ring), Vector()) / seg_ring
        cv = bm.verts.new(c)
        for j in range(seg_ring):
            jn = (j + 1) % seg_ring
            bm.faces.new((end_ring[jn], end_ring[j], cv) if rev else (end_ring[j], end_ring[jn], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def remesh_smooth_and_export(name, parts, voxel=0.0028, smooth_iters=10, color=(0.08, 0.085, 0.105)):
    """Join parts -> VoxelRemesh -> Smooth -> gentle Decimate -> crisp silky stylized hair GLB!"""
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    hair = bpy.context.active_object
    hair.name = name

    rm = hair.modifiers.new("Remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = voxel
    rm.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rm.name)

    sm = hair.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.55
    sm.iterations = smooth_iters
    bpy.ops.object.modifier_apply(modifier=sm.name)

    # Keep GLB super lean (~150-280 KB) while staying razor-smooth
    dec = hair.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.34
    bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in hair.data.polygons:
        p.use_smooth = True
    hair.data.materials.append(make_mat("HairMat", color, roughness=0.30, metalness=0.08, coat=0.45))

    out_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", use_selection=True, export_yup=True)
    print(f"EXPORTED {out_path} ({os.path.getsize(out_path)/1024:.1f} KB, verts={len(hair.data.vertices)})")
    return out_path


def make_curtain_bangs(length=0.076, spread=0.068, z_start=1.778, y_front=-0.074):
    """Sleek wispy parted curtain bangs seamlessly rooted inside the dome & hugging temples."""
    objs = []
    for side in (-1, 1):
        for k in range(3):
            pts, ws, ts = [], [], []
            for i in range(14):
                t = i / 13.0
                z = z_start - (length + 0.022 * k) * (t ** 1.06)
                dz = max(-0.92, min(0.92, (z - HEAD_CZ) / (HEAD_RZ_TOP if z >= HEAD_CZ else HEAD_RZ_BOT)))
                r_lat = math.sqrt(max(0.06, 1.0 - dz * dz))
                ang = (-0.50 + side * (0.02 + 0.065 * k + (0.28 + 0.05 * k) * (t ** 0.95))) * math.pi
                # Root t=0 tucked INSIDE dome (r_off=-0.004), sweeping cleanly forward (+0.013) then back
                r_off = -0.004 + 0.016 * math.sin(t * math.pi * 0.85)
                x = math.cos(ang) * (HEAD_RX * r_lat + r_off)
                y = HEAD_CY + math.sin(ang) * (HEAD_RYF * r_lat + r_off)
                pts.append(Vector((x, y, z)))
                root_t = smoothstep(0.0, 0.30, t)
                tip_t = 1.0 - 0.82 * (t ** 1.75)
                ws.append(0.016 * (0.35 + 0.65 * root_t) * tip_t)
                ts.append(0.009 * (0.35 + 0.65 * root_t) * tip_t)
            objs.append(make_strand_obj(f"Bang_{side}_{k}", pts, ws, ts))
    return objs


def build_hair_bob():
    clear_scene()
    parts = [make_smooth_dome_obj("BobDome", (1.07, 1.07, 1.11), (0.0, 0.008, 1.723), cut_front_z=1.734, cut_back_z=1.610)]
    for k in range(24):
        u = k / 23.0
        ang = -0.15 * math.pi + u * 1.30 * math.pi
        is_side = (ang < 0.14 * math.pi) or (ang > 0.86 * math.pi)
        pts, ws, ts = [], [], []
        z_end = 1.568 if is_side else 1.556
        for i in range(16):
            t = i / 15.0
            z = 1.758 + (z_end - 1.758) * t
            # Root tucked neatly INSIDE dome -> gentle flare over ears -> graceful tuck under chin!
            flare = 0.070 + 0.032 * smoothstep(0.0, 0.42, t) - (0.022 * (t ** 2.4) if is_side else 0.012 * (t ** 2.2))
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * flare
            y = 0.014 + sa * (flare * (1.10 if sa > 0 else 0.96))
            pts.append(Vector((x, y, z)))
            root_t = smoothstep(0.0, 0.28, t)
            ws.append(0.028 * (0.45 + 0.55 * root_t) * (1.0 - 0.50 * (t ** 2.6)))
            ts.append(0.015 * (0.40 + 0.60 * root_t) * (1.0 - 0.42 * (t ** 2.3)))
        parts.append(make_strand_obj(f"BobLock_{k}", pts, ws, ts))
    parts.extend(make_curtain_bangs(length=0.072, spread=0.068, z_start=1.778))
    return remesh_smooth_and_export("hair_bob", parts, voxel=0.0032, smooth_iters=14)


def build_hair_ponytail():
    clear_scene()
    parts = [make_smooth_dome_obj("PonyDome", (1.04, 1.06, 1.10), (0.0, 0.006, 1.723), cut_front_z=1.736, cut_back_z=1.610)]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.026, location=(0.0, 0.104, 1.760))
    cuff = bpy.context.active_object
    cuff.scale = (1.18, 0.85, 1.05)
    parts.append(cuff)

    for k in range(7):
        u = (k / 6.0) - 0.5
        pts, ws, ts = [], [], []
        for i in range(18):
            t = i / 17.0
            z = 1.764 + 0.056 * math.sin(min(1.0, t * 2.1) * math.pi * 0.65) - 0.42 * (t ** 1.55)
            y = 0.108 + 0.108 * (t ** 0.72) + 0.018 * math.sin(t * math.pi * 1.8)
            x = u * (0.012 + 0.062 * math.sin(t * math.pi * 0.85))
            pts.append(Vector((x, y, z)))
            env = (0.72 + 0.52 * math.sin(t * math.pi * 0.82)) * (1.0 - 0.86 * (t ** 2.1))
            ws.append(0.032 * env * (1.0 - 0.25 * abs(u)))
            ts.append(0.020 * env)
        parts.append(make_strand_obj(f"PonyPlume_{k}", pts, ws, ts))

    parts.extend(make_curtain_bangs(length=0.066, spread=0.062, z_start=1.778))
    return remesh_smooth_and_export("hair_ponytail", parts, voxel=0.0032, smooth_iters=14)


def build_hair_waves():
    clear_scene()
    parts = [make_smooth_dome_obj("WaveDome", (1.08, 1.08, 1.11), (0.0, 0.008, 1.723), cut_front_z=1.734, cut_back_z=1.608)]
    # Wider overlapping continuous S-wave sheet with soft tapered V-ends (NO comb-teeth gaps!)
    for k in range(26):
        u = k / 25.0
        ang = -0.13 * math.pi + u * 1.26 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        pts, ws, ts = [], [], []
        # Natural V-shape longer in center back, shorter near sides!
        v_len = 0.08 * math.sin(u * math.pi)
        z_end = 1.320 - v_len + 0.018 * math.sin(u * math.pi * 5.0)
        for i in range(24):
            t = i / 23.0
            z = 1.758 + (z_end - 1.758) * t
            sh_flare = smoothstep(0.24, 0.72, t)
            root_in = smoothstep(0.0, 0.24, t)
            rx = 0.068 + 0.028 * root_in + 0.072 * sh_flare
            ry_f = 0.070 + 0.028 * root_in + 0.045 * sh_flare
            wave_x = 0.014 * math.sin(t * math.pi * 2.8 + k * 0.35) * (t ** 0.9)
            wave_y = 0.010 * math.cos(t * math.pi * 2.6 + k * 0.35) * (t ** 0.9)
            x = ca * rx + wave_x
            y = 0.016 + sa * ry_f + 0.082 * sh_flare + wave_y
            pts.append(Vector((x, y, z)))
            env = (0.45 + 0.55 * root_in) * (1.0 - 0.55 * (t ** 3.2))
            ws.append(0.036 * env)
            ts.append(0.019 * env)
        parts.append(make_strand_obj(f"WaveLock_{k}", pts, ws, ts))
    parts.extend(make_curtain_bangs(length=0.086, spread=0.072, z_start=1.778))
    return remesh_smooth_and_export("hair_waves", parts, voxel=0.0036, smooth_iters=14)


def build_hair_bun():
    clear_scene()
    parts = [make_smooth_dome_obj("BunDome", (1.05, 1.09, 1.12), (0.0, 0.012, 1.720), cut_front_z=1.736, cut_back_z=1.608)]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=20, radius=0.058, location=(0.0, 0.082, 1.812))
    bun = bpy.context.active_object
    bun.scale = (1.14, 1.00, 0.94)
    parts.append(bun)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.018, location=(0.0, 0.084, 1.790), rotation=(math.radians(32), 0, 0))
    parts.append(bpy.context.active_object)
    # Extra back-crown filler sphere directly below the bun so zero scalp peeks from rear view!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.072, location=(0.0, 0.036, 1.748))
    filler = bpy.context.active_object
    filler.scale = (1.06, 1.02, 0.92)
    parts.append(filler)
    for side in (-1, 1):
        pts, ws, ts = [], [], []
        for i in range(12):
            t = i / 11.0
            x = side * (0.072 + 0.006 * math.sin(t * math.pi))
            y = -0.040 - 0.022 * math.sin(t * math.pi * 0.72)
            z = 1.738 - 0.122 * t
            pts.append(Vector((x, y, z)))
            ws.append(0.010 * (0.4 + 0.6 * smoothstep(0.0, 0.25, t)) * (1.0 - 0.72 * (t ** 1.6)))
            ts.append(0.0065 * (1.0 - 0.55 * (t ** 1.6)))
        parts.append(make_strand_obj(f"BunWisp_{side}", pts, ws, ts))
    parts.extend(make_curtain_bangs(length=0.064, spread=0.060, z_start=1.778))
    return remesh_smooth_and_export("hair_bun", parts, voxel=0.0030, smooth_iters=14)


def add_preview_face_features(meta):
    """Temporary glossy eyes only (lip/blush/brows painted cleanly via Three.js texture at runtime!)."""
    eye_m = make_mat("PrevEye", (0.14, 0.11, 0.10), roughness=0.04, coat=1.0)
    for k in ("eyeSocketLeft", "eyeSocketRight"):
        gx, gy, gz = meta[k]
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.0110, location=(gx, -gz, gy))
        e = bpy.context.active_object
        e.scale = (1.20, 0.65, 0.85)
        e.data.materials.append(eye_m)


def render_preview_sheet(head_glb, hair_glbs, meta):
    for label, hair_glb in [("face_front", None), ("face_3q", None)] + [(os.path.basename(g).replace(".glb", ""), g) for g in hair_glbs]:
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=head_glb)
        if hair_glb:
            bpy.ops.import_scene.gltf(filepath=hair_glb)
        add_preview_face_features(meta)

        bpy.ops.object.light_add(type="AREA", location=(0.6, -0.9, 2.0))
        l1 = bpy.context.active_object; l1.data.energy = 80; l1.data.size = 0.85
        bpy.ops.object.light_add(type="AREA", location=(-0.7, -0.5, 1.7))
        l2 = bpy.context.active_object; l2.data.energy = 32; l2.data.size = 0.85; l2.data.color = (0.86, 0.92, 1.0)
        bpy.ops.object.light_add(type="AREA", location=(0.0, 0.9, 1.9))
        l3 = bpy.context.active_object; l3.data.energy = 42; l3.data.size = 0.8

        cam_loc = (0.0, -0.56, 1.70)
        if label == "face_3q":
            cam_loc = (0.42, -0.44, 1.71)
        elif label == "hair_bob":
            cam_loc = (0.34, -0.52, 1.71)
        elif label == "hair_ponytail":
            cam_loc = (0.68, 0.25, 1.66)
        elif label == "hair_waves":
            cam_loc = (0.46, -0.76, 1.56)
        elif label == "hair_bun":
            cam_loc = (0.38, -0.46, 1.73)
        tgt = Vector((0.0, 0.0, 1.69 if label != "hair_waves" else 1.54))

        bpy.ops.object.camera_add(location=cam_loc)
        cam = bpy.context.active_object
        cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 58
        bpy.context.scene.camera = cam

        world = bpy.data.worlds.new("W")
        world.use_nodes = True
        world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.28, 0.34, 0.38, 1.0)
        bpy.context.scene.world = world

        scene = bpy.context.scene
        engines = [e.identifier for e in scene.bl_rna.properties["render"].fixed_type.properties["engine"].enum_items]
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
        scene.render.resolution_x = 420
        scene.render.resolution_y = 420
        out_png = os.path.join(PREVIEW_DIR, f"av_{label}.png")
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    if "--bun-only" in os.sys.argv:
        bun_glb = build_hair_bun()
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, "face_sculpt.glb"))
        bpy.ops.import_scene.gltf(filepath=bun_glb)
        bpy.ops.object.light_add(type="AREA", location=(0.4, 0.9, 2.0))
        l1 = bpy.context.active_object; l1.data.energy = 80; l1.data.size = 0.85
        bpy.ops.object.light_add(type="AREA", location=(-0.5, 0.6, 1.6))
        l2 = bpy.context.active_object; l2.data.energy = 38; l2.data.size = 0.8
        bpy.ops.object.camera_add(location=(0.12, 0.56, 1.76))
        cam = bpy.context.active_object
        cam.rotation_euler = (Vector((0.0, 0.0, 1.71)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 52
        bpy.context.scene.camera = cam
        world = bpy.data.worlds.new("W"); world.use_nodes = True
        world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.28, 0.34, 0.38, 1.0)
        bpy.context.scene.world = world
        scene = bpy.context.scene
        engines = [e.identifier for e in scene.bl_rna.properties["render"].fixed_type.properties["engine"].enum_items]
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
        scene.render.resolution_x = 420; scene.render.resolution_y = 420
        scene.render.filepath = os.path.join(PREVIEW_DIR, "av_hair_bun_back.png")
        bpy.ops.render.render(write_still=True)
    else:
        head_glb, meta = build_sculpted_head_glb()
        if "--head-only" not in os.sys.argv:
            hairs = [build_hair_bob(), build_hair_ponytail(), build_hair_waves(), build_hair_bun()]
            render_preview_sheet(head_glb, hairs, meta)
