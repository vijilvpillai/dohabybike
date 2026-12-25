"""Exports the landmarks of a district for the game (read by js/landmarks.js): West Bay to models/landmarks.glb,
or models/<name>-landmarks.glb with " -- msheireb", " -- pearl", " -- lusail", " -- airport", " -- aspire", " -- katara", " -- old-doha-port" " -- qatar-airways" or " -- museums" at the end of the command.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/export_game_landmarks.py

The shapes are the ones in the build_*.py scripts. The game draws them with its own facade shader, so instead of the
atlas each corner carries: uv = bays along and storeys up, uv1 = facade style and seed, uv2 = storeys in the building
and red, uv3 = green and blue (linear). Colour travels as uv because the exporter drops vertex colours without a material.
Metres from the district's origin, ground at 0. Each object is named after the OpenStreetMap building it replaces.
"""
import bpy, json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = ROOT + '/scripts/build_west_bay.py'
S = {'__file__': path, 'BUILD': False}
exec(compile(open(path).read(), path, 'exec'), S)
S['LAND'] = 0
PLAIN, GLASS, BANDED, CANOPY = 0, 1, 3, 4   # as in js/city-buildings.js
STONE, TEAL = (.62, .52, .38), (.035, .09, .13)
# object: (replaces, style, seed, storey height, wall colour, bays round the whole tower if it is round)
LOOK = {
    'burj_doha': ('way/1473564907', GLASS, .97, 2.6, (.05, .07, .08), 72),   # fine metal screen
    'way/152653058': ('way/152653058', GLASS, .90, 3.9, TEAL, 56),
    'way/153463322': ('way/153463322', BANDED, .5, 3.8, STONE, 0),
    'way/153463375': ('way/153463375', GLASS, .36, 3.9, (.05, .11, .15), 0),
    'way/153463378': ('way/153463378', GLASS, .36, 3.9, (.05, .11, .15), 0),
    'way/492067011': ('way/492067011', GLASS, .55, 3.9, (.06, .11, .14), 0),
    'way/153463293': ('way/153463293', GLASS, .44, 3.9, TEAL, 0),
    'sheraton_pyramid': ('way/156193169', BANDED, .5, 3.0, STONE, 0),
    'way/156193169': ('way/156193169', BANDED, .5, 4.0, STONE, 0),
}   # left out: the plaza (the game paves it) and the World Trade Center sphere (its position is not confirmed)

names_from, register, out, prefix = S, 'west_bay_buildings.json', '/models/landmarks.glb', 'WB_'
more = {'msheireb': 'MS_', 'pearl': 'PQ_', 'lusail': 'LU_', 'airport': 'HA_', 'aspire': 'AS_', 'katara': 'KA_', 'old-doha-port': 'DP_', 'qatar-airways': 'QA_', 'museums': 'MU_'}
if sys.argv[-1] in more:
    slug = sys.argv[-1]; path = f"{ROOT}/scripts/build_{slug.replace('-', '_')}.py"; names_from = {'__file__': path, 'BUILD': False}
    exec(compile(open(path).read(), path, 'exec'), names_from)
    S = names_from['S']; LOOK, register, out, prefix = names_from['LOOK'], f'districts/{slug}_buildings.json', f'/models/{slug}-landmarks.glb', more[slug]

linear = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
reg = json.load(open(ROOT + '/schemas/' + register))['buildings']
scene = bpy.context.scene
for o in list(scene.objects): bpy.data.objects.remove(o)
mat = bpy.data.materials.new('Facade')
names_from['landmarks']({b['id']: b for b in reg}, scene.collection, mat)
swatches = list(S['SW'])
glow = names_from.get('GLOW', {})
names = {prefix + k.replace('/', '_'): k for k in LOOK}
done = set()
for ob in list(scene.objects):
    extra = names_from is not S and ob.name.startswith(tuple(prefix + q for q in ('shade_', 'yacht_', 'plane_', 'minaret_', 'bridge_', 'ship_', 'dhow_')))   # copies of a few shapes, replacing nothing
    if ob.name not in names and not extra: bpy.data.objects.remove(ob); continue
    osm, style, seed, storey, wall, around = ('extra', 0, 0, 1, (0, 0, 0), 0) if extra else LOOK[names[ob.name]]; me = ob.data
    ob['osm'] = osm
    if me.name in done: continue
    done.add(me.name)
    top = max(v.co.z for v in me.vertices); storeys = round(top / storey) if names.get(ob.name) not in names_from.get('NO_LOBBY', ()) else 1   # the game glazes the ground floor of anything taller than 1
    cx = sum(v.co.x for v in me.vertices) / len(me.vertices); cy = sum(v.co.y for v in me.vertices) / len(me.vertices)
    atlas = [tuple(d.uv) for d in me.uv_layers['UVMap'].data]; tint = [tuple(d.color) for d in me.color_attributes['Tint'].data]
    uv, uv1, storeys_of, col = [], [], [], []
    for f in me.polygons:
        mid = math.atan2(f.center.y - cy, f.center.x - cx)
        for l in f.loop_indices:
            p = me.vertices[me.loops[l].vertex_index].co; a = atlas[l]
            if S['SWATCH_ROW'] <= a[1] * S['N'] < S['SWATCH_ROW'] + 32:   # roofs and metalwork: plain colour
                k = swatches[[S['SW'][q] for q in swatches].index(int(a[0] * 32))]
                if k in glow: uv.append((.1, .05)); uv1.append((CANOPY, glow[k])); storeys_of.append(1)
                else: uv.append((0, 0)); uv1.append((PLAIN, 0)); storeys_of.append(1)
                col.append((*[linear(c) * t for c, t in zip(S['COL'][k], tint[l])],)); continue
            if around:
                d = (math.atan2(p.y - cy, p.x - cx) - mid + math.pi) % math.tau - math.pi; u = (mid + d) / math.tau * around
            else: u = a[0] * 32 + 4 * round((mid + math.pi) / math.tau * 64)   # whole bays apart, so walls don't share rooms
            uv.append((u, p.z / storey)); uv1.append((style, seed)); storeys_of.append(storeys); col.append(wall)
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.color_attributes.remove(me.color_attributes['Tint'])
    for n, d in (('Bays', uv), ('Style', uv1), ('StoreysRed', [(n, c[0]) for n, c in zip(storeys_of, col)]), ('GreenBlue', [c[1:] for c in col])): me.uv_layers.new(name=n).data.foreach_set('uv', [x for v in d for x in v])
out = ROOT + out
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_extras=True, export_materials='NONE')
print('RESULT', len(scene.objects), 'objects', json.dumps({m.name: sum(len(f.vertices) - 2 for f in m.polygons) for m in {o.data for o in scene.objects}}), os.path.getsize(out) // 1024, 'KB')
