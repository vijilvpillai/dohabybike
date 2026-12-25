"""Builds the West Bay district in Blender from the OpenStreetMap data in this repo.

Run inside Blender:  exec(compile(open(path).read(), path, 'exec'), {'__file__': path})
It works only in its own scene, "WestBay", which it rebuilds from scratch; other scenes are left alone.
Axes: X = east, Y = north, Z = up, metres from Burj Doha. Sea 0.0, land and seawall 2.5, roads 2.8.
"""
import bpy, json, math, os, random
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon, delaunay_2d_cdt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAND, GREEN, PATH, ROAD = 2.5, 2.6, 2.7, 2.8
KX, KY = 111320 * math.cos(math.radians(25.321)), 110574
en = lambda p: ((p[0] - 51.5283) * KX, (p[1] - 25.3175) * KY)

# ---------- atlas: full-width strips repeat along u, so a wall of any length stays two triangles ----------
N = 1024
STRIPS = {  # name: (first row, rows, floors, floor height, bay width); rows count from the bottom
    'glass': (0, 224, 28, 4.0, 3.0), 'stone': (224, 224, 28, 3.8, 3.4), 'band': (448, 192, 24, 3.9, 3.0),
    'lattice': (640, 160, 10, 4.0, 3.0), 'shop': (800, 96, 6, 4.5, 5.0), 'park': (896, 64, 4, 3.3, 6.0),
}
SWATCH_ROW, ROAD_ROW = 960, 992
SW = {k: i for i, k in enumerate(['roof', 'roof_dark', 'land', 'grass', 'paving', 'water', 'wall', 'path', 'trunk', 'palm', 'metal', 'dark', 'sand', 'plaza', 'white'])}
COL = {'roof': (.72, .69, .63), 'roof_dark': (.42, .42, .42), 'land': (.77, .70, .58), 'grass': (.33, .45, .20), 'paving': (.80, .75, .67),
       'water': (.10, .36, .42), 'wall': (.70, .65, .56), 'path': (.84, .79, .71), 'trunk': (.43, .33, .24), 'palm': (.25, .38, .15),
       'metal': (.80, .81, .82), 'dark': (.12, .15, .18), 'sand': (.87, .78, .61), 'plaza': (.62, .57, .50), 'white': (.93, .92, .89)}


