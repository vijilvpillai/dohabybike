"""Builds the landmarks of Katara Cultural Village in Blender, in a scene of their own, "Katara".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from the amphitheatre, ground at 0.
Outlines are from OpenStreetMap. Published: a Greek-style amphitheatre for 5,000 with arched Islamic entrances; Katara Mosque
with nine domes, one minaret, and turquoise and purple tiles; a smaller mosque covered in gold; pigeon towers 15 m tall; a
children's mall shaped like presents wrapped in red and gold (taken here to be the building mapped as the children's museum).
All other heights, the way the amphitheatre faces, and every detail of shape are estimates.
"""
import bpy, json, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {'__file__': ROOT + '/scripts/build_airport.py', 'BUILD': False}
exec(compile(open(A['__file__']).read(), A['__file__'], 'exec'), A)
S, Mesh, block, spire, circle, middle, edges = (A[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'middle', 'edges'))
scaled = A['P']['scaled']
KX, KY = 111320 * math.cos(math.radians(25.359)), 110574
en = lambda p: ((p['lon'] - 51.526437) * KX, (p['lat'] - 25.360181) * KY)
PREFIX = 'KA_'
THEATRE, MOSQUE, GOLD, PIGEONS, GIFTS, LIGHT = 'relation/10668598', 'way/769412277', 'way/769499161', 'way/769412271', 'relation/10669429', 'way/769363801'
MIN_BLUE, MIN_GOLD = 'way/769412285', 'way/769499162'
for i, (k, c) in enumerate({'tile': (.20, .58, .64), 'purple': (.42, .30, .60), 'leaf': (.88, .67, .24), 'red': (.72, .09, .13), 'marble': (.90, .86, .78), 'lamp': (.98, .93, .78)}.items()): S['SW'][k] = 26 + i; S['COL'][k] = c   # 24 is taken by the airport tools
GLOW = {'lamp': .18}
FLAT = (0, 0, 1, (0, 0, 0), 0)
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower)
LOOK = {'theatre_wall': (THEATRE, 2, .07, 4.4, (.62, .52, .38), 0), 'theatre_seats': (THEATRE, *FLAT), 'mosque_walls': (MOSQUE, 2, .07, 4.2, (.05, .27, .34), 0), 'mosque_domes': (MOSQUE, *FLAT),
        **{i: (i, *FLAT) for i in (GOLD, PIGEONS, GIFTS, LIGHT, MIN_BLUE, MIN_GOLD)}}
MUD = (.93, .88, .84)


def dome(m, x, y, z, r, k, tint=(1, 1, 1), n=12):
    block(m, circle(x, y, r * 1.02, n), z, z + r * .3, k, tint, cap=False)
    m.lathe(x, y, [(r * math.cos(a), z + r * .3 + r * 1.05 * math.sin(a)) for a in (0, .35, .7, 1.05, 1.35)] + [(0, z + r * 1.4)], n, None, tint, k=k); spire(m, circle(x, y, .1, 4), z + r * 1.36, z + r * 1.8, 'leaf')


def theatre_wall(ring):
    m = Mesh(); m.walls(ring, 0, 9, 'stone', (1, .93, .84))
    for p, q in edges(ring[::-1]): m.flat([(*p, 0), (*q, 0), (*q, 9), (*p, 9)], 'marble')
    return m


