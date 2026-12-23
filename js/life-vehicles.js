// Vehicle bodies of no particular make. Forward is -z, x is right, the origin lies on the ground midway between the axles.
// finish = [takes paint, roughness, metalness, lamp]; lamp: 1 head, 2 tail and brake, 3 amber, 4 taxi sign.
// part   = [axle height, axle z, 1 wheel | 2 steered wheel | 0 body, 1 if only taxis have it]
import * as THREE from 'three';
import { Shape, mirror } from './life-mesh.js';
import { tube, ball, box, axleCylinder, hoop, loft, vec } from './bike-parts.js';
import { KINDS } from './life-kinds.js';

const PAINT = [1, 0.27, 0.05, 0], GLASS = [0, 0.06, 0.1, 0], TRIM = [0, 0.62, 0, 0], SATIN = [0, 0.38, 0.1, 0], CHROME = [0, 0.2, 0.75, 0], RUBBER = [0, 0.9, 0, 0], ALLOY = [0, 0.34, 0.25, 0];
const WHITE = '#ffffff', GLASSC = '#0d1216', BLACK = '#0c0d0f', DARK = '#1a1c1f', STEEL = '#b9bec3';
const HEAD = [0, 0.12, 0, 1], TAIL = [0, 0.2, 0, 2], AMBER = [0, 0.25, 0, 3];
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v) => Math.min(1, Math.max(0, v));
/** Smooth curve through [z, value] pairs. */
function along(keys) {
  return (z) => {
    if (z <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (z <= keys[i][0]) { const t = (z - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return lerp(keys[i - 1][1], keys[i][1], t * t * (3 - 2 * t)); }
    return keys.at(-1)[1];
  };
}

/** The lower body: cross-sections along the length, rounded at both ends, cut out over the wheels. */
function hull(s, o, low) {
  const { front, rear, half: W, top, sill, axles, wheel, nose, tail, crown = 0.03 } = o, Ra = wheel + (o.archGap ?? 0.075);
  const zs = new Set([front, rear]);
  for (const d of low ? [0.06, 0.3] : [0.012, 0.04, 0.085, 0.15, 0.24, 0.36, 0.5]) { zs.add(front + d * nose.len * 2); zs.add(rear - d * tail.len * 2); }
  for (const a of axles) for (let k = 0, n = low ? 6 : 14; k <= n; k++) zs.add(a - Math.cos((k / n) * Math.PI) * Ra);
  for (const a of axles) { zs.add(a - Ra - 0.01); zs.add(a + Ra + 0.01); }
  for (const z of o.stations || []) zs.add(z);
  const list = [...zs].sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.004);
  const round = (d, k, len, e) => { const t = clamp(1 - d / len); return k + (1 - k) * Math.pow(1 - Math.pow(t, e), 1 / e); };
  const section = (z) => {
    const df = z - front, dr = rear - z, w = W * Math.min(round(df, nose.k, nose.len, 2.3), round(dr, tail.k, tail.len, 2.3));
    const T = top(z) - nose.drop * clamp(1 - df / nose.roll) ** 2.2 - tail.drop * clamp(1 - dr / tail.roll) ** 2.2;
    let low_ = sill + nose.lift * clamp(1 - df / 0.5) ** 1.5 + tail.lift * clamp(1 - dr / 0.5) ** 1.5, arch = 0;
    for (const a of axles) if (Math.abs(z - a) <= Ra + 1e-4) arch = Math.max(arch, wheel + Math.sqrt(Math.max(0, Ra * Ra - (z - a) * (z - a))));
    const base = Math.max(low_, arch), side = T - 0.13, r = o.shoulder || 1;
    const y = (t) => Math.max(lerp(side, low_, t), lerp(side, base, t));
    const pts = [[0, T + crown], [w * 0.45, T + crown * 0.85], [w * (1 - 0.2 * r), T + crown * 0.3], [w * (1 - 0.085 * r), T - 0.012], [w * (1 - 0.03 * r), T - 0.05], [w * 0.985, side], [w, y(0.34)], [w * 0.996, y(0.7)], [w * 0.972, base]];
    return low ? [pts[0], pts[2], pts[4], pts[6], pts[8]] : pts;
  };
  const rows = list.map((z) => { const h = section(z), p = h.map(([x, y]) => [x, y, z]); return [...p.slice().reverse().map(([x, y, q]) => [-x, y, q]), ...p.slice(1)]; });
  s.grid(rows, () => [WHITE, PAINT]);
  // End faces share their rim with the sections, so the corner stays round.
  for (const [z, dir] of [[front, -1], [rear, 1]]) {
    const rim = section(z), K = low ? 2 : 6, bulge = dir < 0 ? nose.bulge : tail.bulge;
    const cap = rim.map(([x, y], j) => Array.from({ length: K + 1 }, (_, i) => { const u = (i / K) * 2 - 1; const t = j ? 0 : 0; return [x * u, y + t, z + dir * bulge * (1 - u * u) * (0.6 + 0.4 * Math.sin((j / (rim.length - 1)) * Math.PI))]; }));
    s.grid(cap, () => [WHITE, PAINT], dir < 0);
  }
  // Dark underside and wheel housings.
  const mid = (front + rear) / 2, inner = W - 0.26;
  s.geo(box(0, sill + 0.13, mid, inner * 2, 0.3, rear - front - 0.35), BLACK, RUBBER);
  for (const a of axles) for (const d of [-1, 1]) {
    const r = [], n = low ? 5 : 9;
    for (let k = 0; k <= n; k++) { const q = (k / n) * Math.PI; r.push([[d * inner, wheel + Math.sin(q) * Ra, a - Math.cos(q) * Ra], [d * W * 0.985, wheel + Math.sin(q) * Ra, a - Math.cos(q) * Ra]]); }
    s.grid(r, () => [BLACK, RUBBER], d > 0);
    if (!low) s.grid(r.map(([p], k) => { const q = (k / n) * Math.PI; return [[d * inner, wheel, a - Math.cos(q) * Ra], p]; }), () => [BLACK, RUBBER], d > 0);
  }
}

/** Glasshouse from columns [xBase, zBase, xTop, zTop, look]; look says what fills the gap to the next column. */
function cabin(s, o, low) {
  const { cols, base, roof, crown = 0.05, bulge = 0.02 } = o, levels = low ? [0, 0.9, 1] : [0, 0.05, 0.35, 0.65, 0.9, 1];
  const full = [...cols.slice(1).reverse().map(([a, b, c, d, k], i) => ({ a: -a, b, c: -c, d, k: cols[cols.length - 2 - i][4] })), ...cols.map(([a, b, c, d, k]) => ({ a, b, c, d, k }))];
  const zc = (cols[0][3] + cols.at(-1)[3]) / 2, top = roof - crown;
  const rows = levels.map((t) => full.map(({ a, b, c, d }) => {
    const k = 1 + (bulge * Math.sin(t * Math.PI)) / 0.8, e = t > 0.9 ? 0.985 : 1;
    return [lerp(a, c, t) * k * e, lerp(base(b), top, t), lerp(b, d, t)];
  }));
  for (const [k, h] of low ? [[0.7, 0.8], [0, 1]] : [[0.94, 0.42], [0.8, 0.75], [0.45, 0.95], [0, 1]]) rows.push(full.map(({ c, d }) => [c * k, top + crown * h, zc + (d - zc) * (1 - (1 - k) * 0.2)]));
  const glassTop = levels.indexOf(0.9);
  s.grid(rows, (r, c) => {
    const k = full[c].k;
    if (r >= glassTop) return o.roofLook || [WHITE, PAINT];
    if (!low && r === 0) return k === 'p' ? [WHITE, PAINT] : [BLACK, TRIM];
    return k === 'p' ? [WHITE, PAINT] : k === 'b' ? [BLACK, SATIN] : [GLASSC, GLASS];
  });
}

function wheels(s, K, look, low) {
  const R = K.wheel, w = K.name === 'bus' ? 0.3 : K.name === 'saloon' ? 0.215 : 0.26, rim = R * (look.rim || 0.68), xc = K.wid / 2 - w / 2 - 0.035, seg = low ? 9 : 20;
  for (const [z, steered] of [[-K.wb / 2, 2], [K.wb / 2, 1]]) for (const d of [-1, 1]) {
    s.part = [R, z, steered, 0];
    const put = (g, c, f) => s.geo(g.translate(d * xc, R, z), c, f);
    const prof = low ? [[-0.5, rim], [-0.5, R], [0.5, R], [0.5, rim]] : [[-0.5, rim], [-0.5, R * 0.93], [-0.36, R], [0.36, R], [0.47, R * 0.95], [0.5, R * 0.86], [0.46, rim]];
    put(new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r, x * w)), seg).rotateZ(-Math.PI / 2 * d), '#1b1b1c', RUBBER);
    if (low) { put(new THREE.CircleGeometry(rim, seg).rotateY(d * Math.PI / 2).translate(d * w * 0.4, 0, 0), look.steel ? '#cfd2d4' : '#7c8085', ALLOY); continue; }
    put(new THREE.CircleGeometry(rim, seg).rotateY(d * Math.PI / 2).translate(d * w * 0.1, 0, 0), '#141517', TRIM);
    put(new THREE.LatheGeometry([[rim, 0.46], [rim * 0.93, 0.47], [rim * 0.9, 0.34], [rim * 0.9, 0.1]].map(([r, x]) => new THREE.Vector2(r, x * w)), seg).rotateZ(-Math.PI / 2 * d), look.metal || '#a9adb1', ALLOY);
    const n = look.spokes || 5, outer = d * w * 0.42, hub = d * w * 0.36;
    for (let i = 0; i < n; i++) { // tapered spokes with a raised middle
      const a = (i / n) * Math.PI * 2, wide = look.wide || 0.2, tip = look.tip || 0.13, P = (r, q, x) => [x, Math.cos(a + q) * r, Math.sin(a + q) * r];
      const rows = [0.16, 0.55, 0.93].map((f, k) => { const q = lerp(wide / 0.4, tip, k / 2) , r = rim * f, x = lerp(hub, outer, k / 2); return [P(r, -q - 0.03, x - d * 0.035), P(r, -q * 0.7, x), P(r, q * 0.7, x), P(r, q + 0.03, x - d * 0.035)]; });
      const g = new Shape(4); g.part = s.part; g.grid(rows, () => [look.metal || '#a9adb1', ALLOY], d < 0);
      const base = s.count; for (let k = 0; k < g.count; k++) { s.p.push(g.p[k * 3] + d * xc, g.p[k * 3 + 1] + R, g.p[k * 3 + 2] + z); } s.n.push(...g.n); s.c.push(...g.c); s.f.push(...g.f); s.w.push(...g.w); for (const k of g.i) s.i.push(base + k);
    }
    put(new THREE.CylinderGeometry(rim * 0.2, rim * 0.24, 0.03, 10).rotateZ(Math.PI / 2).translate(hub + d * 0.005, 0, 0), look.metal || '#a9adb1', ALLOY);
  }
  s.part = [0, 0, 0, 0];
}

