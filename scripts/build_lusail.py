"""Builds the landmarks of Lusail in Blender, in a scene of their own, "Lusail".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from Lusail Plaza, ground at 0.
From OpenStreetMap: outlines, positions, and the heights of the Plaza towers (301 and 215 m) and Katara Towers (211 m).
Published: the Plaza towers change size as they rise; Katara Towers are two curved arms like crossed swords; the stadium is a
golden bowl of triangular panels about 310 m across; the Marina Twin Towers look like stacked blocks and are 138 or 150 m
tall, depending on the source. The exact curves, the stadium's height and the block colours are estimates.
"""
import bpy, json, math, os, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = {'__file__': ROOT + '/scripts/build_pearl.py', 'BUILD': False}
exec(compile(open(P['__file__']).read(), P['__file__'], 'exec'), P)
S, Mesh, block, spire, circle, scaled, middle = (P[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'scaled', 'middle'))
KX, KY = 111320 * math.cos(math.radians(25.40375)), 110574
en = lambda p: ((p['lon'] - 51.50612) * KX, (p['lat'] - 25.417545) * KY)
P['en'] = en   # for berths()
PREFIX = 'LU_'
PLAZA = ['way/1100898654', 'way/1100898656', 'way/1100898653', 'way/1100898655']
KATARA, STADIUM, TWINS = 'way/1468709488', 'relation/9489554', ['way/684481193', 'way/684481194']
BLOCKS = [(.62, .20, .12), (.80, .78, .74), (.10, .28, .42), (.80, .48, .12), (.78, .76, .72), (.16, .40, .36)]
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower)
LOOK = {**{i: (i, 1, .25, 4.0, (.16, .20, .23), 0) for i in PLAZA}, KATARA: (KATARA, 1, .55, 4.0, (.13, .18, .22), 0), STADIUM: (STADIUM, 0, 0, 1, (0, 0, 0), 0),
        **{f'twin_{t}_{k}': (TWINS[t], 2, .30 + .02 * k, 3.8, BLOCKS[(k + 3 * t) % 6], 0) for t in range(2) for k in range(5)}}
GLOW = {'gate': .18}   # stadium panels that light up in gold at night
for i, (k, c) in enumerate({'gate': (.93, .74, .38), 'gold': (.80, .60, .30), 'bronze': (.60, .43, .21)}.items()): S['SW'][k] = 20 + i; S['COL'][k] = c


def plaza(ring, H):
    """Widest a third of the way up, then drawing in to a narrower, slanted top."""
    m = Mesh(); L = 18; n = len(ring); cx, cy = middle(ring); bays = [max(1, round(math.dist(ring[i], ring[(i + 1) % n]) / 3)) for i in range(n)]
    size = lambda t: 1 + .10 * math.sin(math.pi * min(1, t / .66)) - .42 * max(0, t - .33) ** 1.5 / .67 ** 1.5
    far = max(math.dist(p, (cx, cy)) for p in ring)
    def at(k):
        t = k / L; r = scaled(ring, size(t))
        return [(x, y, H * t - (H * .07 * t ** 8) * (1 - (x * cx + y * cy - cx * cx - cy * cy) / (math.hypot(cx, cy) * far)) / 2) for x, y in r]   # the top leans up towards the outside
    for k in range(L):
        lo, hi = at(k), at(k + 1)
        for i in range(n): j = (i + 1) % n; m.quad(lo[i], lo[j], hi[j], hi[i], 'glass', (.9, .96, 1), bays[i], 0, 4)
    top = at(L); c = tuple(sum(p[q] for p in top) / n for q in range(3))
    for i in range(n): m.flat([top[i], top[(i + 1) % n], c], 'metal')
    return m


