"""Builds the landmarks of The Pearl and Gewan Island in Blender, in a scene of their own, "Pearl".

Uses the atlas and mesh tools of build_west_bay.py; see there for how to run it. Metres from Porto Arabia Tower 30,
ground at 0. Outlines and positions are from OpenStreetMap. From published descriptions: the Kempinski has domes, and
the Crystal Walkway has 45 crystal shades along about 450 m. Shapes, sizes of domes and shades, and the yachts are estimates.
"""
import bpy, json, math, os, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = {'__file__': ROOT + '/scripts/build_msheireb.py', 'BUILD': False}
exec(compile(open(T['__file__']).read(), T['__file__'], 'exec'), T)
S, Mesh, block, spire, circle, edges, middle, scaled = (T[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'edges', 'middle', 'scaled'))
KX, KY = 111320 * math.cos(math.radians(25.3735)), 110574
en = lambda p: ((p['lon'] - 51.544022) * KX, (p['lat'] - 25.364679) * KY)
ROSE, ICE = (1, .93, .86), (.86, .95, 1)
KEMPINSKI, PREFIX = 'relation/10705010', 'PQ_'
# The Crystal Walkway, as mapped (ways 1319896388 to 1319896390)
WALK = [[(-785, 1354), (-717, 1413), (-660, 1459)], [(-660, 1459), (-567, 1510), (-538, 1534)], [(-615, 1561), (-567, 1510), (-532, 1467)]]
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower); None = an extra that replaces nothing
LOOK = {KEMPINSKI: (KEMPINSKI, 2, .52, 3.6, (.66, .50, .38), 0)}
GLOW = {'glow1': .35, 'glow2': .50, 'glow3': .66}   # swatches that light up at night in the game, with their colour seed
for i, k in enumerate(GLOW): S['SW'][k] = 16 + i; S['COL'][k] = [(.80, .90, .95), (.86, .88, .97), (.78, .93, .92)][i]


def dome(m, x, y, z, r, k='metal', tint=(.80, .93, .92)):
    block(m, circle(x, y, r * 1.02, 12), z, z + r * .45, 'white', ROSE)
    m.lathe(x, y, [(r * math.cos(a), z + r * .45 + r * 1.05 * math.sin(a)) for a in (0, .35, .7, 1.05, 1.35)] + [(0, z + r * 1.52)], 12, None, tint, k=k)
    spire(m, circle(x, y, .16, 4), z + r * 1.45, z + r * 1.85, 'metal')


def kempinski(b):
    m = Mesh(); ring = S['simple_ring'](b['footprint_en'], .8)
    m.prism(ring, 0, 22, 'stone', ROSE, roof='roof')
    for x, y, r in ((577, 1244, 9), (520, 1224, 5), (626, 1220, 5), (524, 1300, 4.5), (640, 1280, 4.5)): dome(m, x, y, 22, r)
    return m


def shade(kind):
    """One faceted crystal canopy, 9 m along the walk and 12 m across, hung about 11 m up."""
    m, r = Mesh(), random.Random(kind); w, l = 6, 4.5
    rim = [(-l, -w), (0, -w * 1.04), (l, -w), (l * 1.02, 0), (l, w), (0, w * 1.04), (-l, w), (-l * 1.02, 0)]
    z = [11.6 + (1.5 if i % 2 else 0) + r.uniform(-.25, .25) for i in range(8)]; peak = (r.uniform(-1, 1), r.uniform(-1.4, 1.4), 9.3); names = list(GLOW)
    for i in range(8):
        j = (i + 1) % 8; a, b = (*rim[i], z[i]), (*rim[j], z[j]); k = names[(i + kind) % 3]
        m.flat([a, b, peak], k); m.flat([b, a, (peak[0], peak[1], peak[2] - .12)], k)
    return m


def yacht(length):
    """Bow towards +x, afloat at z = 0."""
    m = Mesh(); L, w = length / 2, length * .13; h = length * .11
    deck = [(-L, -w), (L * .35, -w), (L, 0), (L * .35, w), (-L, w)]; keel = [(-L * .97, -w * .8), (L * .25, -w * .75), (L * .82, 0), (L * .25, w * .75), (-L * .97, w * .8)]
    block(m, keel, -.2, h, 'white', top=deck)
    cab = [(-L * .55, -w * .72), (L * .18, -w * .72), (L * .42, 0), (L * .18, w * .72), (-L * .55, w * .72)]
    block(m, cab, h, h * 1.75, 'dark', top=scaled(cab, .95)); block(m, scaled(cab, 1.02), h * 1.75, h * 1.9, 'white')
    if length > 14: top = scaled(cab, .6); block(m, top, h * 1.9, h * 2.5, 'dark', top=scaled(top, .92)); block(m, scaled(top, 1.1), h * 2.5, h * 2.62, 'white')
    return m


def shades():
    """45 places evenly along the walkway: (x, y, heading)."""
    lines = [list(zip(w, w[1:])) for w in WALK]; total = sum(math.dist(a, b) for w in lines for a, b in w); step = total / 45; out, carry = [], step / 2
    for w in lines:
        for a, b in w:
            L = math.dist(a, b); s = carry
            while s < L: out.append((a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L, math.atan2(b[1] - a[1], b[0] - a[0]))); s += step
            carry = s - L
    return out


