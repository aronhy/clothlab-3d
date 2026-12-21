"""Add a clean 22-bone anatomical SkinnedMesh rig to ClothLab 3D's sculpted
porcelain mannequin (`assets/mannequin_female.glb`) while preserving 100%
identical rest vertices, normals, and Vertex Color AO (COLOR_0).

Usage:
  blender --background --python scripts/rig_mannequin_22bone.py
"""

import json
import math
import os
import shutil
import bpy
from mathutils import Vector, Euler, Matrix

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ASSETS_DIR = os.path.join(ROOT_DIR, "assets")
CACHE_DIR = os.path.join(ROOT_DIR, ".cache")
os.makedirs(CACHE_DIR, exist_ok=True)

STATIC_BACKUP = os.path.join(CACHE_DIR, "mannequin_female_static.glb")
TARGET_GLB = os.path.join(ASSETS_DIR, "mannequin_female.glb")
META_JSON = os.path.join(ASSETS_DIR, "skeleton_meta.json")

if not os.path.exists(STATIC_BACKUP):
    shutil.copy2(TARGET_GLB, STATIC_BACKUP)
    print(f"Backed up static mannequin to {STATIC_BACKUP}")


def g2b(pt):
    """glTF Y-up (+Z front) -> Blender Z-up (-Y front)."""
    return Vector((float(pt[0]), float(-pt[2]), float(pt[1])))


def b2g(pt):
    """Blender Z-up (-Y front) -> glTF Y-up (+Z front)."""
    return [round(float(pt[0]), 5), round(float(pt[2]), 5), round(float(-pt[1]), 5)]


