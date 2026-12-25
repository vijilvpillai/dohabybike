"""Builds the landmarks of Hamad International Airport in Blender, in a scene of their own, "Airport".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from the main terminal, ground at 0.
From OpenStreetMap: outlines, the 15 m height of terminal and concourses, and the aircraft stands. Published: the wave-like
roof; the crescent-shaped control tower, 85 m tall; the mosque's glass dome, 47 m wide and 13 m high, with a 37 m minaret.
The size of the waves, the profile of the tower and the choice of occupied stands are estimates. Aircraft are generic.
"""
import bpy, json, math, os, random
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = {'__file__': ROOT + '/scripts/build_pearl.py', 'BUILD': False}
exec(compile(open(P['__file__']).read(), P['__file__'], 'exec'), P)
S, Mesh, block, spire, circle, middle, edges = (P[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'middle', 'edges'))
KX, KY = 111320 * math.cos(math.radians(25.27275)), 110574
xy = lambda lon, lat: ((lon - 51.613485) * KX, (lat - 25.261305) * KY)
en = lambda p: xy(p['lon'], p['lat'])
PREFIX, TOWER, MOSQUE, EMIRI = 'HA_', 'way/211647886', 'way/767359130', 'way/212459176'
MINARET = xy(51.6146996, 25.2577551)
AXIS = math.radians(21.9)   # the terminal's front runs this way
# building: (lowest roof, height of the waves, wavelength, direction of the waves)
HALLS = {'way/1250746519': (15, 9, 82, AXIS), 'way/1250746517': (12, 3.5, 62, AXIS), 'way/1250746518': (12, 3.5, 62, AXIS), 'way/283657613': (12, 4, 78, AXIS + math.pi / 2),
         'way/1250736656': (12, 4, 78, AXIS), 'way/1250736657': (12, 4, 78, AXIS + math.pi / 2), EMIRI: (8, 4, 46, 0)}
GLASS_ = (.10, .17, .20)
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower)
LOOK = {**{i: (i, 1, .36, 5, GLASS_, 0) for i in HALLS}, 'tower_shaft': (TOWER, 0, 0, 1, (0, 0, 0), 0), 'tower_cab': (TOWER, 1, .55, 3.2, (.09, .14, .17), 24), MOSQUE: (MOSQUE, 1, .90, 2.6, (.16, .30, .34), 48)}
GLOW = {}
S['SW']['maroon'] = 24; S['COL']['maroon'] = (.36, .06, .17)


def hall(ring, low, amp, wave, a):
    """Glass walls under a roof that rolls in waves."""
    cx, cy = middle(ring); ux, uy = math.cos(a), math.sin(a)
    H = lambda x, y: low + amp * (.5 + .5 * math.cos(math.tau * ((x - cx) * ux + (y - cy) * uy) / wave)) * (.8 + .2 * math.cos(((x - cx) * -uy + (y - cy) * ux) / wave * 2))
    return roofed(ring, H, ux, uy)


def roofed(ring, H, ux=1, uy=0, step=15, metal='metal'):
    """Glass walls and a roof whose height at (x, y) is H(x, y)."""
    m = Mesh(); cx, cy = middle(ring); fine = []
    for p, q in edges(ring):
        n = max(1, round(math.dist(p, q) / 13)); fine += [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(n)]
    for p, q in edges(fine): m.quad((*p, 0), (*q, 0), (*q, H(*q)), (*p, H(*p)), 'glass', (.85, .97, 1), max(1, round(math.dist(p, q) / 3)), 0, 3)
    inside = lambda x, y: sum((b[1] > y) != (c[1] > y) and x < (c[0] - b[0]) * (y - b[1]) / (c[1] - b[1]) + b[0] for b, c in edges(ring)) % 2
    near = lambda x, y: min(math.dist((x, y), p) for p in fine)
    r = max(math.dist(p, (cx, cy)) for p in ring); k = int(r / step) + 1
    grid = [(cx + (i * ux - j * uy) * step, cy + (i * uy + j * ux) * step) for i in range(-k, k + 1) for j in range(-k, k + 1)]
    pts = fine + [g for g in grid if inside(*g) and near(*g) > 5]
    vs, _, fs, *_ = delaunay_2d_cdt([Vector(p) for p in pts], [], [list(range(len(fine)))], 1, 1e-3)
    for f in fs: m.flat([(*vs[i], H(*vs[i])) for i in f], metal)
    return m


