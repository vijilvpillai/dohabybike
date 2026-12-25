"""Builds Qatar Airways Tower 3, the "Eye of Qatar", in Blender, in a scene of its own district, "QatarAirways".

Uses the tools of build_west_bay.py; see there for how to run it. Metres from Tower 3, ground at 0.
The footprint is from OpenStreetMap. The shape and colours follow published photographs (Arthur Best Consulting Engineers, Blue Wave,
Time Out Doha): an oval drum clad in blue ribs lies across sloping stone ends; its raked face, towards Airport Road, is a web of pale
ribs over gold, green, red and blue panels round a golden glass iris, with a slit from the iris to the south-east end; a perforated
stone fin rises behind. The back repeats the front, as the owner of this
project asked; no photograph shows it. There are no published dimensions: heights are scaled from the photographs.
"""
import bpy, json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = {'__file__': ROOT + '/scripts/build_plain_district.py', 'BUILD': False}
exec(compile(open(D['__file__']).read(), D['__file__'], 'exec'), D)
S, Mesh = D['S'], D['Mesh']
SLUG, PREFIX, EYE = 'qatar-airways', 'QA_', 'way/458166677'
SWATCHES = {'eyeblue': (.24, .50, .76), 'gold': (.80, .62, .20), 'green': (.42, .62, .22), 'red': (.66, .10, .12), 'sky': (.30, .58, .74), 'iris': (.74, .54, .16), 'beige': (.80, .71, .55)}
for k, i, c in zip(SWATCHES, (15, 25, 26, 27, 28, 29, 30), SWATCHES.values()): S['SW'][k] = i; S['COL'][k] = c
GLOW = {'iris': .18, 'gold': .175, 'green': .134, 'red': .2, 'sky': .066}   # the panels light up in their own colours at night
# object: (replaces, style, seed, storey height, wall colour, bays round a round tower)
LOOK = {'eye_drum': (EYE, 0, 0, 1, (0, 0, 0), 0), 'eye_base': (EYE, 1, .36, 4, (.05, .08, .11), 0)}
# s runs along the road face, from its north-west end to its south-east end; t runs inwards, away from the road.
MID, ALONG, IN = (-14.65, -18), (.784, -.6207), (.6207, .784)
at = lambda s, t, z: (MID[0] + ALONG[0] * s + IN[0] * t, MID[1] + ALONG[1] * s + IN[1] * t, z)
A, B, CZ, DEEP, SLIT = 52.5, 18.5, 27, 46, 2.3
front = lambda z, out=0: 1 + (z - CZ + B) * .2 - out      # the face leans back
face = lambda s, z, out=0: at(s, front(z, out), z)
back = lambda z, out=0: DEEP - front(z, out)              # and the other one leans the other way


def both(m, side):
    """Adds a front to the mesh, and its mirror image at the back."""
    def flip(p): t = (p[0] - MID[0]) * IN[0] + (p[1] - MID[1]) * IN[1]; return (p[0] + IN[0] * (DEEP - 2 * t), p[1] + IN[1] * (DEEP - 2 * t), p[2])
    for f in side.f: v, uv, tint = [side.v[i] for i in f], [side.uv[i] for i in f], side.c[f[0]][:3]; m.face(v, uv, tint); m.face([flip(p) for p in v][::-1], uv[::-1], tint)