def berths(data):
    """Places beside the finger piers of the marinas: where the outline of a pier runs out, turns, and comes back."""
    out, rnd = [], random.Random(5)
    for e in data['elements']:
        if e['type'] != 'way' or e['tags'].get('width') != '2.4' or len(e['tags']) != 2: continue
        p = [en(q) for q in e['geometry']]
        for a, t, c, d in zip(p, p[1:], p[2:], p[3:]):
            L, M = math.dist(a, t), math.dist(c, d)
            if not 7 < L < 40 or M < 6 or math.dist(t, c) > 4 or (t[0] - a[0]) * (d[0] - c[0]) + (t[1] - a[1]) * (d[1] - c[1]) > -.9 * L * M: continue   # not a finger
            if rnd.random() < .45: continue
            ux, uy = (t[0] - a[0]) / L, (t[1] - a[1]) / L; k = 0 if L < 12 else 1 if L < 19 else 2; turn = 1 if (c[0] - t[0]) * -uy + (c[1] - t[1]) * ux < 0 else -1; side = turn * (1.5 + [1.2, 2, 3.1][k])   # on the outer side of the finger
            out.append((a[0] + ux * L * .55 - uy * side, a[1] + uy * L * .55 + ux * side, math.atan2(uy, ux) + (math.pi if rnd.random() < .5 else 0), k))
    keep = []
    for b in out:
        if all(math.dist(b[:2], q[:2]) > 8 for q in keep): keep.append(b)
    return keep


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/pearl.json')); made = {}
    m = kempinski(B[KEMPINSKI]); m.build(PREFIX + KEMPINSKI.replace('/', '_'), coll, mat); made[KEMPINSKI] = m.tris()

    def scatter(name, models, places):   # linked copies: the GLB stores each shape once
        meshes = []
        for i, q in enumerate(models): o = q.build(f'{PREFIX}{name}{i}', coll, mat); meshes.append(o.data); bpy.data.objects.remove(o)
        for n, (x, y, a, k) in enumerate(places):
            o = bpy.data.objects.new(f'{PREFIX}{name}_{n}', meshes[k]); o.location, o.rotation_euler = (x, y, 0), (0, 0, a); coll.objects.link(o)
        made[name] = [len(places), sum(models[p[3]].tris() for p in places)]
    scatter('shade', [shade(i) for i in range(3)], [(*p, i % 3) for i, p in enumerate(shades())])
    scatter('yacht', [yacht(9), yacht(15), yacht(24)], berths(data))
    return made


def main():
    reg = json.load(open(ROOT + '/schemas/districts/pearl_buildings.json'))['buildings']; B = {b['id']: b for b in reg}; seen = set(B)
    for b in json.load(open(ROOT + '/schemas/districts/gewan_buildings.json'))['buildings']:   # measured from another origin
        if b['id'] in seen: continue
        dx, dy = (51.537299 - 51.544022) * KX, (25.377553 - 25.364679) * KY; reg.append({**b, 'footprint_en': [[p[0] + dx, p[1] + dy] for p in b['footprint_en']], 'holes_en': []})
    s, colls = S['fresh_scene']('Pearl', PREFIX); mat = S['make_material'](S['make_atlas']()); lm = landmarks(B, colls['Landmarks'], mat)
    data = json.load(open(ROOT + '/data/pearl.json')); g = Mesh(); g.flat([(-4000, -4000, -.6), (6000, -4000, -.6), (6000, 6000, -.6), (-4000, 6000, -.6)], 'water')
    sea = next(e for e in data['elements'] if e['id'] == 1)
    for q in sea['members'][1:]: r = S['simple_ring']([en(p) for p in q['geometry'][:-1]], 2); block(g, r, -.6, 0, 'land')
    main_ = [en(p) for p in sea['members'][0]['geometry'][:-3]]; west = S['simplify'](main_, 3); r = S['ccw'](west + [(-4500, west[-1][1]), (-4500, west[0][1])]); block(g, r, -.6, 0, 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] == 'way' and t.get('highway') and t['highway'] in (*S['WIDTH'], 'primary') and float(t.get('layer') or 0) >= 0:
            S['ribbon'](g, S['simplify']([en(p) for p in e['geometry']], 1), S['WIDTH'].get(t['highway'], 10), .15, True)
        elif t.get('width') == '2.4' and len(t) == 2: S['ribbon'](g, S['simplify']([en(p) for p in e['geometry']], .5), 2.4, .1, False)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); n = 0
    for b in reg:
        if b['id'] == KEMPINSKI: continue
        h = b['height_m']; m = Mesh(); rnd = random.Random(b['id'])
        style = 'glass' if h > 120 else 'stone' if h > 12 else 'shop'
        m.prism(S['simple_ring'](b['footprint_en'], 1.5), b.get('min_height_m', 0), h, style, rnd.choice([(1, .95, .86), (1, .90, .80), (.98, .93, .90), (1, 1, .96)]), roof='roof'); m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); n += m.tris()
    S['lighting'](s); from mathutils import Vector
    c = s.camera; c.location = (900, -620, 420); c.rotation_euler = (Vector((80, 480, 20)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 9000
    return {'landmarks': lm, 'ground': g.tris(), 'buildings': n}


if globals().get('BUILD', True): result = main()
