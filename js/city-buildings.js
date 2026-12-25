// Extruded buildings. All walls, roofs and rooftop clutter share one material; the
// facade (windows, mullions, lit rooms, fake sky reflection) is drawn in the fragment
// shader from uv measured in bays (u) and storeys (v), so it stays crisp and costs no textures.
import * as THREE from 'three';
import { PHOTO_GLSL } from './photo.js';
import { Buf, cleanPolygon, hashId, inRing, rng, signedArea } from './city-util.js';
import { isOverhead } from './city-query.js';
import { rgb, toGeometry, triangulate } from './city-shared.js';
import { addExtras, addLandmark } from './landmarks.js';

const PLAIN = 0, GLASS = 1, PUNCHED = 2, BANDED = 3;   // 4, only in Blender models: a translucent canopy, lit in colour at night

const STONE = [0xe3cfa8, 0xeadfc8, 0xd2b286, 0xf0e8d8, 0xcfa67c, 0xdcbb9c, 0xe8d3b0, 0xc9b190].map((h) => rgb(h));
const WHITE = [0xf4eee2, 0xefe6d4].map((h) => rgb(h));
const CURTAIN = [0x3f5a6b, 0x3c5f63, 0x5e5242, 0x44566a, 0x3a5a5c, 0x6a6052, 0x54707e, 0x46545c].map((h) => rgb(h));
const MUD = [0xc9a67a, 0xd3b48a, 0xbf9a70, 0xd8bd96].map((h) => rgb(h));
const RIVIERA = [0xe8d2ae, 0xe2c19a, 0xecdcc0, 0xd9b48c, 0xe6cdb8, 0xf0e4cd].map((h) => rgb(h));
const PASTEL = [0xe9b9a0, 0xf0d79c, 0xb9d3c4, 0xb8cfe0, 0xe6c3c9, 0xf1e3c4, 0xd9a988].map((h) => rgb(h));
const CLAY = rgb(0xb5694a);
const TIMBER = rgb(0x5a3d26);
const ROOF = [0xcfc3ae, 0xbdb3a2, 0xd9d0c0, 0xb9a68a].map((h) => rgb(h));

// Stand-ins, used when the Blender models (landmarks.js) are not loaded, for West Bay landmarks whose OSM footprint alone would extrude to a plain prism.
// at(t) gives the outline's scale and twist at height fraction t.
const LANDMARKS = [
  { name: /^Tornado Tower$/, slices: 22, seed: 0.9, at: (t) => [Math.sqrt(0.55 + (t - 0.58) ** 2 * 1.34), 0] },   // hourglass with a diagonal grid
  { name: /^Al Bidda Tower$/, slices: 26, seed: 0.44, at: (t) => [0.94 + 0.07 * Math.sin(Math.PI * t), t * 1.05] },  // floors turn 60 degrees
  { name: /^Sheraton Doha$/, slices: 14, seed: 0.5, style: 3, stepped: true, at: (t) => [1 - 0.66 * t, 0] },         // terraced pyramid
];
const shapeOf = (b) => LANDMARKS.find((l) => b.height > 40 && l.name.test(b.name || ''));

const LAYOUT = { position: 3, normal: 3, color: 3, uv: 2, aFacade: 3 }; // aFacade: style, seed, storeys
const UP = [0, 1, 0], DOWN = [0, -1, 0], NO_UV = [0, 0];

export function buildBuildings(city, uniforms, tile, high) {
  const tiles = new Map();
  let count = 0;
  for (const b of city.buildings || []) {
    if (b.drawn) continue;   // has its own shape in city-extras.js
    const poly = cleanPolygon(b);
    if (!poly || !(b.height > 0)) continue;
    const buf = tile(tiles, poly.ring[0][0], poly.ring[0][1], () => new Buf(LAYOUT));
    if (!addLandmark(buf, b.id, city)) addBuilding(buf, b, poly, high);
    count++;
  }
  addExtras(city, (x, z) => tile(tiles, x, z, () => new Buf(LAYOUT)));
  const material = facadeMaterial(uniforms);
  const meshes = [...tiles.values()].map((buf) => {
    const m = new THREE.Mesh(toGeometry(buf), material);
    m.name = 'buildings';
    m.castShadow = m.receiveShadow = true;
    return m;
  });
  return { meshes, count };
}

