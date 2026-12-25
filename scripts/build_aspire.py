"""Builds the landmarks of Aspire Zone in Blender, in a scene of their own, "Aspire".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from The Torch, ground at 0.
Outlines are from OpenStreetMap. Published: The Torch is 300 m tall, about 70 m across at the base, 27 m at the waist and 45 m
near the top, wrapped in steel mesh, with a 62 m lattice torch above; the arches of Khalifa Stadium reach about 120 m;
the Aspire Dome is about 46 m high. The curves between those figures, the stadium bowl, the minarets and the lake bridges are estimates.
"""
import bpy, json, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {'__file__': ROOT + '/scripts/build_airport.py', 'BUILD': False}
exec(compile(open(A['__file__']).read(), A['__file__'], 'exec'), A)
S, Mesh, block, spire, circle, middle, edges, roofed = (A[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'middle', 'edges', 'roofed'))
minaret = A['P']['T']['minaret']
KX, KY = 111320 * math.cos(math.radians(25.26175)), 110574
en = lambda p: ((p['lon'] - 51.444747) * KX, (p['lat'] - 25.262524) * KY)
PREFIX, TORCH, STADIUM, DOME = 'AS_', 'way/770633250', 'relation/8677986', 'way/151620846'
MINARETS = {'way/770521853': 24, 'way/770521855': 24, 'way/770627595': 18}   # estimated heights
BRIDGES = ['way/322576901', 'way/322576902']
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower)
LOOK = {'torch_shaft': (TORCH, 1, .90, 4, (.10, .14, .16), 48), 'torch_flame': (TORCH, 0, 0, 1, (0, 0, 0), 0), STADIUM: (STADIUM, 3, .5, 7, (.70, .66, .58), 0),
        DOME: (DOME, 1, .36, 5, (.10, .17, .20), 0), **{i: (i, 0, 0, 1, (0, 0, 0), 0) for i in MINARETS}}
GLOW = {'flame': .18}
S['SW']['flame'] = 26; S['COL']['flame'] = (.86, .82, .74)


def torch_shaft():
    m = Mesh(); p = [(35, 0), (30, 8), (24.5, 22), (19.5, 42), (16.2, 66), (14.3, 92), (13.5, 118), (13.7, 142), (15, 166), (17.6, 188), (20.4, 206), (22.3, 222), (22.5, 232), (21, 238)]
    m.lathe(0, 0, p, 24, 'lattice', bays=2); m.lathe(0, 0, [(21, 238), (8, 240)], 24, None, k='metal'); return m


def torch_flame():
    """The open lattice round the core: crossing ribs that draw together at the top."""
    m = Mesh(); n = 12; prof = [(20, 238), (19, 252), (15.5, 266), (11, 280), (6.5, 292), (4.5, 298)]
    m.lathe(0, 0, [(7, 239), (6, 262), (4, 285), (1.2, 292), (0, 293)], 12, None, k='white')
    at = lambda r, z, i: (r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), z)
    for k, ((r0, z0), (r1, z1)) in enumerate(zip(prof, prof[1:])):
        for i in range(n):
            for s in (1, -1):   # one rib leaning each way
                a, b = at(r0, z0, i), at(r1, z1, i + s * .5 + (k % 2) * 0); c, d = at(r0, z0, i + .16), at(r1, z1, i + s * .5 + .16); q = [a, c, d, b]
                m.flat(q, 'flame'); m.flat(q[::-1], 'flame')
        for i in range(n): q = [at(r1, z1 - .5, i), at(r1, z1 - .5, i + 1), at(r1, z1 + .5, i + 1), at(r1, z1 + .5, i)]; m.flat(q, 'metal'); m.flat(q[::-1], 'metal')
    spire(m, circle(0, 0, .5, 5), 292, 300, 'metal'); return m


