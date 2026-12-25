// Painted markings: lane lines, stop and give-way lines, zebra crossings and turn arrows.
// Also reports where traffic signals, give-way signs and drain covers belong.
import { rgb } from './city-shared.js';
import { isAirfield } from './city-util.js';

const UP = [0, 1, 0], WHITE = rgb(0xd9d6cc), YELLOW = rgb(0xd0982e);

/** Runways: white edge lines, dashed centre line and threshold bars. Taxiways: one yellow centre line. */
function airfieldLines(strip, r) {
  const runway = r.kind === 'runway', pts = runway ? [r.pts[0], r.pts[r.pts.length - 1]] : r.pts; // a runway is straight, however many points it is mapped with
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az); if (l < 0.1) continue;
    const dx = (bx - ax) / l, dz = (bz - az) / l, bar = (s0, s1, off, w, color) => strip(ax + dx * s0 - dz * off, az + dz * s0 + dx * off, ax + dx * s1 - dz * off, az + dz * s1 + dx * off, w, color);
    if (!runway) { bar(0, l, 0, 0.18, YELLOW); continue; }
    for (const side of [-1, 1]) bar(0, l, side * (r.half - 1), 0.45, WHITE);
    for (let s = 60; s + 90 < l; s += 50) bar(s, s + 30, 0, 0.45, WHITE);
    for (const from of [6, l - 36]) for (let k = 0; k < 8; k++) for (const side of [-1, 1]) bar(from, from + 30, side * (3 + k * 3.2), 0.9, WHITE);
  }
}

