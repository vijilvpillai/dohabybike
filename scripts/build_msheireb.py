"""Builds the Msheireb and Souq Waqif district in Blender, in its own scene, "Msheireb".

Uses the atlas and mesh tools of build_west_bay.py; see there for how to run it. Metres from M7, ground at 0.
Positions and outlines are from OpenStreetMap. So is the 70 m height of the Fanar minaret; the heights of the
other minarets, the clock tower and the fort are estimates, as are all details of shape.
"""
import bpy, json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = {'__file__': ROOT + '/scripts/build_west_bay.py', 'BUILD': False}
exec(compile(open(S['__file__']).read(), S['__file__'], 'exec'), S)
S['LAND'] = 0
Mesh, ccw, simple_ring, simplify = S['Mesh'], S['ccw'], S['simple_ring'], S['simplify']
KX, KY = 111320 * math.cos(math.radians(25.2875)), 110574
en = lambda p: ((p['lon'] - 51.527832) * KX, (p['lat'] - 25.286921) * KY)
MUD, CREAM = (.93, .88, .84), (1, .97, .92)

FANAR, FORT, CLOCK = 'way/769153672', 'relation/2155761', 'way/769149389'
MINARETS = {'way/769149387': 26, 'way/769149362': 19, 'way/769890268': 20, 'way/775614902': 20}   # estimated heights


def middle(r): return sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)
def scaled(r, k): x, y = middle(r); return [(x + (p[0] - x) * k, y + (p[1] - y) * k) for p in r]
def circle(x, y, r, n): return [(x + r * math.cos(math.tau * i / n), y + r * math.sin(math.tau * i / n)) for i in range(n)]
def edges(r): return zip(r, r[1:] + r[:1])


def block(m, ring, z0, z1, k, tint=(1, 1, 1), top=None, cap=True):
    """Plain walls and a flat top; `top` is the upper outline of a tapering piece."""
    top = top or ring
    for (a, b), (c, d) in zip(edges(ring), edges(top)): m.flat([(*a, z0), (*b, z0), (*d, z1), (*c, z1)], k, tint)
    if cap: m.cap(top, z1, k, tint=tint)


def spire(m, ring, z0, z1, k, tint=(1, 1, 1)):
    x, y = middle(ring)
    for a, b in edges(ring): m.flat([(*a, z0), (*b, z0), (x, y, z1)], k, tint)


def fanar(ring):
    """A tower climbed by an outside ramp, after the minaret of Samarra, with an open domed lantern on top."""
    x, y = middle(ring); m = Mesh(); n, turns, top = 20, 5, 58.0; R, step = 4.7, .60; pitch = top / turns
    pt = lambda r, i, z: (x + r * math.cos(math.tau * i / n), y + r * math.sin(math.tau * i / n), z)
    rad = lambda t: R - step * (t + 1)
    rad0 = lambda t: rad(max(t, -1))
    for k in range(-n, (turns - 1) * n + n):
        t, u = k / n, (k + 1) / n; lo = lambda q: max(0, q * pitch); hi = lambda q: min(top, (q + 1) * pitch)
        r0, r1 = rad0(math.floor(t) + (t % 1)), rad0(math.floor(t) + (t % 1) + 1 / n)
        if hi(t) > lo(t) or hi(u) > lo(u):
            rail = lambda q: max(lo(q), hi(q) - 1.1)   # a pale parapet along the ramp
            m.flat([pt(r0, k, lo(t)), pt(r1, k + 1, lo(u)), pt(r1, k + 1, rail(u)), pt(r0, k, rail(t))], 'sand', CREAM)
            m.flat([pt(r0, k, rail(t)), pt(r1, k + 1, rail(u)), pt(r1, k + 1, hi(u)), pt(r0, k, hi(t))], 'white')
        if t + 1 < turns:   # the ramp
            m.flat([pt(r0, k, hi(t)), pt(r1, k + 1, hi(u)), pt(r1 - step, k + 1, hi(u)), pt(r0 - step, k, hi(t))], 'dark')
    r = rad(turns - 1) + .05; m.cap(circle(x, y, r, n), top, 'white')
    for i in range(6):   # lantern
        a = math.tau * i / 6; block(m, circle(x + (r - .45) * math.cos(a), y + (r - .45) * math.sin(a), .28, 4), top, 64, 'white', cap=False)
    block(m, circle(x, y, r, 12), 64, 65, 'white'); block(m, circle(x, y, r, 12)[::-1], 64, 64.001, 'white', cap=False)
    dome = [(r * .92 * math.cos(a), 65 + 3.6 * math.sin(a)) for a in (0, .4, .8, 1.2)] + [(0, 68.6)]
    m.lathe(x, y, dome, 12, None, k='white'); spire(m, circle(x, y, .12, 4), 68.5, 70, 'metal')
    return m


