// Physics-facing queries: circle push-out against buildings/trunks and "what am I riding on".
// Pure maths on flat arrays; no three, no per-call garbage except the returned object.
import { Grid, cleanPolygon, cleanLine, roadClass, signedArea, segDist2 } from './city-util.js';

export const TRUNK_RADIUS = { palm: 0.28, broad: 0.24 };
/** Paint order of areas; surfaceAt walks it backwards so the ridden surface is the visible one. */
export const AREA_ORDER = { sand: 0, paving: 1, grass: 2, water: 3 };

const SURFACE = {
  asphalt: { grip: 1, roll: 1 },
  path: { grip: 0.95, roll: 1.1 },
  paving: { grip: 0.92, roll: 1.3 },
  grass: { grip: 0.7, roll: 3 },
  sand: { grip: 0.55, roll: 4.5 },
  water: { grip: 0.3, roll: 12 },
};

/** Things you can ride under: raised volumes, and canopies mapped as building=roof. */
export function isOverhead(b) {
  return (b.minHeight || 0) > 2.5 || (b.kind === 'roof' && b.height >= 3);
}

function extent(lists) {
  const e = [Infinity, Infinity, -Infinity, -Infinity];
  for (const pts of lists) for (const p of pts) {
    if (p[0] < e[0]) e[0] = p[0];
    if (p[1] < e[1]) e[1] = p[1];
    if (p[0] > e[2]) e[2] = p[0];
    if (p[1] > e[3]) e[3] = p[1];
  }
  return e;
}

// ------------------------------------------------------------------ collision

