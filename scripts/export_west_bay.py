"""Rebuilds West Bay in a clean background Blender, then writes blender/west_bay.blend and models/west_bay.glb.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/export_west_bay.py
"""
import bpy, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = ROOT + '/scripts/build_west_bay.py'
space = {'__file__': path}
exec(compile(open(path).read(), path, 'exec'), space)
scene = bpy.data.scenes['WestBay']
bpy.context.window.scene = scene
for s in [s for s in bpy.data.scenes if s != scene]: bpy.data.scenes.remove(s)
for d in ('blender', 'models'): os.makedirs(f'{ROOT}/{d}', exist_ok=True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=ROOT + '/blender/west_bay.blend', compress=True)

# The .blend keeps every building separate; the GLB is the city as one mesh plus the horizon,
# with one material: two draw calls. The horizon stays apart because its size would ruin the city's compressed precision.
horizon = scene.objects['WB_Horizon']
meshes = [o for o in scene.objects if o.type == 'MESH' and o != horizon]
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
ob.name = ob.data.name = 'WestBay'
for k in list(ob.keys()): del ob[k]
horizon.select_set(True)
bpy.ops.export_scene.gltf(filepath=ROOT + '/models/west_bay.glb', export_format='GLB', use_selection=True, export_yup=True,
    export_draco_mesh_compression_enable=True, export_draco_position_quantization=16, export_draco_texcoord_quantization=14, export_image_format='WEBP', export_image_quality=85, export_vertex_color='ACTIVE', export_extras=False)
print('RESULT', json.dumps({'tris': space['result']['total'], 'glb_kb': os.path.getsize(ROOT + '/models/west_bay.glb') // 1024, 'blend_kb': os.path.getsize(ROOT + '/blender/west_bay.blend') // 1024}))