def theatre_seats(ring):
    """Stepped seats in a half circle on the land side, looking over the stage towards the sea."""
    m = Mesh(); cx, cy = middle(ring); n, rows = 26, 10; a0, a1 = math.radians(78), math.radians(282)
    pt = lambda r, i, z: (cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n), z)
    for k in range(rows):
        r0, r1, z = 19 + 3 * k, 22 + 3 * k, .8 + .82 * k
        for i in range(n):
            aisle = i % 6 == 3; col = 'white' if aisle else 'marble'
            m.flat([pt(r0, i + 1, z - .82), pt(r0, i, z - .82), pt(r0, i, z), pt(r0, i + 1, z)], 'roof'); m.flat([pt(r0, i, z), pt(r1, i, z), pt(r1, i + 1, z), pt(r0, i + 1, z)], col)
    m.cap(circle(cx, cy, 18.8, 30), .15, 'white')
    stage = [(cx + 20, cy - 21), (cx + 34, cy - 21), (cx + 34, cy + 21), (cx + 20, cy + 21)]; block(m, stage, 0, 1.3, 'marble')
    for i in range(9): x, y = cx + 33, cy - 20 + 5 * i; block(m, circle(x, y, .62, 8), 1.3, 9.2, 'white', top=circle(x, y, .5, 8), cap=False); block(m, [(x - .9, y - .9), (x + .9, y - .9), (x + .9, y + .9), (x - .9, y + .9)], 9.2, 9.7, 'white')
    beam = [(cx + 32, cy - 21), (cx + 34, cy - 21), (cx + 34, cy + 21), (cx + 32, cy + 21)]; block(m, beam, 9.7, 11, 'marble'); block(m, beam[::-1], 9.7, 9.701, 'marble', cap=False)
    m.cap(ring, .05, 'paving'); return m


def mosque_walls(ring): m = Mesh(); m.walls(ring, 0, 8.4, 'stone', (.75, .95, 1)); return m


def mosque_domes(ring):
    m = Mesh(); cx, cy = middle(ring)
    for z0, z1, k in ((8.4, 9.1, 'purple'),): block(m, scaled(ring, 1.015), z0, z1, k)
    a = math.atan2(ring[1][1] - ring[0][1], ring[1][0] - ring[0][0]); ux, uy = math.cos(a), math.sin(a)
    for i in (-1, 0, 1):   # nine domes, the middle one largest
        for j in (-1, 0, 1): x, y = cx + (i * ux - j * uy) * 8.2, cy + (i * uy + j * ux) * 8.2; mid = i == j == 0; dome(m, x, y, 9.1, 4.6 if mid else 2.9, 'tile' if mid or (i + j) % 2 else 'purple')
    for p, q in edges(ring):   # bands of tile below the roof
        for z0, z1, k in ((6.9, 7.3, 'purple'), (7.5, 8.2, 'leaf')):
            L = math.dist(p, q); nx, ny = (q[1] - p[1]) / L * .06, -(q[0] - p[0]) / L * .06; m.flat([(p[0] + nx, p[1] + ny, z0), (q[0] + nx, q[1] + ny, z0), (q[0] + nx, q[1] + ny, z1), (p[0] + nx, p[1] + ny, z1)], k)
    return m


def minaret(c, h, r, k1, k2, n=10):
    m = Mesh(); block(m, circle(*c, r, n), 0, h * .62, k1, top=circle(*c, r * .8, n), cap=False)
    for i in range(3): z = h * (.12 + .17 * i); block(m, circle(*c, r * (1.03 - .055 * i), n), z, z + .7, k2, cap=False)
    block(m, circle(*c, r * 1.35, n), h * .62, h * .66, k2); block(m, circle(*c, r * 1.35, n)[::-1], h * .62, h * .6201, k2, cap=False)
    block(m, circle(*c, r * .62, n), h * .66, h * .84, k1, cap=False); spire(m, circle(*c, r * .82, n), h * .84, h, k2); return m


