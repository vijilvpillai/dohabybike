// Collects many small shapes into one BufferGeometry whose vertices carry colour, finish and moving-part data,
// so that a whole vehicle or person is a single instanced draw call.
import * as THREE from 'three';

const C = new THREE.Color(), V = new THREE.Vector3(), N = new THREE.Vector3();

export class Shape {
  constructor(partSize = 4) { this.p = []; this.n = []; this.c = []; this.f = []; this.w = []; this.i = []; this.partSize = partSize; this.part = new Array(partSize).fill(0); }
  get count() { return this.p.length / 3; }
  get triangles() { return this.i.length / 3; }
  vert(x, y, z, nx, ny, nz, color, fin) {
    C.set(color); this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(C.r, C.g, C.b); this.f.push(fin[0], fin[1], fin[2], fin[3] || 0); this.w.push(...this.part);
    return this.count - 1;
  }
  /** Any three.js geometry, in place. */
  geo(g, color, fin) {
    const q = g.attributes.position, m = g.attributes.normal, base = this.count;
    for (let k = 0; k < q.count; k++) this.vert(q.getX(k), q.getY(k), q.getZ(k), m.getX(k), m.getY(k), m.getZ(k), color, fin);
    if (g.index) for (const k of g.index.array) this.i.push(base + k); else for (let k = 0; k < q.count; k++) this.i.push(base + k);
    g.dispose();
    return this;
  }
  /** A grid of points with smooth normals. pick(r, c) may give each cell its own [colour, finish]. */
  grid(rows, pick, flip = false) {
    const R = rows.length, K = rows[0].length, nor = rows.map((r) => r.map(() => new THREE.Vector3()));
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    const face = (r0, c0, r1, c1, r2, c2) => {
      const p = rows[r0][c0], q = rows[r1][c1], s = rows[r2][c2];
      a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); b.set(s[0] - p[0], s[1] - p[1], s[2] - p[2]); d.crossVectors(a, b); if (flip) d.negate();
      nor[r0][c0].add(d); nor[r1][c1].add(d); nor[r2][c2].add(d);
    };
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < K - 1; c++) { face(r, c, r + 1, c, r, c + 1); face(r, c + 1, r + 1, c, r + 1, c + 1); }
    // Points that coincide (mirrored centre lines, poles) share a normal.
    const weld = new Map();
    rows.forEach((r, i) => r.forEach((p, k) => { const key = p.map((v) => Math.round(v * 2000)).join(); const o = weld.get(key); if (o) { o.add(nor[i][k]); nor[i][k] = o; } else weld.set(key, nor[i][k]); }));
    for (const v of weld.values()) v.normalize();
    const made = new Map();
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < K - 1; c++) {
      const look = pick(r, c); if (!look) continue;
      const v = (i, k) => { const key = look[0] + look[1] + i + ',' + k; let id = made.get(key); if (id === undefined) { const p = rows[i][k], n = nor[i][k]; id = this.vert(p[0], p[1], p[2], n.x, n.y, n.z, look[0], look[1]); made.set(key, id); } return id; };
      const A = v(r, c), B = v(r + 1, c), D = v(r, c + 1), E = v(r + 1, c + 1);
      if (flip) this.i.push(A, D, B, D, E, B); else this.i.push(A, B, D, D, B, E);
    }
    return this;
  }
  /** Freeze what exists so far as the surface that drape() falls on. */
  freeze() { this.solid = this.i.length; return this; }
  /** Nearest hit of an axis-parallel ray. axis 0 comes from +x or -x (side = sign), axis 2 from -z (side -1) or +z. */
  hit(axis, side, u, v) {
    const p = this.p, n = this.n; let best = -1e9, out = null; const ua = axis ? 0 : 2;
    for (let k = 0; k < this.solid; k += 3) {
      const a = this.i[k] * 3, b = this.i[k + 1] * 3, c = this.i[k + 2] * 3;
      const ax = p[a + ua], ay = p[a + 1], bx = p[b + ua], by = p[b + 1], cx = p[c + ua], cy = p[c + 1], det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-9) continue;
      const s = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / det, t = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / det, w = 1 - s - t;
      if (s < -1e-6 || t < -1e-6 || w < -1e-6) continue;
      const d = (p[a + axis] * s + p[b + axis] * t + p[c + axis] * w) * side;
      if (d > best) { best = d; out = [n[a] * s + n[b] * t + n[c] * w, n[a + 1] * s + n[b + 1] * t + n[c + 1] * w, n[a + 2] * s + n[b + 2] * t + n[c + 2] * w]; }
    }
    if (!out) return null;
    const l = Math.hypot(...out) || 1;
    return { d: best * side, n: out.map((q) => q / l) };
  }
  /** Lays a four-cornered patch [[u,v] x4: bottom-left, bottom-right, top-right, top-left] onto the frozen surface. */
  drape(axis, side, q, nu, nv, color, fin, lift = 0.005) {
    const id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, m = (k) => (q[0][k] * (1 - s) + q[1][k] * s) * (1 - t) + (q[3][k] * (1 - s) + q[2][k] * s) * t, u = m(0), v = m(1), h = this.hit(axis, side, u, v);
      if (!h) { id.push(-1); continue; }
      const at = axis ? [u, v, h.d] : [h.d, v, u];
      const was = this.part; this.part = [0, 0, 0, this.decal || 2 + lift * 40];
      id.push(this.vert(at[0] + h.n[0] * lift, at[1] + h.n[1] * lift, at[2] + h.n[2] * lift, ...h.n, color, fin)); this.part = was;
    }
    const p = this.p;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = id[j * (nu + 1) + i], b = id[j * (nu + 1) + i + 1], c = id[(j + 1) * (nu + 1) + i], d = id[(j + 1) * (nu + 1) + i + 1];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      const cross = axis ? (p[b * 3] - p[a * 3]) * (p[c * 3 + 1] - p[a * 3 + 1]) - (p[c * 3] - p[a * 3]) * (p[b * 3 + 1] - p[a * 3 + 1]) : (p[c * 3 + 2] - p[a * 3 + 2]) * (p[b * 3 + 1] - p[a * 3 + 1]) - (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3 + 1] - p[a * 3 + 1]);
      if (cross * side > 0) this.i.push(a, b, c, b, d, c); else this.i.push(a, c, b, b, c, d);
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), byte = (a) => Uint8Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(byte(this.c), 3, true));
    g.setAttribute('aFin', new THREE.Float32BufferAttribute(this.f, 4));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.w, this.partSize));
    g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}
