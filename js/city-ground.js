// Everything flat: base ground, areas, water, roads, paths and markings.
// The terrain is a perfect plane, so instead of fighting over tiny height offsets all layers
// sit at y = 0, are painted in renderOrder without writing depth, and an invisible plane then
// writes depth once. No z-fighting at any distance, whatever the camera's near/far.
import * as THREE from 'three';
import { Buf, cleanPolygon, isAirfield, signedArea } from './city-util.js';
import { AREA_ORDER, isOverhead } from './city-query.js';
import { rgb, toGeometry, triangulate } from './city-shared.js';
import { BODY, groundMaterial, waterMaterial } from './city-street-surface.js';
import { LAYOUT, gutterGeometry, kerbGeometry, vergeStrips } from './city-street-kerb.js';
import { buildMarks } from './city-street-marks.js';

const LAYER = { base: -60, area: -50, water: -45, shore: -44, kerb: -40, path: -35, asphalt: -30, gutter: -27, marks: -25, covers: -24, depth: -20 };
export const COVERS_ORDER = LAYER.covers;
const UP = [0, 1, 0], WHITE = [1, 1, 1];
const KIND = { sand: 0, paving: 1, grass: 2, apron: 3 };

// Linear albedos. Older, minor streets are paler than the main roads.
const PATH_COLOR = { cycleway: [0.24, 0.1, 0.07], track: [0.42, 0.33, 0.22], runway: [0.105, 0.105, 0.108], taxiway: [0.15, 0.15, 0.15], default: [0.45, 0.4, 0.33] };
const ASPHALT = [0.125, 0.135, 0.12, 0.108, 0.1, 0.096, 0.094].map((v) => [v * 1.02, v * 0.965, v * 0.89]);
const WATER = rgb(0x0f4a50);