const shell = (low) => { const s = new Shape(); s.plates = []; if (low) s.decal = 5; return s; };
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const both = (s, axis, side, q, ...r) => { s.drape(axis, side, q, ...r); s.drape(axis, side, mirror(q), ...r); };
const sides = (s, q, ...r) => { s.drape(0, 1, q, ...r); s.drape(0, -1, q, ...r); };
function line(s, pts, w, color = BLACK, fin = TRIM, lift = 0.003) { // panel gap along [z, y] points
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1], [c, d] = pts[i], l = Math.hypot(c - a, d - b), nx = (-(d - b) / l) * w / 2, ny = ((c - a) / l) * w / 2, n = Math.max(1, Math.round(l / 0.18));
    sides(s, [[a - nx, b - ny], [c - nx, d - ny], [c + nx, d + ny], [a + nx, b + ny]], n, 1, color, fin, lift);
  }
}
function plate(s, side, y, low) {
  const h = s.hit(2, side, 0, y); if (!h) return;
  const was = s.part; s.part = [0, 0, 0, low ? 6 : 3.6];
  if (low) { // far away: white, with the maroon of the flag
    s.geo(box(0, y, h.d + side * 0.012, 0.52, 0.11, 0.016), '#f4f3ee', [0, 0.5, 0, 0]);
    s.geo(box(side * -0.225, y, h.d + side * 0.021, 0.07, 0.1, 0.003), '#8a1538', TRIM);
  } else { // close up: a black holder; plates.js draws the plate itself on it
    s.geo(box(0, y, h.d + side * 0.012, 0.545, 0.132, 0.016), '#17181a', TRIM);
    s.plates.push([side, y, h.d + side * 0.0215]);
  }
  s.part = was;
}
function mirrors(s, x, y, z, low) {
  for (const d of [-1, 1]) {
    s.geo(loft([[-0.082, 0.6], [-0.07, 0.86], [-0.02, 1], [0.04, 0.97], [0.072, 0.82], [0.085, 0.5]].filter((_, i) => !low || i % 2 === 1).map(([h, k]) => ({ y: y + h, x: d * (x + 0.13), z: z + 0.01, rx: 0.112 * k, rz: 0.07 * (0.4 + 0.6 * k), sq: 3 })), low ? 6 : 14), WHITE, PAINT);
    if (low) continue;
    s.geo(new THREE.CircleGeometry(0.08, 12).scale(1.12, 0.84, 1).translate(d * (x + 0.13), y, z + 0.0745), '#8fa0ab', [0, 0.04, 0.9, 0]);
    s.geo(tube(vec(d * (x + 0.06), y - 0.03, z), vec(d * (x - 0.06), y - 0.08, z), 0.022, 0.03, 6), BLACK, SATIN);
  }
}
function handle(s, z, y) {
  for (const d of [-1, 1]) { const h = s.hit(0, d, z, y); if (h) { s.geo(box(h.d + d * 0.018, y, z, 0.018, 0.024, 0.2), WHITE, PAINT); s.geo(box(h.d + d * 0.004, y - 0.004, z, 0.012, 0.05, 0.13), BLACK, TRIM); } }
}
function flare(s, K, W, color, fin) { // moulded lip round each wheel opening
  for (const a of [-K.wb / 2, K.wb / 2]) for (const d of [-1, 1]) {
    const Ra = K.wheel + 0.07, rows = [];
    for (let k = 0; k <= 12; k++) { const q = (k / 12) * Math.PI, c = -Math.cos(q), n = Math.sin(q); rows.push([[0, 0.93], [0.012, 1.0], [0.05, 1.01], [0.062, 0.985]].map(([r, x]) => [d * W * x + d * 0.008, K.wheel + n * (Ra + r), a + c * (Ra + r)])); }
    s.grid(rows, () => [color, fin], d > 0);
  }
}

