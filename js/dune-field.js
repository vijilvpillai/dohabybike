// The shape of the desert: heights, shoreline and nothing to draw, so it can be tested in Node.
// The shore and the extent of the dune sand are mapped (OpenStreetMap). The dunes themselves are made up, but they
// follow the shamal, the north-north-west wind: long gentle backs, sharp crests, steep slip faces to the south-south-east.
import { rng } from './city-util.js';

export const CELL = 4;                       // metres between height samples; the ground is flat triangles between them
const WIND = [0.342, 0.94];                  // where the wind blows to, in x (east) and z (south)
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createField(map) {
  const half = map.half, n = Math.round(half * 2 / CELL), size = n + 1, rand = rng(2022);
  const lattice = Float32Array.from({ length: 65536 }, rand);
  const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const at = (a, b) => lattice[((b & 255) << 8) | (a & 255)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };

  // Shore: signed distance, positive on land. OpenStreetMap draws coasts with the land on the left.
  const S = []; for (const l of map.coast) for (let i = 1; i < l.length; i++) S.push(l[i - 1][0], -l[i - 1][1], l[i][0], -l[i][1]);
  function shoreExact(x, z) {
    let best = Infinity, sign = 1;
    for (let k = 0; k < S.length; k += 4) {
      const ax = S[k], az = S[k + 1], dx = S[k + 2] - ax, dz = S[k + 3] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; sign = dx * (z - az) - dz * (x - ax) < 0 ? 1 : -1; }
    }
    return Math.sqrt(best) * sign;
  }
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  // Both are smooth enough to be sampled every 24 m and blended in between.
  const C = 24, m = Math.ceil(half * 2 / C) + 1, shoreGrid = new Float32Array(m * m), raw = new Float32Array(m * m), sandGrid = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = i * C - half, z = j * C - half; shoreGrid[j * m + i] = shoreExact(x, z); raw[j * m + i] = map.sand.some((r) => inRing(r, x, -z)) ? 1 : 0; }
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let s = 0, w = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < m && q < m) { s += raw[q * m + p]; w++; } } sandGrid[j * m + i] = s / w; }
  const blend = (g, x, z) => { const a = Math.min(m - 1.001, Math.max(0, (x + half) / C)), b = Math.min(m - 1.001, Math.max(0, (z + half) / C)), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * m + i; return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + m] * (1 - u) + g[k + m + 1] * u) * v; };
  const shore = (x, z) => blend(shoreGrid, x, z);

  // One train of dunes: `t` runs downwind through a dune; the last fifth is the slip face.
  function train(x, z, length, bend, slip, seed) {
    const along = x * WIND[0] + z * WIND[1], across = x * WIND[1] - z * WIND[0];
    const p = (along + bend * (noise(across / (length * 0.9) + seed, along / (length * 2.6)) * 2 - 1) + bend * 0.5 * Math.sin(across / (length * 0.55) + seed)) / length + 100;
    const t = p - Math.floor(p), row = Math.floor(p), size = 0.35 + 0.65 * smooth(0.18, 0.72, noise(across / (length * 1.15) + row * 7.3, row * 3.1 + seed));
    const u = t / (1 - slip), v = (t - 1 + slip) / slip;
    return size * (t < 1 - slip ? u * u * (1.6 - 0.6 * u) : (1 - v) * (1 - v) * (1 + v * 0.3));
  }
  function shape(x, z, d, sand) {
    if (d < 0) return Math.max(-5, d * 0.07);
    const land = smooth(4, 130, d), field = 0.22 + 0.78 * sand;
    const big = train(x, z, 235, 70, 0.2, 3) * 21, small = train(x * 0.94 + z * 0.34, z * 0.94 - x * 0.34, 88, 22, 0.24, 41) * 4.4, swell = noise(x / 520 + 9, z / 520 + 4) * 9;
    return 0.35 + Math.min(1, d / 60) * 0.5 + land * field * (big + small * (0.4 + 0.6 * noise(x / 300, z / 300 + 50)) + swell);
  }

  // Level places, such as the camp: [x, z, radius, height].
  const pads = [];
  function plain(x, z) {
    let h = shape(x, z, shore(x, z), blend(sandGrid, x, z));
    for (const p of pads) { const e = Math.hypot(x - p[0], z - p[1]); if (e < p[2] * 2.4) h += (p[3] - h) * (1 - smooth(p[2], p[2] * 2.4, e)); }
    return h;
  }
  const known = new Float32Array(size * size).fill(NaN);
  /** Height of grid point (i, j), worked out when first asked for. */
  function node(i, j) {
    if (i < 0 || j < 0 || i > n || j > n) return plain(i * CELL - half, j * CELL - half);
    const k = j * size + i; let h = known[k]; if (h !== h) h = known[k] = plain(i * CELL - half, j * CELL - half); return h;
  }
  /** Height of the drawn ground at any point: each cell is two triangles, split from (1,0) to (0,1). */
  function heightAt(x, z) {
    const a = (x + half) / CELL, b = (z + half) / CELL, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, p = node(i + 1, j), q = node(i, j + 1);
    if (u + v <= 1) { const o = node(i, j); return o + (p - o) * u + (q - o) * v; }
    const o = node(i + 1, j + 1); return o + (q - o) * (1 - u) + (p - o) * (1 - v);
  }
  /** The highest crests, well apart. */
  function crests(count, apart) {
    const found = [];
    for (let j = 40; j < n - 40; j += 4) for (let i = 40; i < n - 40; i += 4) { const h = node(i, j); if (h > 12) found.push([i * CELL - half, j * CELL - half, h]); }
    found.sort((p, q) => q[2] - p[2]); const out = [];
    for (const p of found) if (out.length < count && !out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < apart)) out.push(p);
    return out;
  }
  return { half, n, shore, shoreExact, node, heightAt, plain, pads, crests, far: (x, z) => shape(x, z, shoreExact(x, z), 0.75), wind: WIND };
}
