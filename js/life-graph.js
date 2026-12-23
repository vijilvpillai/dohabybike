// Directed lane graph for the traffic, built from the OpenStreetMap roads. No three here, so it runs in node.
//   lane paths  one per lane and direction, cut back at junctions
//   turn paths  curves that join the end of one lane to the start of the next
// Every path is resampled to an even step, so a position along it is found with one multiply.
import { cleanLine, roadClass } from './city-util.js';

const SPEED = { motorway: 60, trunk: 60, primary: 58, secondary: 56, tertiary: 42, residential: 32, unclassified: 32, living_street: 20, service: 20 }; // km/h
const STEP = 1.5;

/** Joins vertices of different OSM ways that lie within `eps` metres of each other. */
export function createNodes(eps = 0.5) {
  const cells = new Map(), nodes = [];
  return {
    nodes,
    at(x, z) {
      const cx = Math.floor(x / eps), cz = Math.floor(z / eps);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const n of cells.get((cx + i) + ',' + (cz + j)) || []) if (Math.hypot(n.x - x, n.z - z) <= eps) return n;
      }
      const n = { id: nodes.length, x, z, uses: 0, end: false, edges: [], into: [], from: [] }, key = cx + ',' + cz;
      nodes.push(n);
      if (cells.has(key)) cells.get(key).push(n); else cells.set(key, [n]);
      return n;
    },
  };
}

function lengths(pts) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return s;
}

/** Evenly spaced copy of a polyline between arc lengths a and b. */
export function resample(pts, step, a = 0, b = Infinity) {
  const s = lengths(pts), end = Math.min(b, s[s.length - 1]), n = Math.max(2, Math.round((end - a) / step) + 1), out = [];
  for (let i = 0, k = 1; i < n; i++) {
    const d = a + ((end - a) * i) / (n - 1);
    while (k < s.length - 1 && s[k] < d) k++;
    const t = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
    out.push([pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t]);
  }
  return out;
}

/** Moves an evenly sampled line sideways; positive is to the right of travel. */
export function offsetLine(pts, off) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * off, p[1] + (dx / l) * off];
  });
}

function relax(pts, passes) {
  for (let k = 0; k < passes; k++) pts = pts.map((p, i) => (i && i < pts.length - 1 ? [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4] : p));
  return pts;
}