def make_atlas():
    rgb, rough, metal, high = np.zeros((N, N, 3)), np.full((N, N), .8), np.zeros((N, N)), np.zeros((N, N))
    rnd = np.random.default_rng(7)
    X = np.arange(N)[None, :]

    def put(rows, mask, c, r, m, h):
        for ch in range(3): rgb[rows, :, ch] = np.where(mask, c[ch], rgb[rows, :, ch])
        rough[rows], metal[rows], high[rows] = np.where(mask, r, rough[rows]), np.where(mask, m, metal[rows]), np.where(mask, h, high[rows])

    for name, (r0, n, floors, _, _) in STRIPS.items():
        rows, px = slice(r0, r0 + n), n // floors
        Y = np.arange(n)[:, None]; fy, fx, fl, bay = Y % px, X % 32, Y // px, X // 32
        every = np.ones((n, N), bool)
        shade = rnd.uniform(.82, 1.12, (floors, 32))[np.broadcast_to(fl, (n, N)), np.broadcast_to(bay, (n, N))]
        glass = lambda c: np.stack([c[i] * shade for i in range(3)])
        if name == 'glass':
            put(rows, every, glass((.40, .47, .51)), .14, .45, 0)
            put(rows, np.broadcast_to(fy == 0, (n, N)), (.25, .29, .31), .4, .3, 1)
            put(rows, np.broadcast_to(fx < 2, (n, N)), (.62, .67, .70), .35, .7, 2)
        elif name == 'stone':
            put(rows, every, (.80, .72, .60), .85, 0, 2)
            win = (fy >= 2) & (fy < 7) & (((fx >= 5) & (fx < 14)) | ((fx >= 18) & (fx < 27)))
            put(rows, win, glass((.17, .24, .29)), .15, .4, 0)
        elif name == 'band':
            put(rows, every, (.86, .85, .81), .6, 0, 2)
            put(rows, np.broadcast_to(fy >= 3, (n, N)), glass((.20, .31, .38)), .12, .5, 0)
            put(rows, np.broadcast_to((fx < 1) & (fy >= 3), (n, N)), (.55, .58, .6), .4, .5, 1)
        elif name == 'lattice':
            put(rows, every, glass((.30, .35, .37)), .2, .5, 0)
            d = lambda s: ((X + s * Y * .8) % 32)
            put(rows, (d(1) < 4) | (d(-1) < 4), (.74, .76, .75), .35, .75, 2)
        elif name == 'shop':
            put(rows, every, (.83, .76, .65), .8, 0, 2)
            put(rows, (fy >= 3) & (fy < 13) & (fx >= 3) & (fx < 29), glass((.21, .29, .33)), .15, .4, 0)
        else:
            put(rows, every, (.75, .72, .66), .85, 0, 2)
            put(rows, (fy >= 6) & (fx >= 2), (.10, .10, .11), .95, 0, 0)
    for k, i in SW.items():
        s = (slice(SWATCH_ROW, SWATCH_ROW + 32), slice(i * 32, i * 32 + 32))
        rgb[s] = COL[k]; rough[s] = {'water': .08, 'metal': .3, 'dark': .2}.get(k, .9); metal[s] = {'metal': .9, 'dark': .4}.get(k, 0)
    # Road: rows run across the carriageway; dashes repeat along it.
    rr = slice(ROAD_ROW, ROAD_ROW + 32); Y = np.arange(32)[:, None]
    put(rr, np.ones((32, N), bool), (.23, .23, .24), .92, 0, 0)
    put(rr, np.broadcast_to((Y == 3) | (Y == 28), (32, N)), (.85, .84, .80), .7, 0, 0)
    put(rr, (Y == 15) & (X % 256 < 64), (.85, .84, .80), .7, 0, 0)
    gx, gy = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) * .35, np.gradient(high, axis=0) * .7
    nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    normal = np.stack([-gx * nz * .5 + .5, -gy * nz * .5 + .5, nz * .5 + .5], -1)
    orm = np.stack([np.ones((N, N)), rough, metal], -1)
    out = {}
    for key, a, space in [('Color', rgb, 'sRGB'), ('ORM', orm, 'Non-Color'), ('Normal', normal, 'Non-Color')]:
        name = 'WB_Atlas_' + key
        if name in bpy.data.images: bpy.data.images.remove(bpy.data.images[name])
        im = bpy.data.images.new(name, N, N, alpha=False); im.colorspace_settings.name = space
        im.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((N, N, 1))], -1).astype(np.float32).ravel())
        im.update(); im.pack(); out[key] = im
    return out


def make_material(images):
    m = bpy.data.materials.get('WB_Atlas') or bpy.data.materials.new('WB_Atlas')
    m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    out, bsdf = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfPrincipled')
    tex = {}
    for k, im in images.items(): tex[k] = t.nodes.new('ShaderNodeTexImage'); tex[k].image = im
    tint, mul = t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeMix')
    tint.layer_name = 'Tint'; mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    sep, nm = t.nodes.new('ShaderNodeSeparateColor'), t.nodes.new('ShaderNodeNormalMap')
    link = t.links.new
    mul.inputs[0].default_value = 1
    link(tex['Color'].outputs['Color'], mul.inputs[6]); link(tint.outputs['Color'], mul.inputs[7]); link(mul.outputs[2], bsdf.inputs['Base Color'])
    link(tex['ORM'].outputs['Color'], sep.inputs['Color']); link(sep.outputs['Green'], bsdf.inputs['Roughness']); link(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    link(tex['Normal'].outputs['Color'], nm.inputs['Color']); link(nm.outputs['Normal'], bsdf.inputs['Normal'])
    link(bsdf.outputs['BSDF'], out.inputs['Surface'])
    m.use_backface_culling = True
    return m


# ---------- mesh building ----------
def area(r): return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1])) / 2
def ccw(r): return r if area(r) > 0 else r[::-1]


def simplify(p, tol):  # Douglas-Peucker on an open line
    if len(p) < 3: return list(p)
    a, b = p[0], p[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy)
    d = [abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L if L > 1e-6 else math.dist(q, a) for q in p]
    i = max(range(len(p)), key=d.__getitem__)
    return [a, b] if d[i] <= tol else simplify(p[:i + 1], tol)[:-1] + simplify(p[i:], tol)


