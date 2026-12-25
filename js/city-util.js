// Small shared helpers for the city modules: seeded randomness, polygon maths,
// a growable vertex buffer and a flat (allocation-free to query) spatial grid.
// This file deliberately does not import three, so the query code runs in node too.

/** FNV-1a hash of any id, finished with an avalanche so similar ids diverge. */
export function hashId(id) {
  const s = String(id);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32: tiny deterministic generator returning floats in [0,1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shoelace area in the (x,z) plane; the sign gives the winding. */
export function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

/** Even-odd point in polygon. */
export function inRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Drop non-finite points and consecutive duplicates (including last === first when closed). */
export function cleanLine(pts, eps = 0.05, closed = false) {
  const out = [];
  for (const p of pts || []) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps) out.push(p);
  }
  if (closed) {
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) out.pop();
  }
  return out;
}

/** Clean a ring and force its winding: positive area for outers, negative for holes. Null if degenerate. */
export function cleanRing(ring, hole = false, minArea = 0.5) {
  const r = cleanLine(ring, 0.02, true);
  if (r.length < 3) return null;
  const a = signedArea(r);
  if (Math.abs(a) < minArea) return null;
  return a > 0 === hole ? r.reverse() : r;
}

/** Validated { ring, holes } or null. With this winding, (dz,-dx) of every edge points out of the solid. */
export function cleanPolygon(poly) {
  const ring = cleanRing(poly.ring);
  if (!ring) return null;
  const holes = (poly.holes || []).map((h) => cleanRing(h, true)).filter(Boolean);
  return { ring, holes };
}

/** Growable attribute arrays that several shapes are appended to. */
export class Buf {
  constructor(layout) { // e.g. { position: 3, normal: 3, uv: 2 }
    this.layout = layout;
    this.names = Object.keys(layout);
    this.data = {};
    for (const n of this.names) this.data[n] = [];
    this.index = [];
    this.count = 0;
  }
  /** Append one vertex: v(pos, nrm, ...) in layout order; returns its index. */
  v(...parts) {
    for (let i = 0; i < parts.length; i++) {
      const arr = this.data[this.names[i]], p = parts[i];
      for (let k = 0; k < p.length; k++) arr.push(p[k]);
    }
    return this.count++;
  }
  tri(a, b, c) { this.index.push(a, b, c); }
}

/** Uniform grid storing item ids per cell in flat typed arrays (compressed rows). */
export class Grid {
  constructor(minX, minZ, maxX, maxZ, cell) {
    if (!(maxX >= minX) || !(maxZ >= minZ)) minX = minZ = maxX = maxZ = 0;
    // Outliers in a user's extract must not blow the table up, so widen the cells instead.
    this.cell = cell = Math.max(cell, (maxX - minX) / 500, (maxZ - minZ) / 500);
    this.minX = minX; this.minZ = minZ;
    this.nx = Math.floor((maxX - minX) / cell) + 1;
    this.nz = Math.floor((maxZ - minZ) / cell) + 1;
    this.pending = [];
  }
  cx(x) { const c = Math.floor((x - this.minX) / this.cell); return c < 0 ? 0 : c >= this.nx ? this.nx - 1 : c; }
  cz(z) { const c = Math.floor((z - this.minZ) / this.cell); return c < 0 ? 0 : c >= this.nz ? this.nz - 1 : c; }
  addBox(id, x0, z0, x1, z1) {
    for (let j = this.cz(z0); j <= this.cz(z1); j++) for (let i = this.cx(x0); i <= this.cx(x1); i++) this.pending.push(j * this.nx + i, id);
  }
  /** Add a segment padded by r, skipping cells its bounding box covers but the segment misses. */
  addSegment(id, ax, az, bx, bz, r) {
    const c = this.cell, reach = r + c * 0.7072;
    for (let j = this.cz(Math.min(az, bz) - r); j <= this.cz(Math.max(az, bz) + r); j++) {
      for (let i = this.cx(Math.min(ax, bx) - r); i <= this.cx(Math.max(ax, bx) + r); i++) {
        const mx = this.minX + (i + 0.5) * c, mz = this.minZ + (j + 0.5) * c;
        if (segDist2(mx, mz, ax, az, bx, bz) <= reach * reach) this.pending.push(j * this.nx + i, id);
      }
    }
  }
  build() {
    const p = this.pending, start = (this.start = new Int32Array(this.nx * this.nz + 1));
    for (let i = 0; i < p.length; i += 2) start[p[i] + 1]++;
    for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
    const fill = start.slice(), items = (this.items = new Int32Array(p.length / 2));
    for (let i = 0; i < p.length; i += 2) items[fill[p[i]]++] = p[i + 1];
    this.pending = null;
    return this;
  }
}

export function segDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  let t = l > 0 ? ((px - ax) * dx + (pz - az) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - ax - t * dx, ez = pz - az - t * dz;
  return ex * ex + ez * ez;
}

// --- Road classification, shared by drawing and by surfaceAt so they always agree ---

const FOOT = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'steps', 'bridleway', 'corridor', 'platform', 'track']);
const RANK = { motorway: 6, trunk: 6, primary: 5, secondary: 4, tertiary: 3 };

/** Draw/ride facts for a road: rank >= 3 is major (lines, lamps), side is the sidewalk width. */
/** Runways and taxiways: wide flat paths that streets, walkers and street furniture leave alone. */
export const isAirfield = (road) => road.kind === 'runway' || road.kind === 'taxiway';

export function roadClass(road) {
  const kind = String(road.kind || '').replace(/_link$/, '');
  const path = road.foot === true || FOOT.has(kind);
  const rank = path ? 0 : RANK[kind] || (kind === 'service' ? 1 : 2);
  const w = Number.isFinite(road.width) && road.width > 0 ? road.width : path ? 2.5 : 6;
  return { kind, path, rank, half: Math.min(Math.max(w, 1), 60) / 2, side: path ? 0 : rank >= 3 ? 2.2 : rank === 2 ? 1.6 : 0.5 };
}