export function buildLaneGraph(city) {
  const join = createNodes(), ways = [];
  for (const road of city.roads || []) {
    if (road.foot || road.tunnel) continue;
    const cls = roadClass(road), pts = cleanLine(road.pts);
    if (cls.path || pts.length < 2) continue;
    const at = pts.map((p) => join.at(p[0], p[1]));
    for (const n of at) n.uses++;
    at[0].end = at[at.length - 1].end = true;
    ways.push({ road, cls, pts, at });
  }

  // Cut the ways at shared vertices, then make one directed edge per allowed direction.
  const edges = [], links = [];
  for (const { road, cls, pts, at } of ways) {
    for (let i = 1, start = 0; i < pts.length; i++) {
      if (at[i].uses < 2 && i < pts.length - 1) continue;
      const piece = pts.slice(start, i + 1), a = at[start], b = at[i], len = lengths(piece).at(-1);
      start = i;
      if (a === b || len < 0.3) continue;
      const w = cls.half * 2, link = { id: links.length, half: cls.half, rank: cls.rank, isLink: /_link$/.test(road.kind) };
      links.push(link);
      const total = Math.max(1, Math.round(w / 3.5)); // the same rule as the painted lane lines
      const add = (from, to, line, offs) => {
        const e = { id: edges.length, link, from, to, pts: line, len, half: cls.half, rank: cls.rank - (link.isLink ? 0.5 : 0), offs, name: road.name, kmh: (SPEED[cls.kind] || 30) * (link.isLink ? 0.75 : 1), out: [] };
        edges.push(e); from.from.push(e); to.into.push(e);
        return e;
      };
      if (road.oneway) add(a, b, piece, Array.from({ length: total }, (_, k) => ((k + 0.5) * w) / total - w / 2));
      else {
        const n = Math.max(1, Math.floor(total / 2)), offs = Array.from({ length: n }, (_, k) => ((k + 0.5) * w) / 2 / n);
        const f = add(a, b, piece, offs), r = add(b, a, piece.slice().reverse(), offs);
        f.reverse = r; r.reverse = f;
      }
    }
  }

  for (const n of join.nodes) n.links = new Set([...n.into, ...n.from].map((e) => e.link)).size;
  const dirOut = (e) => { const q = resample(e.pts, Math.min(6, e.len / 2), 0, Math.min(6, e.len)); return unit(q[0], q[q.length - 1]); };
  const dirIn = (e) => { const q = resample(e.pts, Math.min(6, e.len / 2), Math.max(0, e.len - 6)); return unit(q[0], q[q.length - 1]); };
  for (const e of edges) { e.d0 = dirOut(e); e.d1 = dirIn(e); }

  // How far a lane is cut back from its node, to leave room for the curve across the junction.
  const cut = (e, node, d) => {
    let t = 3;
    if (node.links > 2 || e.link.half < 2.5) for (const o of new Set([...node.into, ...node.from])) {
      if (o.link === e.link) continue;
      const q = o.from === node ? o.d0 : o.d1, sin = Math.abs(d[0] * q[1] - d[1] * q[0]), cos = Math.abs(d[0] * q[0] + d[1] * q[1]);
      if (sin > 0.45) t = Math.max(t, Math.min(24, (o.half + e.half * cos) / sin + 1.2));
      else if (o.half > e.half + 0.5 && o.rank > e.rank) t = Math.max(t, Math.min(34, (o.half + 1) / Math.max(sin, 0.1)));
      else t = Math.max(t, 6);
    }
    return Math.min(t, e.len * 0.42);
  };

  const paths = [];
  const makePath = (pts, props) => {
    const q = resample(pts, STEP), n = q.length, len = lengths(q).at(-1);
    const p = { id: paths.length, n, len, ds: len / (n - 1), x: new Float32Array(n), z: new Float32Array(n), v: new Float32Array(n), next: [], good: true, ...props };
    q.forEach((c, i) => { p.x[i] = c[0]; p.z[i] = c[1]; });
    for (let i = 0; i < n; i++) { // comfortable cornering: 2.6 m/s2 sideways
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), turn = Math.abs(bend(q, a, i, b)), span = ((b - a) * p.ds) / 2;
      p.v[i] = Math.min(p.kmh / 3.6, Math.max(2.4, Math.sqrt(2.6 / Math.max(turn / Math.max(span, 0.5), 1e-4))));
    }
    paths.push(p);
    return p;
  };

  for (const e of edges) {
    const line = relax(resample(e.pts, STEP, cut(e, e.from, e.d0), e.len - cut(e, e.to, e.d1)), 4);
    e.paths = e.offs.map((off, lane) => makePath(offsetLine(line, off), { turn: false, edge: e, lane, rank: e.rank, kmh: e.kmh }));
    e.paths.forEach((p, i) => { p.left = e.paths[i - 1] || null; p.right = e.paths[i + 1] || null; });
  }

  const b = city.bounds, nearEdge = (n) => n.x < b.minX + 45 || n.x > b.maxX - 45 || n.z < b.minZ + 45 || n.z > b.maxZ - 45;
  for (const node of join.nodes) for (const e of node.into) {
    const outs = node.from.filter((o) => o !== e.reverse).map((o) => ({ o, ang: Math.atan2(e.d1[0] * o.d0[1] - e.d1[1] * o.d0[0], e.d1[0] * o.d0[0] + e.d1[1] * o.d0[1]) })) // + is right
      .filter((q) => Math.abs(q.ang) < 2.5);
    if (!outs.length) { if (nearEdge(node)) for (const p of e.paths) p.exit = true; continue; }
    const straightest = outs.reduce((m, q) => (Math.abs(q.ang) < Math.abs(m.ang) ? q : m));
    for (const p of e.paths) {
      const picks = [];
      for (const q of outs) {
        const t = nearestLane(p, q.o), last = e.paths.length - 1;
        if (Math.abs(q.ang) < 0.75) {
          const shift = lateral(p, t);
          if (q === straightest ? Math.abs(shift) < 2.6 : (q.ang > 0 ? p.lane === last : p.lane === 0) || Math.abs(shift) < 1.2) picks.push([q, t]);
        } else if (q.ang > 0 && p.lane === last) picks.push([q, q.o.paths.at(-1)]);
        else if (q.ang < 0 && p.lane === 0) picks.push([q, q.o.paths[0]]);
      }
      if (!picks.length) picks.push([straightest, nearestLane(p, straightest.o)]);
      for (const [q, t] of picks) {
        const turn = makePath(curve(p, t), { turn: true, junction: node.links > 2, rank: Math.min(p.rank, t.rank) - (Math.abs(q.ang) > 0.75 ? 0.4 : 0), kmh: Math.min(p.kmh, t.kmh) + Math.abs(p.kmh - t.kmh) / 2, edge: e, angle: q.ang, exit: false });
        turn.next.push(t); p.next.push(turn);
        turn.weight = (0.4 + t.rank) * (Math.abs(q.ang) < 0.75 ? 2 : 1);
      }
    }
  }

  // Leave out lanes that can only end in a cul-de-sac inside the map.
  for (let again = true; again;) {
    again = false;
    for (const p of paths) if (p.good && !p.exit && !p.next.some((q) => q.good)) { p.good = false; again = true; }
  }
  for (const p of paths) p.next = p.next.filter((q) => q.good);
  return { paths, edges, nodes: join.nodes };
}