def simple_ring(r, tol):
    j = max(range(len(r)), key=lambda i: math.dist(r[0], r[i]))
    s = simplify(r[:j + 1], tol)[:-1] + simplify(r[j:] + r[:1], tol)[:-1]
    return ccw([tuple(q) for q in (s if len(s) > 2 else r)])


def sw(k): return ((SW[k] * 32 + 16) / N, (SWATCH_ROW + 16) / N)


class Mesh:
    def __init__(self): self.v, self.f, self.uv, self.c = [], [], [], []
    def face(self, pts, uvs, tint=(1, 1, 1)):
        o = len(self.v); self.v += pts; self.f.append(tuple(range(o, o + len(pts)))); self.uv += uvs; self.c += [(*tint, 1)] * len(pts)
    def flat(self, pts, k, tint=(1, 1, 1)): self.face(pts, [sw(k)] * len(pts), tint)

    def quad(self, a, b, c, d, style, tint, bays, f0=0, floors=None):  # a,b bottom; c,d top
        r0, n, fl, _, _ = STRIPS[style]; floors = floors or fl
        v0, v1 = (r0 + 1.5 + (n - 3) * f0 / fl) / N, (r0 + 1.5 + (n - 3) * min(1, (f0 + floors) / fl)) / N
        self.face([a, b, c, d], [(0, v0), (bays / 32, v0), (bays / 32, v1), (0, v1)], tint)

    def walls(self, ring, z0, z1, style, tint=(1, 1, 1)):
        _, _, fl, fh, bw = STRIPS[style]; total = max(1, round((z1 - z0) / fh)); step = (z1 - z0) / total
        for p, q in zip(ring, ring[1:] + ring[:1]):
            bays, done = max(1, round(math.dist(p, q) / bw)), 0
            while done < total:
                n = min(fl, total - done); a, b = z0 + done * step, z0 + (done + n) * step
                self.quad((*p, a), (*q, a), (*q, b), (*p, b), style, tint, bays, 0, n); done += n

    def cap(self, ring, z, k='roof', holes=(), tint=(1, 1, 1)):  # z is a height or a function of (x, y)
        h = z if callable(z) else lambda x, y: z
        loops = [[Vector((*p, 0)) for p in r] for r in (ring, *holes)]; pts = [p for r in (ring, *holes) for p in r]
        for t in tessellate_polygon(loops):
            t = [pts[i] for i in t]
            if abs(area(t)) > 1e-4: self.flat([(*p, h(*p)) for p in ccw(t)], k, tint)

    def prism(self, ring, z0, z1, style, tint=(1, 1, 1), holes=(), roof='roof', parapet=0):
        self.walls(ring, z0, z1, style, tint)
        for h in holes: self.walls(h, z0, z1, style, tint)
        if parapet:
            for p, q in zip(ring, ring[1:] + ring[:1]):
                self.flat([(*q, z1 - parapet), (*p, z1 - parapet), (*p, z1), (*q, z1)], 'roof_dark')
        self.cap(ring, z1 - parapet, roof, holes)

    def lathe(self, cx, cy, prof, seg, style, tint=(1, 1, 1), bays=None, k=None):  # prof: [(radius, z)]
        pt = lambda r, z, i: (cx + r * math.cos(math.tau * i / seg), cy + r * math.sin(math.tau * i / seg), z)
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            for i in range(seg):
                a, b, c, d = pt(r0, z0, i), pt(r0, z0, i + 1), pt(r1, z1, i + 1), pt(r1, z1, i)
                if r1 < 1e-3: self.flat([a, b, c], k or 'metal', tint)
                elif r0 < 1e-3: self.flat([a, c, d], k or 'metal', tint)
                elif k: self.flat([a, b, c, d], k, tint)
                else: self.quad(a, b, c, d, style, tint, bays or 2)

    def tris(self): return sum(len(f) - 2 for f in self.f)

    def build(self, name, coll, mat, smooth=False):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', [x for u in self.uv for x in u])
        me.color_attributes.new('Tint', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', [x for c in self.c for x in c])
        me.materials.append(mat); ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
        if smooth:
            import bmesh
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.001); bm.to_mesh(me); bm.free()
            me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(40))
        return ob


# ---------- scene ----------
def fresh_scene(name='WestBay', prefix='WB_'):
    s = bpy.data.scenes.get(name)
    if s:
        for o in list(s.objects): bpy.data.objects.remove(o, do_unlink=True)
        for c in list(s.collection.children): bpy.data.collections.remove(c)
    else: s = bpy.data.scenes.new(name)
    s.unit_settings.system = 'METRIC'
    colls = {}
    for n in ['Ground', 'Landmarks', 'Towers', 'Commercial', 'Infill', 'Trees']:
        colls[n] = bpy.data.collections.new(prefix + n); s.collection.children.link(colls[n])
    return s, colls


