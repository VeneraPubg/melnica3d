"""
Сборка melnica_animated.glb из melnica.blend для веб-превью (three.js).

Запуск:
    blender -b "C:\\Users\\User\\Desktop\\3D models\\melnica.blend" --python export_legacy.py

Что делает:
  1. Перезаписывает анимацию ступицы Mill_Hub: один полный оборот за 20 кадров
     (rotation_euler[1] от -2π к 0, LINEAR), кадры 0…20 при 24 fps.
     В исходном файле там кривые Безье с неравномерной скоростью и лишним полуоборотом.
  2. Экспортирует glTF 2.0 (Actions + Force Sampling) без камер и света.
Результат: melnica_animated.glb рядом со скриптом (или в MELNICA_OUT).
"""

import math
import os
import bpy

OUT = os.environ.get(
    "MELNICA_OUT",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "melnica_animated.glb"),
)
FPS = 24
LOOP_FRAMES = 20  # один оборот = 20 кадров ≈ 0.83 с

scene = bpy.context.scene
scene.render.fps = FPS

# --- 1. равномерное вращение ступицы ---------------------------------------
hub = bpy.data.objects["Mill_Hub"]
hub.rotation_mode = "XYZ"
if hub.animation_data:
    hub.animation_data_clear()

base = hub.rotation_euler.copy()
hub.rotation_euler = (base.x, base.y - 2 * math.pi, base.z)
hub.keyframe_insert("rotation_euler", index=1, frame=0)
hub.rotation_euler = (base.x, base.y, base.z)
hub.keyframe_insert("rotation_euler", index=1, frame=LOOP_FRAMES)

action = hub.animation_data.action
try:
    fcurves = list(action.fcurves)
except AttributeError:  # Blender 5.x: layered actions
    fcurves = [
        fc
        for layer in action.layers
        for strip in layer.strips
        for bag in strip.channelbags
        for fc in bag.fcurves
    ]
for fc in fcurves:
    for key in fc.keyframe_points:
        key.interpolation = "LINEAR"

scene.frame_start = 0
scene.frame_end = LOOP_FRAMES
scene.frame_set(0)

# --- 2. экспорт -------------------------------------------------------------
for ob in [o for o in bpy.data.objects if o.type in {"LIGHT", "CAMERA"}]:
    bpy.data.objects.remove(ob, do_unlink=True)

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=False,
    export_apply=True,
    export_yup=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_force_sampling=True,
    export_frame_step=1,
    export_optimize_animation_size=False,
    export_anim_slide_to_zero=True,
    export_bake_animation=True,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_normals=True,
    export_tangents=False,
    export_texcoords=True,
    export_materials="EXPORT",
    export_skins=False,
    export_morph=False,
)
print("written", OUT, os.path.getsize(OUT))