function saloon(low) {
  const K = KINDS[1], s = shell(low), front = -K.wb / 2 - K.front, rear = front + K.len, W = K.wid / 2;
  const top = along([[front, 0.735], [-1.75, 0.865], [-1.0, 0.935], [0, 0.965], [1.3, 1.0], [rear, 1.03]]);
  hull(s, { front, rear, half: W, top, sill: 0.235, axles: [-K.wb / 2, K.wb / 2], wheel: K.wheel, crown: 0.035,
    nose: { k: 0.66, len: 0.62, drop: 0.11, roll: 0.42, lift: 0.0, bulge: 0.055 }, tail: { k: 0.72, len: 0.5, drop: 0.07, roll: 0.2, lift: 0.08, bulge: 0.04 }, stations: low ? [-0.9, 0.2] : [-0.8, -0.5, -0.2, 0.15, 0.45, 0.7] }, low);
  cabin(s, { base: (z) => top(z) + 0.004, roof: K.height, crown: 0.075, bulge: 0.028, cols: [
    [0, -1.2, 0, -0.27, 'g'], [0.42, -1.15, 0.36, -0.25, 'g'], [0.69, -1.02, 0.54, -0.16, 'p'], [0.78, -0.86, 0.605, -0.05, 'g'], [0.815, 0.24, 0.63, 0.26, 'b'], [0.815, 0.34, 0.63, 0.35, 'g'],
    [0.8, 1.2, 0.615, 0.98, 'p'], [0.7, 1.78, 0.54, 1.12, 'g'], [0.42, 1.93, 0.36, 1.2, 'g'], [0, 1.97, 0, 1.22, 'g']] }, low);
  s.freeze();
  const F = (q, ...r) => s.drape(2, -1, q, ...r), B = (q, ...r) => s.drape(2, 1, q, ...r), n = low ? 1 : 5;
  F(rect(-0.4, 0.5, 0.4, 0.63), low ? 2 : 6, low ? 1 : 2, BLACK, TRIM); F(rect(-0.62, 0.28, 0.62, 0.42), low ? 2 : 6, 1, BLACK, TRIM);
  both(s, 2, -1, [[0.44, 0.585], [0.86, 0.63], [0.87, 0.735], [0.46, 0.665]], low ? 2 : 8, low ? 1 : 2, low ? '#e8edf0' : '#24282c', low ? HEAD : GLASS);
  both(s, 2, 1, [[0.36, 0.76], [0.905, 0.76], [0.9, 0.885], [0.36, 0.86]], low ? 2 : 8, low ? 1 : 2, '#6d0d10', TAIL);
  plate(s, 1, 0.62, low);
  if (low) { wheels(s, K, {}, true); return s; }
  both(s, 2, -1, [[0.48, 0.612], [0.62, 0.628], [0.63, 0.68], [0.49, 0.66]], 3, 2, '#f3f7fa', HEAD, 0.009); both(s, 2, -1, [[0.66, 0.63], [0.8, 0.645], [0.81, 0.7], [0.67, 0.688]], 3, 2, '#f3f7fa', HEAD, 0.009);
  both(s, 2, -1, [[0.47, 0.592], [0.84, 0.634], [0.84, 0.645], [0.47, 0.603]], 6, 1, '#ffffff', HEAD, 0.01);
  for (const y of [0.525, 0.555, 0.585, 0.612]) F(rect(-0.385, y - 0.004, 0.385, y + 0.004), 6, 1, STEEL, CHROME, 0.012);
  F(rect(-0.41, 0.628, 0.41, 0.64), 6, 1, STEEL, CHROME, 0.012); F(rect(-0.7, 0.262, 0.7, 0.285), 8, 1, DARK, TRIM, 0.01);
  both(s, 2, -1, rect(0.64, 0.3, 0.78, 0.4), 3, 1, BLACK, TRIM); both(s, 2, -1, rect(0.68, 0.335, 0.74, 0.37), 1, 1, '#dfe5ea', HEAD, 0.009);
  F(rect(-0.92, 0.455, 0.92, 0.461), 12, 1, BLACK, TRIM, 0.003);
  both(s, 2, 1, [[0.44, 0.8], [0.88, 0.8], [0.88, 0.818], [0.44, 0.812]], 6, 1, '#ff3b30', TAIL, 0.009); B(rect(-0.36, 0.835, 0.36, 0.85), 6, 1, STEEL, CHROME, 0.007);
  both(s, 2, 1, [[0.4, 0.835], [0.5, 0.835], [0.5, 0.85], [0.4, 0.85]], 2, 1, '#e8e8e8', [0, 0.3, 0, 0], 0.009);
  B(rect(-0.66, 0.31, 0.66, 0.42), 8, 1, BLACK, TRIM); B(rect(-0.92, 0.5, 0.92, 0.506), 12, 1, BLACK, TRIM, 0.003);
  for (const d of [-1, 1]) s.geo(axleCylinder(0, 0, 0, 0.035, 0.1, 10).rotateY(Math.PI / 2).translate(d * 0.5, 0.3, rear + 0.0), STEEL, CHROME);
  line(s, [[-0.93, 0.89], [-0.95, 0.6], [-0.9, 0.3]], 0.009); line(s, [[0.29, 0.94], [0.29, 0.3]], 0.009); line(s, [[1.16, 0.97], [1.13, 0.75], [0.93, 0.55], [0.9, 0.3]], 0.009); line(s, [[-0.9, 0.295], [0.9, 0.295]], 0.012);
  line(s, [[-0.92, 0.905], [1.2, 0.955]], 0.014, STEEL, CHROME, 0.004);
  handle(s, 0.12, 0.83); handle(s, 0.95, 0.85); plate(s, -1, 0.44); mirrors(s, 0.82, 1.01, -0.68);
  s.drape(0, -1, rect(1.5, 0.76, 1.66, 0.9), 2, 2, WHITE, PAINT, 0.003);
  s.part = [0, 0, 0, 1]; // roof sign, taxis only
  s.geo(loft([{ y: K.height - 0.005, rx: 0.2, rz: 0.075, z: 0.42, sq: 5 }, { y: K.height + 0.11, rx: 0.17, rz: 0.045, z: 0.42, sq: 5 }], 16), '#f6e9b0', [0, 0.4, 0, 4]);
  s.part = [0, 0, 0, 0];
  wheels(s, K, { spokes: 10, wide: 0.1, tip: 0.07 });
  return s;
}