const unit = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
function bend(q, a, i, b) {
  if (a === i || b === i) return 0;
  const p = unit(q[a], q[i]), r = unit(q[i], q[b]);
  return Math.atan2(p[0] * r[1] - p[1] * r[0], p[0] * r[0] + p[1] * r[1]);
}
const endDir = (p) => unit([p.x[Math.max(0, p.n - 3)], p.z[Math.max(0, p.n - 3)]], [p.x[p.n - 1], p.z[p.n - 1]]);
const startDir = (p) => unit([p.x[0], p.z[0]], [p.x[Math.min(2, p.n - 1)], p.z[Math.min(2, p.n - 1)]]);
/** Sideways jump when going straight on from the end of p to the start of t. */
function lateral(p, t) {
  const d = endDir(p), e = startDir(t), mx = d[0] + e[0], mz = d[1] + e[1], l = Math.hypot(mx, mz) || 1;
  return (-(t.x[0] - p.x[p.n - 1]) * mz + (t.z[0] - p.z[p.n - 1]) * mx) / l;
}
const nearestLane = (p, edge) => edge.paths.reduce((m, t) => (Math.abs(lateral(p, t)) < Math.abs(lateral(p, m)) - 1e-3 ? t : m));

/** Cubic curve from the end of one lane to the start of another, tangent to both. */
function curve(p, t) {
  const a = [p.x[p.n - 1], p.z[p.n - 1]], b = [t.x[0], t.z[0]], d = endDir(p), e = startDir(t), dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const den = d[0] * e[1] - d[1] * e[0];
  let u = dist * 0.4, v = dist * 0.4;
  if (Math.abs(den) > 0.35) { // the corner where both directions meet
    const cu = ((b[0] - a[0]) * e[1] - (b[1] - a[1]) * e[0]) / den, cv = ((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]) / den * -1;
    if (cu > 0 && cv < 0) { u = Math.min(cu * 0.62, dist); v = Math.min(-cv * 0.62, dist); } else if (cu > 0 && cv > 0) { u = Math.min(cu * 0.62, dist); v = Math.min(cv * 0.62, dist); }
  }
  const c1 = [a[0] + d[0] * u, a[1] + d[1] * u], c2 = [b[0] - e[0] * v, b[1] - e[1] * v], out = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24, r = 1 - s, k0 = r * r * r, k1 = 3 * r * r * s, k2 = 3 * r * s * s, k3 = s * s * s;
    out.push([a[0] * k0 + c1[0] * k1 + c2[0] * k2 + b[0] * k3, a[1] * k0 + c1[1] * k1 + c2[1] * k2 + b[1] * k3]);
  }
  return out;
}