/** `walls`: extra thin solid polygons ({ ring }) such as the sea balustrade. addPosts() adds poles later. */
export function createCollider(city, walls = []) {
  // Every ring edge of every solid building goes into one Float64Array: ax, az, bx, bz.
  const polys = [...(city.buildings || []).filter((b) => !isOverhead(b)), ...walls].map(cleanPolygon).filter(Boolean);
  const first = new Int32Array(polys.length + 1);
  const box = new Float64Array(polys.length * 4);
  const flat = [];
  const grid = new Grid(...extent(polys.map((p) => p.ring)), 20);
  polys.forEach((p, i) => {
    first[i] = flat.length / 4;
    for (const r of [p.ring, ...p.holes]) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length];
      flat.push(a[0], a[1], b[0], b[1]);
    }
    const e = extent([p.ring]);
    box.set(e, i * 4);
    grid.addBox(i, ...e);
  });
  first[polys.length] = flat.length / 4;
  const E = new Float64Array(flat);
  grid.build();

  // Round obstacles: tree trunks from the data, plus poles the street furniture registers.
  const trees = (city.trees || []).filter((t) => Number.isFinite(t.x) && Number.isFinite(t.z))
    .map((t) => [t.x, t.z, TRUNK_RADIUS[t.kind] || TRUNK_RADIUS.broad]);
  let T, tgrid;
  function addPosts(list) {
    for (const p of list) if (p.every(Number.isFinite)) trees.push(p);
    T = new Float64Array(trees.length * 3);
    tgrid = new Grid(...extent([trees]), 12);
    trees.forEach(([x, z, r], i) => { T.set([x, z, r], i * 3); tgrid.addBox(i, x - r, z - r, x + r, z + r); });
    tgrid.build();
  }
  addPosts([]);

  // Scratch state instead of returned objects.
  const stamp = new Int32Array(polys.length);
  let tick = 0, px = 0, pz = 0;
  const EPS = 1e-6, SKIN = 1e-4;

  /** Resolve (px,pz) against building i. Returns true if it overlapped (and, when `move`, was pushed). */
  function pushPoly(i, r, move) {
    const o = i * 4;
    if (px < box[o] - r || pz < box[o + 1] - r || px > box[o + 2] + r || pz > box[o + 3] + r) return false;
    let best = Infinity, qx = 0, qz = 0, edge = 0, inside = false;
    for (let e = first[i] * 4, end = first[i + 1] * 4; e < end; e += 4) {
      const ax = E[e], az = E[e + 1], bx = E[e + 2], bz = E[e + 3];
      const dx = bx - ax, dz = bz - az;
      if ((az > pz) !== (bz > pz) && px < (dx * (pz - az)) / dz + ax) inside = !inside;
      let t = ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = ax + t * dx, cz = az + t * dz;
      const d = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (d < best) { best = d; qx = cx; qz = cz; edge = e; }
    }
    const d = Math.sqrt(best);
    if (!inside && d >= r - EPS) return false;
    if (!move) return true;
    let nx, nz;
    if (d > 1e-7) { // away from the wall when outside, through it when inside
      const s = (inside ? -1 : 1) / d;
      nx = (px - qx) * s; nz = (pz - qz) * s;
    } else { // exactly on the wall: use the edge's outward normal
      nx = E[edge + 3] - E[edge + 1]; nz = E[edge] - E[edge + 2];
      const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    }
    px = qx + nx * (r + SKIN); pz = qz + nz * (r + SKIN);
    return true;
  }

  function pushTree(i, r, move) {
    const dx = px - T[i * 3], dz = pz - T[i * 3 + 1], R = r + T[i * 3 + 2], d2 = dx * dx + dz * dz;
    if (d2 >= (R - EPS) * (R - EPS)) return false;
    if (!move) return true;
    const d = Math.sqrt(d2), nx = d > 1e-7 ? dx / d : 1, nz = d > 1e-7 ? dz / d : 0;
    px = T[i * 3] + nx * (R + SKIN); pz = T[i * 3 + 1] + nz * (R + SKIN);
    return true;
  }

  /** One pass over everything near (px,pz). In test mode (move=false) stops at the first overlap. */
  function pass(r, move) {
    let hit = false;
    const x = px, z = pz; // cells are chosen from the pass's starting point
    if (polys.length) {
      tick++;
      for (let j = grid.cz(z - r), j1 = grid.cz(z + r); j <= j1; j++) for (let i = grid.cx(x - r), i1 = grid.cx(x + r); i <= i1; i++) {
        const c = j * grid.nx + i;
        for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
          const b = grid.items[k];
          if (stamp[b] === tick) continue;
          stamp[b] = tick;
          if (pushPoly(b, r, move)) { hit = true; if (!move) return true; }
        }
      }
    }
    if (trees.length) {
      for (let j = tgrid.cz(z - r), j1 = tgrid.cz(z + r); j <= j1; j++) for (let i = tgrid.cx(x - r), i1 = tgrid.cx(x + r); i <= i1; i++) {
        const c = j * tgrid.nx + i;
        for (let k = tgrid.start[c]; k < tgrid.start[c + 1]; k++) if (pushTree(tgrid.items[k], r, move)) { hit = true; if (!move) return true; }
      }
    }
    return hit;
  }

  function resolve(x, z, r) {
    px = x; pz = z;
    if (!pass(r, true)) return null;
    // Corners need a few alternating pushes; each one shrinks the remaining overlap.
    let n = 0;
    while (n < 12 && pass(r, true)) n++;
    if (n === 12) {
      // Party walls and acute wedges can bounce for ever: take the closest free spot by outward search.
      const step = Math.max(r * 0.35, 0.12);
      let found = false;
      for (let ring = 1; ring < 400 && !found; ring++) {
        const rad = ring < 60 ? ring * step : 60 * step + (ring - 60) * step * 3;
        for (let a = 0; a < 32; a++) {
          px = x + Math.cos(a * 0.19634954) * rad; pz = z + Math.sin(a * 0.19634954) * rad;
          if (!pass(r, false)) { found = true; break; }
        }
      }
    }
    let nx = px - x, nz = pz - z;
    const l = Math.hypot(nx, nz);
    if (l < 1e-9) return null;
    return { x: px, z: pz, nx: nx / l, nz: nz / l };
  }

  /** True when a circle touches anything solid. */
  function blocked(x, z, r) { px = x; pz = z; return pass(r, false); }

  return { resolve, blocked, addPosts };
}

// ------------------------------------------------------------------- surfaces