def stadium(outer, inner):
    m = Mesh(); cx, cy = middle(inner); n = 56
    def reach(ring, a):   # distance from the centre to an outline in direction a
        ux, uy = math.cos(a), math.sin(a); best = 0
        for p, q in edges(ring):
            px, py, qx, qy = p[0] - cx, p[1] - cy, q[0] - cx, q[1] - cy; d = (qx - px) * uy - (qy - py) * ux
            if abs(d) < 1e-9: continue
            t = (py * ux - px * uy) / d
            if 0 <= t <= 1: best = max(best, (px + (qx - px) * t) * ux + (py + (qy - py) * t) * uy)
        return best
    ang = [math.tau * i / n for i in range(n)]; R = [reach(outer, a) for a in ang]; R = [(R[i - 1] + 2 * R[i] + R[(i + 1) % n]) / 4 for i in range(n)]; I = [reach(inner, a) for a in ang]
    H = [38 + 12 * math.cos(a) ** 2 for a in ang]   # higher along the two long sides, under the arches
    pt = lambda r, i, z: (cx + r[i] * math.cos(ang[i]), cy + r[i] * math.sin(ang[i]), z)
    for i in range(n):
        j = (i + 1) % n; w = math.dist(pt(R, i, 0), pt(R, j, 0))
        m.quad(pt(R, i, 0), pt(R, j, 0), pt(R, j, H[j]), pt(R, i, H[i]), 'band', (1, .98, .94), max(1, round(w / 3.4)), 0, 7)
        roof = [r - 6 for r in I]; m.flat([pt(R, i, H[i]), pt(R, j, H[j]), pt(roof, j, H[j] + 4), pt(roof, i, H[i] + 4)], 'white'); m.flat([pt(roof, i, H[i] + 4), pt(roof, j, H[j] + 4), pt(R, j, H[j] - .5), pt(R, i, H[i] - .5)][::-1][::-1], 'white')
        s = [r + 34 for r in I]; m.flat([pt(s, i, H[i] - 8), pt(s, j, H[j] - 8), pt(I, j, 2), pt(I, i, 2)], 'maroon' if i % 4 else 'white')
    m.cap([pt(I, i, 0)[:2] for i in range(n)], 1, 'grass')
    for side in (1, -1):   # the arches, east and west, leaning a little outwards
        k = 22; mid = []
        for i in range(k + 1):
            t = math.pi * i / k; z = 118 * math.sin(t) ** .9 if 0 < i < k else 0; mid.append((cx + side * (96 + 30 * math.sin(t)), cy + 158 * math.cos(t), z))
        for i in range(k):
            a, b = Vector(mid[i]), Vector(mid[i + 1]); d = (b - a).normalized(); out = Vector((side, 0, 0)); u = (out - d * out.dot(d)).normalized(); v = d.cross(u); s = 2.6
            c = [(u * s + v * s), (-u * s + v * s), (-u * s - v * s), (u * s - v * s)]
            for p, q in zip(c, c[1:] + c[:1]): f = [tuple(a + p), tuple(a + q), tuple(b + q), tuple(b + p)]; m.flat(f, 'white'); m.flat(f[::-1], 'white')
            if 3 <= i <= k - 4 and i % 2: # stays down to the roof edge
                w = [tuple(a), (a.x, a.y + .5, a.z), (cx + side * 74, a.y * .62 + cy * .38 + .5, 53), (cx + side * 74, a.y * .62 + cy * .38, 53)]; m.flat(w, 'metal'); m.flat(w[::-1], 'metal')
    return m


def dome(ring):
    cx, cy = middle(ring); far = max(math.dist(p, (cx, cy)) for p in ring); wide = 150
    H = lambda x, y: 9 + 37 * max(0, 1 - ((x - cx) ** 2 + (y - cy) ** 2) / wide ** 2) ** .8
    return roofed(ring, H, step=17)