def minaret(ring, h):
    m, r = Mesh(), ring
    block(m, r, 0, h * .64, 'sand', CREAM, scaled(r, .86)); block(m, scaled(r, 1.22), h * .64, h * .67, 'white'); block(m, scaled(r, 1.22)[::-1], h * .64, h * .6401, 'white', cap=False)
    block(m, scaled(r, 1.18), h * .67, h * .71, 'white', cap=False)
    for a, b in edges(scaled(r, 1.12)): m.flat([(*b, h * .67), (*a, h * .67), (*a, h * .71), (*b, h * .71)], 'white')
    block(m, scaled(r, .6), h * .67, h * .86, 'sand', CREAM); block(m, scaled(r, .74), h * .86, h * .88, 'white')
    x, y = middle(r); w = max(math.dist(p, (x, y)) for p in r) * .5
    m.lathe(x, y, [(w * math.cos(a), h * .88 + h * .08 * math.sin(a)) for a in (0, .5, 1)] + [(0, h * .96)], 8, None, k='white'); spire(m, circle(x, y, .1, 4), h * .95, h, 'metal')
    return m


def merlons(m, ring, z, every, tint):
    for a, b in edges(ring):
        L = math.dist(a, b); n = int(L / every)
        if not n: continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        for i in range(n):
            s = (i + .5) * L / n; p = (a[0] + ux * s, a[1] + uy * s); q = lambda f, d: (p[0] + ux * f - uy * d, p[1] + uy * f + ux * d)
            block(m, [q(-.45, 0), q(.45, 0), q(.45, .35), q(-.45, .35)], z, z + .7, 'sand', tint)


def fort(b):
    """Al Koot Fort: a courtyard with three round corner towers, as mapped, and one square one at the north-west."""
    m = Mesh(); outer = simple_ring(b['footprint_en'], .5); inner = [ccw([tuple(p) for p in h])[::-1] for h in b['holes_en']]
    for r in (outer, *inner):
        for p, q in edges(r): m.flat([(*p, 0), (*q, 0), (*q, 4.5), (*p, 4.5)], 'sand', MUD)
    m.cap(outer, 4.5, 'sand', inner, MUD)
    c = [(330.9, -14.0), (341.5, -46.9), (305.6, -58.1)]; nw = (295.0, -24.7)
    for x, y in c:
        block(m, circle(x, y, 2.75, 14), 0, 7, 'sand', MUD, circle(x, y, 2.45, 14)); merlons(m, circle(x, y, 2.45, 7), 7, 1.9, MUD)
    u, v = (.955, .296), (.299, -.954); at = lambda s, t: (nw[0] + u[0] * s + v[0] * t, nw[1] + u[1] * s + v[1] * t)
    sq = ccw([at(-.15, -.15), at(7, -.15), at(7, 6.6), at(-.15, 6.6)]); block(m, sq, 0, 7.6, 'sand', MUD); merlons(m, sq, 7.6, 1.7, MUD)
    ne, se, sw = c; walls = [ccw([nw, sw, se, ne])]; merlons(m, walls[0], 4.5, 2.0, MUD)
    return m


def clock(ring):
    m = Mesh(); r = ring; s = scaled(r, .82)
    block(m, r, 0, 1.2, 'white'); block(m, s, 1.2, 13, 'white', cap=False); block(m, scaled(r, .96), 13, 13.6, 'sand', CREAM); block(m, scaled(r, .7), 13.6, 15.2, 'white', cap=False); spire(m, scaled(r, .86), 15.2, 18, 'sand', CREAM)
    x, y = middle(s)
    for a, b in edges(s):
        L = math.dist(a, b); ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L; cx, cy = (a[0] + b[0]) / 2 + uy * .06, (a[1] + b[1]) / 2 - ux * .06
        for rad, k, out in ((1.5, 'dark', 0), (1.32, 'white', .03)):
            pts = [(cx + ux * rad * math.cos(t) + uy * out, cy + uy * rad * math.cos(t) - ux * out, 10.9 + rad * math.sin(t)) for t in [math.tau * i / 14 for i in range(14)]]
            m.flat(pts, k)
        hand = lambda ang, len_, w: [(cx + uy * .06 + ux * p, cy - ux * .06 + uy * p, 10.9 + q) for p, q in [(-w * math.cos(ang), w * math.sin(ang)), (w * math.cos(ang), -w * math.sin(ang)), (len_ * math.sin(ang), len_ * math.cos(ang))]]
        m.flat(hand(.9, 1.1, .08), 'dark'); m.flat(hand(-1.05, .75, .1), 'dark')   # ten past ten
    return m