function suv(low) {
  const K = KINDS[0], s = shell(low), front = -K.wb / 2 - K.front, rear = front + K.len, W = K.wid / 2;
  const top = along([[front, 1.05], [-1.9, 1.125], [-1.05, 1.17], [0, 1.175], [rear, 1.185]]);
  hull(s, { front, rear, half: W, top, sill: 0.43, axles: [-K.wb / 2, K.wb / 2], wheel: K.wheel, crown: 0.04, archGap: 0.07,
    nose: { k: 0.8, len: 0.42, drop: 0.075, roll: 0.24, lift: 0.04, bulge: 0.05 }, tail: { k: 0.88, len: 0.22, drop: 0.0, roll: 0.1, lift: 0.04, bulge: 0.02 }, stations: low ? [-0.7, 0.2] : [-0.8, -0.5, -0.2, 0.15, 0.5] }, low);
  cabin(s, { base: (z) => top(z) + 0.004, roof: K.height, crown: 0.065, bulge: 0.02, cols: [
    [0, -1.1, 0, -0.5, 'g'], [0.46, -1.07, 0.42, -0.48, 'g'], [0.77, -0.98, 0.66, -0.4, 'p'], [0.865, -0.84, 0.735, -0.27, 'g'], [0.885, 0.2, 0.75, 0.22, 'b'], [0.885, 0.31, 0.75, 0.32, 'g'],
    [0.885, 1.17, 0.75, 1.15, 'p'], [0.885, 1.34, 0.75, 1.31, 'g'], [0.875, 2.13, 0.745, 2.03, 'p'], [0.79, 2.44, 0.67, 2.28, 'g'], [0.45, 2.52, 0.4, 2.35, 'g'], [0, 2.54, 0, 2.37, 'g']] }, low);
  s.freeze();
  const F = (q, ...r) => s.drape(2, -1, q, ...r), B = (q, ...r) => s.drape(2, 1, q, ...r), m = low ? 2 : 8;
  F(rect(-0.52, 0.76, 0.52, 0.99), m, low ? 1 : 3, BLACK, TRIM); F(rect(-0.8, 0.49, 0.8, 0.62), m, 1, DARK, TRIM);
  both(s, 2, -1, [[0.55, 0.82], [0.93, 0.84], [0.93, 0.98], [0.55, 0.98]], low ? 2 : 7, low ? 1 : 3, low ? '#e8edf0' : '#22262a', low ? HEAD : GLASS);
  both(s, 2, 1, rect(0.68, 0.78, 0.955, 1.08), low ? 1 : 5, low ? 1 : 3, '#6d0d10', TAIL);
  sides(s, rect(-0.93, 0.4, 0.93, 0.52), low ? 1 : 5, 1, DARK, TRIM, 0.012); plate(s, 1, 0.86, low);
  if (low) { wheels(s, K, {}, true); return s; }
  for (let y = 0.8; y < 0.97; y += 0.047) F(rect(-0.505, y - 0.011, 0.505, y + 0.008), 8, 1, STEEL, CHROME, 0.016);
  F(rect(-0.54, 0.982, 0.54, 1.002), 8, 1, STEEL, CHROME, 0.018); F(rect(-0.54, 0.748, 0.54, 0.766), 8, 1, STEEL, CHROME, 0.018);
  for (const x of [0.6, 0.755]) both(s, 2, -1, rect(x, 0.86, x + 0.13, 0.945), 3, 2, '#f3f7fa', HEAD, 0.01);
  both(s, 2, -1, rect(0.57, 0.832, 0.91, 0.846), 6, 1, '#ffffff', HEAD, 0.011);
  F(rect(-0.93, 0.7, 0.93, 0.707), 12, 1, BLACK, TRIM, 0.003); F(rect(-0.55, 0.42, 0.55, 0.47), 8, 1, STEEL, SATIN, 0.03);
  both(s, 2, -1, rect(0.66, 0.5, 0.78, 0.575), 2, 1, '#dfe5ea', HEAD, 0.012);
  both(s, 2, 1, rect(0.72, 0.87, 0.945, 0.99), 4, 2, '#ff3a2e', TAIL, 0.01); both(s, 2, 1, rect(0.72, 1.0, 0.945, 1.05), 4, 1, '#e88b1d', AMBER, 0.01);
  B(rect(-0.62, 0.945, 0.62, 0.985), 8, 1, STEEL, CHROME, 0.02); B(rect(-0.9, 0.46, 0.9, 0.62), 10, 2, DARK, TRIM, 0.03); B(rect(-0.93, 0.7, 0.93, 0.707), 12, 1, BLACK, TRIM, 0.003);
  line(s, [[-0.98, 1.1], [-0.98, 0.52]], 0.01); line(s, [[0.255, 1.13], [0.255, 0.52]], 0.01); line(s, [[1.25, 1.14], [1.24, 0.98], [0.96, 0.7], [0.94, 0.52]], 0.01); line(s, [[2.42, 1.12], [2.42, 0.62]], 0.008);
  line(s, [[-0.95, 1.135], [2.2, 1.15]], 0.016, STEEL, CHROME, 0.004); line(s, [[-0.95, 0.66], [0.93, 0.66]], 0.05, WHITE, PAINT, 0.014);
  handle(s, 0.08, 1.0); handle(s, 1.08, 1.0); mirrors(s, 0.88, 1.27, -0.68); plate(s, -1, 0.64); flare(s, K, W, WHITE, PAINT);
  for (const d of [-1, 1]) { s.geo(box(d * 0.62, K.height + 0.045, 0.85, 0.035, 0.03, 2.3), DARK, SATIN); for (const z of [-0.2, 0.85, 1.9]) s.geo(box(d * 0.62, K.height + 0.01, z, 0.035, 0.07, 0.1), DARK, SATIN); s.geo(box(d * 0.99, 0.4, 0, 0.14, 0.05, 1.7), DARK, TRIM); }
  s.geo(loft([{ y: K.height - 0.05, rx: 0.6, rz: 0.13, z: 2.3, sq: 4 }, { y: K.height - 0.02, rx: 0.6, rz: 0.12, z: 2.32, sq: 4 }], 16), WHITE, PAINT);
  wheels(s, K, { spokes: 6, wide: 0.17, tip: 0.12, rim: 0.66 });
  return s;
}