export function buildMarks(buf, surfaces, field) {
  const signals = [], gives = [];
  const strip = (ax, az, bx, bz, w, color) => { // one painted bar from a to b, w = half width
    const l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return;
    const nx = (-(bz - az) / l) * w, nz = ((bx - ax) / l) * w, o = buf.v([ax + nx, 0, az + nz], UP, color, [0, 1], [0, 0, 0]);
    buf.v([ax - nx, 0, az - nz], UP, color, [0, -1], [0, 0, 0]);
    buf.v([bx + nx, 0, bz + nz], UP, color, [l, 1], [0, 0, 0]);
    buf.v([bx - nx, 0, bz - nz], UP, color, [l, -1], [0, 0, 0]);
    buf.tri(o, o + 2, o + 1); buf.tri(o + 1, o + 2, o + 3);
  };
  const nearZebra = (x, z, pad) => field.crossings.find((c) => {
    const u = (x - c.x) * c.ux + (z - c.z) * c.uz, v = (x - c.x) * c.uz - (z - c.z) * c.ux;
    return Math.abs(u) < c.len / 2 + 0.5 && Math.abs(v) < c.half + pad;
  });

  // Zebra bars run with the traffic, spaced across the road.
  for (const c of field.crossings) {
    const cos = Math.abs(c.ux * c.rz - c.uz * c.rx) || 1, n = Math.floor((c.len - 0.6) / 1.0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * (c.len / n) - c.len / 2, x = c.x + c.ux * t, z = c.z + c.uz * t, L = c.half / cos;
      strip(x - c.rx * L, z - c.rz * L, x + c.rx * L, z + c.rz * L, 0.25 * cos, WHITE);
    }
  }

  surfaces.roads.forEach((r, index) => {
    if (r.path || r.pts.length < 2 || r.rank < 2) return;
    const at = [0];
    for (let i = 1; i < r.pts.length; i++) at.push(at[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
    const total = at[at.length - 1], lanes = Math.max(1, Math.floor((r.half * 2) / 3.45 + 0.5)), laneW = (r.half * 2) / lanes;
    const oneway = r.oneway || lanes === 1;
    const point = (s, off) => {
      let seg = 1; while (seg < at.length - 1 && at[seg] < s) seg++;
      const a = r.pts[seg - 1], b = r.pts[seg], l = at[seg] - at[seg - 1], t = (s - at[seg - 1]) / l, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      return [a[0] + dx * l * t - dz * off, a[1] + dz * l * t + dx * off, dx, dz];
    };

    // Already inside another road: one at an angle, or one alongside (but not the next piece of this same street).
    const hidden = (p) => {
      const n = surfaces.nearest(p[0], p[1], index);
      if (!n || n.d > n.road.half - 0.3) return false;
      return Math.abs(n.dx * p[2] + n.dz * p[3]) < 0.985 || (n.d > 1.2 && Math.min(...[r.pts[0], r.pts[r.pts.length - 1]].map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))) > n.road.half + 2);
    };

    // Junctions along this road: stretches where a road runs across it.
    const zones = [];
    let zone = null;
    for (let s = 0; ; s = Math.min(s + 0.5, total)) {
      const p = point(s, 0), x = surfaces.crossing(p[0], p[1], 0.2, index, p[2], p[3]);
      if (x) { if (!zone || s - zone.b > 3) zones.push((zone = { a: s, b: s, rank: 0, link: true })); zone.b = s; if (x.rank > zone.rank) zone.rank = x.rank; zone.link = zone.link && x.link; }
      if (s >= total) break;
    }
    const stops = []; // [arc length, travel direction]
    for (const q of zones) {
      const ends = q.b > total - 1 || q.a < 1;
      const major = r.rank >= 3 && !r.link && q.rank >= 3 && !q.link;
      if (!major && !(q.rank > r.rank || r.link || (q.rank === r.rank && ends))) continue;
      const list = [];
      if (q.a > 2.5) list.push([q.a - 0.9, 1]);
      if (!oneway && q.b < total - 2.5) list.push([q.b + 0.9, -1]);
      for (let [s, d] of list) {
        for (let k = 0; k < 10 && s > 1 && s < total - 1; k++) { const p = point(s, 0); if (!nearZebra(p[0], p[1], 1.4)) break; s -= d * 0.7; }
        if (s < 1 || s > total - 1 || hidden(point(s, 0))) continue; // out of road, or already merged into another one
        // Traffic keeps right: on two-way roads the bar covers the right-hand half only.
        const o0 = oneway ? -r.half + 0.5 : d > 0 ? 0.15 : -r.half + 0.5, o1 = oneway ? r.half - 0.5 : d > 0 ? r.half - 0.5 : -0.15;
        const a = point(s, o0), b = point(s, o1);
        if (major) strip(a[0], a[1], b[0], b[1], 0.2, WHITE);
        else for (let o = o0; o < o1 - 0.4; o += 0.9) { const u = point(s, o), v = point(s, o + 0.6); if (!hidden(v)) strip(u[0], u[1], v[0], v[1], 0.15, WHITE); }
        stops.push([s, d]);
        const kerb = point(s, (oneway || d > 0 ? 1 : -1) * r.half);
        const far = oneway ? point(s, -r.half) : null;
        (major ? signals : gives).push({ x: kerb[0], z: kerb[1], dx: a[2] * d, dz: a[3] * d, half: r.half, oneway, rank: r.rank, far });
        if (r.rank >= 3 && lanes >= (oneway ? 2 : 4)) for (const back of [9, 34]) {
          const e = s - d * back; if (e < 3 || e > total - 3) break;
          const first = oneway ? 0 : d > 0 ? lanes / 2 : 0, n = oneway ? lanes : lanes / 2;
          for (let k = 0; k < n; k++) {
            const m = point(e, (first + k + 0.5) * laneW - r.half); if (hidden(m)) continue;
            const hand = d > 0 ? k : n - 1 - k;
            arrow(buf, m[0], m[1], m[2] * d, m[3] * d, hand === 0 ? -1 : hand === n - 1 ? 1 : 0);
          }
        }
      }
    }

    // Lane lines
    const inZone = (s) => zones.some((q) => s > q.a - 1 && s < q.b + 1);
    const line = (off, len, gap, w, color) => {
      for (let s = 0; s < total - 0.4;) {
        let e = Math.min(s + len, total);
        if (gap < 0.1) { const k = at.findIndex((v) => v > s + 0.5); if (k > 0 && at[k] < e) e = at[k]; } // follow bends
        const a = point(s, off), b = point(e, off), m = (s + e) / 2;
        const free = !inZone(s + 0.2) && !inZone(m) && !inZone(e - 0.2) && !nearZebra(a[0], a[1], 1) && !nearZebra(b[0], b[1], 1) &&
          // hidden under a wider road that runs alongside or merges
          !merged(a) && !merged(b) && !stops.some(([q, d]) => (d > 0 ? q - 0.3 < e && q + 6 > s : q + 0.3 > s && q - 6 < e));
        if (free) strip(a[0], a[1], b[0], b[1], w, color);
        s = e + gap;
      }
    };
    const merged = (p) => surfaces.onCarriageway(p[0], p[1], 0.1, index, p[2], p[3]) || overlaid(p);
    // A road of higher rank painted on top of us (or an equal one we are entering) hides our lines.
    const overlaid = (p) => { const n = surfaces.nearest(p[0], p[1]); return n && n.index !== index && n.d < n.road.half * 0.6 && Math.abs(n.dx * p[2] + n.dz * p[3]) < 0.995 && n.road.rank >= r.rank; };
    for (let i = 1; i < lanes; i++) {
      const off = i * laneW - r.half;
      if (!oneway && Math.abs(off) < laneW * 0.3) {
        if (r.rank >= 3) { line(-0.13, 5, 0, 0.055, YELLOW); line(0.13, 5, 0, 0.055, YELLOW); } else line(0, 3, 4.5, 0.055, WHITE);
      } else line(off, 3, 6, 0.065, WHITE);
      // Solid lane line on the approach to a stop line
      for (const [s, d] of stops) if (Math.abs(off) > laneW * 0.3 || oneway) for (let k = 0; k < 18; k += 3) {
        const u = s - d * (k + 0.6), v = s - d * (k + 3.6);
        if (Math.min(u, v) < 0 || Math.max(u, v) > total || inZone(u) || inZone(v)) break;
        const a = point(u, off), b = point(v, off); if (merged(a) || merged(b)) break;
        strip(a[0], a[1], b[0], b[1], 0.065, WHITE);
      }
    }
  });
  for (const r of surfaces.roads) if (isAirfield(r) && r.pts.length > 1) airfieldLines(strip, r);
  return { signals, gives };
}

/** Turn arrow pointing along (dx,dz). hand: -1 left, 0 ahead, 1 right. Elongated as painted for drivers. */
function arrow(buf, x, z, dx, dz, hand) {
  const rx = -dz, rz = dx, h = hand || 1;
  const P = (u, v) => buf.v([x + rx * u * h + dx * v, 0, z + rz * u * h + dz * v], UP, WHITE, [v, 0], [0, 0, 0]);
  const poly = (...q) => {
    const i = q.map(([u, v]) => P(u, v));
    for (let k = 2; k < i.length; k++) if (h > 0) buf.tri(i[0], i[k - 1], i[k]); else buf.tri(i[0], i[k], i[k - 1]);
  };
  if (hand === 0) {
    poly([-0.075, -2], [0.075, -2], [0.075, 0.6], [-0.075, 0.6]);
    poly([-0.3, 0.6], [0.3, 0.6], [0, 2.1]);
  } else {
    poly([-0.075, -2], [0.075, -2], [0.075, 0.3], [-0.075, 0.55]);
    poly([-0.075, 0.55], [0.075, 0.3], [0.42, 0.72], [0.42, 1.05]);
    poly([0.42, 0.2], [0.95, 1.15], [0.42, 1.6]);
  }
}