def arch_bridge(line):
    """Two white arches beside the path, joined by a low rail. The game draws the path itself."""
    m = Mesh(); a, b = line[0], line[-1]; L = math.dist(a, b); ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L; n = 14
    for side in (-1, 1):
        w = lambda s, z, o: (a[0] + ux * s - uy * side * (1.7 + o), a[1] + uy * s + ux * side * (1.7 + o), z); hi = lambda i: 5.2 * math.sin(math.pi * i / n)
        for i in range(n):
            s0, s1, z0, z1 = L * i / n, L * (i + 1) / n, hi(i), hi(i + 1); q = [w(s0, z0, 0), w(s1, z1, 0), w(s1, z1 + .45, 0), w(s0, z0 + .45, 0)]; r = [w(s0, z0 + .45, 0), w(s1, z1 + .45, 0), w(s1, z1 + .45, .4), w(s0, z0 + .45, .4)]
            o = [w(s0, z0, .4), w(s1, z1, .4), w(s1, z1 + .45, .4), w(s0, z0 + .45, .4)]
            for f in (q, r, o): m.flat(f, 'white'); m.flat(f[::-1], 'white')
            if i: v = [w(s0 - .06, 0, .2), w(s0 + .06, 0, .2), w(s0 + .06, z0, .2), w(s0 - .06, z0, .2)]; m.flat(v, 'metal'); m.flat(v[::-1], 'metal')
        rail = [w(0, .95, .1), w(L, .95, .1), w(L, 1.05, .1), w(0, 1.05, .1)]; m.flat(rail, 'metal'); m.flat(rail[::-1], 'metal')
    return m


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/aspire.json')); el = {f"{e['type']}/{e['id']}": e for e in data['elements']}; made = {}
    ring = lambda g, t=.6: S['simple_ring']([en(p) for p in g[:-1]], t)
    def put(key, m, smooth=False): m.build(PREFIX + key.replace('/', '_'), coll, mat, smooth); made[key] = m.tris()
    put('torch_shaft', torch_shaft(), True); put('torch_flame', torch_flame())
    parts = {'outer': [], 'inner': []}
    for q in el[STADIUM]['members']: parts[q['role']].append([en(p) for p in q['geometry']])
    put(STADIUM, stadium(*[S['ccw'](parts[k][0][:-1]) for k in ('outer', 'inner')]))
    put(DOME, dome(ring(el[DOME]['geometry'], 1.5)), True)
    for i, h in MINARETS.items():
        r = ring(el[i]['geometry'], .05); c = middle(r); put(i, minaret(circle(*c, 1.7, 8), h))
    for n, i in enumerate(BRIDGES): m = arch_bridge([en(p) for p in el[i]['geometry']]); m.build(f'{PREFIX}bridge_{n}', coll, mat); made[i] = m.tris()
    return made


def main():
    data = json.load(open(ROOT + '/data/aspire.json')); reg = json.load(open(ROOT + '/schemas/districts/aspire_buildings.json'))['buildings']
    s, colls = S['fresh_scene']('Aspire', PREFIX); mat = S['make_material'](S['make_atlas']()); lm = landmarks({}, colls['Landmarks'], mat); trees = []
    g = Mesh(); g.flat([(-4000, -4000, 0), (4000, -4000, 0), (4000, 4000, 0), (-4000, 4000, 0)], 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] == 'node': trees.append(en(e)); continue
        if e['type'] != 'way' or 'building' in t: continue
        p = [en(q) for q in e['geometry']]
        k = 'water' if t.get('natural') == 'water' else 'grass' if t.get('leisure') in ('park', 'garden', 'pitch') or t.get('landuse') == 'grass' else None
        if k and p[0] == p[-1] and len(p) > 4: g.cap(S['simple_ring'](p[:-1], 1.2), {'water': .16, 'grass': .06}[k], k)
        elif t.get('highway') in (*S['WIDTH'], 'primary', 'primary_link', 'trunk_link') and not t.get('tunnel'): S['ribbon'](g, S['simplify'](p, 1), S['WIDTH'].get(t['highway'], 11), .24, True)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); n = 0; done = {v[0] for v in LOOK.values()}
    for b in reg:
        if b['id'] in done or b['area_m2'] < 150: continue
        m = Mesh(); m.prism(S['simple_ring'](b['footprint_en'], 1.5), b.get('min_height_m', 0), b['height_m'], 'shop', (1, .98, .94), [S['simple_ring'](q, 1)[::-1] for q in b.get('holes_en', [])]); m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); n += m.tris()
    t = Mesh()
    for i, (x, y) in enumerate(trees[::2]):   # every second mapped tree
        h = 5 + i % 4; block(t, circle(x, y, .2, 3), 0, h * .5, 'trunk', cap=False); spire(t, circle(x, y, h * .33, 5), h * .35, h, 'palm')
    t.build(PREFIX + 'Trees', colls['Trees'], mat)
    S['lighting'](s); c = s.camera; c.location = (900, -560, 210); c.rotation_euler = (Vector((90, 40, 105)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 9000
    return {'landmarks': lm, 'ground': g.tris(), 'buildings': n, 'trees': t.tris()}


if globals().get('BUILD', True): result = main()