function pickup(low) {
  const K = KINDS[3], s = shell(low), front = -K.wb / 2 - K.front, rear = front + K.len, W = K.wid / 2;
  const top = along([[front, 1.0], [-2, 1.08], [-1.2, 1.125], [0.7, 1.14], [0.9, 1.17], [rear, 1.17]]);
  hull(s, { front, rear, half: W, top, sill: 0.46, axles: [-K.wb / 2, K.wb / 2], wheel: K.wheel, crown: 0.02, shoulder: 0.6,
    nose: { k: 0.78, len: 0.44, drop: 0.08, roll: 0.26, lift: 0.0, bulge: 0.05 }, tail: { k: 0.95, len: 0.1, drop: 0.01, roll: 0.08, lift: 0.1, bulge: 0.005 }, stations: low ? [0, 0.9] : [-0.8, -0.5, -0.2, 0.15, 0.5, 0.8, 0.9] }, low);
  cabin(s, { base: (z) => top(z) + 0.004, roof: K.height, crown: 0.06, bulge: 0.02, cols: [
    [0, -1.24, 0, -0.52, 'g'], [0.44, -1.21, 0.4, -0.5, 'g'], [0.73, -1.12, 0.62, -0.42, 'p'], [0.82, -0.96, 0.695, -0.28, 'g'], [0.84, 0.0, 0.71, 0.0, 'b'], [0.84, 0.1, 0.71, 0.1, 'g'],
    [0.83, 0.72, 0.705, 0.68, 'p'], [0.74, 0.86, 0.64, 0.79, 'p'], [0.55, 0.875, 0.5, 0.8, 'g'], [0, 0.88, 0, 0.81, 'g']] }, low);
  s.freeze();
  const F = (q, ...r) => s.drape(2, -1, q, ...r), B = (q, ...r) => s.drape(2, 1, q, ...r), m = low ? 2 : 8;
  s.geo(box(0, 1.19, (0.98 + rear - 0.06) / 2, W * 2 - 0.26, 0.018, rear - 1.04), BLACK, [0, 0.8, 0, 0]);
  F(rect(-0.46, 0.7, 0.46, 0.92), m, low ? 1 : 3, BLACK, TRIM); F(rect(-0.8, 0.49, 0.8, 0.62), m, 1, DARK, TRIM);
  both(s, 2, -1, [[0.5, 0.78], [0.89, 0.81], [0.89, 0.93], [0.5, 0.92]], low ? 2 : 7, low ? 1 : 3, low ? '#e8edf0' : '#22262a', low ? HEAD : GLASS);
  both(s, 2, 1, rect(0.76, 0.78, 0.92, 1.1), low ? 1 : 3, low ? 1 : 4, '#6d0d10', TAIL); if (low) plate(s, 1, 0.8, low);
  if (low) { wheels(s, K, {}, true); return s; }
  for (const y of [0.74, 0.79, 0.84, 0.89]) F(rect(-0.445, y - 0.008, 0.445, y + 0.006), 8, 1, DARK, SATIN, 0.016);
  F(rect(-0.48, 0.915, 0.48, 0.94), 8, 1, STEEL, CHROME, 0.018);
  for (const x of [0.54, 0.7]) both(s, 2, -1, rect(x, 0.825, x + 0.12, 0.9), 3, 2, '#f3f7fa', HEAD, 0.01);
  both(s, 2, -1, rect(0.62, 0.5, 0.74, 0.58), 2, 1, '#dfe5ea', HEAD, 0.012); F(rect(-0.92, 0.66, 0.92, 0.667), 12, 1, BLACK, TRIM, 0.003);
  both(s, 2, 1, rect(0.785, 0.93, 0.9, 1.05), 2, 2, '#ff3a2e', TAIL, 0.009); both(s, 2, 1, rect(0.785, 0.8, 0.9, 0.86), 2, 1, '#e8e4dc', SATIN, 0.009);
  B(rect(-0.73, 0.71, 0.73, 0.717), 8, 1, BLACK, TRIM, 0.003); both(s, 2, 1, rect(0.735, 0.71, 0.742, 1.14), 1, 3, BLACK, TRIM, 0.003); B(rect(-0.12, 1.02, 0.12, 1.07), 2, 1, BLACK, TRIM, 0.006);
  s.geo(box(0, 0.6, rear + 0.05, 1.78, 0.13, 0.12), STEEL, CHROME); plate(s, 1, 0.8);
  line(s, [[-1.1, 1.05], [-1.1, 0.56]], 0.01); line(s, [[0.05, 1.09], [0.05, 0.56]], 0.01); line(s, [[0.78, 1.09], [0.78, 0.56]], 0.012); line(s, [[0.9, 1.12], [0.9, 0.5]], 0.022);
  sides(s, rect(-1.05, 0.44, 1.0, 0.52), 5, 1, DARK, TRIM, 0.012); handle(s, -0.13, 0.96); handle(s, 0.62, 0.96); mirrors(s, 0.84, 1.22, -0.82); plate(s, -1, 0.56); flare(s, K, W, DARK, TRIM);
  for (const d of [-1, 1]) { s.geo(tube(vec(d * 0.7, 1.16, 1.02), vec(d * 0.6, 1.62, 0.98), 0.028, 0.028, 8), DARK, SATIN); s.geo(box(d * (W - 0.02), 0.42, -0.1, 0.13, 0.045, 1.8), DARK, TRIM); }
  s.geo(tube(vec(-0.6, 1.62, 0.98), vec(0.6, 1.62, 0.98), 0.028, 0.028, 8), DARK, SATIN);
  wheels(s, K, { spokes: 6, wide: 0.15, tip: 0.13, rim: 0.62, metal: '#8d9196' });
  return s;
}

