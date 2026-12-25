"""Builds a district from its map alone: ground, roads, trees and extruded buildings, in a Blender scene of its own.

For places with no landmark whose shape is known, and for the surroundings of those that have one. Set DISTRICT to 'west-walk' or 'qatar-airways' before running it (see
build_west_bay.py), or pass the name last on the command line. Metres from the district's origin, ground at 0.
Qatar Airways Tower 3 is a plain block here; build_qatar_airways.py gives it its real shape.
"""
import bpy, json, math, os, sys
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {'__file__': ROOT + '/scripts/build_airport.py', 'BUILD': False}
exec(compile(open(A['__file__']).read(), A['__file__'], 'exec'), A)
S, Mesh, block, spire, circle, middle, edges, roofed = (A[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'middle', 'edges', 'roofed'))
# name: (scene, prefix, longitude and latitude of the origin, camera, what it looks at)
PLACES = {'west-walk': ('WestWalk', 'WW_', 51.469788, 25.251144, (330, -330, 170), (20, 10, 0)), 'qatar-airways': ('QatarAirways', 'QA_', 51.552681, 25.26722, (230, -240, 110), (30, 0, 10)),
          'old-doha-port': ('OldDohaPort', 'DP_', 51.551724, 25.302055, (120, -330, 170), (300, 120, 0)),
          'museums': ('Museums', 'MU_', 51.5392, 25.2953, (-150, -190, 70), (0, 10, 12))}
HEIGHTS = {**{f'way/{i}': 20 for i in (1047374243, 1046525391, 1169316840, 1046542068, 1169316841, 1169316846, 1169316845, 1169316842, 1169316843, 1169316844)}}   # West Walk's main blocks: an estimate


def context(slug, coll, mat, skip=(), pastel=None):
    """Everything but the landmarks. Returns the scene's triangle counts."""
    scene, prefix, lon, lat, *_ = PLACES[slug]; kx = 111320 * math.cos(math.radians(lat)); en = lambda p: ((p['lon'] - lon) * kx, (p['lat'] - lat) * 110574)
    data = json.load(open(f'{ROOT}/data/{slug}.json')); reg = json.load(open(f'{ROOT}/schemas/districts/{slug}_buildings.json'))['buildings']; g, trees, n = Mesh(), Mesh(), 0
    sea = next((e for e in data['elements'] if e['id'] == 1), None)
    if sea:
        g.flat([(-5000, -6000, -.6), (7000, -6000, -.6), (7000, 9000, -.6), (-5000, 9000, -.6)], 'water'); coast = S['simplify']([en(p) for p in sea['members'][0]['geometry'][:-3]], 2.5)
        block(g, S['ccw'](coast + [(-6000, coast[-1][1]), (-6000, coast[0][1])]), -.6, 0, 'land')
        for q in sea['members'][1:]: block(g, S['simple_ring']([en(p) for p in q['geometry'][:-1]], 3), -.6, 0, 'land')
    else: g.flat([(-3000, -3000, 0), (3000, -3000, 0), (3000, 3000, 0), (-3000, 3000, 0)], 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] == 'node':
            x, y = en(e); block(trees, circle(x, y, .2, 3), 0, 4, 'trunk', cap=False); spire(trees, circle(x, y, 2.1, 5), 2.6, 7, 'palm'); continue
        if e['type'] != 'way' or 'building' in t: continue
        p = [en(q) for q in e['geometry']]; h = t.get('highway')
        if p[0] == p[-1] and len(p) > 4 and (t.get('landuse') == 'grass' or t.get('leisure') in ('park', 'garden', 'pitch') or t.get('natural') == 'beach'): g.cap(S['simple_ring'](p[:-1], 1), .06, 'sand' if t.get('natural') else 'grass')
        elif h in (*S['WIDTH'], 'trunk', 'trunk_link', 'primary', 'primary_link', 'motorway', 'motorway_link', 'service') and not t.get('tunnel'): S['ribbon'](g, S['simplify'](p, 1), S['WIDTH'].get(h, 4.5 if h == 'service' else 11), .2, True)
        elif h in ('footway', 'pedestrian', 'path'): S['ribbon'](g, S['simplify'](p, 1), 2.4, .13, False)
    g.build(prefix + 'Ground', coll['Ground'], mat)
    if trees.f: trees.build(prefix + 'Trees', coll['Trees'], mat)
    for i, b in enumerate(reg):
        if b['id'] in skip: continue
        h = HEIGHTS.get(b['id'], b['height_m']); tint = pastel[i % len(pastel)] if pastel and b['area_m2'] < 2500 else (1, .98, .94); m = Mesh()
        m.prism(S['simple_ring'](b['footprint_en'], 1), b.get('min_height_m', 0), h, 'glass' if b['id'] == 'way/458166677' else 'stone' if h > 12 else 'shop', tint, [S['simple_ring'](q, 1)[::-1] for q in b.get('holes_en', [])]); m.build(prefix + b['id'].replace('/', '_'), coll['Infill'], mat); n += m.tris()
    return {'ground': g.tris(), 'trees': trees.tris(), 'buildings': n}


def stage(slug):
    scene, prefix, *_ = PLACES[slug]; s, colls = S['fresh_scene'](scene, prefix); return s, colls, S['make_material'](S['make_atlas']())


def light(s, slug):
    S['lighting'](s); at, to = PLACES[slug][4:]; c = s.camera; c.location = at; c.rotation_euler = (Vector(to) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 14000


if globals().get('BUILD', True):
    slug = globals().get('DISTRICT') or sys.argv[-1]; s, colls, mat = stage(slug); result = context(slug, colls, mat); light(s, slug)