/** Pick style, colours and module sizes from the footprint, use and a per-id seed. */
function design(b, area, rand) {
  const h = b.height, kind = b.kind || 'yes';
  const office = /office|commercial|hotel|retail/.test(kind);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  let style = PUNCHED, roll = rand();
  if (h >= 45) style = roll < 0.78 ? GLASS : BANDED;
  else if (h >= 18) style = roll < (office ? 0.45 : 0.15) ? GLASS : roll < 0.65 ? BANDED : PUNCHED;
  else if (office && h > 6) style = roll < 0.3 ? GLASS : roll < 0.6 ? BANDED : PUNCHED;
  if (/mosque|religious/.test(kind)) style = PUNCHED;
  if (h < 2.6 || area < 14 || /^(wall|shed|hut|garage|garages|roof|service|kiosk|tent|construction)$/.test(kind)) style = PLAIN;
  const base = /mosque|religious/.test(kind) ? pick(WHITE) : style === GLASS ? pick(CURTAIN) : pick(STONE);
  const tone = 0.9 + rand() * 0.18;
  if (b.look === 'mud' && style !== PLAIN) { // the old souq: mud plaster, small windows, timber roof beams, no glazed lobby
    const mud = pick(MUD).map((c) => c * tone);
    return { style: PUNCHED, color: mud, trim: mud.map((c) => c * 1.06), roof: MUD[0], bay: 3.1 + rand() * 0.9, storey: 3.4, beams: true };
  }
  if ((b.look === 'riviera' || b.look === 'venice') && style !== PLAIN) { // The Pearl: Mediterranean colours and clay roofs
    const paint = pick(b.look === 'venice' ? PASTEL : RIVIERA).map((c) => c * tone);
    return { style: b.look === 'venice' || roll < 0.7 ? PUNCHED : BANDED, color: paint, trim: rgb(0xf3ead8), roof: h < 24 && area < 900 ? CLAY : pick(ROOF), bay: 3 + rand() * 0.8, storey: 3.5, crown: h >= 60 };
  }
  if (b.look === 'pale' && style !== PLAIN) { // Msheireb: pale stone blocks with deep openings
    const stone = pick(WHITE).map((c) => c * tone);
    return { style: roll < 0.65 ? PUNCHED : BANDED, color: stone, trim: stone, roof: pick(ROOF), bay: 3 + rand() * 0.7, storey: 3.7 };
  }
  return {
    style,
    color: base.map((c) => c * tone),
    trim: style === GLASS ? rgb(0xb9b7b0) : base.map((c) => Math.min(c * tone * 1.08, 1)),
    roof: pick(ROOF),
    bay: style === GLASS ? 2.6 + rand() : style === BANDED ? 3.6 : 2.9 + rand() * 0.9,
    storey: style === GLASS ? 3.9 : 3.4,
  };
}

function addBuilding(buf, b, { ring, holes }, high) {
  const seedInt = hashId(b.id), rand = rng(seedInt), seed = rand();
  const area = signedArea(ring), look = design(b, area, rand);
  const top = b.height;
  let base = Math.max(0, Math.min(b.minHeight || 0, top - 0.2));
  if (base === 0 && isOverhead(b)) { // building=roof: a thin canopy on posts rather than a solid block
    base = top - 0.45;
    addPosts(buf, ring, base, look);
  }
  const shape = shapeOf(b);
  if (shape && !holes.length) { addShaped(buf, ring, base, top, look, shape); return; }
  if (look.crown && !holes.length && addCrowned(buf, ring, base, top, look, seed)) return;
  const rings = [ring, ...holes];
  const storeys = Math.max(1, Math.round((top - base) / look.storey));
  for (const r of rings) addWalls(buf, r, base, top, look, seed, storeys);
  if (look.beams && high && top - base > 3) addBeams(buf, ring, top - 1.35);

  // Parapet: a coping strip, an inner face, and the roof deck sunk below it.
  const inset = high && area > 30 && top - base > 2.4 ? rings.map((r) => insetRing(r, 0.28)) : null;
  const lip = inset && inset.every(Boolean) ? 0.75 : 0;
  const deckRings = lip ? inset : rings, deck = top - lip;
  if (lip) rings.forEach((r, i) => addParapet(buf, r, inset[i], top, deck, look));
  const faces = triangulate(ring, holes); // the inset ring keeps the outer ring's topology
  addCap(buf, deckRings, faces, deck, UP, look.roof);
  if (base > 0.5) addCap(buf, rings, faces, base, DOWN, look.trim.map((c) => c * 0.7));
  if (high && lip && area > 70) addRoofClutter(buf, ring, holes, deck, top, area, rand, look);
}

function addCap(buf, rings, faces, y, normal, color) {
  const start = buf.count, plain = [PLAIN, 0, 1];
  for (const r of rings) for (const p of r) buf.v([p[0], y, p[1]], normal, color, NO_UV, plain);
  for (const [a, c, d] of faces) {
    if (normal === UP) buf.tri(start + a, start + c, start + d); else buf.tri(start + a, start + d, start + c);
  }
}