function bus(low) {
  const K = KINDS[4], s = shell(low), front = -K.wb / 2 - K.front, rear = front + K.len, W = K.wid / 2, top = () => 2.97;
  hull(s, { front, rear, half: W, top, sill: 0.33, axles: [-K.wb / 2, K.wb / 2], wheel: K.wheel, crown: 0.07, archGap: 0.09,
    nose: { k: 0.8, len: 0.4, drop: 0.1, roll: 0.3, lift: 0.0, bulge: 0.1 }, tail: { k: 0.9, len: 0.25, drop: 0.05, roll: 0.2, lift: 0.05, bulge: 0.03 }, stations: [-1.2, 0, 1.2, 4] }, low);
  s.freeze();
  const F = (q, ...r) => s.drape(2, -1, q, ...r), B = (q, ...r) => s.drape(2, 1, q, ...r);
  F(rect(-1.13, 1.02, 1.13, 2.42), low ? 4 : 10, low ? 1 : 4, GLASSC, GLASS); F(rect(-1.05, 2.45, 1.05, 2.8), low ? 2 : 8, 1, '#0a0b0c', [0, 0.25, 0, 0]);
  s.drape(0, -1, rect(front + 0.35, 1.24, rear - 0.5, 2.42), low ? 2 : 14, low ? 1 : 3, GLASSC, GLASS, 0.022); s.drape(0, 1, rect(front + 0.35, 1.24, rear - 0.5, 2.42), low ? 2 : 14, low ? 1 : 3, GLASSC, GLASS, 0.022);
  for (const z of [front + 0.4, 1.0]) s.drape(0, 1, rect(z, 0.45, z + 1.15, 2.42), low ? 1 : 3, low ? 1 : 4, '#11171b', GLASS, 0.032);
  B(rect(-0.95, 1.55, 0.95, 2.45), low ? 2 : 6, 1, GLASSC, GLASS); B(rect(-0.8, 0.6, 0.8, 1.2), low ? 1 : 5, 1, DARK, TRIM);
  both(s, 2, -1, rect(0.68, 0.62, 1.08, 0.82), low ? 1 : 4, 1, '#e9eef2', HEAD, 0.01); both(s, 2, 1, rect(0.95, 0.95, 1.12, 1.45), 1, low ? 1 : 3, '#7a0f12', TAIL, 0.01);
  sides(s, rect(front + 0.45, 0.36, rear - 0.3, 0.44), low ? 2 : 8, 1, DARK, TRIM, 0.006);
  s.geo(box(0, 3.13, 1.6, 1.5, 0.2, 2.6), '#e6e7e6', [0, 0.5, 0, 0]);
  if (low) { wheels(s, K, { steel: 1, rim: 0.6 }, true); return s; }
  for (let z = front + 1.75; z < rear - 0.8; z += 1.42) sides(s, rect(z - 0.03, 1.24, z + 0.03, 2.42), 1, 3, BLACK, TRIM, 0.035);
  for (const z of [front + 0.4, 1.0]) { for (const k of [0.02, 0.575, 1.13]) s.drape(0, 1, rect(z + k - 0.025, 0.43, z + k + 0.025, 2.44), 1, 4, '#4a4e52', SATIN, 0.045); s.drape(0, 1, rect(z, 0.43, z + 1.15, 0.5), 3, 1, '#4a4e52', SATIN, 0.045); }
  sides(s, rect(front + 0.35, 1.98, rear - 0.5, 2.0), 14, 1, BLACK, TRIM, 0.034);
  F(rect(-0.03, 1.02, 0.03, 2.42), 1, 4, BLACK, TRIM, 0.01); F(rect(-1.15, 0.52, 1.15, 0.53), 10, 1, BLACK, TRIM, 0.004); F(rect(-0.6, 0.64, 0.6, 0.8), 6, 1, DARK, TRIM, 0.01); plate(s, -1, 0.45); plate(s, 1, 0.45);
  for (const y of [0.7, 0.82, 0.94, 1.06]) B(rect(-0.78, y, 0.78, y + 0.03), 5, 1, '#3a3d40', SATIN, 0.012);
  both(s, 2, 1, rect(0.96, 1.15, 1.11, 1.25), 1, 1, '#e88b1d', AMBER, 0.016);
  for (const d of [-1, 1]) { s.geo(tube(vec(d * 1.1, 2.62, front + 0.2), vec(d * 1.42, 2.5, front - 0.18), 0.022, 0.022, 6), BLACK, SATIN); s.geo(ball(d * 1.43, 2.27, front - 0.16, 0.1, 0.2, 0.07, 10), BLACK, SATIN); s.geo(tube(vec(d * 0.15, 1.05, front - 0.115), vec(d * 0.75, 1.5, front - 0.085), 0.012, 0.012, 5), BLACK, SATIN); }
  for (const z of [-3.2, -1, 1.2, 3.4]) line(s, [[z, 1.18], [z, 0.5]], 0.008);
  wheels(s, K, { spokes: 8, wide: 0.13, tip: 0.16, rim: 0.6, metal: '#c3c6c8' });
  return s;
}