def drum():
    m, e_ = Mesh(), Mesh(); n = 48; a0 = math.asin(SLIT / B)   # e_: everything on the face, which both sides share
    th = [a0 + (math.tau - 2 * a0) * i / n for i in range(n + 1)]     # everything but the slit
    oval = lambda k, a: (((1 - k) * 19 + k * A) * math.cos(a), CZ + ((1 - k) * 8.2 + k * B) * math.sin(a))
    q = lambda k0, k1, a, b, c, out, tint=(1, 1, 1): e_.flat([face(*oval(k0, b), out), face(*oval(k0, a), out), face(*oval(k1, a), out), face(*oval(k1, b), out)], c, tint)
    rings = [0, .16, .33, .51, .70, .90]
    for i, (a, b) in enumerate(zip(th, th[1:])):
        deg = math.degrees((a + b) / 2); shade = (1, 1, 1) if i % 2 else (.86, .88, .92)
        (s0, z0), (s1, z1) = oval(1, a), oval(1, b)
        m.flat([at(s0, front(z0), z0), at(s0, back(z0), z0), at(s1, back(z1), z1), at(s1, front(z1), z1)], 'eyeblue', shade)   # ribbed side
        q(.90, 1, a, b, 'eyeblue', .5, shade)
        for r, (k0, k1) in enumerate(zip(rings, rings[1:])):
            mixed = (i + 2 * r) % 3
            c = 'red' if 62 < deg < 112 and r > 0 else 'green' if 112 <= deg < 160 and mixed else 'sky' if (285 < deg or deg < 40) and mixed == 1 else 'red' if 205 < deg < 250 and mixed == 1 and r > 2 else 'gold'
            q(k0, k1, a, b, c, 0, (.82, .82, .82) if (i + r) % 4 == 0 else (1, 1, 1))
            w = .011; q(max(0, k1 - w), k1 + w, a, b, 'white', .35)
        d = .012; e = lambda k: d * (1 if k else 1.7)                 # the ribs that run out from the iris
        if i % 2 == 0: e_.flat([face(*oval(0, a + e(0)), .32), face(*oval(0, a - e(0)), .32), face(*oval(.9, a - e(1) * .6), .32), face(*oval(.9, a + e(1) * .6), .32)], 'white')
    # Iris: a shallow glass dome in a pale frame
    k, steps = 32, [(1, 0), (.86, 1.5), (.55, 2.9), (0, 3.5)]; dome = lambda r, o, i: face(19 * r * math.cos(math.tau * i / k), CZ + 8.2 * r * math.sin(math.tau * i / k), o + .3)
    for i in range(k):
        f = [dome(1.07, .4, i + 1), dome(1, .4, i + 1), dome(1, .4, i), dome(1.07, .4, i)]; e_.flat(f[::-1], 'white')
        for (r0, o0), (r1, o1) in zip(steps, steps[1:]):
            p = [dome(r0, o0, i), dome(r0, o0, i + 1), dome(r1, o1, i + 1), dome(r1, o1, i)]; e_.flat(p if r1 else p[:3], 'iris', (1, 1, 1) if (i + int(r1 * 10)) % 2 else (.86, .84, .80))
    # The slit: two stone ledges with a row of windows between, round the end and along it to the back
    x = A * math.cos(a0)
    for lo, hi, c, out in ((-SLIT, -.8, 'beige', .45), (-.8, .8, 'dark', -.5), (.8, SLIT, 'beige', .45)):
        z0, z1 = CZ + lo, CZ + hi; e_.flat([face(19.6, z0, out), face(x, z0, out), face(x, z1, out), face(19.6, z1, out)], c)
        m.flat([at(x, front(z0, out), z0), at(x, back(z0, out), z0), at(x, back(z1, out), z1), at(x, front(z1, out), z1)], c)
    both(m, e_)
    # North-west end: three rows of windows in the ribs, and the open lattice above them
    side = lambda z, out: -A * math.sqrt(max(0, 1 - ((z - CZ) / B) ** 2)) - out
    for z in (21, 26, 31): m.flat([at(side(z, .3), 37, z), at(side(z, .3), 9, z), at(side(z + 2.6, .3), 9, z + 2.6), at(side(z + 2.6, .3), 37, z + 2.6)], 'dark')
    top = [math.radians(d) for d in (102, 112, 122, 132, 142, 152)]; up = lambda a, t, o: at((A + o) * math.cos(a), t, CZ + (B + o) * math.sin(a))
    for i, (a, b) in enumerate(zip(top, top[1:])):
        for j in range(4): t0, t1 = 11 + j * 6, 16 + j * 6; m.flat([up(a, t0, .35), up(a, t1, .35), up(b - .02, t1, .35), up(b - .02, t0, .35)], 'metal', (.80, .82, .84) if (i + j) % 2 else (.62, .64, .66))
    # Fin
    p = [(-40, 34), (14, 40), (14, 44.5), (-19, 57), (-28, 57)]; t0, t1 = 17.5, 28.5   # in the middle, so that it shows alike from both sides
    m.flat([at(s, t0, z) for s, z in p], 'beige'); m.flat([at(s, t1, z) for s, z in p[::-1]], 'beige')
    for (s0, z0), (s1, z1) in zip(p, p[1:] + p[:1]): m.flat([at(s0, t0, z0), at(s0, t1, z0), at(s1, t1, z1), at(s1, t0, z1)], 'beige', (.92, .92, .92))
    c = Mesh()                                                         # its perforated courses, on both faces
    for i in range(5): z = 47 + i * 1.9; s0, s1 = -40 + (z - 34) * 12 / 23 + 1.5, 14 - (z - 44.5) * 33 / 12.5 - 2; c.flat([at(s0, t0 - .1, z), at(s1, t0 - .1, z), at(s1 - 1.8, t0 - .1, z + .7), at(s0 + .4, t0 - .1, z + .7)], 'metal', (.74, .72, .68))
    both(m, c)
    return m