/** A tower whose outline changes with height: a stack of wall slices, each joined to the next. */
function addShaped(buf, ring, y0, y1, look, shape) {
  const n = ring.length, K = shape.slices, storeys = Math.round((y1 - y0) / look.storey);
  let cx = 0, cz = 0, L = 0;
  for (const p of ring) { cx += p[0] / n; cz += p[1] / n; }
  const run = [0];
  for (let i = 0; i < n; i++) run.push((L += Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1])));
  const bays = Math.round(L / look.bay), fac = [shape.style || GLASS, shape.seed, storeys];
  const color = fac[0] === GLASS ? [0.035, 0.09, 0.13] : [0.62, 0.52, 0.38];
  const level = (t) => { const [s, a] = shape.at(t), c = Math.cos(a) * s, d = Math.sin(a) * s; return ring.map((p) => [cx + (p[0] - cx) * c - (p[1] - cz) * d, cz + (p[0] - cx) * d + (p[1] - cz) * c]); };
  const faces = triangulate(ring, []);
  for (let k = 0; k < K; k++) {
    const t0 = k / K, t1 = (k + 1) / K, lo = level(t0), hi = level(shape.stepped ? t0 : t1), a = y0 + (y1 - y0) * t0, b = y0 + (y1 - y0) * t1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, normal = (q, w) => { // smooth across gentle corners
        const e = (u) => { const g = q[u], h = q[(u + 1) % n], l = Math.hypot(h[0] - g[0], h[1] - g[1]) || 1; return [(h[1] - g[1]) / l, -(h[0] - g[0]) / l]; };
        const m = e(i), o = e(w === i ? (i + n - 1) % n : j), v = m[0] * o[0] + m[1] * o[1] > 0.85 ? [m[0] + o[0], m[1] + o[1]] : m, l = Math.hypot(...v);
        return [v[0] / l, 0, v[1] / l];
      };
      const u0 = run[i] / L * bays, u1 = run[i + 1] / L * bays;
      const o = buf.v([lo[i][0], a, lo[i][1]], normal(lo, i), color, [u0, t0 * storeys], fac);
      buf.v([hi[i][0], b, hi[i][1]], normal(hi, i), color, [u0, t1 * storeys], fac);
      buf.v([lo[j][0], a, lo[j][1]], normal(lo, j), color, [u1, t0 * storeys], fac);
      buf.v([hi[j][0], b, hi[j][1]], normal(hi, j), color, [u1, t1 * storeys], fac);
      buf.tri(o, o + 1, o + 2); buf.tri(o + 2, o + 1, o + 3);
    }
    if (shape.stepped || k === K - 1) addCap(buf, [hi], faces, b, UP, look.roof);
  }
}

/**
 * Walls of one ring. Consecutive edges that turn gently form one "run": windows are spaced
 * evenly along the whole run and normals are smoothed, so curved towers read as curved.
 */
function addWalls(buf, r, y0, y1, look, seed, storeys, upper = false) {
  const n = r.length, dir = [], len = [];
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    len.push(l);
    dir.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
  }
  const corner = (i) => { // does the ring break at vertex i?
    const p = dir[(i + n - 1) % n], q = dir[i % n];
    return p[0] * q[0] + p[1] * q[1] < 0.88;
  };
  let start = 0;
  while (start < n && !corner(start)) start++;
  const loop = start === n; // smooth all the way round
  if (loop) start = 0;

  for (let i = 0; i < n;) {
    let m = 1, L = len[(start + i) % n];
    while (i + m < n && !corner(start + i + m)) { L += len[(start + i + m) % n]; m++; }
    const bays = Math.max(1, Math.round(L / look.bay));
    const fac = [L < 1.3 ? PLAIN : look.style, seed, look.beams || upper ? 1 : storeys];   // the shader glazes the ground floor of anything taller than 1
    const color = fac[0] === PLAIN && look.style === GLASS ? look.trim : look.color;
    let s = 0, prev = -1;
    for (let k = 0; k <= m; k++) {
      const e = (start + i + k) % n, p = r[e];
      let nx, nz;
      const before = dir[(e + n - 1) % n], after = dir[e];
      const smooth = loop || (k > 0 && k < m);
      const d = smooth ? [before[0] + after[0], before[1] + after[1]] : k === 0 ? after : before;
      const dl = Math.hypot(d[0], d[1]) || 1;
      nx = d[1] / dl; nz = -d[0] / dl;
      const u = (s / L) * bays;
      const lo = buf.v([p[0], y0, p[1]], [nx, 0, nz], color, [u, 0], fac);
      buf.v([p[0], y1, p[1]], [nx, 0, nz], color, [u, storeys], fac);
      if (prev >= 0) { buf.tri(prev, prev + 1, lo); buf.tri(lo, prev + 1, lo + 1); }
      prev = lo;
      s += len[e];
    }
    i += m;
  }
}

