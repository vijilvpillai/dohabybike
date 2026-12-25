// Where boats can go: the open sea of the map, its shores and piers, and what there is to see from the water.
// No three dependency. `surfaceAt` comes from the city; `moored` lists circles [x, z, r] of boats that lie at the quays.
const MARGIN = 800;      // metres past the mapped area that boats may sail
const BIG = 200000;      // square metres: smaller waters are ponds and pools

const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(s / 2); };
export const hasSea = (city) => !!city.sea || city.areas.some((a) => a.kind === 'water' && area(a.ring) > BIG);

/** `near`, { x, z }, picks the stretch of water there, such as a marina behind bridges, instead of the open sea. */
export function createSea(city, surfaceAt, moored = [], near = null) {
  if (!hasSea(city)) return null;
  const b = city.bounds, x0 = b.minX - MARGIN, z0 = b.minZ - MARGIN, W = b.maxX - b.minX + MARGIN * 2, H = b.maxZ - b.minZ + MARGIN * 2;
  const cell = Math.max(12, Math.max(W, H) / 300), nx = Math.ceil(W / cell), nz = Math.ceil(H / cell), n = nx * nz;
  const wetAt = (x, z) => x > x0 && z > z0 && x < x0 + W && z < z0 + H && surfaceAt(x, z).type === 'water';
  const wet = new Uint8Array(n), body = new Int32Array(n).fill(-1), at = (i) => [x0 + (i % nx + 0.5) * cell, z0 + (Math.floor(i / nx) + 0.5) * cell];
  for (let i = 0; i < n; i++) if (wetAt(...at(i))) wet[i] = 1;
  const roomy = (i) => { const x = i % nx, z = Math.floor(i / nx); if (x < 1 || z < 1 || x > nx - 2 || z > nz - 2) return false; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) if (!wet[i + a * nx + c]) return false; return true; };
  // The largest connected stretch is the sea; anything else could not be sailed out of.
  let sea = -1, most = 0; const sizes = new Map();
  for (let i = 0; i < n; i++) if (body[i] < 0 && wet[i] && roomy(i)) {
    const todo = [i]; body[i] = i; let size = 0;
    while (todo.length) { const c = todo.pop(); size++; for (const d of [1, -1, nx, -nx]) if (body[c + d] < 0 && wet[c + d] && roomy(c + d)) { body[c + d] = i; todo.push(c + d); } }
    sizes.set(i, size); if (size > most) { most = size; sea = i; }
  }
  if (near) { let d = 150 ** 2; for (let i = 0; i < n; i++) if (body[i] >= 0 && sizes.get(body[i]) * cell * cell > 60000) { const p = at(i), e = (p[0] - near.x) ** 2 + (p[1] - near.z) ** 2; if (e < d) { d = e; sea = body[i]; } } }
  if (sea < 0) return null;

  /** The closest open water to a point, or null if there is none within `reach` metres. */
  function nearest(x, z, reach = Infinity) {
    let best = null, d = reach * reach;
    for (let i = 0; i < n; i++) if (body[i] === sea) { const p = at(i), e = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (e < d) { d = e; best = p; } }
    return best && { x: best[0], z: best[1] };
  }
  /** A place to set off from: near a point, pointing where the water is longest unless a heading is given. */
  function spot(x, z, heading) {
    const p = nearest(x, z); if (!p) return null;
    if (Number.isFinite(heading)) return { ...p, heading };
    let far = -1;
    for (let k = 0; k < 16; k++) { const h = (k / 16) * Math.PI * 2; let s = 0; while (s < 500 && wetAt(p.x + Math.sin(h) * s, p.z - Math.cos(h) * s)) s += 15; if (s > far) { far = s; p.heading = h; } }
    return p;
  }
  /** Sights that can be seen from the water close by, one per stretch of shore. */
  function stops(places) {
    const out = [];
    for (const g of places) { const p = nearest(g.x, g.z, 330); if (p && !out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 90)) out.push({ name: g.name, ...p }); }
    return out;
  }

  const RAYS = Array.from({ length: 12 }, (_, i) => [Math.sin(i / 12 * Math.PI * 2), Math.cos(i / 12 * Math.PI * 2)]);
  const OPEN = { type: 'sea', grip: 1, roll: 1, road: null };
  /** Shores, piers and moored boats push a hull back out, a little at a time. */
  function resolve(x, z, r) {
    let ax = 0, az = 0, hit = 0;
    for (const [dx, dz] of RAYS) if (!wetAt(x + dx * r, z + dz * r)) { ax -= dx; az -= dz; hit++; }
    if (hit && hit < 12) { const l = Math.hypot(ax, az); if (l > 0.05) return { x: x + ax / l * 0.3, z: z + az / l * 0.3, nx: ax / l, nz: az / l }; }
    for (const m of moored) { const dx = x - m[0], dz = z - m[1], d = Math.hypot(dx, dz), R = r + m[2]; if (d < R && d > 1e-3) return { x: m[0] + dx / d * R, z: m[1] + dz / d * R, nx: dx / d, nz: dz / d }; }
    return null;
  }
  return { nearest, spot, stops, world: { surfaceAt: () => OPEN, resolve } };
}