WIDTH = {'secondary': 10, 'tertiary': 8.5, 'residential': 7, 'unclassified': 7, 'secondary_link': 6, 'tertiary_link': 6}
LAYER = {'secondary': .06, 'secondary_link': .04, 'tertiary': .04, 'tertiary_link': .02}
W, E_, S, NN = -650, 1700, -884, 1080


def ribbon(m, pts, width, z, road):
    n = len(pts); side = []
    for i in range(n):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]; d = Vector((b[0] - a[0], b[1] - a[1]))
        if d.length < 1e-6: d = Vector((1, 0))
        d.normalize(); k = 1
        if 0 < i < n - 1:
            e = Vector((pts[i][0] - a[0], pts[i][1] - a[1]))
            if e.length > 1e-6: k = min(1.6, 1 / max(.4, abs(d.dot(e.normalized()))))
        o = Vector((-d.y, d.x)) * width / 2 * k; side.append(((pts[i][0] + o.x, pts[i][1] + o.y), (pts[i][0] - o.x, pts[i][1] - o.y)))
    u, v0, v1 = 0, (ROAD_ROW + 1.5) / N, (ROAD_ROW + 30.5) / N
    for i in range(n - 1):
        (l0, r0), (l1, r1) = side[i], side[i + 1]; w = u + math.dist(pts[i], pts[i + 1]) / 64
        q = [(*r0, z), (*r1, z), (*l1, z), (*l0, z)]
        if road: m.face(q, [(u, v0), (w, v0), (w, v1), (u, v1)])
        else: m.flat(q, 'path')
        u = w % 1 if w < 50 else 0


def ground(data, coll, mat):
    stats = {}
    sea = ccw([en(p) for p in data['sea_near'][:-1]])   # the shore of West Bay alone; the game's sea reaches much further
    # The mapped sea stops at north 648; carry it straight on to the scene edge (assumed, not surveyed).
    i = max(range(len(sea)), key=lambda i: (sea[i][1] > 640, -sea[i][0])); shore = sea[i]
    m = Mesh(); m.flat([(-5000, -5000, 0), (6000, -5000, 0), (6000, 5000, 0), (-5000, 5000, 0)], 'water')
    # Plain land out to the horizon, west and north of the mapped area (assumed).
    m.flat([(-5000, -640, LAND), (W, -640, LAND), (W, 5000, LAND), (-5000, 5000, LAND)], 'land')
    m.flat([(W, NN, LAND), (shore[0], NN, LAND), (shore[0], 5000, LAND), (W, 5000, LAND)], 'land')
    stats['horizon'] = m.tris(); m.build('WB_Horizon', coll, mat)
    ring = simple_ring(sea, 1.5); rect = [(W, S), (E_, S), (E_, NN), (W, NN)]; ext = [(shore[0], shore[1]), (E_, shore[1]), (E_, NN), (shore[0], NN)]
    vs, faces = [], []
    for r in (rect, ring, ext): faces.append(list(range(len(vs), len(vs) + len(r)))); vs += [Vector(p) for p in r]
    ov, _, of, _, _, src = delaunay_2d_cdt(vs, [], faces, 0, 1e-3)
    m = Mesh()
    for f, s in zip(of, src):
        if 0 in s and 1 not in s and 2 not in s: m.flat([(*p, LAND) for p in ccw([tuple(ov[k]) for k in f])], 'land')
    stats['land'] = m.tris(); m.build('WB_Land', coll, mat)
    m = Mesh(); inside = lambda p: W < p[0] < E_ - 25 and S + 5 < p[1]
    for p, q in zip(ring, ring[1:] + ring[:1]):  # the sea is on the left of each edge, so the wall faces it
        if inside(p) and inside(q) and not (p[1] > 640 and q[1] > 640): m.flat([(*q, -.5), (*p, -.5), (*p, LAND), (*q, LAND)], 'wall')
    m.flat([(shore[0], shore[1], -.5), (shore[0], NN, -.5), (shore[0], NN, LAND), (shore[0], shore[1], LAND)], 'wall')
    stats['seawall'] = m.tris(); m.build('WB_Seawall', coll, mat)
    green, road, path = Mesh(), Mesh(), Mesh()
    for f in data['features']:
        t, g = f['properties'], f['geometry']
        if g['type'] == 'Polygon' and 'building' not in t and not t.get('derived'):
            kind = 'water' if t.get('natural') == 'water' else 'paving' if t.get('highway') else 'grass'
            green.cap(simple_ring([en(p) for p in g['coordinates'][0][:-1]], .8), GREEN + (.03 if kind == 'water' else 0), kind)
        h = t.get('highway')
        if g['type'] == 'LineString' and h and t.get('tunnel') in (None, 'no') and t.get('indoor') != 'yes' and float(t.get('layer') or 0) >= 0:
            p = simplify([en(q) for q in g['coordinates']], .5); foot = h not in WIDTH
            lanes = t.get('lanes'); w = 2.4 if foot else min(28, float(t.get('width') or 0) or (max(4, float(lanes) * 3.4) if lanes else WIDTH[h]))
            ribbon(path if foot else road, p, w, PATH if foot else ROAD + LAYER.get(h, 0), not foot)
    for n, m in (('Parks', green), ('Roads', road), ('Paths', path)): stats[n.lower()] = m.tris(); m.build('WB_' + n, coll, mat)
    return stats


