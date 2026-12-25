"""Builds the landmarks of Old Doha Port in Blender, in a scene of their own, "OldDohaPort".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from the fish market, ground at 0.
Outlines are from OpenStreetMap. Published: the Grand Cruise Terminal is sand-coloured, of two storeys, with a facade of 1,154
arches; the fish market, Chabrat Al Mina, has a glass ceiling; the Mina District is painted in pastels. Heights, the roofs,
and the generic cruise ship and dhows with their berths are estimates.
"""
import bpy, json, math, os, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = {'__file__': ROOT + '/scripts/build_plain_district.py', 'BUILD': False}
exec(compile(open(D['__file__']).read(), D['__file__'], 'exec'), D)
S, Mesh, block, spire, circle, middle, edges = (D[k] for k in ('S', 'Mesh', 'block', 'spire', 'circle', 'middle', 'edges'))
SLUG, PREFIX = 'old-doha-port', 'DP_'
KX, KY = 111320 * math.cos(math.radians(25.302055)), 110574
en = lambda p: ((p['lon'] - 51.551724) * KX, (p['lat'] - 25.302055) * KY)
TERMINAL, MARKET = 'way/1133994868', 'way/1133995234'
for i, (k, c) in enumerate({'skylight': (.72, .90, .92), 'hull': (.10, .16, .30), 'wood': (.46, .27, .14), 'sail': (.94, .91, .82)}.items()): S['SW'][k] = 26 + i; S['COL'][k] = c
GLOW = {'skylight': .50}
# The terminal: bays of 2.4 m on four rows give close to 1,154 arches round the building.
LOOK = {'terminal_walls': (TERMINAL, 2, .07, 4, (.66, .52, .35), 0), 'terminal_roof': (TERMINAL, 0, 0, 1, (0, 0, 0), 0), 'market_walls': (MARKET, 2, .07, 4, (.70, .60, .46), 0), 'market_roof': (MARKET, 0, 0, 1, (0, 0, 0), 0)}
NO_LOBBY = ('terminal_walls',)
PASTEL = [(1, .80, .72), (1, .93, .72), (.80, .95, .86), (.80, .90, 1), (1, .84, .88), (1, .97, .88)]
SHIP = (560, 213, math.atan2(-.908, .419))   # along the quay on the west side of the terminal
MOORED = [(-168, -578), (-98, -312), (-56, -284), (0, -214), (28, -564), (56, -480), (126, -452), (-126, -326), (350, -480), (308, -396), (168, -550), (-210, -620), (-28, -592), (224, -662)]


def terminal_walls(ring):
    m = Mesh()
    for p, q in edges(ring): m.quad((*p, 0), (*q, 0), (*q, 16), (*p, 16), 'stone', (1, .90, .74), max(1, round(math.dist(p, q) / 2.4)), 0, 4)
    return m


def terminal_roof(ring):
    m = Mesh(); inner = D['A']['P']['scaled'](ring, .9); lid = D['A']['P']['scaled'](ring, .78); m.cap(ring, 16, 'sand', [inner[::-1]]); block(m, inner, 16, 18.2, 'sand', (1, .93, .84), cap=False); m.cap(inner, 18.2, 'roof', [lid[::-1]])
    a, b, c, d = lid; mid = lambda p, q: ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)   # a long skylight with a ridge
    e, f = (mid(a, b), mid(c, d)) if math.dist(a, b) < math.dist(b, c) else (mid(b, c), mid(d, a)); r = [a, b, c, d]
    for p, q in edges(r):
        near = lambda x: e if math.dist(x, e) < math.dist(x, f) else f; u, v = near(p), near(q)
        if u == v: m.flat([(*p, 18.2), (*q, 18.2), (*u, 21)], 'skylight')
        else: m.flat([(*p, 18.2), (*q, 18.2), (*v, 21), (*u, 21)], 'skylight')
    return m


def market_walls(ring): m = Mesh(); m.walls(ring, 0, 8, 'stone', (1, .95, .88)); return m


def market_roof(ring):
    m = Mesh(); inner = D['A']['P']['scaled'](ring, .84); m.cap(ring, 8, 'sand', [inner[::-1]]); x, y = middle(inner)
    for p, q in edges(inner):   # a low glass pyramid, ribbed
        n = 8
        for i in range(n):
            u, v = [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in (i / n + .008, (i + 1) / n - .008)]; m.flat([(*u, 8), (*v, 8), (x, y, 13.5)], 'skylight')
    return m