function moto(low) {
  const K = KINDS[5], s = new Shape(), R = K.wheel, f = -K.wb / 2, r = K.wb / 2, n = low ? 6 : 10, S = (a, b, r1, r2, c, fin = SATIN) => s.geo(tube(vec(...a), vec(...b), r1, r2, low ? 4 : n), c, fin);
  for (const [z, st] of [[f, 2], [r, 1]]) {
    s.part = [R, z, st, 0];
    s.geo(hoop(R - 0.05, 0.05, 1, Math.PI * 2, low ? 10 : 26, low ? 4 : 8).translate(0, R, z), '#1a1a1b', RUBBER);
    if (!low) { s.geo(hoop(R - 0.1, 0.012, 2, Math.PI * 2, 24, 5).translate(0, R, z), '#8e9297', ALLOY); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; S([0, R, z], [0, R + Math.cos(a) * 0.2, z + Math.sin(a) * 0.2], 0.018, 0.013, '#8e9297', ALLOY); } }
    s.geo(axleCylinder(0, R, z, 0.05, 0.1, 8), '#55585c', ALLOY);
  }
  s.part = [R, f, 0, 0]; s.part = [0, 0, 0, 0];
  for (const d of [-1, 1]) { S([d * 0.075, R, f], [d * 0.085, 0.95, f + 0.26], 0.024, 0.026, '#6d7074', ALLOY); S([d * 0.06, R, r], [d * 0.08, 0.42, 0.05], 0.022, 0.026, '#2a2c2f'); S([d * 0.09, R + 0.05, r - 0.04], [d * 0.1, 0.74, r - 0.18], 0.02, 0.02, '#2a2c2f'); S([0, 1.0, f + 0.27], [d * 0.33, 1.06, f + 0.42], 0.014, 0.014, '#2a2c2f'); if (!low) { S([d * 0.24, 1.045, f + 0.36], [d * 0.36, 1.065, f + 0.44], 0.02, 0.02, BLACK, RUBBER); S([d * 0.2, 1.04, f + 0.34], [d * 0.3, 1.24, f + 0.3], 0.007, 0.007, BLACK); s.geo(ball(d * 0.31, 1.27, f + 0.3, 0.07, 0.045, 0.012, 8), BLACK, SATIN); } }
  s.geo(loft([{ y: 0.72, rx: 0.1, rz: 0.24, z: -0.18, sq: 3 }, { y: 0.82, rx: 0.14, rz: 0.27, z: -0.17, sq: 2.6 }, { y: 0.92, rx: 0.12, rz: 0.24, z: -0.18, sq: 2.4 }, { y: 0.965, rx: 0.06, rz: 0.17, z: -0.18 }], low ? 8 : 16), WHITE, PAINT);
  s.geo(box(0, 0.45, -0.1, 0.2, 0.26, 0.34), '#4b4e52', ALLOY); s.geo(axleCylinder(0.02, 0.38, 0.02, 0.1, 0.28, n), '#3b3e42', ALLOY); S([0.13, 0.34, -0.1], [0.14, 0.42, 0.85], 0.03, 0.045, '#7d8084', CHROME);
  s.geo(loft([{ y: 0.76, rx: 0.09, rz: 0.36, z: 0.32, sq: 3 }, { y: 0.82, rx: 0.13, rz: 0.38, z: 0.33, sq: 3 }, { y: 0.845, rx: 0.1, rz: 0.36, z: 0.33, sq: 3 }], low ? 8 : 14), '#17181a', RUBBER);
  s.geo(loft([{ y: 0.6, rx: 0.05, rz: 0.22, z: 0.42, sq: 3 }, { y: 0.76, rx: 0.09, rz: 0.34, z: 0.42, sq: 3 }], low ? 8 : 14), WHITE, PAINT);
  s.geo(loft([{ y: 0.6, rx: 0.05, rz: 0.2, z: f }, { y: 0.63, rx: 0.06, rz: 0.24, z: f }, { y: 0.65, rx: 0.03, rz: 0.2, z: f }], 10), WHITE, PAINT);
  s.geo(ball(0, 0.92, f + 0.12, 0.1, 0.11, 0.09, low ? 6 : 12), WHITE, PAINT); s.geo(new THREE.CircleGeometry(0.078, 14).rotateY(Math.PI).translate(0, 0.92, f + 0.026), '#eef2f5', HEAD);
  s.geo(box(0, 0.74, 0.86, 0.14, 0.06, 0.05), '#8a1012', TAIL); s.geo(box(0, 0.6, 0.9, 0.2, 0.13, 0.012), '#f4f3ee', TRIM); s.plates = [[1, 0.6, 0.9075, true]];
  s.geo(loft([{ y: 0.86, rx: 0.235, rz: 0.225, z: 0.66, sq: 9 }, { y: 0.88, rx: 0.245, rz: 0.235, z: 0.66, sq: 9 }, { y: 1.26, rx: 0.245, rz: 0.235, z: 0.66, sq: 9 }, { y: 1.3, rx: 0.235, rz: 0.225, z: 0.66, sq: 9 }], low ? 8 : 20), WHITE, [1, 0.6, 0, 0]);
  if (!low) s.geo(box(0, 1.2, 0.66, 0.498, 0.012, 0.478), '#2a2c2f', TRIM);
  // Rider
  const shirt = '#3a4456', trousers = '#22262d', skin = '#8d5b3c', sg = [0, 0.85, 0, 0], L = (a, b, r1, r2, c) => S(a, b, r1, r2, c, sg), kn = low ? 4 : 10;
  s.geo(loft([{ y: 0.8, rx: 0.16, rz: 0.13, z: 0.2 }, { y: 0.92, rx: 0.17, rz: 0.125, z: 0.19 }, { y: 1.05, rx: 0.155, rz: 0.115, z: 0.16 }, { y: 1.25, rx: 0.18, rz: 0.12, z: 0.1 }, { y: 1.36, rx: 0.175, rz: 0.095, z: 0.075 }, { y: 1.4, rx: 0.12, rz: 0.08, z: 0.068 }, { y: 1.43, rx: 0.07, rz: 0.065, z: 0.06 }], low ? 8 : 14), shirt, sg);
  for (const d of [-1, 1]) {
    L([d * 0.1, 0.86, 0.17], [d * 0.17, 0.79, -0.24], 0.082, 0.062, trousers); s.geo(ball(d * 0.17, 0.79, -0.24, 0.063, 0.063, 0.063, kn), trousers, sg); L([d * 0.17, 0.79, -0.24], [d * 0.16, 0.38, 0.0], 0.062, 0.045, trousers); s.geo(ball(d * 0.16, 0.33, -0.05, 0.045, 0.045, 0.13, kn), '#141414', sg);
    s.geo(ball(d * 0.175, 1.345, 0.072, 0.064, 0.064, 0.066, kn), shirt, sg); L([d * 0.19, 1.34, 0.07], [d * 0.27, 1.12, -0.05], 0.056, 0.045, shirt); s.geo(ball(d * 0.27, 1.12, -0.05, 0.046, 0.046, 0.046, kn), shirt, sg); L([d * 0.27, 1.12, -0.05], [d * 0.29, 1.08, f + 0.42], 0.042, 0.033, shirt); s.geo(ball(d * 0.29, 1.07, f + 0.41, 0.045, 0.035, 0.05, kn), skin, sg);
  }
  S([0, 1.4, 0.06], [0, 1.52, 0.03], 0.05, 0.05, skin, sg);
  s.geo(ball(0, 1.6, 0.0, 0.125, 0.135, 0.15, low ? 7 : 16), WHITE, PAINT); s.geo(ball(0, 1.6, -0.03, 0.118, 0.062, 0.138, low ? 6 : 14), '#0b0d10', GLASS);
  return s;
}