def trees(data, coll, mat):
    spots = []
    for f in data['features']:
        t, c = f['properties'], f['geometry']['coordinates']
        if t.get('natural') == 'tree': spots.append(en(c))
        if t.get('natural') == 'tree_row':
            for a, b in zip(map(en, c), map(en, c[1:])):
                L = math.dist(a, b); spots += [(a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L) for s in np.arange(0, L, 8)]
    m, rnd = Mesh(), random.Random(3)
    for x, y in spots:
        h, turn = rnd.uniform(6.5, 9), rnd.uniform(0, 6.28); z = LAND
        ring = [(x + .22 * math.cos(turn + k * math.tau / 3), y + .22 * math.sin(turn + k * math.tau / 3)) for k in range(3)]
        for p, q in zip(ring, ring[1:] + ring[:1]): m.flat([(*p, z), (*q, z), (*q, z + h), (*p, z + h)], 'trunk')
        for k in range(6):
            a = turn + k * math.tau / 6; c, s = math.cos(a), math.sin(a); shade = rnd.uniform(.8, 1.15)
            mid = lambda w: (x + 1.7 * c - w * s, y + 1.7 * s + w * c, z + h + .7)
            tip = (x + 3.3 * c, y + 3.3 * s, z + h - .9); top = (x, y, z + h)
            m.flat([top, mid(-.55), tip, mid(.55)], 'palm', (min(1, shade),) * 3)
    m.build('WB_Palms', coll, mat); return len(spots), m.tris()


def polar(ring):
    cx, cy = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring); return cx, cy