def base():
    """Stone ends that slope inwards, dark glass between them, and three doors under steel hoops."""
    m, e_ = Mesh(), Mesh(); top = 15; lo = lambda s, t: at(s, t, 0); hi = lambda s, t: at(s, t, top)
    F0, F1, R0, R1, X0, X1 = 1.2, 8, 44.8, 38, 52, 37
    e_.quad(lo(-44, F0), lo(44, F0), hi(31, F1), hi(-31, F1), 'glass', (1, 1, 1), 22, 0, 4)
    for a, b, c, d in ((-X0, -44, -31, -X1), (44, X0, X1, 31)): e_.flat([lo(a, F0), lo(b, F0), hi(c, F1), hi(d, F1)], 'beige')
    m.flat([lo(X0, F0), lo(X0, R0), hi(X1, R1), hi(X1, F1)], 'beige', (.95, .95, .95)); m.flat([lo(-X0, R0), lo(-X0, F0), hi(-X1, F1), hi(-X1, R1)], 'beige', (.95, .95, .95))
    for s in (-1, 1):                                                  # the slanting window in each stone end
        e = lambda t, k: at(s * (X0 + .15 - (X0 - X1) * k), t, top * k); q = [e(17, .02), e(25, .02), e(29, .86), e(21, .86)]; m.flat(q if s > 0 else q[::-1], 'dark')
    for c in (-27, 0, 27):
        hoop = lambda i, t, r: at(c + r * 5.2 * math.cos(math.pi * (1.12 - 1.24 * i / 10)), t, max(.05, 1.5 + r * 3.6 * math.sin(math.pi * (1.12 - 1.24 * i / 10))))
        for t in (-3.4, -1.2, 1):
            for i in range(10):
                f = [hoop(i, t, .9), hoop(i, t, 1), hoop(i + 1, t, 1), hoop(i + 1, t, .9)]; e_.flat(f, 'metal'); e_.flat(f[::-1], 'metal')
                r = [hoop(i, t, 1), hoop(i, t + .5, 1), hoop(i + 1, t + .5, 1), hoop(i + 1, t, 1)]; e_.flat(r, 'metal'); e_.flat(r[::-1], 'metal')
        e_.flat([at(c - 3, -.6, 0), at(c + 3, -.6, 0), at(c + 3, -.6, 3.4), at(c - 3, -.6, 3.4)], 'dark'); e_.flat([at(c - 3.3, -.7, 3.4), at(c + 3.3, -.7, 3.4), at(c + 3.3, -.7, 3.9), at(c - 3.3, -.7, 3.9)], 'metal')
        for s, k in ((-3, 1), (3, -1)): f = [at(c + s, -.6, 0), at(c + s, 3, 0), at(c + s, 3, 3.6), at(c + s, -.6, 3.6)]; e_.flat(f if k < 0 else f[::-1], 'metal')
        f = [at(c - 3, -.6, 3.9), at(c + 3, -.6, 3.9), at(c + 3, 4, 3.9), at(c - 3, 4, 3.9)]; e_.flat(f, 'metal')
    both(m, e_); return m


def landmarks(B_, coll, mat):
    made = {}
    for key, m in (('eye_drum', drum()), ('eye_base', base())): m.build(PREFIX + key, coll, mat); made[key] = m.tris()
    return made


if globals().get('BUILD', True):
    s, colls, mat = D['stage'](SLUG); result = {'landmarks': landmarks({}, colls['Landmarks'], mat), **D['context'](SLUG, colls, mat, (EYE,))}; D['light'](s, SLUG)