const MAKERS = { suv, saloon, pickup, bus, moto };
export const BODY_OF = KINDS.map((k) => (k.name === 'taxi' ? 'saloon' : k.name));
export function vehicleGeometries() {
  const out = {};
  for (const k in MAKERS) { const near = MAKERS[k](false), far = MAKERS[k](true); out[k] = { near: near.build(), far: far.build(), plates: near.plates, triangles: [near.triangles, far.triangles] }; }
  return out;
}

/** One physically based material for every vehicle; finish and lamps come from the vertices. */
export function vehicleMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, envMapIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aCol; attribute vec4 aFin, aPart, iPaint, iState; attribute float iTaxi;
      varying vec3 vCol; varying vec4 vFin; varying vec2 vLamp; varying vec3 vWN, vWP;
      void turn(inout vec3 p, inout vec3 n) {
        if (aPart.z > 0.5) {                       // wheels roll, front ones steer
          float a = iState.x, c = cos(a), s = sin(a); vec3 o = vec3(0.0, aPart.x, aPart.y);
          p -= o; p.yz = mat2(c, s, -s, c) * p.yz; n.yz = mat2(c, s, -s, c) * n.yz;
          if (aPart.z > 1.5) { float x = sign(position.x) * step(0.4, abs(position.x)) * 0.78; c = cos(iState.y); s = sin(iState.y); p.x -= x; p.xz = mat2(c, s, -s, c) * p.xz; n.xz = mat2(c, s, -s, c) * n.xz; p.x += x; }
          p += o;
        } else { float c = cos(iState.w), s = sin(iState.w); p.y -= 0.5; p.yz = mat2(c, s, -s, c) * p.yz; p.y += 0.5; n.yz = mat2(c, s, -s, c) * n.yz; }
        p *= mix(1.0, iTaxi, step(0.5, aPart.w) * step(aPart.w, 1.5));  // the roof sign folds away on private cars
      }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, bent = position; turn(bent, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = bent;
        vCol = aCol * mix(vec3(1.0), iPaint.rgb, aFin.x); vFin = aFin; vLamp = vec2(iState.z, iPaint.a);
        vWN = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal; vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    // Trim laid on the bodywork is pulled a few centimetres towards the eye in depth only, so the paint never shows through.
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      if (aPart.w > 1.5) { vec4 near_ = projectionMatrix * vec4(mvPosition.xyz * (1.0 - (aPart.w - 1.5) * 0.05 / max(1.0, length(mvPosition.xyz))), 1.0); gl_Position.z = near_.z / near_.w * gl_Position.w; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCol; varying vec4 vFin; varying vec2 vLamp; varying vec3 vWN, vWP; uniform float uLights; uniform vec3 uSkyHi, uSkyLo;`)
      .replace('#include <color_fragment>', `
        if (vLamp.y < 0.99 && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) > vLamp.y) discard;
        diffuseColor.rgb = vCol; diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(-0.9, 0.2, normalize(vWN).y + (vWP.y - 0.4));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.z;')
      .replace('#include <emissivemap_fragment>', `
        float lampId = floor(vFin.w + 0.5);
        if (lampId > 0.5) {
          if (lampId < 1.5) totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * vCol * (0.12 + uLights * 5.0);
          else if (lampId < 2.5) totalEmissiveRadiance += vec3(1.0, 0.035, 0.02) * (0.3 + 0.7 * step(0.8, vCol.r)) * (uLights * 1.1 + vLamp.x * 3.2);
          else if (lampId > 3.5) totalEmissiveRadiance += vCol * uLights * 1.6;
        }`)
      .replace('#include <opaque_fragment>', `
        #ifndef USE_ENVMAP                          // without a scene environment, mirror a simple sky
          vec3 E = normalize(vWP - cameraPosition), wn = normalize(vWN), Q = reflect(E, wn);
          float gl = 1.0 - vFin.y, fr = mix(0.04, 0.8, vFin.z) + (1.0 - vFin.y) * 0.9 * pow(1.0 - clamp(dot(-E, wn), 0.0, 1.0), 5.0);
          outgoingLight += mix(uSkyLo * 0.35, mix(uSkyLo, uSkyHi, smoothstep(0.02, 0.6, Q.y)), smoothstep(-0.06, 0.05, Q.y)) * fr * gl * gl * mix(vec3(1.0), vCol, vFin.z);
        #endif
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'life-vehicle';
  return m;
}