def gold(ring):
    m = Mesh(); block(m, ring, 0, 6, 'leaf'); block(m, scaled(ring, 1.03), 6, 6.5, 'leaf', (.9, .86, .8)); x, y = middle(ring); dome(m, x, y, 6.5, 4.4, 'leaf', n=14)
    for p, q in edges(ring):   # tall arched openings
        L = math.dist(p, q); n = int(L // 3.6)
        for i in range(n):
            t = (i + .5) / n; ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L; bx, by = p[0] + (q[0] - p[0]) * t + uy * .06, p[1] + (q[1] - p[1]) * t - ux * .06; m.flat([(bx + ux * a, by + uy * a, z) for a, z in ((-.6, .3), (.6, .3), (.6, 3.4), (.3, 4.1), (0, 4.4), (-.3, 4.1), (-.6, 3.4))], 'lamp')
    return m


def pigeons():
    """Three tapering mud towers, pierced by rows of nesting holes under wooden perches."""
    m = Mesh()
    for (x, y), H in (((-139.0, -110.6), 15), ((-137.3, -114.0), 13.6), ((-142.1, -113.5), 14.3)):
        r = lambda z: 2.9 - 1.25 * z / H; n = 14
        block(m, circle(x, y, 2.9, n), 0, H, 'sand', MUD, circle(x, y, r(H), n)); block(m, circle(x, y, r(H) * 1.12, n), H, H + .5, 'sand', MUD); spire(m, circle(x, y, r(H) * .8, 8), H + .5, H + 1.7, 'sand', MUD)
        for row in range(7):
            z = H * (.32 + .085 * row); d = r(z) + .03; k = 12
            for i in range(k):
                a = math.tau * (i + (row % 2) / 2) / k; c, s = math.cos(a), math.sin(a); w = .17; p = lambda o, u, v: (x + c * (d + o) - s * u, y + s * (d + o) + c * u, z + v)
                m.flat([p(0, -w, -.2), p(0, w, -.2), p(-.02, w, .18), p(-.02, -w, .18)], 'dark')
                if row % 2 == 0: m.flat([p(0, -.05, -.42), p(.6, -.05, -.42), p(.6, .05, -.42), p(0, .05, -.42)], 'trunk'); m.flat([p(0, -.05, -.42), p(0, .05, -.42), p(.6, .05, -.42), p(.6, -.05, -.42)], 'trunk')
    return m


def gifts(ring):
    """A present: red paper, gold ribbon up every long wall and across the top, and a bow."""
    m = Mesh(); H = 16; block(m, ring, 0, H, 'red'); block(m, scaled(ring, 1.02), H, H + 1.2, 'red', (1, .9, .9)); cx, cy = middle(ring)
    for p, q in edges(ring):
        L = math.dist(p, q)
        if L < 12: continue
        ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L; b = [(p[0] + (q[0] - p[0]) / 2 + ux * s + uy * .9, p[1] + (q[1] - p[1]) / 2 + uy * s - ux * .9) for s in (-1.8, 1.8)]
        m.flat([(*b[0], 0), (*b[1], 0), (*b[1], H + 1.3), (*b[0], H + 1.3)], 'leaf'); top = [(*b[0], H + 1.3), (*b[1], H + 1.3), (cx + ux * 1.8, cy + uy * 1.8, H + 1.32), (cx - ux * 1.8, cy - uy * 1.8, H + 1.32)]; m.flat(top, 'leaf')
    for a in (.4, 2.0, 3.5, 5.1):   # the bow
        c, s = math.cos(a), math.sin(a); loop = [(0, 0, 0), (4, -2.2, 3.4), (6.5, 0, 2.6), (4, 2.2, 3.4)]; f = [(cx + c * u - s * v, cy + s * u + c * v, H + 1.4 + w) for u, v, w in loop]; m.flat(f, 'leaf'); m.flat(f[::-1], 'leaf')
    return m


def lighthouse(c):
    m = Mesh(); r = 2.4
    for i in range(5): z = 2.6 * i; k0, k1 = r * (1 - .07 * i), r * (1 - .07 * (i + 1)); block(m, circle(*c, k0, 12), z, z + 2.6, 'red' if i % 2 else 'white', top=circle(*c, k1, 12), cap=False)
    block(m, circle(*c, 2.2, 12), 13, 13.4, 'white'); block(m, circle(*c, 1.2, 10), 13.4, 15.2, 'lamp', cap=False); spire(m, circle(*c, 1.6, 10), 15.2, 16.6, 'red'); return m


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/katara.json')); el = {f"{e['type']}/{e['id']}": e for e in data['elements']}; made = {}
    def ring(i, t=.4):
        if 'geometry' in el[i]: return S['simple_ring']([en(p) for p in el[i]['geometry'][:-1]], t)
        r = []   # outer ways of a multipolygon, already in order
        parts = [[en(p) for p in q['geometry']] for q in el[i]['members'] if q['role'] == 'outer']; r = parts.pop(0)
        while parts:
            k = next(k for k, p in enumerate(parts) if math.dist(p[0], r[-1]) < .3 or math.dist(p[-1], r[-1]) < .3); p = parts.pop(k); r += (p if math.dist(p[0], r[-1]) < .3 else p[::-1])[1:]
        return S['simple_ring'](r[:-1], t)
    def put(key, m, smooth=False): m.build(PREFIX + key.replace('/', '_'), coll, mat, smooth); made[key] = m.tris()
    put('theatre_wall', theatre_wall(ring(THEATRE, 1))); put('theatre_seats', theatre_seats(ring(THEATRE, 1)))
    put('mosque_walls', mosque_walls(ring(MOSQUE, 1.5))); put('mosque_domes', mosque_domes(ring(MOSQUE, 1.5)), True); put(MIN_BLUE, minaret(middle(ring(MIN_BLUE, .05)), 26, 1.7, 'tile', 'purple'), True)
    put(GOLD, gold(ring(GOLD, 1.2)), True); put(MIN_GOLD, minaret(middle(ring(MIN_GOLD, .05)), 14, 1.15, 'leaf', 'leaf', 8), True)
    put(PIGEONS, pigeons(), True); put(GIFTS, gifts(ring(GIFTS, 1.5))); put(LIGHT, lighthouse(middle(ring(LIGHT, .05))), True); return made


def main():
    reg = json.load(open(ROOT + '/schemas/districts/katara_buildings.json'))['buildings']; s, colls = S['fresh_scene']('Katara', PREFIX); mat = S['make_material'](S['make_atlas']()); lm = landmarks({}, colls['Landmarks'], mat)
    data = json.load(open(ROOT + '/data/katara.json')); g = Mesh(); g.flat([(-6000, -6000, -.6), (7000, -6000, -.6), (7000, 6000, -.6), (-6000, 6000, -.6)], 'water'); sea = next(e for e in data['elements'] if e['id'] == 1)
    coast = S['simplify']([en(p) for p in sea['members'][0]['geometry'][:-3]], 2); block(g, S['ccw'](coast + [(-6500, coast[-1][1]), (-6500, coast[0][1])]), -.6, 0, 'land')
    for q in sea['members'][1:]: block(g, S['simple_ring']([en(p) for p in q['geometry'][:-1]], 4), -.6, 0, 'land')
    for e in data['elements']:
        t = e['tags']
        if e['type'] != 'way' or 'building' in t: continue
        p = [en(q) for q in e['geometry']]; k = 'sand' if t.get('natural') == 'beach' else 'grass' if t.get('landuse') == 'grass' or t.get('leisure') in ('park', 'garden', 'pitch') else None
        if k and p[0] == p[-1] and len(p) > 4: g.cap(S['simple_ring'](p[:-1], 1), .08 if k == 'grass' else .04, k)
        elif t.get('highway') in (*S['WIDTH'], 'trunk', 'trunk_link', 'service') and not t.get('tunnel'): S['ribbon'](g, S['simplify'](p, .8), S['WIDTH'].get(t['highway'], 4.5 if t['highway'] == 'service' else 11), .2, True)
        elif t.get('highway') in ('footway', 'pedestrian'): S['ribbon'](g, S['simplify'](p, .8), 2.4, .14, False)
    g.build(PREFIX + 'Ground', colls['Ground'], mat); n = 0; done = {v[0] for v in LOOK.values()}
    for b in reg:
        if b['id'] in done: continue
        m = Mesh(); m.prism(S['simple_ring'](b['footprint_en'], 1), b.get('min_height_m', 0), b['height_m'], 'shop', (1, .92, .82), [S['simple_ring'](q, 1)[::-1] for q in b.get('holes_en', [])], roof='sand'); m.build(PREFIX + b['id'].replace('/', '_'), colls['Infill'], mat); n += m.tris()
    S['lighting'](s); c = s.camera; c.location = (330, -270, 120); c.rotation_euler = (Vector((-60, 10, 0)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.clip_end = 14000
    return {'landmarks': lm, 'ground': g.tris(), 'buildings': n}


if globals().get('BUILD', True): result = main()