/** Offset a ring into the solid by t with clamped mitres; null if any edge would collapse or flip. */
function insetRing(r, t) {
  const n = r.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = r[(i + n - 1) % n], q = r[i], s = r[(i + 1) % n];
    const l1 = Math.hypot(q[0] - p[0], q[1] - p[1]), l2 = Math.hypot(s[0] - q[0], s[1] - q[1]);
    const ax = -(q[1] - p[1]) / l1, az = (q[0] - p[0]) / l1, bx = -(s[1] - q[1]) / l2, bz = (s[0] - q[0]) / l2;
    const k = t / Math.max(1 + ax * bx + az * bz, 0.35);
    out.push([q[0] + (ax + bx) * k, q[1] + (az + bz) * k]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if ((out[j][0] - out[i][0]) * (r[j][0] - r[i][0]) + (out[j][1] - out[i][1]) * (r[j][1] - r[i][1]) <= 0) return null;
  }
  return out;
}

function addParapet(buf, outer, inner, top, deck, look) {
  const plain = [PLAIN, 0, 1], shade = look.trim.map((c) => c * 0.8);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length, a = outer[i], b = outer[j], c = inner[i], d = inner[j];
    // coping
    const o = buf.v([a[0], top, a[1]], UP, look.trim, NO_UV, plain);
    buf.v([b[0], top, b[1]], UP, look.trim, NO_UV, plain);
    buf.v([c[0], top, c[1]], UP, look.trim, NO_UV, plain);
    buf.v([d[0], top, d[1]], UP, look.trim, NO_UV, plain);
    buf.tri(o, o + 2, o + 1); buf.tri(o + 1, o + 2, o + 3);
    // inner face, looking back across the roof
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), N = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l];
    const q = buf.v([c[0], deck, c[1]], N, shade, NO_UV, plain);
    buf.v([d[0], deck, d[1]], N, shade, NO_UV, plain);
    buf.v([c[0], top, c[1]], N, shade, NO_UV, plain);
    buf.v([d[0], top, d[1]], N, shade, NO_UV, plain);
    buf.tri(q, q + 1, q + 2); buf.tri(q + 1, q + 3, q + 2);
  }
}

/** Open-bottomed box, rotated by (c,s) about its centre. */
function addBox(buf, x, z, y0, y1, w, d, c, s, color) {
  const plain = [PLAIN, 0, 1];
  const P = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + (a * c - b * s) / 2, z + (a * s + b * c) / 2]);
  for (let i = 0; i < 4; i++) {
    const a = P[i], b = P[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const N = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
    const o = buf.v([a[0], y0, a[1]], N, color, NO_UV, plain);
    buf.v([a[0], y1, a[1]], N, color, NO_UV, plain);
    buf.v([b[0], y0, b[1]], N, color, NO_UV, plain);
    buf.v([b[0], y1, b[1]], N, color, NO_UV, plain);
    buf.tri(o, o + 1, o + 2); buf.tri(o + 2, o + 1, o + 3);
  }
  const o = buf.count;
  for (const p of P) buf.v([p[0], y1, p[1]], UP, color, NO_UV, plain);
  buf.tri(o, o + 2, o + 1); buf.tri(o, o + 3, o + 2);
}

/** A Riviera tower: the top floors step back twice under a hipped clay roof. False if the outline is too tight for it. */
function addCrowned(buf, ring, y0, y1, look, seed) {
  const one = insetRing(ring, 2.2), two = one && insetRing(one, 2.4), hip = two && insetRing(two, 3.2); if (!hip) return false;
  const H = y1 - y0, a = y0 + H * 0.84, b = y0 + H * 0.93, c = y1 - 4, faces = triangulate(ring, []);
  for (const [r, lo, hi] of [[ring, y0, a], [one, a, b], [two, b, c]]) {
    addWalls(buf, r, lo, hi, look, seed, Math.max(1, Math.round((hi - lo) / look.storey)), lo > y0);
    addCap(buf, [r], faces, hi, UP, look.trim);
  }
  hip.forEach((p, i) => { // the slopes
    const j = (i + 1) % hip.length, q = two[i], r = two[j], s = hip[j], l = Math.hypot(r[0] - q[0], r[1] - q[1]), N = [(r[1] - q[1]) / l * 0.78, 0.62, -(r[0] - q[0]) / l * 0.78], plain = [PLAIN, 0, 1];
    const o = buf.v([q[0], c, q[1]], N, CLAY, NO_UV, plain); buf.v([p[0], y1, p[1]], N, CLAY, NO_UV, plain); buf.v([r[0], c, r[1]], N, CLAY, NO_UV, plain); buf.v([s[0], y1, s[1]], N, CLAY, NO_UV, plain);
    buf.tri(o, o + 1, o + 2); buf.tri(o + 2, o + 1, o + 3);
  });
  addCap(buf, [hip], faces, y1, UP, CLAY);
  return true;
}