def katara(ring):
    """Two arms rising from one base in a crescent 311 m wide, tips drawing back in."""
    m = Mesh(); a, b, c, d = ring[:4]; long_, short = (((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), ((c[0] + d[0]) / 2, (c[1] + d[1]) / 2)), min(math.dist(a, b), math.dist(b, c))
    if math.dist(a, b) > math.dist(b, c): long_ = (((b[0] + c[0]) / 2, (b[1] + c[1]) / 2), ((a[0] + d[0]) / 2, (a[1] + d[1]) / 2))
    L = math.dist(*long_); ux, uy = (long_[1][0] - long_[0][0]) / L, (long_[1][1] - long_[0][1]) / L; cx, cy = middle(ring[:4]); R = L / 2; H, zc, floor = 211, 92, 40
    out = lambda z: math.sqrt(max(0, R * R - (z - zc) ** 2)); thick = lambda z: 54 - 46 * z / H; half = lambda z: short / 2 * (1 - .35 * max(0, z - floor) / H)
    inner = lambda z: (out(z) - thick(z)) * (math.sqrt(max(0, 1 - ((floor + 34 - z) / 34) ** 2)) if z < floor + 34 else 1)
    pt = lambda s, t, z: (cx + ux * s - uy * t, cy + uy * s + ux * t, z)
    def slab(s0, s1, r0, r1, z0, z1, inside):   # one storey-group of one arm, between s0..s1 below and r0..r1 above
        w0, w1 = half(z0), half(z1); k = max(1, round((abs(s1 - s0) + abs(r1 - r0)) / 6.4)); e = max(1, round(w0 / 1.7)); f = max(1, round((z1 - z0) / 4)); T = (.86, .95, 1)
        m.quad(pt(s0, -w0, z0), pt(s1, -w0, z0), pt(r1, -w1, z1), pt(r0, -w1, z1), 'glass', T, k, 0, f)
        m.quad(pt(s1, w0, z0), pt(s0, w0, z0), pt(r0, w1, z1), pt(r1, w1, z1), 'glass', T, k, 0, f)
        if inside != 'right': m.quad(pt(s1, -w0, z0), pt(s1, w0, z0), pt(r1, w1, z1), pt(r1, -w1, z1), 'glass', T, e, 0, f)
        if inside != 'left': m.quad(pt(s0, w0, z0), pt(s0, -w0, z0), pt(r0, -w1, z1), pt(r0, w1, z1), 'glass', T, e, 0, f)
    levels = [0, 10, 20, 30, 40]
    for z0, z1 in zip(levels, levels[1:]): slab(-out(z0), out(z0), -out(z1), out(z1), z0, z1, None)
    levels = [40, 43, 48, 55, 64, 74, 88, 102, 116, 130, 144, 158, 172, 186, 200, 211]
    for z0, z1 in zip(levels, levels[1:]):
        slab(inner(z0), out(z0), inner(z1), out(z1), z0, z1, None); slab(-out(z0), -inner(z0), -out(z1), -inner(z1), z0, z1, None)
    for s0, s1 in ((inner(H), out(H)), (-out(H), -inner(H))): w = half(H); m.flat([pt(s0, -w, H), pt(s1, -w, H), pt(s1, w, H), pt(s0, w, H)], 'metal')
    return m


def stadium(ring):
    m = Mesh(); cx, cy = middle(ring); r0 = sum(math.dist(p, (cx, cy)) for p in ring) / len(ring); n, rows, H = 60, 7, 74
    wave = lambda a: 1 + .05 * math.cos(2 * a)   # the rim rises gently on two sides
    rad = lambda t: r0 - 4 + (155 - r0 + 4) * math.sin(t * math.pi / 2)
    pt = lambda i, t: (cx + rad(t) * math.cos(math.tau * i / n), cy + rad(t) * math.sin(math.tau * i / n), H * t * (1 + (wave(math.tau * i / n) - 1) * t))
    for k in range(rows):
        for i in range(n):
            s = (k % 2) / 2; a, b = pt(i + s, k / rows), pt(i + 1 + s, k / rows); c, d = pt(i + .5 + s, (k + 1) / rows), pt(i + 1.5 + s, (k + 1) / rows)
            m.flat([a, b, c], 'gold' if (i + k) % 2 else 'bronze'); m.flat([b, d, c], 'gate' if (i * 7 + k * 3) % 4 == 0 else 'gold')
    top = [pt(i, 1) for i in range(n)]; hole = [(cx + 62 * math.cos(math.tau * i / n), cy + 74 * math.sin(math.tau * i / n), H - 9) for i in range(n)]
    seat = [(cx + 118 * math.cos(math.tau * i / n), cy + 122 * math.sin(math.tau * i / n), 52) for i in range(n)]; foot = [(cx + 48 * math.cos(math.tau * i / n), cy + 62 * math.sin(math.tau * i / n), 1) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n; m.flat([top[i], top[j], hole[j], hole[i]], 'white'); m.flat([hole[i], hole[j], (hole[j][0], hole[j][1], H - 11), (hole[i][0], hole[i][1], H - 11)][::-1], 'metal')
        m.flat([seat[i], seat[j], foot[j], foot[i]], 'sand' if i % 6 else 'dark')
    m.cap([p[:2] for p in foot], 1, 'grass')
    return m


def twin(ring, t, k):
    """One of five blocks, each shifted a little from the one below."""
    m = Mesh(); r = random.Random(10 * t + 1); shift = [(r.uniform(-2.6, 2.6), r.uniform(-2.6, 2.6)) for _ in range(5)][k]; h = 138 / 5
    q = [(x + shift[0], y + shift[1]) for x, y in ring]; m.prism(q, h * k, h * (k + 1), 'stone', roof='white')
    if k: under = [(x, y, h * k) for x, y in q][::-1]; m.flat(under, 'white')
    return m


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/lusail.json')); made = {}; ways = {f"{e['type']}/{e['id']}": e for e in data['elements'] if e['type'] == 'way'}
    ring = lambda i: S['ccw']([en(p) for p in ways[i]['geometry'][:-1]])
    def put(key, m, smooth=False): m.build(PREFIX + key.replace('/', '_'), coll, mat, smooth); made[key] = m.tris()
    for i in PLAZA: put(i, plaza(ring(i), B[i]['height_m']), True)
    put(KATARA, katara(ring(KATARA)), True)
    e = next(e for e in data['elements'] if f"{e['type']}/{e['id']}" == STADIUM); put(STADIUM, stadium(S['ccw']([en(p) for p in e['members'][0]['geometry'][:-1]])))
    for t in range(2):
        for k in range(5): put(f'twin_{t}_{k}', twin(ring(TWINS[t]), t, k))
    models, places, meshes = [P['yacht'](9), P['yacht'](15), P['yacht'](24)], P['berths'](data), []
    for i, q in enumerate(models): o = q.build(f'{PREFIX}yacht{i}', coll, mat); meshes.append(o.data); bpy.data.objects.remove(o)
    for n, (x, y, a, k) in enumerate(places): o = bpy.data.objects.new(f'{PREFIX}yacht_{n}', meshes[k]); o.location, o.rotation_euler = (x, y, 0), (0, 0, a); coll.objects.link(o)
    made['yachts'] = len(places); return made


def main():
    reg = json.load(open(ROOT + '/schemas/districts/lusail_buildings.json'))['buildings']; B = {b['id']: b for b in reg}
    s, colls = S['fresh_scene']('Lusail', PREFIX); mat = S['make_material'](S['make_atlas']()); lm = landmarks(B, colls['Landmarks'], mat)
    data = json.load(open(ROOT + '/data/lusail.json')); g = Mesh(); g.flat([(-5000, -9000, -.6), (9000, -9000, -.6), (9000, 6000, -.6), (-5000, 6000, -.6)], 'water'); sea = next(e for e in data['elements'] if e['id'] == 1)
    for q in sea['members'][1:]: block(g, S['simple_ring']([en(p) for p in q['geometry'][:-1]], 3), -.6, 0, 'land')
    west = S['simplify']([en(p) for p in sea['members'][0]['geometry'][:-3]], 4); block(g, S['ccw'](west + [(-5500, west[-1][1]), (-5500, west[0][1])]), -.6, 0, 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] == 'way' and t.get('highway') in (*S['WIDTH'], 'primary', 'trunk', 'motorway') and t['highway'] != 'unclassified' and float(t.get('layer') or 0) >= 0 and not t.get('tunnel'):
            S['ribbon'](g, S['simplify']([en(p) for p in e['geometry']], 1.5), S['WIDTH'].get(t['highway'], 12), .15, True)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); n = 0
    for b in reg:
        if b['id'] in LOOK or b['id'] in TWINS or b['id'] == 'way/684110547': continue   # the last is Place Vendome, mapped twice
        m = Mesh(); h = b['height_m']; m.prism(S['simple_ring'](b['footprint_en'], 1.5), b.get('min_height_m', 0), h, 'glass' if h > 70 else 'band' if h > 14 else 'shop', (1, .98, .95), [S['simple_ring'](q, 1)[::-1] for q in b.get('holes_en', [])])
        m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); n += m.tris()
    S['lighting'](s); from mathutils import Vector
    c = s.camera; c.location = (900, -900, 260); c.rotation_euler = (Vector((-100, 0, 110)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 14000
    return {'landmarks': lm, 'ground': g.tris(), 'buildings': n}


if globals().get('BUILD', True): result = main()