def tower_shaft(x, y):
    m = Mesh(); m.lathe(x, y, [(5.2, 0), (4.3, 24), (3.9, 48), (4.4, 62), (7.2, 71), (7.2, 72)], 16, None, k='white')
    n = 14; arc = [math.radians(-78 + 156 * i / n) for i in range(n + 1)]   # the crescent: a tall curved fin round one side
    top = lambda a: 70 + 15 * math.cos(a * 1.12)
    for a, b in zip(arc, arc[1:]):
        o = lambda t, r: (x + r * math.cos(t), y + r * math.sin(t))
        for r, flip in ((7.6, False), (6.9, True)):
            q = [(*o(a, r), 0), (*o(b, r), 0), (*o(b, r), top(b)), (*o(a, r), top(a))]; m.flat(q[::-1] if flip else q, 'metal')
        m.flat([(*o(a, 7.6), top(a)), (*o(b, 7.6), top(b)), (*o(b, 6.9), top(b)), (*o(a, 6.9), top(a))], 'white')
    m.lathe(x, y, [(6.6, 77.5), (6.6, 78.4), (2, 79.4), (0, 79.5)], 16, None, k='white'); spire(m, circle(x, y, .3, 4), 79, 85, 'metal'); return m


def tower_cab(x, y): m = Mesh(); m.lathe(x, y, [(5.6, 72), (6.5, 77.5)], 24, 'glass', bays=1); return m


def mosque(ring):
    x, y = middle(ring); m = Mesh(); R = (23.5 ** 2 + 13 ** 2) / (2 * 13); f = [math.asin(23.5 / R) * (1 - i / 7) for i in range(8)]   # a shallow cap of a sphere
    m.lathe(x, y, [(R * math.sin(a), 13 - R + R * math.cos(a)) for a in f[:-1]], 24, 'glass', bays=2); r = R * math.sin(f[-2]); z = 13 - R + R * math.cos(f[-2])
    for p, q in edges(circle(x, y, r, 24)): m.flat([(*p, z), (*q, z), (x, y, 13)], 'metal')
    return m


def minaret():
    m = Mesh(); block(m, circle(0, 0, 1.7, 10), 0, 30, 'white', top=circle(0, 0, 1.2, 10)); block(m, circle(0, 0, 1.9, 10), 30, 30.8, 'metal'); block(m, circle(0, 0, .9, 8), 30.8, 34, 'white'); spire(m, circle(0, 0, 1.1, 8), 34, 37, 'metal'); return m


def plane(L, span, r):
    """A generic airliner, nose at the origin and tail towards -x."""
    m = Mesh(); n = 8; z0 = r + 2.2 * L / 60
    body = [(0, .02, -.25), (-.02, .45, -.15), (-.06, .85, -.03), (-.12, 1, 0), (-.68, 1, 0), (-.86, .62, .28), (-1, .12, .62)]   # share of length, of radius, lift
    ring = lambda s: [(s[0] * L, r * s[1] * math.sin(math.tau * (i + .5) / n), z0 + r * s[2] + r * s[1] * math.cos(math.tau * (i + .5) / n)) for i in range(n)]
    for a, b in zip(body, body[1:]):
        A, B = ring(a), ring(b)
        for i in range(n): j = (i + 1) % n; low = i in (3, 4) ; m.flat([A[i], B[i], B[j], A[j]], 'roof_dark' if low else 'white')
    def fin(p, k):   # a thin plate, seen from both sides
        m.flat(p, k); m.flat(p[::-1], k)
    for s in (1, -1):
        w = [(-.34 * L, s * r * .9, z0 - r * .45), (-.60 * L, s * span / 2, z0 + r * .5), (-.645 * L, s * span / 2, z0 + r * .5), (-.55 * L, s * r * .9, z0 - r * .45)]; fin(w, 'metal')
        fin([(-.88 * L, s * r * .3, z0 + r * .45), (-.965 * L, s * span * .165, z0 + r * .75), (-.99 * L, s * span * .165, z0 + r * .75), (-.955 * L, s * r * .2, z0 + r * .5)], 'metal')
        y, x, e = s * span * .16, -.36 * L, r * .55; c = [(y + e * math.sin(math.tau * i / 6), z0 - r * 1.0 + e * math.cos(math.tau * i / 6)) for i in range(6)]
        for (a, b), (c_, d) in edges(c): m.flat([(x, a, b), (x - .085 * L, a, b), (x - .085 * L, c_, d), (x, c_, d)], 'maroon')
        m.flat([(x, *q) for q in c], 'dark')
    fin([(-.80 * L, 0, z0 + r * .8), (-.95 * L, 0, z0 + r * .7 + L * .145), (-1.0 * L, 0, z0 + r * .7 + L * .145), (-.965 * L, 0, z0 + r * .75)], 'maroon')
    for x, y in ((-.09, 0), (-.52, .09), (-.52, -.09)): block(m, circle(x * L, y * span, .55, 4), 0, z0 - r * .7, 'dark', cap=False)
    return m