/** Ends of the roof beams, sticking out of a mud wall just below the parapet. */
function addBeams(buf, ring, y) {
  const plain = [PLAIN, 0, 1], w = 0.09, out = 0.55;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / 1.9); if (n < 2) return;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, nx = uz, nz = -ux;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * l / n, p = (f, h, d) => [a[0] + ux * (s + f) + nx * d, y + h, a[1] + uz * (s + f) + nz * d];
      const side = (P, N) => { const o = buf.count; for (const v of P) buf.v(v, N, TIMBER, NO_UV, plain); buf.tri(o, o + 1, o + 2); buf.tri(o, o + 2, o + 3); };
      side([p(-w, -w, out), p(-w, w, out), p(w, w, out), p(w, -w, out)], [nx, 0, nz]);
      side([p(-w, -w, 0), p(-w, w, 0), p(-w, w, out), p(-w, -w, out)], [-ux, 0, -uz]);
      side([p(w, -w, out), p(w, w, out), p(w, w, 0), p(w, -w, 0)], [ux, 0, uz]);
      side([p(-w, -w, 0), p(-w, -w, out), p(w, -w, out), p(w, -w, 0)], DOWN);
    }
  });
}

/** Water tanks, AC units and stair heads, aligned with the longest wall and clear of the edge. */
function addRoofClutter(buf, ring, holes, deck, top, area, rand, look) {
  let ax = 1, az = 0, best = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > best) { best = l; ax = (q[0] - p[0]) / l; az = (q[1] - p[1]) / l; }
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
  });
  const want = Math.min(5, 1 + Math.floor(area / 250)), tower = top > 45;
  for (let made = 0, tries = 0; made < want && tries < want * 5; tries++) {
    const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
    const big = made === 0 && area > 180, w = big ? (tower ? 9 : 4) : 1.2 + rand() * 1.6, d = big ? (tower ? 7 : 3) : 1.2 + rand();
    const R = Math.hypot(w, d) / 2 + 0.4;
    let ok = true;
    for (let a = 0; a < 8 && ok; a++) {
      const px = x + Math.cos(a * 0.785) * R, pz = z + Math.sin(a * 0.785) * R;
      ok = inRing(ring, px, pz) && !holes.some((h) => inRing(h, px, pz));
    }
    if (!ok) continue;
    addBox(buf, x, z, deck, deck + (big ? (tower ? 4.5 : 2.6) : 0.9 + rand() * 0.8), w, d, ax, az, big ? look.trim : rgb(0xd8d5cc, 0.75 + rand() * 0.25));
    made++;
  }
}

function addPosts(buf, ring, y, look) {
  const step = Math.max(1, Math.ceil(ring.length / 8));
  let cx = 0, cz = 0;
  for (const p of ring) { cx += p[0] / ring.length; cz += p[1] / ring.length; }
  for (let i = 0; i < ring.length; i += step) {
    const p = ring[i], l = Math.hypot(cx - p[0], cz - p[1]) || 1;
    addBox(buf, p[0] + ((cx - p[0]) / l) * 0.4, p[1] + ((cz - p[1]) / l) * 0.4, 0, y, 0.22, 0.22, 1, 0, look.trim);
  }
}

// --------------------------------------------------------------------- shader

function facadeMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aFacade;
        flat varying vec3 vFacade;
        varying vec2 vBay;
        varying vec3 vPosW, vNorW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFacade = aFacade; vBay = uv;
        vPosW = (modelMatrix * vec4(position, 1.0)).xyz;
        vNorW = mat3(modelMatrix) * normal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight;
        uniform vec3 uSkyHigh, uSkyLow;
        uniform sampler2D uNoise;
        ${PHOTO_GLSL}
        vec2 wallSlope = vec2(0.0);
        flat varying vec3 vFacade;
        varying vec2 vBay;
        varying vec3 vPosW, vNorW;
        float hash2(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        // 1 between a and b, anti-aliased by w; fades to the average once it is sub-pixel.
        float band(float f, float a, float b, float w) {
          float e = min(w, 0.35) * 0.75;
          float v = smoothstep(a - e, a + e, f) * (1.0 - smoothstep(b - e, b + e, f));
          return mix(v, b - a, smoothstep(0.35, 0.9, w));
        }
        // Is this room lit, how brightly, and in what colour?
        vec4 roomLamp(vec2 room, float share, float cool) {
          float r = hash2(room + 57.0), r3 = hash2(room + 131.0);
          vec3 tone = mix(mix(vec3(1.0, 0.5, 0.17), vec3(1.0, 0.72, 0.42), r3), vec3(0.6, 0.8, 1.0), step(cool, r3));
          return vec4(tone, 1.0) * step(hash2(room), share) * (0.12 + 0.9 * r * r);
        }
        // What you see through a window: a box room, traced from the eye through the pane.
        // Returns colour, and in w how much of the ceiling light reaches this point.
        vec4 roomView(vec2 f, vec3 V, vec3 N, vec2 id) {
          vec3 d = vec3(dot(V, vec3(-N.z, 0.0, N.x)) / 3.0, V.y / 3.6, max(-dot(V, N), 0.02) / 5.5);
          d.xy += step(abs(d.xy), vec2(1e-4)) * 1e-4;
          vec2 side = (step(0.0, d.xy) - f) / d.xy;
          float tz = 1.0 / d.z, t = min(min(side.x, side.y), tz);
          vec3 p = vec3(f, 0.0) + d * t;
          float a = hash2(id + 7.0), b = hash2(id + 19.0);
          vec3 paint = mix(vec3(0.62, 0.58, 0.52), vec3(0.42, 0.46, 0.5), a) * (0.75 + 0.4 * b);
          vec3 c = paint;
          if (t == side.y) c = d.y > 0.0 ? vec3(0.7) + 2.2 * step(abs(p.x - 0.5), 0.12) * step(abs(fract(p.z * 2.0) - 0.5), 0.32) : mix(vec3(0.16, 0.12, 0.09), vec3(0.24, 0.24, 0.25), step(0.5, a));
          else if (t == tz) c *= 1.0 - 0.75 * step(p.y, 0.3 + 0.35 * b) * step(abs(p.x - a), 0.24); // cupboards, screens
          else c *= 0.8;
          c *= 1.0 - 0.55 * step(p.y, 0.24) * step(0.25, p.z) * step(abs(p.x - 0.5), 0.33);          // desks and sofas
          return vec4(c, mix(1.0, 0.45, p.z));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float glass = 0.0;            // how much of this pixel is window
        vec3 roomLight = vec3(0.0);   // emissive from lit rooms
        vec2 cell = floor(vBay), f = fract(vBay), w = fwidth(vBay);
        float far = smoothstep(0.35, 0.9, max(w.x, w.y));
        float style = vFacade.x, seed = vFacade.y;
        vec3 wall = diffuseColor.rgb;
        // Dust and rain staining, stretched vertically on walls.
        vec2 nuv = abs(vNorW.y) > 0.5 ? vPosW.xz * 0.06 : vec2(vPosW.x + vPosW.z, vPosW.y * 0.25) * 0.07;
        vec3 grime = texture2D(uNoise, nuv).rgb;
        wall *= 0.84 + 0.22 * grime.r + 0.1 * grime.b;
        // Photographed render or concrete, laid along the wall in metres.
        vec2 onWall = abs(vNorW.y) > 0.5 ? vPosW.xz : vec2(dot(vPosW, vec3(-vNorW.z, 0.0, vNorW.x)), -vPosW.y);
        vec3 pc; vec2 ps; float pr, rawWall = fract(seed * 41.0) > 0.6 || abs(vNorW.y) > 0.5 ? 7.0 : 8.0;
        photo(rawWall, onWall / 2.4, grime.g, pc, ps, pr);
        wall *= mix(1.0, pow(dot(pc, vec3(0.333)) / (rawWall > 7.5 ? 0.5 : 0.333), 1.4), uPh * (style < 1.5 && style > 0.5 ? 0.3 : 1.0));
        wallSlope = ps * uPh * (1.0 - smoothstep(12.0, 60.0, distance(vPosW, cameraPosition)));
        if (style > 3.5) {
          vec3 hue = 0.5 + 0.5 * cos(6.283 * (seed * 5.0 + vec3(0.0, 0.33, 0.67)));
          wall = diffuseColor.rgb;
          roomLight = mix(wall * 0.55, hue * 0.6, uNight);
        } else if (style > 0.5) {
          vec2 room = cell + floor(seed * 911.0);
          float r1 = hash2(room), r2 = hash2(room + 57.0);
          vec3 pane = vec3(0.055, 0.075, 0.09);
          if (style < 1.5) {
            // Curtain wall: the vertex colour is the glass, frames are aluminium.
            pane = wall * (0.55 + 0.3 * r1 * (1.0 - far));
            float mull = 0.035 + 0.03 * step(0.6, seed);
            float open = band(f.x, mull, 1.0 - mull, w.x) * band(f.y, 0.03, 0.97, w.y);
            float spandrel = band(f.y, 0.0, 0.2, w.y);
            wall = mix(vec3(0.42, 0.41, 0.39), wall * 0.7, step(0.45, fract(seed * 13.0)));
            if (seed < 0.3) { // solid pier every sixth bay
              open *= 1.0 - (1.0 - far) * step(mod(cell.x, 6.0), 0.5);
              open *= mix(1.0, 0.84, far);
            } else if (seed > 0.8) { // diagonal lattice across the facade
              vec2 g = vec2(vBay.x + vBay.y * 0.5, vBay.x - vBay.y * 0.5) * 0.25;
              vec2 d = abs(fract(g) - 0.5), dw = fwidth(g);
              float lat = max(1.0 - smoothstep(0.03, 0.03 + dw.x, d.x), 1.0 - smoothstep(0.03, 0.03 + dw.y, d.y));
              wall = mix(wall, vec3(0.75, 0.72, 0.66), 0.8);
              open *= 1.0 - lat * (1.0 - smoothstep(0.1, 0.4, max(dw.x, dw.y)));
            }
            pane *= 1.0 - 0.45 * spandrel;
            glass = open;
          } else if (style < 2.5) {
            // Punched windows, about half the buildings with arched heads.
            float hw = 0.2 + 0.1 * fract(seed * 7.0), x = abs(f.x - 0.5);
            float head = 0.8;
            if (fract(seed * 23.0) > 0.5) head -= 0.2 * (1.0 - sqrt(max(0.0, 1.0 - min(x / hw, 1.0) * min(x / hw, 1.0))));
            glass = band(f.x, 0.5 - hw, 0.5 + hw, w.x) * band(f.y, 0.3, head, w.y);
            // Moulded surround, sill, string course and the shadow of the reveal.
            float trim = band(f.x, 0.45 - hw, 0.55 + hw, w.x) * band(f.y, 0.25, min(head + 0.05, 0.9), w.y);
            wall *= 1.0 + 0.13 * trim * (1.0 - far);
            wall *= 1.0 - 0.16 * band(f.y, 0.0, 0.035, w.y);
            pane *= 0.5 + 0.9 * smoothstep(head, head - 0.25, f.y);
            // Timber lattice screens on some windows.
            if (r2 > 0.72 && far < 0.5) {
              vec2 l = abs(fract(vec2(f.x + f.y, f.x - f.y) * 9.0) - 0.5);
              float lw = max(w.x, w.y) * 9.0;
              pane = mix(pane, vec3(0.23, 0.13, 0.07), mix(step(0.28, max(l.x, l.y)), 0.55, smoothstep(0.3, 0.8, lw)));
            }
          } else {
            // Ribbon windows between pale slabs, with balcony upstands.
            glass = band(f.y, 0.34, 0.86, w.y) * band(f.x, 0.025, 0.975, w.x);
            glass *= 1.0 - (1.0 - far) * step(mod(cell.x + floor(seed * 5.0), 5.0), 0.5) * 0.999;
            wall *= 1.0 - 0.2 * band(f.y, 0.86, 0.92, w.y) + 0.08 * band(f.y, 0.0, 0.1, w.y);
            pane *= 0.6 + 0.8 * smoothstep(0.86, 0.6, f.y);
          }
          // Rooms: switched on one by one as night falls.
          float share = uNight * (style < 1.5 ? 0.36 : 0.32);
          float cool = style < 1.5 ? 0.78 : 0.93;
          // Street level: glazed lobbies and shopfronts between columns, under a fascia.
          float lobby = step(vBay.y, 1.0) * step(1.5, vFacade.z) * step(0.0, vBay.y);
          if (lobby > 0.5) {
            float col = 1.0 - band(fract(vBay.x / 2.0), 0.07, 0.93, w.x * 0.5);
            glass = band(f.y, 0.07, 0.78, w.y) * (1.0 - col) * mix(1.0, band(fract(vBay.x * 2.0), 0.02, 0.98, w.x * 2.0), 0.8);
            vec3 fascia = mix(vec3(0.07, 0.065, 0.06), vec3(0.45, 0.36, 0.25), step(0.5, fract(seed * 17.0)));
            wall = mix(mix(vec3(0.5, 0.45, 0.38), wall, 0.4), fascia, band(f.y, 0.8, 0.97, w.y) * (1.0 - col * 0.6));
            pane = vec3(0.07, 0.08, 0.085);
          }
          // Look into the rooms when close enough for it to read.
          float near_ = (1.0 - smoothstep(0.03, 0.1, max(w.x, w.y))) * (1.0 - smoothstep(70.0, 130.0, distance(vPosW, cameraPosition)));   // and only while a room is many pixels wide, or its details shimmer
          vec4 inside_ = vec4(0.5, 0.5, 0.5, 0.7);
          if (near_ > 0.01 && glass > 0.01) {
            vec2 id = lobby > 0.5 ? vec2(floor(vBay.x / 4.0) + floor(seed * 911.0), 0.0) : room;
            vec2 q = lobby > 0.5 ? vec2(fract(vBay.x / 4.0), f.y) : f;
            inside_ = roomView(q, normalize(vPosW - cameraPosition), normalize(vNorW), id);
            float blind = 1.0 - 0.75 * hash2(room + 41.0) * step(0.45, hash2(room + 43.0));        // blinds at all heights
            float drawn = step(blind, f.y) * (1.0 - lobby);
            vec3 slats = vec3(0.5, 0.48, 0.44) * (0.8 + 0.2 * band(fract(f.y * 26.0), 0.5, 1.0, w.y * 26.0));
            vec3 seen = mix(inside_.rgb * (0.1 + 0.16 * lobby), slats * 0.4, drawn);
            pane = mix(pane, style < 1.5 && lobby < 0.5 ? seen * (0.35 + wall * 1.4) : seen, near_ * 0.85);
            inside_.a *= 1.0 - 0.45 * drawn;
          }
          vec3 lit = vec3(0.0);
          if (lobby > 0.5) lit = vec3(1.0, 0.72, 0.45) * (0.1 + 0.75 * uNight);
          else if (share > 0.0) {
            // A pixel on the line between rooms takes light from both, in proportion; otherwise
            // small windows flash on and off as the view moves. Far away it is the average of all rooms.
            vec2 beside = sign(f - 0.5), share2 = clamp((abs(f - 0.5) + w * 0.5 - 0.5) / max(w, vec2(1e-4)), 0.0, 0.5);
            if (far < 1.0) lit = mix(
              mix(roomLamp(room, share, cool).rgb, roomLamp(room + vec2(beside.x, 0.0), share, cool).rgb, share2.x),
              mix(roomLamp(room + vec2(0.0, beside.y), share, cool).rgb, roomLamp(room + beside, share, cool).rgb, share2.x), share2.y);
            float farAway = smoothstep(0.25, 0.7, max(w.x, w.y));
            lit = mix(lit, mix(vec3(1.0, 0.61, 0.3), vec3(0.6, 0.8, 1.0), 1.0 - cool) * share * 0.42, farAway);
          }
          roomLight = lit * glass * mix(vec3(0.7 + 0.5 * f.y), inside_.rgb * inside_.a * 2.1, near_);
          // A few towers wear a coloured crown.
          if (style < 1.5 && vFacade.z > 14.0 && fract(seed * 31.0) > 0.45) {
            float crown = step(vFacade.z - 1.6, vBay.y);
            vec3 hue = 0.5 + 0.5 * cos(6.283 * (fract(seed * 5.0) + vec3(0.0, 0.33, 0.67)));
            roomLight += hue * crown * uNight * 0.6;
          }
          wall = mix(wall, pane, glass);
        }
        if (style > 0.5 && glass < 0.99) { // stone panel joints
          vec2 q = vec2(vBay.x * 2.0, vBay.y * 4.0), j = abs(fract(q) - 0.5), jw = fwidth(q);
          wall *= 1.0 - 0.2 * (1.0 - glass) * max(smoothstep(0.485 - jw.x, 0.5, j.x), smoothstep(0.475 - jw.y, 0.5, j.y)) * (1.0 - smoothstep(0.1, 0.4, max(jw.x, jw.y)));
        }
        // Contact darkening where walls meet the street.
        if (abs(vNorW.y) < 0.5) wall *= mix(0.74, 1.0, smoothstep(0.0, 2.6, vPosW.y));
        diffuseColor.rgb = wall;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (abs(vNorW.y) < 0.5) normal = normalize(normal + (viewMatrix * vec4(vec3(-vNorW.z, 0.0, vNorW.x) * -wallSlope.x + vec3(0.0, wallSlope.y, 0.0), 0.0)).xyz * 0.7 * (1.0 - glass));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.12, glass);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += roomLight;`)
      .replace('#include <opaque_fragment>', `
        if (glass > 0.01) {
          // Cheap stand-in for an environment map: a sky gradient with each pane tilted a hair.
          vec3 V = normalize(vPosW - cameraPosition), N = normalize(vNorW);
          vec2 j = vec2(hash2(cell + 3.0), hash2(cell + 11.0)) - 0.5;
          N = normalize(N + vec3(j.x, j.y, -j.x) * 0.06 * (1.0 - far));
          vec3 R = reflect(V, N);
          float base = style < 1.5 ? 0.26 : 0.07;
          float fres = base + (1.0 - base) * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 4.0);
          vec3 sky = mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.55, R.y));
          // The city across the street: blocks of different heights, hazier low down, then broken cloud.
          float az = atan(R.z, R.x) * 7.0 + dot(floor(vPosW.xz / 60.0), vec2(0.7, 1.3));
          float skyline = 0.05 + 0.34 * hash2(vec2(floor(az), 5.0)) * hash2(vec2(floor(az * 2.3), 9.0));
          float block = 1.0 - smoothstep(skyline - 0.012, skyline + 0.012, R.y);
          vec3 other = mix(vec3(0.34, 0.29, 0.22), vec3(0.16, 0.21, 0.26), hash2(vec2(floor(az), 2.0))) * (0.75 + 0.25 * band(fract(R.y * 60.0), 0.5, 1.0, fwidth(R.y) * 60.0));
          sky = mix(sky, mix(other * (1.0 - 0.93 * uNight), sky, 0.25), block);
          sky = mix(sky, uSkyLow * 1.15, (1.0 - block) * 0.4 * smoothstep(0.45, 0.7, texture2D(uNoise, R.xz / max(R.y + 0.25, 0.1) * 0.12).r));
          sky *= mix(0.4, 1.0, smoothstep(-0.12, 0.06, R.y));
          vec3 tint = style < 1.5 ? mix(vec3(1.0), diffuseColor.rgb * 3.0, 0.45) : vec3(1.0);
          outgoingLight += sky * tint * fres * glass * (style < 1.5 ? 1.0 : 0.6);
        }
        #include <opaque_fragment>`);
  };
  return m;
}