IDS = [FANAR, FORT, CLOCK, *MINARETS]
LOOK = {i: (i, 0, 0, 1, (0, 0, 0), 0) for i in IDS}   # everything here is plain-coloured, so the facade values go unused
PREFIX = 'MS_'


def outlines():
    """Outlines too small for the register, straight from the bundled map."""
    d = json.load(open(ROOT + '/data/msheireb.json')); out = {}
    for e in d['elements']:
        i = f"{e['type']}/{e['id']}"
        if i in IDS and e['type'] == 'way': out[i] = ccw([en(p) for p in e['geometry'][:-1]])
    return d, out


def landmarks(B, coll, mat):
    _, ring = outlines(); made = {FANAR: fanar(ring[FANAR]), FORT: fort(B[FORT]), CLOCK: clock(ring[CLOCK]), **{i: minaret(ring[i], h) for i, h in MINARETS.items()}}
    for i, m in made.items(): m.build(PREFIX + i.replace('/', '_'), coll, mat, smooth=i == FANAR)
    return {i: m.tris() for i, m in made.items()}


def main():
    reg = json.load(open(ROOT + '/schemas/districts/msheireb_buildings.json'))['buildings']; B = {b['id']: b for b in reg}
    s, colls = S['fresh_scene']('Msheireb', PREFIX); mat = S['make_material'](S['make_atlas']()); data, ring = outlines(); tris = {}
    lm = landmarks(B, colls['Landmarks'], mat)
    g = Mesh(); g.flat([(-900, -900, 0), (1300, -900, 0), (1300, 900, 0), (-900, 900, 0)], 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] == 'way' and 'building' not in t and 'highway' not in t and len(e['geometry']) > 4 and e['geometry'][0] == e['geometry'][-1]:
            k = 'water' if t.get('natural') == 'water' else 'grass' if t.get('landuse') == 'grass' or t.get('leisure') else None
            if k: g.cap(simple_ring([en(p) for p in e['geometry'][:-1]], .8), .1 + (.03 if k == 'water' else 0), k)
        if e['type'] == 'way' and t.get('highway') and t.get('tunnel') in (None, 'no') and t.get('indoor') != 'yes' and float(t.get('layer') or 0) >= 0:
            foot = t['highway'] not in S['WIDTH'] and t['highway'] not in ('primary', 'trunk', 'service', 'living_street')
            if foot: continue   # the lanes of the souq would cost more triangles than its buildings
            S['ribbon'](g, simplify([en(p) for p in e['geometry']], .8), {'primary': 11, 'service': 4.5}.get(t['highway'], S['WIDTH'].get(t['highway'], 7)), .2, True)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); tris['ground'] = g.tris(); tris['buildings'] = 0
    for b in reg:
        if b['id'] in IDS: continue
        E, h = b['center_en'][0], b['height_m']; souq = 215 < E < 670 and h <= 16; m = Mesh()
        style, tint = ('stone', (1, .9, .78)) if souq else ('stone' if len(b['id']) % 2 else 'band', (1, .98, .95)) if h >= 12 else ('shop', (1, .97, .92))
        m.prism(simple_ring(b['footprint_en'], 1.2), 0, h, style, tint, [simple_ring(q, 1)[::-1] for q in b.get('holes_en', [])], roof='sand' if souq else 'roof')
        m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); tris['buildings'] += m.tris()
    S['lighting'](s); from mathutils import Vector
    c = s.camera; c.location = (930, -170, 95); c.rotation_euler = (Vector((560, 160, 10)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 9000
    return {'landmarks': lm, 'tris': tris, 'total': sum(tris.values()) + sum(lm.values())}


if globals().get('BUILD', True): result = main()
