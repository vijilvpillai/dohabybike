// Where exactly is the edge of the carriageway? Real junctions have one continuous kerb with
// rounded corners, not a pile of overlapping ribbons. This module rasterises every carriageway
// into a 1 m signed-distance field (negative on the road), rounds the corners where roads meet at
// an angle, and traces the zero contour. Kerbs, pavements, gutters, edge lines, verges, street
// furniture and heightAt() all come from that one contour. No three dependency.
import { Grid, cleanLine, isAirfield } from './city-util.js';

export const KERB_H = 0.13;          // normal upstand
const DROP_H = 0.012;                // dropped kerb
const FAR = 60;                      // "nowhere near a road"
const REACH = 14;                    // metres outside the carriageway that the field knows about
const MAX_HALF = 900;                // big extracts get kerbs in the middle 1.8 km only
const FOOTWAY_END = 0.32;            // soil slope behind the pavement

export function createField(city, surfaces, high) {
  const b = city.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const hx = Math.min((b.maxX - b.minX) / 2 + 90, MAX_HALF), hz = Math.min((b.maxZ - b.minZ) / 2 + 90, MAX_HALF);
  const x0 = Math.floor(cx - hx), z0 = Math.floor(cz - hz), nx = Math.max(4, Math.ceil(hx * 2)), nz = Math.max(4, Math.ceil(hz * 2));
  const raw = new Float32Array(nx * nz).fill(FAR), gx = new Float32Array(nx * nz), gz = new Float32Array(nx * nz), own = new Int32Array(nx * nz).fill(-1);
  const roads = surfaces.roads;

  /** Visit every cell within `reach` of a carriageway edge: cb(cell, distance to edge, unit vector away from the road). */
  function sweep(reach, cb) {
    roads.forEach((r, i) => {
      if (r.path) return;
      const R = r.half + reach;
      for (let k = 1; k < r.pts.length; k++) {
        const ax = r.pts[k - 1][0] - x0, az = r.pts[k - 1][1] - z0, bx = r.pts[k][0] - x0, bz = r.pts[k][1] - z0;
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
        const j0 = Math.max(0, Math.ceil(Math.min(az, bz) - R)), j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz) + R));
        for (let j = j0; j <= j1; j++) {
          // Only the part of this row that the capsule can reach.
          let lo = Math.min(ax, bx) - R, hi = Math.max(ax, bx) + R;
          if (Math.abs(dz) > 1) {
            const m = ax + (dx * (j - az)) / dz, w = (R * Math.sqrt(L2)) / Math.abs(dz) + 1;
            lo = Math.max(lo, m - w); hi = Math.min(hi, m + w);
          }
          for (let q = Math.max(0, Math.ceil(lo)), e = Math.min(nx - 1, Math.floor(hi)); q <= e; q++) {
            let t = ((q - ax) * dx + (j - az) * dz) / L2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = q - ax - t * dx, ez = j - az - t * dz, d = Math.sqrt(ex * ex + ez * ez);
            if (d < R) cb(j * nx + q, d - r.half, ex / (d || 1), ez / (d || 1), i);
          }
        }
      }
    });
  }
  sweep(REACH, (c, d, ux, uz, i) => { if (d < raw[c]) { raw[c] = d; gx[c] = ux; gz[c] = uz; own[c] = i; } });

  // Corner radii: where a second road is close and points elsewhere, bend the two edges together.
  const f = raw.slice(), RAD = 6.5;
  sweep(RAD, (c, d, ux, uz, i) => {
    const a = raw[c], o = own[c];
    if (a < -1 || a > RAD || o === i) return;
    const turn = Math.abs(ux * gz[c] - uz * gx[c]);
    if (turn < 0.35) return;
    const r = (roads[o].rank >= 3 && roads[i].rank >= 3 ? RAD : roads[o].rank === 1 || roads[i].rank === 1 ? 3 : 4.5) * Math.min(1, turn * 1.15);
    const u = r - a, v = r - d;
    if (u <= 0 || v <= 0) return;
    const s = Math.max(r, a) - Math.sqrt(u * u + v * v);
    if (s < f[c]) f[c] = s;
  });

  /** Bilinear signed distance to the carriageway edge; FAR where unknown. */
  function at(x, z) {
    const px = x - x0, pz = z - z0, i = Math.floor(px), j = Math.floor(pz);
    if (!(i >= 0 && j >= 0 && i < nx - 1 && j < nz - 1)) return FAR;
    const u = px - i, v = pz - j, c = j * nx + i;
    return (f[c] * (1 - u) + f[c + 1] * u) * (1 - v) + (f[c + nx] * (1 - u) + f[c + nx + 1] * u) * v;
  }
  const owner = (x, z) => {
    const i = Math.round(x - x0), j = Math.round(z - z0);
    return i >= 0 && j >= 0 && i < nx && j < nz && own[j * nx + i] >= 0 ? roads[own[j * nx + i]] : null;
  };
  const inside = (x, z) => x > x0 + 1 && z > z0 + 1 && x < x0 + nx - 2 && z < z0 + nz - 2;

  // ---- dropped kerbs: where a mapped path meets the road, and at open road ends
  const drops = [], crossings = [];
  for (const r of roads) {
    if (!r.path || r.pts.length < 2) continue;
    let prev = FAR, enter = null;
    walk(r.pts, 0.5, (x, z, dx, dz) => {
      const v = at(x, z);
      if (prev < FAR && v < FAR && (v < 0) !== (prev < 0)) {
        drops.push({ x, z, r: isAirfield(r) ? r.half + 0.5 : Math.min(r.half + 0.5, 3.2) }); // no kerbs across a taxiway
        if (v < 0) enter = [x, z, dx, dz];
        else if (enter) {
          const L = Math.hypot(x - enter[0], z - enter[1]), n = surfaces.nearest((x + enter[0]) / 2, (z + enter[1]) / 2);
          if (L > 3 && L < 34 && n) {
            const ux = (x - enter[0]) / L, uz = (z - enter[1]) / L;
            const steep = Math.abs(ux * n.dx + uz * n.dz) < 0.72; // really crossing, not running along
            if (steep && n.road.rank >= 2 && !isAirfield(r) && !crossings.some((c) => Math.hypot(c.x - (x + enter[0]) / 2, c.z - (z + enter[1]) / 2) < 5)) {
              crossings.push({ x: (x + enter[0]) / 2, z: (z + enter[1]) / 2, a: [enter[0], enter[1]], b: [x, z], ux, uz, rx: n.dx, rz: n.dz, len: L, half: Math.min(Math.max(r.half, 1.6), 2.2), rank: n.road.rank });
            }
          }
          enter = null;
        }
      }
      prev = v;
    });
  }
  roads.forEach((r, i) => {
    if (r.path || r.pts.length < 2) return;
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) if (inside(p[0], p[1]) && !surfaces.onCarriageway(p[0], p[1], 0.3, i)) drops.push({ x: p[0], z: p[1], r: r.half + 1.2 });
  });
  const dgrid = new Grid(x0, z0, x0 + nx, z0 + nz, 12);
  drops.forEach((d, i) => dgrid.addBox(i, d.x - d.r - 1.5, d.z - d.r - 1.5, d.x + d.r + 1.5, d.z + d.r + 1.5));
  dgrid.build();
  /** 0 = full kerb, 1 = dropped flush. */
  function dropAt(x, z) {
    const c = dgrid.cz(z) * dgrid.nx + dgrid.cx(x);
    let best = 0;
    for (let k = dgrid.start[c]; k < dgrid.start[c + 1]; k++) {
      const d = drops[dgrid.items[k]], t = 1 - (Math.hypot(x - d.x, z - d.z) - d.r) / 1.3;
      if (t > best) best = t;
    }
    return best > 1 ? 1 : best;
  }
  const kerbHeight = (x, z) => { const t = dropAt(x, z); return KERB_H + (DROP_H - KERB_H) * t * t * (3 - 2 * t); };

  /** Height of the drawn ground: 0 on roads and open land, the kerb's height on pavements, short ramps between. */
  function heightAt(x, z) {
    const d = at(x, z);
    if (!(d > -0.12) || d > 3) return 0;
    const r = owner(x, z);
    if (!r || d > r.side + FOOTWAY_END) return 0;
    let t = d < 0.14 ? (d + 0.12) / 0.26 : d > r.side ? 1 - (d - r.side) / FOOTWAY_END : 1;
    t = t * t * (3 - 2 * t);
    return t * kerbHeight(x, z);
  }

  // ---- contour
  const lines = trace().map((l) => refine(l)).filter(Boolean);
  let total = 0;
  for (const l of lines) total += l.length;

  function trace() {
    const next = new Map(), pos = new Map();
    const lerp = (a, b) => a / (a - b);
    const H = (i, j) => { const c = j * nx + i, id = c * 2; if (!pos.has(id)) pos.set(id, [x0 + i + lerp(f[c], f[c + 1]), z0 + j]); return id; };
    const V = (i, j) => { const c = j * nx + i, id = c * 2 + 1; if (!pos.has(id)) pos.set(id, [x0 + i, z0 + j + lerp(f[c], f[c + nx])]); return id; };
    for (let j = 1; j < nz - 2; j++) for (let i = 1; i < nx - 2; i++) {
      const c = j * nx + i, a = f[c] < 0, b2 = f[c + 1] < 0, d = f[c + nx] < 0, e = f[c + nx + 1] < 0;
      if (a === b2 && a === d && a === e) continue;
      // Walk the cell edges top, right, bottom, left; road kept on the same hand throughout.
      const T = a !== b2 ? H(i, j) : 0, R = b2 !== e ? V(i + 1, j) : 0, B = d !== e ? H(i, j + 1) : 0, L = a !== d ? V(i, j) : 0;
      const link = (p, q) => next.set(p, q);
      if (T && R && B && L) {
        const mid = f[c] + f[c + 1] + f[c + nx] + f[c + nx + 1] < 0;
        if (a) { if (mid) { link(T, R); link(B, L); } else { link(T, L); link(B, R); } }
        else if (mid) { link(L, T); link(R, B); } else { link(R, T); link(L, B); }
      } else {
        // Orientation: road (inside) to the right of travel in (x right, z down) means:
        const pts = [T, R, B, L].filter(Boolean), [p, q] = pts, P = pos.get(p), Q = pos.get(q);
        // Pick a corner known to be inside and test which side of p->q it is on.
        const ix = a ? 0 : b2 ? 1 : d ? 0 : 1, iz = a || b2 ? 0 : 1;
        const s = (Q[0] - P[0]) * (z0 + j + iz - P[1]) - (Q[1] - P[1]) * (x0 + i + ix - P[0]);
        if (s < 0) link(p, q); else link(q, p);
      }
    }
    const out = [], hasPrev = new Set(next.values()), used = new Set();
    const run = (start) => {
      const line = []; let k = start;
      while (k !== undefined && !used.has(k)) { used.add(k); line.push(pos.get(k)); k = next.get(k); }
      return { line, closed: k === start && line.length > 2 };
    };
    for (const k of next.keys()) if (!hasPrev.has(k)) out.push(run(k));
    for (const k of next.keys()) if (!used.has(k)) out.push(run(k));
    return out;
  }

  /** Simplify, resample (denser at drops) and work out how wide the pavement and verge can be. */
  function refine({ line, closed }) {
    let P = cleanLine(line, 0.02);
    if (P.length < 3) return null;
    if (closed) P.push(P[0]);
    P = simplify(P, 0.05);
    let len = 0;
    for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (len < 5) return null;
    const STEP = high ? 5 : 9, Q = [];
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], c = P[i], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      Q.push(a);
      let s = 0;
      while (s < l) {
        // Fine steps inside the ramp zone of a dropped kerb, coarse ones elsewhere.
        let step = STEP;
        for (let q = 0; q < STEP; q += 1) {
          const t = Math.min(l, s + q), dr = dropAt(a[0] + ((c[0] - a[0]) * t) / l, a[1] + ((c[1] - a[1]) * t) / l);
          if (dr > 0) { step = q < 1 ? 0.65 : q; break; }
        }
        s += step;
        if (s < l - 0.3) Q.push([a[0] + ((c[0] - a[0]) * s) / l, a[1] + ((c[1] - a[1]) * s) / l]);
      }
    }
    Q.push(P[P.length - 1]);
    const n = Q.length, out = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = Q[i], a = i ? Q[i - 1] : closed ? Q[n - 2] : null, c = i < n - 1 ? Q[i + 1] : closed ? Q[1] : null;
      const u = dir(a || p, a ? p : c), v = c ? dir(p, c) : u, dot = Math.max(-0.6, u[0] * v[0] + u[1] * v[1]), k = 1 / (1 + dot);
      // Road on the left of travel; the pavement normal points right... away from the road.
      let mx = -(u[1] + v[1]) * k, mz = (u[0] + v[0]) * k;
      const ml = Math.hypot(mx, mz); if (ml > 1.5) { mx *= 1.5 / ml; mz *= 1.5 / ml; }
      if (i) s += Math.hypot(p[0] - Q[i - 1][0], p[1] - Q[i - 1][1]);
      const r = owner(p[0], p[1]) || { rank: 2, side: 1.6, half: 3 };
      const col = { x: p[0], z: p[1], nx: mx, nz: mz, tx: v[0], tz: v[1], s, h: kerbHeight(p[0], p[1]), drop: dropAt(p[0], p[1]), rank: r.rank, link: !!r.link, road: r, w: 0, room: 0, median: false };
      // March outwards until another edge gets closer than ours: that is the middle of the island.
      const lim = r.rank >= 3 ? 11 : r.side + 0.4;
      let w = 0.2;
      for (; w < lim; w += 0.2) if (at(p[0] + mx * w, p[1] + mz * w) < w * 0.93 - 0.06) break;
      col.room = w;
      col.w = Math.max(0.2, Math.min(r.side, w));
      col.capped = w <= r.side;
      if (w < lim && r.rank >= 3) col.median = at(p[0] + mx * w * 2, p[1] + mz * w * 2) < 0.8;
      out.push(col);
    }
    return Object.assign(out, { closed, len: s });
  }

  /** Triangles for corner fillets: road surface that no ribbon covers. cb(polygon points) */
  function fillets(cb) {
    for (let j = 1; j < nz - 2; j++) for (let i = 1, start = -1; i < nx - 1; i++) {
      const c = j * nx + i, A0 = f[c], A1 = f[c + 1], A2 = f[c + nx], A3 = f[c + nx + 1];
      const need = i < nx - 2 && (A0 < 0 || A1 < 0 || A2 < 0 || A3 < 0) &&
        Math.max(raw[c], raw[c + 1], raw[c + nx], raw[c + nx + 1]) > -0.1 &&
        (A0 !== raw[c] || A1 !== raw[c + 1] || A2 !== raw[c + nx] || A3 !== raw[c + nx + 1]);
      const full = need && A0 < 0 && A1 < 0 && A2 < 0 && A3 < 0;
      if (full) { if (start < 0) start = i; continue; }
      if (start >= 0) { // whole cells are merged along the row
        cb([[x0 + start, z0 + j], [x0 + start, z0 + j + 1], [x0 + i, z0 + j + 1], [x0 + i, z0 + j]]);
        start = -1;
      }
      if (!need) continue;
      const q = [[0, 0, f[c]], [0, 1, f[c + nx]], [1, 1, f[c + nx + 1]], [1, 0, f[c + 1]]], poly = [];
      for (let k = 0; k < 4; k++) {
        const A = q[k], B = q[(k + 1) % 4];
        if (A[2] < 0) poly.push([x0 + i + A[0], z0 + j + A[1]]);
        if ((A[2] < 0) !== (B[2] < 0)) { const t = A[2] / (A[2] - B[2]); poly.push([x0 + i + A[0] + (B[0] - A[0]) * t, z0 + j + A[1] + (B[1] - A[1]) * t]); }
      }
      if (poly.length > 2) cb(poly);
    }
  }

  return { at, owner, inside, dropAt, heightAt, lines, crossings, drops, fillets, columns: total };
}

const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

/** Step along a polyline: cb(x, z, dx, dz, s). */
export function walk(pts, step, cb) {
  let carry = 0, base = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    for (; carry <= l; carry += step) cb(a[0] + dx * carry, a[1] + dz * carry, dx, dz, base + carry);
    carry -= l; base += l;
  }
}

/** Douglas-Peucker, iterative. */
function simplify(P, tol) {
  const keep = new Uint8Array(P.length), stack = [[0, P.length - 1]];
  keep[0] = keep[P.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = tol, at = -1;
    const A = P[a], B = P[b], dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz);
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-6 ? Math.hypot(P[i][0] - A[0], P[i][1] - A[1]) : Math.abs((P[i][0] - A[0]) * dz - (P[i][1] - A[1]) * dx) / L;
      if (d > best) { best = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return P.filter((_, i) => keep[i]);
}