def parked(data, halls):
    """Aircraft on some of the mapped stands, noses towards the nearest building."""
    pts = [p for ring in halls for p in ring]; out, rnd = [], random.Random(11)
    near = lambda q: min(math.dist(q, p) for p in pts)
    todo = []
    for a, b, c, d, ref in data['stands']:
        p, q = xy(a, b), xy(c, d)
        if math.dist(p, q) > 12: todo.append((min(near(p), near(q)), p, q) if near(p) < near(q) else (near(q), q, p))
    for gap, nose, tail in sorted(todo):
        L = math.dist(nose, tail); ux, uy = (nose[0] - tail[0]) / L, (nose[1] - tail[1]) / L; k = 0 if rnd.random() < .7 else 1
        if gap < 14: nose = (nose[0] - ux * (14 - gap), nose[1] - uy * (14 - gap))
        for kind in (k, 1):
            half = 33 if kind == 0 else 19; mid = (nose[0] - ux * half, nose[1] - uy * half)
            if near(mid) > half * .9 and all(math.dist(mid, o[4]) > half + (33 if o[3] == 0 else 19) + 3 for o in out): out.append((*nose, math.atan2(uy, ux), kind, mid)); break
    taken = [o for o in out if rnd.random() < .8][:48]
    return [o[:4] for o in taken]


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/airport.json')); ways = {f"{e['type']}/{e['id']}": e for e in data['elements'] if e['type'] == 'way'}; made = {}
    ring = lambda i, t=1.2: S['simple_ring']([en(p) for p in ways[i]['geometry'][:-1]], t)
    def put(key, m, smooth=False): m.build(PREFIX + key.replace('/', '_'), coll, mat, smooth); made[key] = m.tris()
    for i, a in HALLS.items(): put(i, hall(ring(i), *a), True)
    x, y = middle(ring(TOWER, .1)); put('tower_shaft', tower_shaft(x, y), True); put('tower_cab', tower_cab(x, y)); put(MOSQUE, mosque(ring(MOSQUE, .1)), True)
    def scatter(name, models, places):
        meshes = []
        for i, q in enumerate(models): o = q.build(f'{PREFIX}{name}{i}', coll, mat); meshes.append(o.data); bpy.data.objects.remove(o)
        for n, (x, y, a, k) in enumerate(places): o = bpy.data.objects.new(f'{PREFIX}{name}_{n}', meshes[k]); o.location, o.rotation_euler = (x, y, 0), (0, 0, a); coll.objects.link(o)
        made[name] = [len(places), sum(models[p[3]].tris() for p in places)]
    scatter('minaret', [minaret()], [(*MINARET, 0, 0)])
    scatter('plane', [plane(66, 65, 3.0), plane(38, 36, 1.95)], parked(data, [ring(i, 4) for i in HALLS]))
    return made


def main():
    reg = json.load(open(ROOT + '/schemas/districts/airport_buildings.json'))['buildings']; B = {b['id']: b for b in reg}
    s, colls = S['fresh_scene']('Airport', PREFIX); mat = S['make_material'](S['make_atlas']()); lm = landmarks(B, colls['Landmarks'], mat); data = json.load(open(ROOT + '/data/airport.json'))
    g = Mesh(); g.flat([(-9000, -9000, -.6), (9000, -9000, -.6), (9000, 9000, -.6), (-9000, 9000, -.6)], 'water'); sea = next(e for e in data['elements'] if e['id'] == 1)
    coast = S['simplify']([en(p) for p in sea['members'][0]['geometry'][:-3]], 4); block(g, S['ccw'](coast + [(-9000, coast[-1][1]), (-9000, coast[0][1])]), -.6, 0, 'land')
    for q in sea['members'][1:]: block(g, S['simple_ring']([en(p) for p in q['geometry'][:-1]], 3), -.6, 0, 'land')
    for want, z in (('apron', .05), ('taxiway', .12), ('runway', .2), ('road', .28)):
        for e in data['elements']:
            t = e['tags']; a = t.get('aeroway'); h = t.get('highway')
            if e['type'] != 'way': continue
            p = [en(q) for q in e['geometry']]
            if want == 'apron' and a == 'apron' and p[0] == p[-1]: g.cap(S['simple_ring'](p[:-1], 1.5), z, 'paving')
            elif want in ('taxiway', 'runway') and a == want and p[0] != p[-1]:
                q = S['simplify'](p, 1); w = 60 if want == 'runway' else 23; m = Mesh(); S['ribbon'](m, q, w, z, False)
                for f in m.f: g.flat([m.v[i] for i in f], 'dark' if want == 'runway' else 'roof_dark')
            elif want == 'road' and h in (*S['WIDTH'], 'trunk', 'trunk_link', 'primary') and not t.get('tunnel'): S['ribbon'](g, S['simplify'](p, 1), S['WIDTH'].get(h, 12), z, True)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); n = 0; done = {v[0] for v in LOOK.values()}
    for b in reg:
        if b['id'] in done: continue
        m = Mesh(); m.prism(S['simple_ring'](b['footprint_en'], 1.5), b.get('min_height_m', 0), b['height_m'], 'shop', (1, .98, .95)); m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); n += m.tris()
    S['lighting'](s); c = s.camera; c.location = (520, -620, 230); c.rotation_euler = (Vector((-60, 250, 0)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 14000
    return {'landmarks': lm, 'ground': g.tris(), 'buildings': n}


if globals().get('BUILD', True): result = main()