/** Draws everything flat plus the raised kerbs. Returns the meshes and what the furniture needs to know. */
export function buildGround(city, uniforms, tile, surfaces, field, collider, high) {
  const meshes = [];
  const add = (geometry, body, order, name, options) => {
    const m = new THREE.Mesh(geometry, body.isMaterial ? body : groundMaterial(uniforms, body, { high, ...options }));
    m.renderOrder = order; m.name = name; m.receiveShadow = true;
    meshes.push(m);
    return m;
  };
  const flat = (buf, body, order, name, options) => { if (buf.index.length) add(toGeometry(buf), body, order, name, options); };
  const b = city.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const reach = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 6000;

  // --- open ground, out past the fog
  const base = new Buf(LAYOUT);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) base.v([cx + x * reach, 0, cz + z * reach], UP, WHITE, [0, 0], [0, 0, 0]);
  base.tri(0, 1, 2); base.tri(0, 2, 3);
  flat(base, BODY.GROUND, LAYER.base, 'ground');

  // --- areas: paved aprons round buildings first, then big areas before the small ones inside them
  const areaBuf = new Buf(LAYOUT), waterBuf = new Buf(LAYOUT), shoreBuf = new Buf(LAYOUT);
  for (const q of city.buildings || []) {
    if (isOverhead(q)) continue;
    const p = cleanPolygon(q);
    if (p && signedArea(p.ring) > 60) feather(areaBuf, p.ring, 2.6, 0.9, KIND.apron);
  }
  const areas = (city.areas || [])
    .map((a) => ({ kind: a.kind in AREA_ORDER ? a.kind : 'paving', poly: cleanPolygon(a), full: a.full }))
    .filter((a) => a.poly)
    .sort((p, q) => AREA_ORDER[p.kind] - AREA_ORDER[q.kind] || signedArea(q.poly.ring) - signedArea(p.poly.ring));
  const seas = [];
  for (const { kind, poly, full } of areas) {
    const water = kind === 'water', buf = water ? waterBuf : areaBuf;
    const ring = water && !full ? extendPastBounds(poly.ring, b) : poly.ring;
    const start = buf.count;
    for (const r of [ring, ...poly.holes]) for (const p of r) buf.v([p[0], 0, p[1]], UP, water ? WATER : WHITE, [0, 0], [KIND[kind] ?? 0, 0, 0]);
    for (const [i, j, k] of triangulate(ring, poly.holes)) buf.tri(start + i, start + j, start + k);
    if (!water) { feather(areaBuf, poly.ring, 0, kind === 'grass' ? 1.4 : 0.5, KIND[kind]); continue; }
    const sea = signedArea(poly.ring) > 15000;
    if (sea) seas.push(poly.ring);
    for (const r of [poly.ring, ...poly.holes]) shore(shoreBuf, r, b, sea ? 11 : 1.6, surfaces);
  }
  vergeStrips(field, surfaces, collider, areaBuf, KIND.grass);
  flat(areaBuf, BODY.AREAS, LAYER.area, 'areas', { blend: true });
  if (waterBuf.count) add(toGeometry(waterBuf), waterMaterial(uniforms), LAYER.water, 'water');
  flat(shoreBuf, BODY.SHORE, LAYER.shore, 'shore', { blend: true });

  // --- roads
  const sides = new Buf(LAYOUT), paths = new Buf(LAYOUT), asphalt = new Buf(LAYOUT), marks = new Buf(LAYOUT);
  const roads = surfaces.roads.filter((r) => r.pts.length > 1).sort((p, q) => p.rank - q.rank || (p.kind === 'runway') - (q.kind === 'runway')); // bigger roads paint over smaller ones, and runways over taxiways
  field.fillets((poly) => {
    const i = asphalt.count;
    for (const p of poly) asphalt.v([p[0], 0, p[1]], UP, ASPHALT[3], [0, 0], [99, 0, 0]);
    for (let k = 2; k < poly.length; k++) asphalt.tri(i, i + k - 1, i + k);
  });
  // End caps and hairpin joins go underneath every ribbon, so they never cut across lanes or paving courses.
  for (const r of roads) {
    if (r.kind === 'runway') continue; // square ends
    if (r.path) caps(paths, r.pts, r.half, PATH_COLOR[r.kind] || PATH_COLOR.default, isAirfield(r) ? 3 : r.kind === 'track' ? 1 : 0, 6);
    else { caps(sides, r.pts, r.half + r.side, PATH_COLOR.default, 0, 6); caps(asphalt, r.pts, r.half, ASPHALT[r.rank], 0, r.rank > 2 ? 10 : 8); }
  }
  for (const r of roads) {
    if (r.path) {
      ribbon(paths, r.pts, r.half, PATH_COLOR[r.kind] || PATH_COLOR.default, [r.half, isAirfield(r) ? 3 : r.kind === 'track' ? 1 : r.kind === 'cycleway' ? 2 : 0, 0]);
      continue;
    }
    // Flat pavement wherever the kerb contour does not reach (very large extracts, slivers between roads).
    ribbon(sides, r.pts, r.half + r.side, PATH_COLOR.default, [r.half + r.side, 0, 0]);
    ribbon(asphalt, r.pts, r.half, ASPHALT[r.rank], [r.half, r.rank, 0]);
  }
  const { signals, gives } = buildMarks(marks, surfaces, field);
  flat(sides, BODY.PATHS, LAYER.kerb, 'sidewalks');
  flat(paths, BODY.PATHS, LAYER.path, 'paths');
  flat(asphalt, BODY.ASPHALT, LAYER.asphalt, 'asphalt');
  flat(gutterGeometry(field), BODY.GUTTER, LAYER.gutter, 'gutters', { blend: true });
  flat(marks, BODY.MARKS, LAYER.marks, 'markings', { blend: true });

  // --- depth for the whole plane, a touch low so wheels and decals at y = 0 are never clipped
  const depth = add(new THREE.PlaneGeometry(reach * 2, reach * 2).rotateX(-Math.PI / 2).translate(cx, -0.03, cz),
    new THREE.MeshBasicMaterial({ colorWrite: false }), LAYER.depth, 'ground-depth');
  depth.receiveShadow = false;

  // --- raised kerbs and pavements: real geometry, depth tested like any other object
  const kerbMaterial = groundMaterial(uniforms, BODY.KERB, { high, solid: true });
  for (const buf of kerbGeometry(field, tile).values()) if (buf.index.length) add(toGeometry(buf), kerbMaterial, 0, 'kerbs');
  return { meshes, signals, gives, seas };
}