def ship():
    """A generic cruise ship, 290 m long, bow towards +x."""
    m = Mesh(); L, w = 145, 17.5
    def deck(z, x0, x1, k): b = min(1, k); return [(x0, -w * b), (x1 - 34, -w * b), (x1 - 10, -w * b * .6), (x1, 0), (x1 - 10, w * b * .6), (x1 - 34, w * b), (x0, w * b)]
    block(m, deck(0, -L + 4, L - 14, .93), -1, 13, 'hull', top=deck(13, -L, L, 1)); block(m, deck(13, -L, L, 1), 13, 14.2, 'white')
    for i in range(9):
        z = 14.2 + 3.1 * i; ring = deck(z, -L + 8 + i * 2.4, L - 34 - i * 4.5, .97 - .012 * i); block(m, ring, z, z + 1.7, 'dark', cap=False); block(m, D['A']['P']['scaled'](ring, 1.012), z + 1.7, z + 3.1, 'white')
    block(m, [(-70, -7), (-50, -7), (-50, 7), (-70, 7)], 42, 53, 'hull', top=[(-74, -5), (-60, -5), (-60, 5), (-74, 5)]); spire(m, circle(62, 0, 1.4, 6), 42, 56, 'white'); return m


def dhow():
    """A wooden dhow, 22 m long, bow towards +x, its sail furled along the yard."""
    m = Mesh(); keel = [(-9, -1.6), (3, -1.9), (9, 0), (3, 1.9), (-9, 1.6)]; rim = [(-10.5, -2.7), (2, -3), (11.5, 0), (2, 3), (-10.5, 2.7)]; lift = [3.1, 1.9, 3.7, 1.9, 3.1]
    for i in range(5): j = (i + 1) % 5; a, b, c, d = (*keel[i], -.4), (*keel[j], -.4), (*rim[j], lift[j]), (*rim[i], lift[i]); m.flat([a, b, c, d], 'wood'); m.flat([d, c, b, a], 'wood', (.8, .8, .8))
    m.cap([(p[0] * .9, p[1] * .86) for p in rim], 1.6, 'trunk'); block(m, [(-9, -1.9), (-4, -1.9), (-4, 1.9), (-9, 1.9)], 1.6, 4, 'wood'); block(m, [(-9.4, -2.2), (-3.6, -2.2), (-3.6, 2.2), (-9.4, 2.2)], 4, 4.25, 'sail')
    block(m, circle(1, 0, .22, 5), 1.6, 13, 'trunk', cap=False)
    y = [(-7, 5.2), (8, 13.6)]; q = [(y[0][0], .1, y[0][1]), (y[1][0], .1, y[1][1]), (y[1][0], .1, y[1][1] + .55), (y[0][0], .1, y[0][1] + .75)]; m.flat(q, 'sail'); m.flat(q[::-1], 'sail'); return m


def landmarks(B, coll, mat):
    data = json.load(open(ROOT + '/data/old-doha-port.json')); el = {f"{e['type']}/{e['id']}": e for e in data['elements']}; made = {}
    ring = lambda i: S['simple_ring']([en(p) for p in el[i]['geometry'][:-1]], .4)
    def put(key, m): m.build(PREFIX + key, coll, mat); made[key] = m.tris()
    put('terminal_walls', terminal_walls(ring(TERMINAL))); put('terminal_roof', terminal_roof(ring(TERMINAL))); put('market_walls', market_walls(ring(MARKET))); put('market_roof', market_roof(ring(MARKET)))
    lines = [[en(p) for p in e['geometry']] for e in data['elements'] if e['type'] == 'way' and e['tags'].get('width') == '2.4' and len(e['tags']) == 2] + [[en(p) for p in q['geometry']] for e in data['elements'] if e['id'] == 1 for q in e['members']]
    def along(x, y):   # moored parallel to the nearest quay
        best = min(((math.dist((x, y), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), math.atan2(b[1] - a[1], b[0] - a[0])) for l in lines for a, b in zip(l, l[1:]) if math.dist(a, b) > 3), key=lambda t: t[0]); return best[1]
    for name, m, spots in (('ship', ship(), [SHIP]), ('dhow', dhow(), [(x, y, along(x, y)) for x, y in MOORED])):
        o = m.build(f'{PREFIX}{name}0', coll, mat); me = o.data; bpy.data.objects.remove(o); made[name] = [len(spots), m.tris()]
        for n, (x, y, a) in enumerate(spots): o = bpy.data.objects.new(f'{PREFIX}{name}_{n}', me); o.location, o.rotation_euler = (x, y, 0), (0, 0, a); coll.objects.link(o)
    return made


if globals().get('BUILD', True):
    s, colls, mat = D['stage'](SLUG); result = {'landmarks': landmarks({}, colls['Landmarks'], mat), **D['context'](SLUG, colls, mat, (TERMINAL, MARKET), PASTEL)}; D['light'](s, SLUG)