/** Mirrors a patch's corners left to right. */
export const mirror = (q) => [[-q[1][0], q[1][1]], [-q[0][0], q[0][1]], [-q[3][0], q[3][1]], [-q[2][0], q[2][1]]];

/** A pool of dynamic per-instance attributes over a shared geometry. */
export function instanced(geometry, material, max, attrs, name) {
  const m = new THREE.InstancedMesh(geometry, material, max);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.count = 0; m.frustumCulled = false; m.name = name; m.data = {};
  for (const [key, size] of Object.entries(attrs)) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(key, a); m.data[key] = a;
  }
  return m;
}
/** Uploads only the instances in use. */
export function commit(m, n) {
  m.count = n; m.visible = n > 0;
  if (!n) return;
  for (const k in m.data) { const a = m.data[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  const a = m.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true;
}
export function softDisc(power = 1.6) { // radial falloff in a small texture
  const S = 64, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2), a = Math.max(0, 1 - r) ** power * (3 - 2 * Math.max(0, 1 - r)), o = (y * S + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 255 * Math.min(1, a);
  }
  const t = new THREE.DataTexture(d, S, S); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
/** Places instance i of a flat 1 x 1 m decal: heading (fx, fz), w across, l along. */
export function flatAt(mesh, i, x, y, z, fx, fz, w, l) {
  const m = mesh.instanceMatrix.array, o = i * 16;
  m[o] = -fz * w; m[o + 1] = 0; m[o + 2] = fx * w; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = -fx * l; m[o + 9] = 0; m[o + 10] = -fz * l; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}