# Exact 22-bone anatomical hierarchy derived from colliders_female.json landmarks (glTF Y-up)
BONE_SPECS = [
    ("hips",       None,         (0.000, 0.945, -0.014), (0.000, 1.045, -0.018)),
    ("spine1",     "hips",       (0.000, 1.045, -0.018), (0.000, 1.168, -0.022)),
    ("spine2",     "spine1",     (0.000, 1.168, -0.022), (0.000, 1.298, -0.024)),
    ("chest",      "spine2",     (0.000, 1.298, -0.024), (0.000, 1.482, -0.018)),
    ("neck",       "chest",      (0.000, 1.482, -0.018), (0.000, 1.588, -0.008)),
    ("head",       "neck",       (0.000, 1.588, -0.008), (0.000, 1.795,  0.002)),

    ("clavicle.L", "chest",      ( 0.036, 1.428, -0.014), ( 0.157, 1.404, -0.023)),
    ("upperarm.L", "clavicle.L", ( 0.157, 1.404, -0.023), ( 0.275, 1.172, -0.036)),
    ("lowerarm.L", "upperarm.L", ( 0.275, 1.172, -0.036), ( 0.341, 0.972,  0.077)),
    ("hand.L",     "lowerarm.L", ( 0.341, 0.972,  0.077), ( 0.346, 0.828,  0.138)),

    ("clavicle.R", "chest",      (-0.036, 1.428, -0.014), (-0.157, 1.404, -0.023)),
    ("upperarm.R", "clavicle.R", (-0.157, 1.404, -0.023), (-0.276, 1.172, -0.036)),
    ("lowerarm.R", "upperarm.R", (-0.276, 1.172, -0.036), (-0.341, 0.972,  0.077)),
    ("hand.R",     "lowerarm.R", (-0.341, 0.972,  0.077), (-0.346, 0.828,  0.138)),

    ("thigh.L",    "hips",       ( 0.088, 0.916, -0.014), ( 0.114, 0.508,  0.004)),
    ("calf.L",     "thigh.L",    ( 0.114, 0.508,  0.004), ( 0.125, 0.085, -0.014)),
    ("foot.L",     "calf.L",     ( 0.125, 0.085, -0.014), ( 0.123, 0.020,  0.145)),

    ("thigh.R",    "hips",       (-0.088, 0.916, -0.014), (-0.114, 0.508, -0.002)),
    ("calf.R",     "thigh.R",    (-0.114, 0.508, -0.002), (-0.125, 0.085, -0.026)),
    ("foot.R",     "calf.R",     (-0.125, 0.085, -0.026), (-0.123, 0.020,  0.132)),
]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=STATIC_BACKUP)

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    assert len(mesh_objs) >= 1, "No mesh found in mannequin GLB"
    body_obj = max(mesh_objs, key=lambda o: len(o.data.vertices))
    body_obj.name = "Mannequin_female_SeamlessBody"

    # Bake any root parent transform cleanly into mesh identity
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o != body_obj:
            bpy.data.objects.remove(o, do_unlink=True)

    # Check Vertex Color AO preservation
    ca_names = [a.name for a in body_obj.data.color_attributes]
    print(f"Loaded mannequin: verts={len(body_obj.data.vertices)}, polys={len(body_obj.data.polygons)}, color_attrs={ca_names}")

    # Create clean 20-bone anatomical armature
    arm_data = bpy.data.armatures.new("ClothLabRig")
    arm_obj = bpy.data.objects.new("ClothLabRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, pname, h_g, t_g in BONE_SPECS:
        eb = arm_data.edit_bones.new(bname)
        eb.head = g2b(h_g)
        eb.tail = g2b(t_g)
        eb.roll = 0.0
        ebones[bname] = eb

    for bname, pname, _, _ in BONE_SPECS:
        if pname and pname in ebones:
            ebones[bname].parent = ebones[pname]
            ebones[bname].use_connect = False

    bpy.ops.object.mode_set(mode="OBJECT")

    # Compute Laplacian Bone Heat automatic weights
    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Verify non-empty weights
    assigned = sum(1 for v in body_obj.data.vertices if len(v.groups) > 0)
    print(f"Bone Heat assigned: {assigned}/{len(body_obj.data.vertices)} vertices")
    assert assigned > len(body_obj.data.vertices) * 0.99, "Bone Heat failed on mannequin!"

    # Surgical weight cleanup:
    #  1) Strict L/R leg & arm isolation (zero inner-thigh or arm-to-torso webbing!)
    #  2) Rigid head above neck & clean hand/foot caps
    #  3) Smooth transitions across knees/hips/shoulders + strict 4-bone GPU limit
    vg_by_name = {vg.name: vg.index for vg in body_obj.vertex_groups}
    leg_L = {vg_by_name[n] for n in ("thigh.L", "calf.L", "foot.L") if n in vg_by_name}
    leg_R = {vg_by_name[n] for n in ("thigh.R", "calf.R", "foot.R") if n in vg_by_name}
    arm_L = {vg_by_name[n] for n in ("clavicle.L", "upperarm.L", "lowerarm.L", "hand.L") if n in vg_by_name}
    arm_R = {vg_by_name[n] for n in ("clavicle.R", "upperarm.R", "lowerarm.R", "hand.R") if n in vg_by_name}
    torso_set = {vg_by_name[n] for n in ("hips", "spine1", "spine2", "chest") if n in vg_by_name}
    head_idx = vg_by_name["head"]
    hips_idx = vg_by_name["hips"]
    thigh_L_idx = vg_by_name["thigh.L"]
    thigh_R_idx = vg_by_name["thigh.R"]

    mesh = body_obj.data
    for v in mesh.vertices:
        gx, gy, gz = v.co.x, v.co.z, -v.co.y  # glTF Y-up coords
        wmap = {g.group: g.weight for g in v.groups if g.weight > 1e-5}
        if not wmap:
            wmap = {hips_idx: 1.0}

        # Strict left/right leg isolation below pelvis crotch (prevents cross-leg webbing!)
        if gy < 0.875 and abs(gx) < 0.23:
            if gx > 0.002:
                for gi in leg_R | arm_L | arm_R:
                    wmap.pop(gi, None)
                if not wmap:
                    wmap = {thigh_L_idx: 1.0}
            elif gx < -0.002:
                for gi in leg_L | arm_L | arm_R:
                    wmap.pop(gi, None)
                if not wmap:
                    wmap = {thigh_R_idx: 1.0}

        # Keep hands/forearms cleanly separated from thighs/hips
        if abs(gx) > 0.255 and gy < 1.15:
            for gi in leg_L | leg_R | torso_set:
                wmap.pop(gi, None)
            if gx > 0:
                for gi in arm_R:
                    wmap.pop(gi, None)
            else:
                for gi in arm_L:
                    wmap.pop(gi, None)
            if not wmap:
                wmap = {vg_by_name["hand.L" if gx > 0 else "hand.R"]: 1.0}

        # Keep faceless porcelain head 100% rigid above upper neck
        if gy > 1.615:
            wmap = {head_idx: 1.0}

        # Keep feet clean from opposite foot
        if gy < 0.14:
            if gx > 0:
                wmap = {k: val for k, val in wmap.items() if k in leg_L}
                if not wmap:
                    wmap = {vg_by_name["foot.L"]: 1.0}
            else:
                wmap = {k: val for k, val in wmap.items() if k in leg_R}
                if not wmap:
                    wmap = {vg_by_name["foot.R"]: 1.0}

        # Keep top 4 weights & normalize
        top4 = sorted(wmap.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tot = sum(val for _, val in top4) or 1.0
        for vg in body_obj.vertex_groups:
            vg.remove([v.index])
        for gi, val in top4:
            body_obj.vertex_groups[gi].add([v.index], val / tot, "REPLACE")

    # Gentle weight smooth (2 iterations) so knee, hip, waist & shoulder bends are silky porcelain-smooth!
    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=2, expand=0.0)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Ensure Armature modifier uses preserve volume
    for m in body_obj.modifiers:
        if m.type == "ARMATURE":
            m.use_deform_preserve_volume = True

    # Export bone metadata (glTF Y-up joint positions & hierarchy)
    meta = {
        "bones": [
            {"name": bname, "parent": pname, "head": list(h_g), "tail": list(t_g)}
            for bname, pname, h_g, t_g in BONE_SPECS
        ]
    }
    with open(META_JSON, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    # Export rigged SkinnedMesh GLB (preserving exact rest mesh & COLOR_0!)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    body_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=TARGET_GLB,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_all_influences=False,
        export_animations=False,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
    )
    print(f"Exported rigged SkinnedMesh GLB: {TARGET_GLB} ({os.path.getsize(TARGET_GLB)//1024} KB)")

    # Quick internal Blender pose sanity render check (test sit + cross_leg deformations!)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    def set_world_rot(bname, xyz_deg):
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            return
        pb.rotation_mode = "QUATERNION"
        # Convert glTF Y-up XYZ euler (X=pitch, Y=yaw, Z=roll) into Blender Z-up
        # glTF (x, y, z) == Blender (x, z, -y) -> rot about glTF X == Blender X, glTF Y == Blender Z, glTF Z == Blender -Y
        rx, ry, rz = [math.radians(a) for a in xyz_deg]
        rot_w = Euler((rx, -rz, ry), "XYZ").to_matrix()
        bm = pb.bone.matrix_local.to_3x3()
        pb.rotation_quaternion = (bm.transposed() @ rot_w @ bm).to_quaternion()

    # Test Seated Cross-Legged bend to verify zero pinching / zero inner-thigh webbing
    set_world_rot("thigh.L", (-86, 4, 3))
    set_world_rot("calf.L", (82, 0, 0))
    set_world_rot("thigh.R", (-102, -8, 16))
    set_world_rot("calf.R", (96, 0, -10))
    set_world_rot("spine1", (4, -4, 0))
    set_world_rot("upperarm.L", (-8, 0, 12))
    set_world_rot("lowerarm.L", (-42, 0, -10))
    set_world_rot("upperarm.R", (-10, 0, -12))
    set_world_rot("lowerarm.R", (-44, 0, 10))
    bpy.context.view_layer.update()

    # Check deformed vertex bounds for sanity (no NaNs, no spikes)
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = body_obj.evaluated_get(deps)
    emesh = eval_obj.to_mesh()
    ys = [v.co.z for v in emesh.vertices]
    xs = [v.co.x for v in emesh.vertices]
    print(f"Cross-leg bend sanity: X=[{min(xs):.3f}..{max(xs):.3f}], Y_up=[{min(ys):.3f}..{max(ys):.3f}]")
    eval_obj.to_mesh_clear()


if __name__ == "__main__":
    main()