const edgeOnBounds = (p, q, b) => (Math.abs(p[0] - q[0]) < 0.5 && (p[0] <= b.minX + 3 || p[0] >= b.maxX - 3)) || (Math.abs(p[1] - q[1]) < 0.5 && (p[1] <= b.minZ + 3 || p[1] >= b.maxZ - 3));

/** Outward unit mitre at vertex i of a ring wound like cleanPolygon's outers, limited at spikes. */
function mitre(ring, i) {
  const n = ring.length, p = ring[i], a = ring[(i + n - 1) % n], c = ring[(i + 1) % n];
  const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
  const x1 = (p[1] - a[1]) / l1, z1 = -(p[0] - a[0]) / l1, x2 = (c[1] - p[1]) / l2, z2 = -(c[0] - p[0]) / l2;
  const k = 1 / Math.max(0.45, 1 + x1 * x2 + z1 * z2);
  return [(x1 + x2) * k, (z1 + z2) * k];
}

/** Collar round a ring: solid for `solid` metres, then breaking up over `soft` metres. */
function feather(buf, ring, solid, soft, kind) {
  const n = ring.length, at = [];
  for (let i = 0; i < n; i++) {
    const m = mitre(ring, i), p = ring[i], q = (o, e) => buf.v([p[0] + m[0] * o, 0, p[1] + m[1] * o], UP, WHITE, [0, 0], [kind, e, 0]);
    at.push([q(0, 0), solid ? q(solid, 0) : -1, q(solid + soft, 1)].filter((v) => v >= 0));
  }
  for (let i = 0; i < n; i++) {
    const a = at[i], c = at[(i + 1) % n];
    for (let k = 0; k < a.length - 1; k++) { buf.tri(a[k], c[k], a[k + 1]); buf.tri(a[k + 1], c[k], c[k + 1]); }
  }
}

/** Strip of shallows inside a water ring, narrowed so that it never spills on to land. */
function shore(buf, ring, b, width, surfaces) {
  const pts = [];
  for (let i = 0; i < ring.length; i++) { // long edges are split so that the width can follow the shape
    const p = ring[i], q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.min(400, Math.max(1, Math.round(l / 12)));
    const off = edgeOnBounds(p, q, b);
    for (let k = 0; k < n; k++) pts.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, off]);
  }
  let s = 0, prev = -1, first = -1;
  const n = pts.length;
  if (n < 3) return;
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], m = mitre(pts, i % n);
    // Coasts well outside the map are only seen from afar, so they get the full width without measuring.
    const away = p[0] < b.minX - 250 || p[0] > b.maxX + 250 || p[1] < b.minZ - 250 || p[1] > b.maxZ + 250;
    let w = away ? width : 0.4;
    while (w < width && surfaces.areaAt(p[0] - m[0] * (w + 0.8) * 1.5, p[1] - m[1] * (w + 0.8) * 1.5) === 'water') w += 0.8;
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const k = buf.v([p[0], 0, p[1]], UP, WHITE, [s, 0], [width, 0, 0]);
    buf.v([p[0] - m[0] * w, 0, p[1] - m[1] * w], UP, WHITE, [s, width], [width, 0, 0]);
    if (prev >= 0 && !pts[i - 1][2]) { buf.tri(prev, prev + 1, k); buf.tri(k, prev + 1, k + 1); }
    prev = k; if (first < 0) first = k;
  }
}

/**
 * Sea polygons are clipped at the extract's edge. Where a ring runs along that edge for a while,
 * push that stretch far out, so the bay continues to the horizon instead of turning into desert.
 */