const ROW = 8; // metres
/** Long outlines (a coast with islands) get their edges sorted into rows, so that a lookup tests a handful, not thousands. */
function rowIndex(rings) {
  let count = 0, z0 = Infinity, z1 = -Infinity;
  for (const r of rings) { count += r.length; for (const p of r) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } }
  if (count < 120) return null;
  const rows = Array.from({ length: Math.floor((z1 - z0) / ROW) + 1 }, () => []);
  for (const r of rings) for (let m = 0, n = r.length - 1; m < r.length; n = m++) {
    const u = r[m], v = r[n], a = Math.floor((Math.min(u[1], v[1]) - z0) / ROW), b = Math.floor((Math.max(u[1], v[1]) - z0) / ROW);
    for (let k = a; k <= b; k++) rows[k].push(u[0], u[1], v[0], v[1]);
  }
  const start = new Int32Array(rows.length + 1); rows.forEach((q, i) => { start[i + 1] = start[i] + q.length / 4; });
  const edges = new Float64Array(start[rows.length] * 4); rows.forEach((q, i) => edges.set(q, start[i] * 4));
  return { z0, start, edges };
}

export function createSurfaces(city) {
  const roads = (city.roads || []).filter((r) => !r.tunnel).map((r) => ({ ...roadClass(r), name: r.name || null, nameAr: r.nameAr || null, link: /_link$/.test(r.kind || ''), oneway: !!r.oneway, bridge: !!r.bridge, pts: cleanLine(r.pts) }));
  // Segments: ax, az, bx, bz with a parallel road index.
  const S = [], owner = [];
  const grid = new Grid(...extent(roads.map((r) => r.pts)), 20);
  roads.forEach((r, i) => {
    for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1], b = r.pts[k];
      grid.addSegment(owner.length, a[0], a[1], b[0], b[1], r.half + r.side + 0.5);
      S.push(a[0], a[1], b[0], b[1]);
      owner.push(i);
    }
  });
  grid.build();
  const seg = new Float64Array(S), own = new Int32Array(owner);

  // Areas, topmost first. Small ones win over large ones of the same kind.
  const areas = [];
  for (const a of city.areas || []) {
    const p = cleanPolygon(a);
    if (p) areas.push({ kind: a.kind in AREA_ORDER ? a.kind : 'paving', rings: [p.ring, ...p.holes], size: signedArea(p.ring), e: extent([p.ring]), rows: rowIndex([p.ring, ...p.holes]) });
  }
  areas.sort((a, b) => AREA_ORDER[b.kind] - AREA_ORDER[a.kind] || a.size - b.size);
  const agrid = new Grid(...extent(areas.map((a) => a.rings[0])), 40);
  areas.forEach((a, i) => agrid.addBox(i, ...a.e));
  agrid.build();

  function areaAt(x, z) {
    if (!areas.length) return null;
    const c = agrid.cz(z) * agrid.nx + agrid.cx(x);
    let best = -1;
    for (let k = agrid.start[c]; k < agrid.start[c + 1]; k++) {
      const i = agrid.items[k];
      if (best >= 0 && i > best) continue;
      const a = areas[i];
      if (x < a.e[0] || z < a.e[1] || x > a.e[2] || z > a.e[3]) continue;
      let inside = false; // even-odd across outer and holes together
      if (a.rows) {
        const { z0, start, edges } = a.rows, row = Math.floor((z - z0) / ROW);
        for (let m = start[row] * 4, end = start[row + 1] * 4; m < end; m += 4) {
          const uz = edges[m + 1], vz = edges[m + 3];
          if ((uz > z) !== (vz > z) && x < ((edges[m + 2] - edges[m]) * (z - uz)) / (vz - uz) + edges[m]) inside = !inside;
        }
      } else for (let q = 0; q < a.rings.length; q++) {
        const r = a.rings[q];
        for (let m = 0, n = r.length - 1; m < r.length; n = m++) {
          const u = r[m], v = r[n];
          if ((u[1] > z) !== (v[1] > z) && x < ((v[0] - u[0]) * (z - u[1])) / (v[1] - u[1]) + u[0]) inside = !inside;
        }
      }
      if (inside) best = i;
    }
    return best < 0 ? null : areas[best].kind;
  }

  const result = (type, road) => ({ type, grip: SURFACE[type].grip, roll: SURFACE[type].roll, road });

  /** Same stacking as the drawing: carriageway, path, sidewalk, area, open sand. */
  function surfaceAt(x, z) {
    let car = -1, carD = Infinity, path = -1, pathD = Infinity, side = -1, sideD = Infinity;
    if (own.length) {
      const c = grid.cz(z) * grid.nx + grid.cx(x);
      for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
        const s = grid.items[k], r = roads[own[s]];
        const d = Math.sqrt(segDist2(x, z, seg[s * 4], seg[s * 4 + 1], seg[s * 4 + 2], seg[s * 4 + 3]));
        if (d <= r.half) {
          if (r.path) { if (d < pathD) { pathD = d; path = own[s]; } } else if (d < carD) { carD = d; car = own[s]; }
        } else if (!r.path && d <= r.half + r.side && d - r.half < sideD) { sideD = d - r.half; side = own[s]; }
      }
    }
    if (car >= 0) return result('asphalt', roads[car].name);
    if (path >= 0) return result('path', roads[path].name);
    if (side >= 0) return result('paving', roads[side].name);
    return result(areaAt(x, z) || 'sand', null);
  }

  /**
   * Is (x,z) on a carriageway widened by `pad`? With `except`, ignores that road and any
   * road running parallel to (dx,dz) there, i.e. detects only crossing traffic.
   */
  function onCarriageway(x, z, pad, except = -1, dx = 0, dz = 0) {
    if (!own.length) return false;
    const c = grid.cz(z) * grid.nx + grid.cx(x);
    for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
      const s = grid.items[k], i = own[s], r = roads[i];
      if (r.path || i === except) continue;
      const ax = seg[s * 4], az = seg[s * 4 + 1], bx = seg[s * 4 + 2], bz = seg[s * 4 + 3], h = r.half + pad;
      if (segDist2(x, z, ax, az, bx, bz) > h * h) continue;
      if (except >= 0 && Math.abs((bx - ax) * dx + (bz - az) * dz) > 0.93 * Math.hypot(bx - ax, bz - az)) continue;
      return true;
    }
    return false;
  }

  /** Carriageway whose centre line is closest (not road `except`): { road, index, dx, dz, d } or null. */
  function nearest(x, z, except = -1) {
    if (!own.length) return null;
    const c = grid.cz(z) * grid.nx + grid.cx(x);
    let best = Infinity, at = -1;
    for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
      const s = grid.items[k];
      if (roads[own[s]].path || own[s] === except) continue;
      const d = segDist2(x, z, seg[s * 4], seg[s * 4 + 1], seg[s * 4 + 2], seg[s * 4 + 3]);
      if (d < best) { best = d; at = s; }
    }
    if (at < 0) return null;
    const dx = seg[at * 4 + 2] - seg[at * 4], dz = seg[at * 4 + 3] - seg[at * 4 + 1], l = Math.hypot(dx, dz);
    return { road: roads[own[at]], index: own[at], dx: dx / l, dz: dz / l, d: Math.sqrt(best) };
  }

  /** Highest-ranked carriageway here that runs at an angle to (dx,dz), ignoring road `except`. */
  function crossing(x, z, pad, except, dx, dz) {
    if (!own.length) return null;
    const c = grid.cz(z) * grid.nx + grid.cx(x);
    let best = null;
    for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
      const s = grid.items[k], r = roads[own[s]];
      if (r.path || own[s] === except || (best && r.rank <= best.rank)) continue;
      const ax = seg[s * 4], az = seg[s * 4 + 1], bx = seg[s * 4 + 2], bz = seg[s * 4 + 3], h = r.half + pad;
      if (segDist2(x, z, ax, az, bx, bz) > h * h) continue;
      if (Math.abs((bx - ax) * dx + (bz - az) * dz) > 0.8 * Math.hypot(bx - ax, bz - az)) continue;
      best = r;
    }
    return best;
  }

  return { surfaceAt, areaAt, onCarriageway, nearest, crossing, roads };
}