def landmarks(B, coll, mat):
    out, z = {}, LAND
    def done(m, oid, smooth=False): out[oid] = m.tris(); return m.build('WB_' + oid.replace('/', '_'), coll, mat, smooth)
    # Burj Doha: total height 238.1 m to the tip of a 15 m spire, 45 m across, on the round plaza in the map.
    site = simple_ring(B['way/1473564907']['footprint_en'], .3); cx, cy = 4.5, -4.5
    m = Mesh(); m.prism(site, z, z + .6, 'shop', roof='plaza'); done(m, 'way/1473564907')
    m = Mesh(); body = [(22.5, z + 40 * i) for i in range(5)] + [(22.5, z + 186)]
    dome = [(22.5 * math.cos(a), z + 186 + 37 * math.sin(a)) for a in np.linspace(0, math.pi / 2, 7)[1:-1]]
    m.lathe(cx, cy, body + dome, 24, 'lattice', (.93, .95, .95)); top = dome[-1]
    m.lathe(cx, cy, [top, (1.2, z + 223.1), (.25, z + 238.1), (0, z + 238.1)], 24 // 3, None, k='metal')
    done(m, 'burj_doha', True)
    # Tornado Tower: hyperboloid, waist 32.2 m. The waist height is an estimate.
    b = B['way/152653058']; cx, cy = b['center_en']; H, waist = b['height_m'], .62; m = Mesh()
    r = lambda t: 16.1 * math.sqrt(1 + ((t - waist) / waist) ** 2 * ((23.25 / 16.1) ** 2 - 1))
    m.lathe(cx, cy, [(r(i / 9), z + H * i / 9) for i in range(10)], 28, 'lattice', (.80, .90, 1))
    m.cap([(cx + r(1) * math.cos(math.tau * i / 28), cy + r(1) * math.sin(math.tau * i / 28)) for i in range(28)], z + H, 'roof_dark')
    done(m, b['id'], True)
    # Palm Towers: stepped octagons on a shared podium.
    pod = B['way/153463322']; m = Mesh(); m.prism(simple_ring(pod['footprint_en'], .8), z, z + 38, 'band', roof='paving'); done(m, pod['id'])
    for i in ('way/153463375', 'way/153463378'):
        b = B[i]; cx, cy = b['center_en']; m = Mesh()
        oct_ = lambda s: [(cx + s * 20.5 * math.cos(math.tau * (k + .5) / 8), cy + s * 20.5 * math.sin(math.tau * (k + .5) / 8)) for k in range(8)]
        for s, a, c in ((1, 38, 196), (.86, 196, 224), (.68, 224, 245)): m.prism(oct_(s), z + a, z + c, 'glass', (.86, .97, 1), roof='metal')
        done(m, i)
    # World Trade Center: wedge crown on the mapped outline, 32 m sphere set into the southern base.
    b = B['way/492067011']; ring = simple_ring(b['footprint_en'], .8); m = Mesh(); H = b['height_m']; lo, hi = min(p[1] for p in ring), max(p[1] for p in ring)
    roof = lambda x, y: z + H - 38 * (hi - y) / (hi - lo)
    m.walls(ring, z, z + H - 38, 'glass', (.80, .92, 1))
    for p, q in zip(ring, ring[1:] + ring[:1]):
        a, bb = roof(*p), roof(*q); base = z + H - 38; pts = [(*p, base), (*q, base), (*q, bb), (*p, a)]
        v = lambda h: (1 + 222 * min(1, h / 112)) / N; u = max(1, round(math.dist(p, q) / 3)) / 32
        m.face(pts, [(0, v(0)), (u, v(0)), (u, v(bb - base)), (0, v(a - base))], (.80, .92, 1))
    m.cap(ring, roof, 'metal'); done(m, b['id'])
    m = Mesh(); m.lathe(-117, lo - 6, [(16 * math.sin(a), z + 15 - 16 * math.cos(a)) for a in np.linspace(.35, math.pi, 9)], 16, 'lattice', (.9, .97, 1)); done(m, 'wtc_sphere', True)
    # Al Bidda Tower: the mapped outline turned 60 degrees over its height.
    b = B['way/153463293']; ring = simple_ring(b['footprint_en'], .9); cx, cy = b['center_en']; H, L = b['height_m'], 12; m = Mesh()
    def turned(k):
        a = math.radians(60 * k / L); c, s = math.cos(a), math.sin(a); return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in ring]
    for k in range(L):
        lo_, hi_ = turned(k), turned(k + 1); z0, z1 = z + H * k / L, z + H * (k + 1) / L
        for i in range(len(ring)):
            j = (i + 1) % len(ring); m.quad((*lo_[i], z0), (*lo_[j], z0), (*hi_[j], z1), (*hi_[i], z1), 'glass', (.75, .88, .95), max(1, round(math.dist(ring[i], ring[j]) / 3)), 0, 5)
    m.cap(turned(L), z + H, 'roof_dark'); done(m, b['id'], True)
    # Sheraton: stepped triangular pyramid on the 130 to 141 m triangle inside the resort outline.
    b = B['way/156193169']; tri = ccw([(726.9, 68.1), (862.6, 30.6), (831.3, 156.5)]); cx, cy = polar(tri); m = Mesh(); steps = 10   # 1% proud of the wing below: walls in the same plane would flicker
    for k in range(steps):
        s = 1.01 - .84 * k / steps; r_ = [(cx + (x - cx) * s, cy + (y - cy) * s) for x, y in tri]
        m.prism(r_, z + 60 * k / steps, z + 60 * (k + 1) / steps, 'stone', (1, .97, .90), roof='white')
    done(m, 'sheraton_pyramid')
    m = Mesh(); m.prism(simple_ring(b['footprint_en'], 2), z, z + 8, 'shop', (1, .97, .9)); done(m, b['id'])
    return out