function extendPastBounds(ring, b) {
  const tol = 3, far = 6000;
  const side = (p) => [p[0] <= b.minX + tol ? -1 : p[0] >= b.maxX - tol ? 1 : 0, p[1] <= b.minZ + tol ? -1 : p[1] >= b.maxZ - tol ? 1 : 0];
  const s = ring.map(side), on = s.map((v) => v[0] !== 0 || v[1] !== 0), n = ring.length;
  let first = on.findIndex((v, i) => v && !on[(i + n - 1) % n]);
  if (first < 0) { if (!on[0]) return ring; first = 0; }
  const out = [];
  for (let i = 0; i < n;) {
    const k = (first + i) % n;
    if (!on[k]) { out.push(ring[k]); i++; continue; }
    let m = 1, len = 0;
    while (i + m < n && on[(k + m) % n]) { const p = ring[(k + m) % n], q = ring[(k + m - 1) % n]; len += Math.hypot(p[0] - q[0], p[1] - q[1]); m++; }
    for (let j = 0; j < m; j++) {
      const p = ring[(k + j) % n], v = s[(k + j) % n];
      if (len < 60) { out.push(p); continue; }
      if (j === 0 && m < n) out.push(p);
      out.push([p[0] + v[0] * far, p[1] + v[1] * far]);
      if (j === m - 1 && m < n) out.push(p);
    }
    i += m;
  }
  return out;
}

/** A mitre reaches half*tan(turn/2) along both legs; if a leg is shorter than that it would fold over. */
function sharp(half, d, e) {
  const dot = d[0] * e[0] + d[1] * e[1];
  return dot < 0.1 || half * Math.sqrt(Math.max(0, (1 - dot) / Math.max(1 + dot, 1e-3))) > Math.min(d[2], e[2]);
}
const direction = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };

/** Round ends and round joins at hairpins, textured in world space. */
function caps(buf, pts, half, color, kind, segs) {
  const fan = (p, a0, a1, n) => {
    const v = (x, z) => buf.v([x, 0, z], UP, color, [x, z], [99, kind, 0]), c = v(p[0], p[1]);
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, k = v(p[0] + Math.cos(a) * half, p[1] + Math.sin(a) * half);
      if (i) buf.tri(c, k, k - 1);
    }
  };
  const n = pts.length, d = direction(pts[0], pts[1]), e = direction(pts[n - 2], pts[n - 1]);
  const back = Math.atan2(d[0], -d[1]), front = Math.atan2(-e[0], e[1]);
  fan(pts[0], back, back + Math.PI, segs);
  fan(pts[n - 1], front, front + Math.PI, segs);
  for (let i = 1; i < n - 1; i++) if (sharp(half, direction(pts[i - 1], pts[i]), direction(pts[i], pts[i + 1]))) fan(pts[i], 0, Math.PI * 2, segs * 2);
}

/** Constant-width strip with mitred joins; caps() supplies the round parts. */
function ribbon(buf, pts, half, color, rib) {
  const n = pts.length;
  let s = 0, d = direction(pts[0], pts[1]);
  const pair = (p, nx, nz) => {
    const k = buf.v([p[0] + nx * half, 0, p[1] + nz * half], UP, color, [s, half], rib);
    buf.v([p[0] - nx * half, 0, p[1] - nz * half], UP, color, [s, -half], rib);
    return k;
  };
  const join = (a, b) => { buf.tri(a, b, a + 1); buf.tri(a + 1, b, b + 1); };
  let prev = pair(pts[0], -d[1], d[0]);
  for (let i = 1; i < n - 1; i++) {
    s += d[2];
    const e = direction(pts[i], pts[i + 1]);
    if (sharp(half, d, e)) {
      join(prev, pair(pts[i], -d[1], d[0]));
      prev = pair(pts[i], -e[1], e[0]);
    } else {
      const k = 1 / (1 + d[0] * e[0] + d[1] * e[1]), next = pair(pts[i], -(d[1] + e[1]) * k, (d[0] + e[0]) * k);
      join(prev, next);
      prev = next;
    }
    d = e;
  }
  s += d[2];
  join(prev, pair(pts[n - 1], -d[1], d[0]));
}
