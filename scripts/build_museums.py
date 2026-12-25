"""Builds the Museum of Islamic Art and the National Museum of Qatar in Blender, in a scene of their own, "Museums".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from the Museum of Islamic Art, ground at 0.
Outlines are from OpenStreetMap. Known: I. M. Pei's museum is cream limestone, blocks that step back and turn from square to
octagon up to a central tower with an eye-like opening, with an education wing across a courtyard; Jean Nouvel's museum is a
ring of interlocking sand-coloured discs, like a desert rose. The sizes of the tiers and every single disc are estimates.
"""
import bpy, json, math, os, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = {'__file__': ROOT + '/scripts/build_plain_district.py', 'BUILD': False}
exec(compile(open(D['__file__']).read(), D['__file__'], 'exec'), D)
S, Mesh, edges = D['S'], D['Mesh'], D['edges']
SLUG, PREFIX, MIA, NATIONAL = 'museums', 'MU_', 'relation/10671567', 'way/680315530'
for i, (k, c) in enumerate({'lime': (.86, .80, .68), 'limeshade': (.74, .68, .56), 'rose': (.80, .70, .55), 'roseshade': (.70, .60, .46)}.items()): S['SW'][k] = 26 + i; S['COL'][k] = c
LOOK = {'mia': (MIA, 0, 0, 1, (0, 0, 0), 0), 'national': (NATIONAL, 0, 0, 1, (0, 0, 0), 0)}
GLOW = {}


def mia(ring):
    m = Mesh(); a0 = math.radians(22); cx, cy = -22, 6
    def tier(corners, r, z0, z1, turn=0, k='lime'):
        p = [(cx + r * math.cos(a0 + math.radians(turn) + math.tau * (i + .5) / corners), cy + r * math.sin(a0 + math.radians(turn) + math.tau * (i + .5) / corners)) for i in range(corners)]
        for i, (a, b) in enumerate(edges(p)): m.flat([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], k if i % 2 == 0 else 'limeshade')
        m.cap(p, z1, 'lime'); return p
    for i, (a, b) in enumerate(edges(ring)):
        m.flat([(*a, 0), (*b, 0), (*b, 13), (*a, 13)], 'lime')
        if math.dist(a, b) > 14:   # tall slits in the long walls
            n = int(math.dist(a, b) // 8); ux, uy = (b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b)
            for j in range(n):
                s = (j + .5) / n * math.dist(a, b); q = [(a[0] + ux * (s + e) + uy * .06, a[1] + uy * (s + e) - ux * .06) for e in (-.5, .5)]; m.flat([(*q[0], 3), (*q[1], 3), (*q[1], 9.5), (*q[0], 9.5)], 'dark')
    m.cap(ring, 13, 'lime')
    tier(4, 45, 13, 19); tier(8, 29, 19, 25); tier(4, 27, 25, 31, 45); tier(8, 18.5, 31, 36); top = tier(4, 15.5, 36, 45)
    for a, b in edges(top):        # the "eyes" near the top of the tower: a crescent in every face
        L = math.dist(a, b); ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L; at = lambda s, z: (a[0] + ux * s + uy * .08, a[1] + uy * s - ux * .08, z); n = 8
        lo = [(L / 2 - 6 + 12 * i / n, 40.2 + 2.6 * (1 - ((i - n / 2) / (n / 2)) ** 2)) for i in range(n + 1)]
        for (s0, z0), (s1, z1) in zip(lo, lo[1:]): m.flat([at(s0, 40.2), at(s1, 40.2), at(s1, z1), at(s0, z0)], 'dark')
    tier(8, 6.5, 45, 47.5, 0, 'limeshade'); return m


def national(ring):
    m = Mesh(); r = random.Random(974); n = 18
    inside = lambda x, y: sum((a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] for a, b in edges(ring)) % 2
    gap = lambda x, y: min(math.dist((x, y), (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) for a, b in edges(ring) for t in (0, .5, 1))
    for a, b in edges(ring): m.flat([(*a, 0), (*b, 0), (*b, 6.5), (*a, 6.5)], 'roseshade')
    m.cap(ring, 6.5, 'rose'); x0, x1 = min(p[0] for p in ring), max(p[0] for p in ring); y0, y1 = min(p[1] for p in ring), max(p[1] for p in ring); spots = []
    while len(spots) < 95:
        x, y = r.uniform(x0, x1), r.uniform(y0, y1)
        if inside(x, y) and gap(x, y) > 2.5 and all(math.dist((x, y), q) > 8.5 for q in spots) or len(spots) and r.random() < 1e-5: spots.append((x, y))
        elif r.random() < .0004: break
    for x, y in spots:
        R = min(19, 6.5 + gap(x, y) * .75 + r.uniform(0, 5)); lean, turn, z = math.radians(r.choice((r.uniform(8, 28), r.uniform(48, 80)))), r.uniform(0, math.tau), r.uniform(5, 12); half = .55
        nx, ny, nz = math.sin(lean) * math.cos(turn), math.sin(lean) * math.sin(turn), math.cos(lean); ux, uy, uz = -math.sin(turn), math.cos(turn), 0; vx, vy, vz = ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux
        at = lambda i, h, q=1: (x + (ux * math.cos(math.tau * i / n) + vx * math.sin(math.tau * i / n)) * R * q + nx * h, y + (uy * math.cos(math.tau * i / n) + vy * math.sin(math.tau * i / n)) * R * q + ny * h, z + (uz * math.cos(math.tau * i / n) + vz * math.sin(math.tau * i / n)) * R * q + nz * h)
        shade = r.uniform(.92, 1.04); t = (min(1, shade),) * 3
        m.flat([at(i, half) for i in range(n)], 'rose', t); m.flat([at(i, -half) for i in range(n)][::-1], 'roseshade', t)
        for i in range(n): m.flat([at(i, -half), at(i + 1, -half), at(i + 1, half), at(i, half)], 'rose', t)
    return m


def landmarks(B, coll, mat):
    made = {}; ring = lambda i, t: S['ccw'](S['simple_ring'](B[i]['footprint_en'], t))
    for key, m in (('mia', mia(ring(MIA, .5))), ('national', national(ring(NATIONAL, 1)))): m.build(PREFIX + key, coll, mat); made[key] = m.tris()
    return made


if globals().get('BUILD', True):
    s, colls, mat = D['stage'](SLUG); reg = {b['id']: b for b in json.load(open(ROOT + '/schemas/districts/museums_buildings.json'))['buildings']}
    result = {'landmarks': landmarks(reg, colls['Landmarks'], mat), **D['context'](SLUG, colls, mat, (MIA, NATIONAL))}; D['light'](s, SLUG)