GLASSY = {'way/153463301', 'way/153463373', 'way/337864779', 'way/153463328', 'way/539720306', 'way/299542431', 'way/684479382', 'way/153463379', 'way/875854372', 'way/299890058', 'way/539720304'}
TINTS = {'glass': [(1, 1, 1), (.70, .84, .95), (.72, .90, .86), (.95, .82, .66), (.52, .58, .64)], 'stone': [(1, 1, 1), (1, .95, .88), (.95, .97, 1)], 'band': [(1, 1, 1), (1, .96, .9), (.93, .97, 1)]}


def others(reg, B, colls, mat):
    out = {'08': 0, '10': 0, '11': 0}; skipped = []; n = {'08': 0, '10': 0, '11': 0}
    for b in reg:
        k = b['brief']
        if k == '01': continue
        if k != '10' and b['area_m2'] < 100: skipped.append(b['id']); continue
        rnd = random.Random(b['id']); tower = b['height_m'] >= 60
        if tower:  # the facade type is a stand-in until each tower is checked against photos
            style = 'glass' if b['id'] in GLASSY else rnd.choice(['band', 'stone'])
            if b['id'] == 'way/684479382': rnd = random.Random('way/299542431')
            tint = rnd.choice(TINTS[style])
        else:
            car = b['id'] in ('way/26108702', 'way/767600392', 'way/299890060', 'way/337869669')
            style, tint = ('park', (1, 1, 1)) if car else ('shop', rnd.choice([(1, 1, 1), (1, .96, .9), (.95, .95, .95), (.92, .87, .8)]))
        base = max([B[i]['height_m'] for i in b.get('stands_on', [])], default=0)
        ring = simple_ring(b['footprint_en'], .6 if tower else 1.0); holes = [simple_ring(h, 1)[::-1] for h in b.get('holes_en', [])]
        m = Mesh(); m.prism(ring, LAND + base, LAND + b['height_m'], style, tint, holes, parapet=1.4 if tower else 0)
        ob = m.build('WB_' + b['id'].replace('/', '_'), colls[{'08': 'Commercial', '10': 'Towers', '11': 'Infill'}[k]], mat)
        ob['name_osm'], ob['height_source'], ob['facade'] = b['name'] or '', b['height_source'], 'unverified'
        out[k] += m.tris(); n[k] += 1
    return out, n, skipped


def lighting(s):
    sun = bpy.data.lights.get('WB_Sun') or bpy.data.lights.new('WB_Sun', 'SUN'); sun.energy, sun.angle, sun.color = 4, .01, (1, .93, .82)
    o = bpy.data.objects.new('WB_Sun', sun); o.rotation_euler = (math.radians(52), 0, math.radians(-35)); s.collection.objects.link(o)
    w = bpy.data.worlds.get('WB_World') or bpy.data.worlds.new('WB_World'); w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value, bg.inputs[1].default_value = (.50, .68, .88, 1), .9; s.world = w
    cam = bpy.data.cameras.get('WB_Camera') or bpy.data.cameras.new('WB_Camera'); cam.lens, cam.clip_end = 32, 9000
    c = bpy.data.objects.new('WB_Camera', cam); s.collection.objects.link(c); s.camera = c
    c.location = (560, -780, 240); c.rotation_euler = (Vector((-20, 250, 70)) - c.location).to_track_quat('-Z', 'Y').to_euler()
    s.render.engine = 'BLENDER_EEVEE'; s.render.resolution_x, s.render.resolution_y = 1280, 720; s.view_settings.view_transform = 'AgX'


def main():
    data = json.load(open(ROOT + '/data/doha.json')); reg = json.load(open(ROOT + '/schemas/west_bay_buildings.json'))['buildings']; B = {b['id']: b for b in reg}
    s, colls = fresh_scene(); mat = make_material(make_atlas())
    g = ground(data, colls['Ground'], mat); lm = landmarks(B, colls['Landmarks'], mat); o, n, skipped = others(reg, B, colls, mat); spots, t = trees(data, colls['Trees'], mat)
    lighting(s)
    tally = {'ground': sum(g.values()), '01': sum(lm.values()), **o, 'trees': t}
    return {'tris': tally, 'total': sum(tally.values()), 'ground': g, 'landmarks': lm, 'built': n, 'palms': spots, 'skipped_small': len(skipped)}


if globals().get('BUILD', True): result = main()   # export_game_landmarks.py only wants the functions
