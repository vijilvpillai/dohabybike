// Decorative street furniture and low planting. None of it is OpenStreetMap data, except that
// street-name plates carry the real names; positions follow the traced kerbs, so nothing stands on
// a carriageway or a mapped path. Everything is instanced and re-dealt around the camera.
import * as THREE from 'three';
import { Buf, cleanPolygon, hashId, inRing, isAirfield, rng, signedArea } from './city-util.js';
import { toGeometry } from './city-shared.js';
import { walk } from './city-street-field.js';
import { LAYOUT, UV, billow, blob, box, finish, tube, uvIn } from './city-props.js';
import { SIGNS, coverTexture, nameAtlas, signAtlas } from './city-street-tex.js';

const SOLID = { position: 3, normal: 3, color: 3 }, FACE = { position: 3, normal: 3, color: 3, uv: 2 };
const STEEL = [0.36, 0.365, 0.36], DARK = [0.05, 0.05, 0.052], CONCRETE = [0.42, 0.39, 0.34], WOOD = [0.23, 0.125, 0.065];
const geo = (layout, fn) => { const b = new Buf(layout); fn(b); return toGeometry(b); };

/** One InstancedMesh over a fixed list of { x, z, yaw, y?, s?, tint?, cell? }; only those in range are uploaded. */
class Scatter {
  constructor(name, geometry, material, items, { r0 = 0, r1 = 200, shadow = false, cells = false } = {}) {
    const n = items.length;
    this.r0 = r0 * r0; this.r1 = r1 * r1; this.n = n;
    this.pos = new Float32Array(n * 2); this.mats = new Float32Array(n * 16); this.tints = new Float32Array(n * 3).fill(1);
    this.cells = cells ? new Float32Array(n * 4) : null;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
    items.forEach((t, i) => {
      const s = t.s || [1, 1, 1];
      M.compose(P.set(t.x, t.y || 0, t.z), Q.setFromEuler(E.set(0, t.yaw || 0, 0)), S.set(s[0], s[1], s[2])).toArray(this.mats, i * 16);
      this.pos[i * 2] = t.x; this.pos[i * 2 + 1] = t.z;
      if (t.tint) this.tints.set(t.tint, i * 3);
      if (cells) this.cells.set(t.cell, i * 4);
    });
    const m = (this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n)));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3).fill(1), 3);
    if (cells) geometry.setAttribute('aCell', (this.attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4)));
    m.name = name; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.count = 0; m.visible = false;
  }
  place(x, z) {
    const m = this.mesh, a = m.instanceMatrix.array, c = m.instanceColor.array;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = this.pos[i * 2] - x, dz = this.pos[i * 2 + 1] - z, d = dx * dx + dz * dz;
      if (d < this.r0 || d >= this.r1) continue;
      for (let j = 0; j < 16; j++) a[k * 16 + j] = this.mats[i * 16 + j];
      for (let j = 0; j < 3; j++) c[k * 3 + j] = this.tints[i * 3 + j];
      if (this.cells) for (let j = 0; j < 4; j++) this.attr.array[k * 4 + j] = this.cells[i * 4 + j];
      k++;
    }
    m.count = k;
    if (this.attr) this.attr.needsUpdate = true;
    finish(m);
  }
}

// ------------------------------------------------------------------ sea balustrade

/** Balustrade modules along the open sea, on the land side. Computed first because the collider needs the walls. */
export function seaWall(city, surfaces) {
  const b = city.bounds, items = [], walls = [], L = 2.4, beaches = city.areas.filter((a) => a.kind === 'sand').map((a) => a.ring);
  for (const a of city.areas || []) {
    if (a.kind !== 'water') continue;
    const poly = cleanPolygon(a);
    if (!poly || signedArea(poly.ring) < 15000) continue;
    for (const ring of [poly.ring, ...poly.holes]) for (let i = 0, n = ring.length, carry = 0; i < n && items.length < 9000; i++) { // holes are islands
      const p = ring[i], q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l;
      for (; carry + L <= l; carry += L) {
        const x = p[0] + dx * (carry + L / 2) + dz * 0.45, z = p[1] + dz * (carry + L / 2) - dx * 0.45; // (dz,-dx) points to land
        if (x < b.minX + 4 || x > b.maxX - 4 || z < b.minZ + 4 || z > b.maxZ - 4) continue;
        const type = (o, u) => surfaces.surfaceAt(x + dz * o + dx * u, z - dx * o + dz * u).type;
        if ([type(0, 0), type(0, 1.2), type(0, -1.2)].some((t) => t === 'path' || t === 'asphalt' || t === 'water') || type(2, 0) === 'water') continue;
        if (beaches.some((s) => inRing(s, x, z) || inRing(s, x + dz * 4, z - dx * 4))) continue;
        items.push({ x, z, yaw: Math.atan2(-dz, dx) });
        const hx = dx * L / 2, hz = dz * L / 2, nx = dz * 0.14, nz = -dx * 0.14;
        walls.push({ ring: [[x - hx - nx, z - hz - nz], [x + hx - nx, z + hz - nz], [x + hx + nx, z + hz + nz], [x - hx + nx, z - hz + nz]] });
      }
      carry = Math.max(0, carry - l);
    }
  }
  return { items, walls };
}

const balustrade = (b) => {
  const W = [0.60, 0.575, 0.52];
  box(b, [0, 0.12, 0], [2.4, 0.26, 0.34], W);
  box(b, [0, 0.86, 0], [2.4, 0.11, 0.3], W);
  box(b, [-1.12, 0.5, 0], [0.24, 1.0, 0.3], W);
  box(b, [-1.12, 1.03, 0], [0.32, 0.07, 0.38], W);
  for (let i = 0; i < 7; i++) { const x = -0.82 + i * 0.29; tube(b, [x, 0.25, 0], [x, 0.5, 0], 0.04, 0.075, W, 5); tube(b, [x, 0.5, 0], [x, 0.81, 0], 0.075, 0.035, W, 5); }
};

// ------------------------------------------------------------------ models (local +z faces the user)

const bench = (b) => {
  for (const x of [-0.72, 0.72]) { box(b, [x, 0.21, 0.02], [0.07, 0.42, 0.42], DARK); box(b, [x, 0.62, -0.2], [0.06, 0.45, 0.06], DARK); }
  for (let i = 0; i < 4; i++) box(b, [0, 0.44, 0.2 - i * 0.125], [1.8, 0.04, 0.1], WOOD);
  for (let i = 0; i < 3; i++) box(b, [0, 0.58 + i * 0.125, -0.165 - i * 0.02], [1.8, 0.1, 0.035], WOOD);
};
const bin = (b) => {
  tube(b, [0, 0.05, 0], [0, 0.82, 0], 0.21, 0.24, [0.10, 0.15, 0.12], 10);
  tube(b, [0, 0.82, 0], [0, 0.9, 0], 0.26, 0.26, STEEL, 10); tube(b, [0, 0.9, 0], [0, 1.0, 0], 0.26, 0.05, STEEL, 10);
};
const bollard = (b) => {
  tube(b, [0, 0, 0], [0, 0.82, 0], 0.075, 0.07, STEEL, 8); tube(b, [0, 0.82, 0], [0, 0.9, 0], 0.07, 0.02, STEEL, 8);
  tube(b, [0, 0.62, 0], [0, 0.72, 0], 0.078, 0.078, [0.62, 0.42, 0.05], 8);
};
const shelter = (b) => {
  for (const x of [-1.75, 1.75]) for (const z of [-0.62, 0.5]) box(b, [x, 1.25, z], [0.09, 2.5, 0.09], DARK);
  box(b, [0, 2.55, 0], [4, 0.12, 1.6], [0.45, 0.45, 0.43]); box(b, [0, 2.47, 0], [3.8, 0.04, 1.4], [0.6, 0.6, 0.58]);
  box(b, [0, 1.3, -0.62], [3.4, 1.75, 0.025], [0.13, 0.19, 0.2]);
  box(b, [0, 0.45, -0.35], [2.4, 0.06, 0.36], STEEL); for (const x of [-0.9, 0.9]) box(b, [x, 0.22, -0.35], [0.06, 0.44, 0.3], DARK);
  box(b, [1.78, 1.3, -0.06], [0.06, 1.5, 0.9], [0.30, 0.33, 0.34]);
};
const fence = (b) => {
  for (const x of [-1, 1]) box(b, [x, 0.55, 0], [0.06, 1.1, 0.06], STEEL);
  for (const y of [0.18, 1.02]) box(b, [0, y, 0], [2, 0.045, 0.04], STEEL);
  for (let i = 0; i < 13; i++) box(b, [-0.86 + i * 0.143, 0.6, 0], [0.018, 0.82, 0.018], STEEL);
};

/** Signal: post with a mast arm reaching over the road (local -x). Lenses carry their colour index in uv.x. */
const signal = (b) => {
  const solid = (fn) => { const t = new Buf(SOLID); fn(t); const o = b.count; for (let i = 0; i < t.count; i++) b.v(t.data.position.slice(i * 3, i * 3 + 3), t.data.normal.slice(i * 3, i * 3 + 3), t.data.color.slice(i * 3, i * 3 + 3), [0, 0]); for (const k of t.index) b.index.push(k + o); };
  const GREY = [0.3, 0.305, 0.3];
  solid((t) => {
    tube(t, [0, 0, 0], [0, 0.3, 0], 0.2, 0.18, CONCRETE, 8); tube(t, [0, 0.3, 0], [0, 6.1, 0], 0.12, 0.09, GREY, 8);
    tube(t, [0, 5.9, 0], [-5.4, 6.3, 0], 0.08, 0.05, GREY, 6);
  });
  for (const [x, y] of [[-5, 5.75], [0.02, 2.9]]) {
    solid((t) => { box(t, [x, y, 0.13], [0.56, 1.24, 0.03], DARK); box(t, [x, y, 0.2], [0.34, 1.02, 0.2], DARK); });
    for (let k = 0; k < 3; k++) {
      const cy = y + 0.32 - k * 0.32, c = b.v([x, cy, 0.31], [0, 0, 1], [0, 0, 0], [k + 1, 0]);
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * 6.2832; b.v([x + Math.cos(a) * 0.115, cy + Math.sin(a) * 0.115, 0.31], [0, 0, 1], [0, 0, 0], [k + 1, 0]); if (i) b.tri(c, c + i, c + i + 1); }
      solid((t) => box(t, [x, cy + 0.135, 0.37], [0.26, 0.02, 0.14], DARK));
    }
  }
};

/** Red-light camera: a grey housing on a pole before the stop line, looking the way the traffic goes (local +z). */
const trafficCamera = (b) => {
  tube(b, [0, 0, 0], [0, 0.25, 0], 0.16, 0.15, CONCRETE, 8); tube(b, [0, 0.25, 0], [0, 3.1, 0], 0.075, 0.065, [0.42, 0.43, 0.43], 8);
  box(b, [0, 3.45, 0], [0.5, 0.72, 0.46], [0.62, 0.64, 0.65]); box(b, [0, 3.84, 0.03], [0.58, 0.05, 0.6], [0.3, 0.31, 0.32]);
  box(b, [0, 3.58, 0.235], [0.34, 0.26, 0.02], [0.02, 0.025, 0.03]); box(b, [0, 3.58, 0.25], [0.13, 0.13, 0.05], [0.10, 0.16, 0.22]);
  box(b, [0, 3.27, 0.235], [0.34, 0.2, 0.02], [0.95, 0.93, 0.82]);
  for (const s of [-1, 1]) box(b, [0.253 * s, 3.45, 0], [0.01, 0.16, 0.46], [0.95, 0.62, 0.03]); box(b, [0, 3.14, 0], [0.51, 0.07, 0.47], [0.95, 0.62, 0.03]);
};

/** Post with a flat face whose picture comes from an atlas cell; uv.x < 0 marks plain steel. */
const post = (w, h, y, H, both) => (b) => {
  const t = new Buf(SOLID); tube(t, [0, 0, 0], [0, H, 0], 0.035, 0.035, STEEL, 6);
  if (!both) { box(t, [0, y, 0.035], [w * 0.5, 0.04, 0.02], STEEL); }
  for (let i = 0; i < t.count; i++) b.v(t.data.position.slice(i * 3, i * 3 + 3), t.data.normal.slice(i * 3, i * 3 + 3), t.data.color.slice(i * 3, i * 3 + 3), [-1, 0]);
  b.index.push(...t.index);
  for (const s of [1, -1]) {
    const o = b.count, c = both || s > 0 ? [1, 1, 1] : [0.3, 0.3, 0.3]; // the back of a sign is bare metal in the sign's shape
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) b.v([(u - 0.5) * w * s, y + (v - 0.5) * h, 0.05 * (both ? s : 1) + 0.004 * s], [0, 0, s], c, [s < 0 && !both ? 1 - u + 2 : u, v]);
    b.tri(o, o + 1, o + 2); b.tri(o, o + 2, o + 3);
  }
};

function atlasMaterial(texture) {
  const m = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, alphaTest: 0.5 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCell;\nvarying float vPlain;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPlain = uv.x < -0.5 ? 1.0 : uv.x > 1.5 ? 2.0 : 0.0; vMapUv = aCell.xy + vec2(uv.x > 1.5 ? uv.x - 2.0 : max(uv.x, 0.0), uv.y) * aCell.zw;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPlain;')
      .replace('#include <map_fragment>', 'vec4 face = texture2D(map, vMapUv); if (vPlain < 0.5) diffuseColor *= face; else if (vPlain > 1.5) diffuseColor.a = face.a;')
      // Retro-reflective: signs stay readable at night.
      .replace('#include <emissivemap_fragment>', 'if (vPlain < 0.5) totalEmissiveRadiance += face.rgb * 0.05;');
  };
  return m;
}

function signalMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vLens;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLens = vec3(0.0);
        if (uv.x > 0.5) { // roads that cross get opposite halves of the cycle
          vec2 d = instanceMatrix[2].xz;
          float t = fract(uTime / 44.0 + (d.x * d.x - d.y * d.y + 0.6 * d.x * d.y > 0.0 ? 0.5 : 0.0));
          float show = t < 0.4 ? 3.0 : t < 0.46 ? 2.0 : 1.0;
          vec3 tint = uv.x < 1.5 ? vec3(1.0, 0.045, 0.02) : uv.x < 2.5 ? vec3(1.0, 0.42, 0.02) : vec3(0.03, 0.9, 0.45);
          vLens = tint * (abs(uv.x - show) < 0.5 ? 2.4 : 0.03);
        }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vLens;');
  };
  return m;
}

// ------------------------------------------------------------------ planting models

const card = (b, c, size, r, uv, color) => {
  const a = r() * 6.283, t = (r() - 0.5) * 1.6, u = [Math.cos(a), 0, Math.sin(a)], v = [-u[2] * Math.sin(t), Math.cos(t), u[0] * Math.sin(t)], o = b.count;
  for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.v([0, 1, 2].map((k) => c[k] + (u[k] * p + v[k] * q) * size), [c[0] * 0.2, 0.9, Math.sign(c[2]) * 0.45], color, uvIn(uv, (p + 1) / 2, (q + 1) / 2));
  b.tri(o, o + 1, o + 2); b.tri(o, o + 2, o + 3);
};
const boxUv = (b, c, s, color, uv) => { const t = new Buf(SOLID); box(t, c, s, color); const o = b.count; for (let i = 0; i < t.count; i++) { const p = t.data.position.slice(i * 3, i * 3 + 3), k = i & 3; b.v(p, t.data.normal.slice(i * 3, i * 3 + 3), p[1] < 0.1 ? color.map((v) => v * 0.5) : color, uvIn(uv, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0)); } for (const k of t.index) b.index.push(k + o); };
const hedge = (near) => (b) => {
  const r = rng(4), W = 0.62, H = 0.62;
  boxUv(b, [0, H / 2 - 0.02, 0], [1.56, H - 0.06, W - 0.1], [0.8, 0.85, 0.75], UV.solid);
  if (!near) { boxUv(b, [0, H - 0.03, 0], [1.56, 0.02, W], [1.1, 1.1, 1.05], UV.solid); return; }
  for (let i = 0; i < 58; i++) { // clipped top and two faces
    const f = i % 5, x = (r() - 0.5) * 1.5, c = f < 2 ? [x, H - 0.05, (r() - 0.5) * W] : [x, 0.12 + r() * (H - 0.18), (f === 4 ? 0 : f === 2 ? 1 : -1) * W * 0.46], s = 0.9 + r() * 0.35 + (f < 2 ? 0.2 : -0.25 + c[1] * 0.4);
    card(b, c, 0.09 + r() * 0.05, r, UV.leaves, [s * 0.8, s * 0.76, s * 0.8]);
  }
};
const flowers = (b) => {
  const r = rng(8), tint = [[1.5, 0.12, 0.62], [1.6, 1.5, 1.5], [1.7, 0.75, 0.05], [1.4, 0.1, 0.12]];
  for (let i = 0; i < 16; i++) card(b, [(r() - 0.5) * 1.45, 0.1 + r() * 0.05, (r() - 0.5) * 0.8], 0.15, r, UV.leaves, [0.9, 0.95, 0.8]);
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 1.45; card(b, [x, 0.2 + r() * 0.08, (r() - 0.5) * 0.8], 0.09 + r() * 0.03, r, UV.flower, tint[(Math.floor(r() * 1.4) + (x > 0.1 ? 2 : 0)) % 4]); }
};
const shrub = (b) => { const r = rng(12); blob(b, [0, 0.36, 0], [0.42, 0.34, 0.42], [0.8, 0.8, 0.75], UV.solid, 0); billow(b, [0, 0.38, 0], [0.62, 0.46, 0.62], 30, 0.17, r, 0.95); };

const blades = (n, h, w, spread, colors) => (b) => {
  const r = rng(n * 7);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, f = r() * 6.283, H = h * (0.6 + r() * 0.6), lean = (r() - 0.3) * H * 0.9, c = colors[Math.floor(r() * colors.length)], dx = Math.cos(f), dz = Math.sin(f);
    const o = b.v([x - dz * w, -0.005, z + dx * w], [0, 1, 0], c.map((v) => v * 0.45), [0, 0]);
    b.v([x + dz * w, -0.005, z - dx * w], [0, 1, 0], c.map((v) => v * 0.45), [0, 0]);
    b.v([x + dx * lean, H, z + dz * lean], [0, 1, 0], c, [0, 0]);
    b.tri(o, o + 1, o + 2);
  }
};
const stones = (b) => {
  const r = rng(6);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.OctahedronGeometry(1, 0), p = g.attributes.position, nrm = g.attributes.normal, R = 0.008 + Math.pow(r(), 2.5) * 0.026, x = (r() - 0.5) * 0.9, z = (r() - 0.5) * 0.9, k = 0.75 + r() * 0.5;
    for (let j = 0; j < p.count; j++) { b.v([x + p.getX(j) * R * (0.8 + 0.5 * k), R * 0.4 + p.getY(j) * R * 0.65, z + p.getZ(j) * R], [nrm.getX(j), nrm.getY(j), nrm.getZ(j)], [0.52 * k, 0.44 * k, 0.34 * k], [0, 0]); if (j % 3 === 2) b.tri(b.count - 3, b.count - 2, b.count - 1); }
    g.dispose();
  }
};

// ------------------------------------------------------------------ layout

export function buildFurniture(city, uniforms, foliage, { surfaces, field, collider, signals, gives, wall }, high) {
  const sets = [], posts = [], sorted = { bench: [], bin: [], bollard: [], shelter: [], fence: [], hedge: [], flowers: [], shrub: [], signal: [], camera: [], sign: [], name: [] }, lights = [];
  const taken = new Map();
  const clash = (x, z, R) => { // rough spacing between unrelated objects
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of taken.get((cx + i) * 100003 + cz + j) || []) if (Math.hypot(p[0] - x, p[1] - z) < R) return true;
    const k = cx * 100003 + cz;
    if (!taken.has(k)) taken.set(k, []);
    taken.get(k).push([x, z]);
    return false;
  };
  const open = (x, z, r = 0.4) => field.at(x, z) > r && !collider.blocked(x, z, r) && surfaces.surfaceAt(x, z).type !== 'path' && surfaces.surfaceAt(x, z).type !== 'asphalt' && surfaces.areaAt(x, z) !== 'water';
  const facing = (c) => Math.atan2(-c.nx, -c.nz); // local +z towards the road

  // --- junctions
  for (const s of signals) {
    const x = s.x - s.dz * 0.75 - s.dx * 0.6, z = s.z + s.dx * 0.75 - s.dz * 0.6;
    if (field.at(x, z) < 0.25 || collider.blocked(x, z, 0.3) || clash(x, z, 5)) continue;
    sorted.signal.push({ x, z, yaw: Math.atan2(-s.dx, -s.dz), s: [Math.min(1.25, Math.max(0.62, s.half / 6)), 1, 1] });
    posts.push([x, z, 0.16]);
    // Its camera stands on the same side, a little before the stop line.
    const lit = { x: s.x, z: s.z, dx: s.dx, dz: s.dz, half: s.half, oneway: s.oneway, camera: null }; lights.push(lit);
    for (const [back, side] of [[8, 0.9], [11, 0.9], [6, 1.3], [14, 0.9], [18, 1.2], [4, 0.9], [24, 1]]) {
      const cx = s.x - s.dz * side - s.dx * back, cz = s.z + s.dx * side - s.dz * back; if (!open(cx, cz, 0.22) || clash(cx, cz, 1.1)) continue;
      sorted.camera.push({ x: cx, z: cz, y: field.heightAt(cx, cz), yaw: Math.atan2(s.dx, s.dz) }); posts.push([cx, cz, 0.12]); lit.camera = [cx, cz]; break;
    }
  }
  const cell = (k) => [(k % 4) / 4, k < 4 ? 0.5 : 0, 0.25, 0.5];
  const sign = (x, z, dx, dz, k) => { if (open(x, z, 0.25) && !clash(x, z, 1.6)) sorted.sign.push({ x, z, y: field.heightAt(x, z), yaw: Math.atan2(-dx, -dz), cell: cell(k) }); };
  for (const g of gives) sign(g.x - g.dz * 0.55, g.z + g.dx * 0.55, g.dx, g.dz, SIGNS.giveway);
  for (const c of field.crossings) for (const [p, s] of [[c.a, -1], [c.b, 1]]) {
    const x = p[0] + c.ux * s * 0.6, z = p[1] + c.uz * s * 0.6;
    // Each side warns the traffic nearest to it, which keeps right.
    const dx = c.uz * s, dz = -c.ux * s;
    sign(x - dx * (c.half + 1.2), z - dz * (c.half + 1.2), dx, dz, SIGNS.crossing);
  }

  // --- real street names, on blue plates near both ends of each named road
  const names = new Map(), spotsOf = new Map();
  surfaces.roads.forEach((r) => {
    if (r.path || !r.name || r.pts.length < 2) return;
    const put = (p, q) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l;
      for (const back of [9, 14, 6, 20]) for (const o of [1, -1]) {
        if (back > l * 0.9) continue;
        const x = p[0] + dx * back - dz * o * (r.half + 0.75), z = p[1] + dz * back + dx * o * (r.half + 0.75), list = spotsOf.get(r.name) || [];
        if (list.some((s) => Math.hypot(s[0] - x, s[1] - z) < 75)) return;
        if (field.at(x, z) < 0.45 || !open(x, z, 0.3) || clash(x, z, 1.4)) continue;
        if (!names.has(r.name)) { if (names.size >= 60) return; names.set(r.name, { en: r.name, ar: r.nameAr, i: names.size }); }
        list.push([x, z]); spotsOf.set(r.name, list);
        sorted.name.push({ x, z, y: field.heightAt(x, z), yaw: Math.atan2(dx, dz), i: names.get(r.name).i });
        return;
      }
    };
    put(r.pts[0], r.pts[1]); put(r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]);
  });

  // --- along the kerbs
  const turf = new Map();
  for (const line of field.lines) {
    let nextSign = 60, nextShelter = 90, nextBin = 40, wasDrop = false;
    const seed = hashId(`${line[0].x.toFixed(0)},${line[0].z.toFixed(0)}`);
    line.forEach((c, i) => {
      const prev = line[i - 1];
      const at = (o) => [c.x + c.nx * o, c.z + c.nz * o];
      if (c.rank >= 3 && !c.link && c.s > nextSign) {
        const [x, z] = at(0.5); nextSign = c.s + 130 + (seed % 40);
        sign(x, z, -c.tx, -c.tz, c.rank >= 4 && (seed + i) % 2 ? SIGNS.speed : c.median ? SIGNS.keep : SIGNS.nostop); // road is on the left of the contour, so its traffic runs the other way
      }
      if (c.rank >= 3 && !c.median && c.room > 5 && c.drop === 0) {
        if (c.s > nextShelter && !c.link) {
          const [x, z] = at(c.w - 0.55);
          if (open(x, z, 1.6) && !collider.blocked(x, z, 2.3) && !clash(x, z, 6)) {
            const yaw = facing(c); sorted.shelter.push({ x, z, y: field.heightAt(x, z) - 0.01, yaw }); nextShelter = c.s + 260;
            for (const u of [-1.75, 0, 1.75]) posts.push([x + Math.cos(yaw) * u - Math.sin(yaw) * 0.6, z - Math.sin(yaw) * u - Math.cos(yaw) * 0.6, 0.12]);
            const [bx, bz] = [x + c.tx * 2.9, z + c.tz * 2.9]; if (open(bx, bz)) sorted.bin.push({ x: bx, z: bz, y: field.heightAt(bx, bz) });
          }
        } else if (c.s > nextBin) { const [x, z] = at(c.w - 0.4); if (open(x, z) && !clash(x, z, 2.5)) { sorted.bin.push({ x, z, y: field.heightAt(x, z) }); nextBin = c.s + 110; } }
      }
      // Bollards guard both shoulders of a dropped crossing.
      if (prev && (c.drop > 0.35) !== wasDrop && c.w > 1) {
        const [x, z] = at(0.45); if (open(x, z, 0.3) && !clash(x, z, 1)) sorted.bollard.push({ x, z, y: field.heightAt(x, z) });
      }
      wasDrop = c.drop > 0.35;
      if (!prev) return;
      // Pedestrian fence down narrow central islands
      const len = c.s - prev.s;
      if (c.median && prev.median && c.rank >= 4 && c.room > 0.5 && c.room < 2.4 && prev.drop + c.drop === 0 && len > 1.2) for (let k = 0, n = Math.round(len / 2) || 1; k < n; k++) {
        const t = (k + 0.5) / n, o = prev.room + (c.room - prev.room) * t, x = prev.x + (c.x - prev.x) * t + c.nx * o, z = prev.z + (c.z - prev.z) * t + c.nz * o;
        if (!clash(x, z, len / n * 0.8)) sorted.fence.push({ x, z, s: [len / n / 2.05, 1, 1], y: field.heightAt(x, z) - 0.02, yaw: Math.atan2(-c.tz, c.tx) });
      }
      // Planting on the verge, in runs of about 26 m
      if (!(c.verge > 0 && prev.verge > 0)) return;
      const mx = (c.x + prev.x) / 2 + c.nx * (c.w + c.verge / 2), mz = (c.z + prev.z) / 2 + c.nz * (c.w + c.verge / 2), key = `${Math.floor(mx / 8)},${Math.floor(mz / 8)}`;
      if (!turf.has(key)) turf.set(key, []);
      turf.get(key).push([prev, c]);
      const run = Math.floor(c.s / 26), pick = rng(seed + run * 77), kind = pick(), tone = 0.85 + pick() * 0.3, bloom = pick() < 0.35;
      for (let s = 0.75; s <= len - 0.2; s += 1.5) {
        const t = s / len, wv = Math.min(prev.verge, c.verge), o = c.w + Math.min(0.7, wv * 0.5), yaw = Math.atan2(-(c.z - prev.z), c.x - prev.x);
        const px = (q) => prev.x + (c.x - prev.x) * t + c.nx * q, pz = (q) => prev.z + (c.z - prev.z) * t + c.nz * q, x = px(o), z = pz(o);
        if (wv < 0.9 || !open(x, z, 0.45) || clash(x, z, 1.1)) continue;
        const v = tone * (0.92 + ((i * 7 + s * 3) % 5) * 0.035);
        if (kind < 0.5) sorted.hedge.push({ x, z, yaw, s: [1.03, 0.85 + v * 0.15, 1], tint: [v, v, v * 0.92] });
        else if (kind < 0.68) { sorted.flowers.push({ x, z, yaw, tint: [1, 1, 1] }); if (wv > 2) sorted.hedge.push({ x: px(o + 1), z: pz(o + 1), yaw, tint: [v, v, v] }); }
        else if (kind < 0.86 && Math.round(s / 1.5) % 2) sorted.shrub.push({ x, z, yaw: s * 9 + i, s: [v * 1.05, v * (0.9 + (i % 3) * 0.12), v * 1.05], tint: bloom ? [2.3, 0.4, 3.4] : [v, v, v * 0.9] });
      }
    });
  }

  // --- benches along walking paths, with the odd bin
  for (const r of surfaces.roads) {
    if (!r.path || r.pts.length < 2 || r.kind === 'steps' || isAirfield(r)) continue;
    let side = 1, n = 0;
    walk(r.pts, 1, (x, z, dx, dz, s) => {
      if (Math.round(s) % 38 !== 19) return;
      side = -side;
      const o = r.half + 0.65, bx = x - dz * o * side, bz = z + dx * o * side;
      if (field.at(bx, bz) < 3 || !open(bx, bz, 0.7) || clash(bx, bz, 5)) return;
      sorted.bench.push({ x: bx, z: bz, yaw: Math.atan2(dz * side, -dx * side) });
      if (n++ % 2) { const ex = bx + dx * 1.5, ez = bz + dz * 1.5; if (open(ex, ez)) sorted.bin.push({ x: ex, z: ez }); }
    });
  }

  // --- meshes
  const metal = new THREE.MeshLambertMaterial({ vertexColors: true });
  const near = high ? 1 : 0.55;
  const add = (name, items, geometry, material, o) => {
    if (!items.length) { geometry.dispose(); return; }
    sets.push(new Scatter(name, geometry, material, items, { ...o, r1: o.r1 * near, shadow: o.shadow && high }));
  };
  add('balustrade', wall.items, geo(SOLID, balustrade), metal, { r1: 330 });
  add('benches', sorted.bench, geo(SOLID, bench), metal, { r1: 150, shadow: true });
  add('bins', sorted.bin, geo(SOLID, bin), metal, { r1: 130 });
  add('bollards', sorted.bollard, geo(SOLID, bollard), metal, { r1: 110 });
  add('shelters', sorted.shelter, geo(SOLID, shelter), metal, { r1: 320, shadow: true });
  add('fences', sorted.fence, geo(SOLID, fence), metal, { r1: 110 });
  add('signals', sorted.signal, geo(FACE, signal), signalMaterial(uniforms), { r1: 420, shadow: true });
  add('cameras', sorted.camera, geo(SOLID, trafficCamera), metal, { r1: 300, shadow: true });
  add('signs', sorted.sign, geo(FACE, post(0.68, 0.68, 2.45, 2.75, false)), atlasMaterial(signAtlas()), { r1: 190, cells: true });
  if (names.size) {
    const atlas = nameAtlas([...names.values()]);
    for (const t of sorted.name) t.cell = atlas.cells[t.i];
    add('street-names', sorted.name, geo(FACE, post(1.36, 0.34, 2.6, 2.78, true)), atlasMaterial(atlas.texture), { r1: 170, cells: true });
  }
  add('hedges', sorted.hedge, geo(LAYOUT, hedge(true)), foliage, { r1: high ? 62 : 45, shadow: true });
  add('hedges-far', sorted.hedge, geo(LAYOUT, hedge(false)), foliage, { r0: (high ? 62 : 45) * near, r1: 330 });
  add('flowers', sorted.flowers, geo(LAYOUT, flowers), foliage, { r1: 110 });
  add('shrubs', sorted.shrub, geo(LAYOUT, shrub), foliage, { r1: 170, shadow: true });

  const close = closeUps(uniforms, surfaces, field, collider, turf, high);
  return {
    meshes: [...sets.map((s) => s.mesh), ...close.meshes],
    place(x, z) { for (const s of sets) s.place(x, z); },
    placeClose: close.place, posts, lights,
    counts: Object.fromEntries(Object.entries(sorted).map(([k, v]) => [k, v.length])),
  };
}

// ------------------------------------------------------------------ grass, stones and dry tufts underfoot

/** Generated in 8 m chunks on demand and cached; only what is within a few metres of the camera is drawn. */
function closeUps(uniforms, surfaces, field, collider, turf, high) {
  const C = 8, R = high ? 17 : 8, RS = high ? 34 : 16, STEP = high ? 0.3 : 0.45;
  // Blades shrink into the ground at the edge of their range and are lit from above whichever side shows.
  const bladeMaterial = (reach) => {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.uReach = { value: reach }; s.uniforms.uTime = uniforms.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uReach, uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float away = distance(cameraPosition.xz, instanceMatrix[3].xz);
        transformed *= 1.0 - smoothstep(uReach * 0.55, uReach, away);
        transformed.x += transformed.y * 0.25 * sin(uTime * 2.1 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z);`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return material;
  };
  const inst = (g, m, max, name) => {
    const k = new THREE.InstancedMesh(g, m, max);
    k.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    k.frustumCulled = false; k.receiveShadow = true; k.count = 0; k.visible = false; k.name = name;
    return k;
  };
  const GREEN = [[0.105, 0.155, 0.035], [0.13, 0.185, 0.045], [0.085, 0.13, 0.03], [0.17, 0.19, 0.06]], STRAW = [[0.50, 0.41, 0.23], [0.42, 0.34, 0.18], [0.30, 0.29, 0.13]];
  const kinds = [
    { mesh: inst(geo(FACE, blades(high ? 9 : 6, 0.075, 0.0055, 0.2, GREEN)), bladeMaterial(R), high ? 14000 : 2500, 'grass'), R },
    { mesh: inst(geo(FACE, stones), new THREE.MeshLambertMaterial({ vertexColors: true }), high ? 2600 : 500, 'stones'), R: RS },
    { mesh: inst(geo(FACE, blades(30, 0.17, 0.004, 0.11, STRAW)), bladeMaterial(RS * 1.4), high ? 500 : 120, 'dry-tufts'), R: RS * 1.4 },
  ];
  const cache = new Map(), EMPTY = [[], [], []];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  let budget = 0, pending = false; // new chunks allowed per call, so that riding fast never stalls a frame
  function chunk(cx, cz) {
    const key = `${cx},${cz}`;
    let c = cache.get(key);
    if (c) return c;
    if (budget-- <= 0) { pending = true; return EMPTY; }
    if (cache.size > 500) cache.clear();
    c = [[], [], []];
    const r = rng(hashId(key));
    const put = (k, x, z, s, v, y = 0) => { M.compose(P.set(x, y, z), Q.setFromAxisAngle(UPV, r() * 6.283), S.set(s, s, s)); c[k].push(...M.elements, v, v, v); };
    for (let i = 0; i < C; i += STEP) for (let j = 0; j < C; j += STEP) {
      const x = cx * C + i + r() * STEP, z = cz * C + j + r() * STEP, dice = r();
      if (surfaces.areaAt(x, z) === 'grass') { if (surfaces.surfaceAt(x, z).type === 'grass' && field.at(x, z) > 0.3) put(0, x, z, 0.75 + r() * 0.6, 0.75 + r() * 0.5); }
      else if (dice < 0.05 && surfaces.surfaceAt(x, z).type === 'sand' && !collider.blocked(x, z, 0.3)) put(dice < 0.0045 ? 2 : 1, x, z, 0.6 + r() * 0.9, 0.8 + r() * 0.4);
    }
    for (const [a, b] of turf.get(key) || []) { // planted verges
      const len = b.s - a.s, w = Math.min(a.verge, b.verge), n = Math.round((len * w) / (STEP * STEP));
      for (let i = 0; i < n; i++) { const t = r(), o = b.w + 0.38 + r() * Math.max(0, w - 0.4); put(0, a.x + (b.x - a.x) * t + (a.nx + (b.nx - a.nx) * t) * o, a.z + (b.z - a.z) * t + (a.nz + (b.nz - a.nz) * t) * o, 0.75 + r() * 0.6, 0.75 + r() * 0.5); }
    }
    c = c.map((v) => Float32Array.from(v));
    cache.set(key, c);
    return c;
  }
  let lx = Infinity, lz = Infinity, ready = false;
  function place(x, z) {
    const moved = Math.hypot(x - lx, z - lz);
    if (ready && moved < 2 && !pending) return;
    budget = ready && moved < 30 ? 2 : Infinity; // fill everything at once after a jump
    ready = true; pending = false; lx = x; lz = z;
    kinds.forEach(({ mesh, R: reach }, k) => {
      const a = mesh.instanceMatrix.array, col = mesh.instanceColor.array, max = mesh.instanceMatrix.count, lim = (reach + 2) ** 2;
      let n = 0;
      for (let cz = Math.floor((z - reach) / C); cz <= Math.floor((z + reach) / C); cz++) for (let cx = Math.floor((x - reach) / C); cx <= Math.floor((x + reach) / C); cx++) {
        const v = chunk(cx, cz)[k];
        for (let i = 0; i < v.length && n < max; i += 19) {
          if ((v[i + 12] - x) ** 2 + (v[i + 14] - z) ** 2 > lim) continue;
          for (let j = 0; j < 16; j++) a[n * 16 + j] = v[i + j];
          col[n * 3] = v[i + 16]; col[n * 3 + 1] = v[i + 17]; col[n * 3 + 2] = v[i + 18]; n++;
        }
      }
      mesh.count = n;
      finish(mesh);
    });
  }
  return { meshes: kinds.map((k) => k.mesh), place };
}

// ------------------------------------------------------------------ iron covers

/** Manholes in the lanes and slotted gullies along the kerb, as one flat painted mesh. */
export function coversMesh(surfaces, field, order) {
  const b = new Buf(FACE), r = rng(44);
  const quad = (x, z, dx, dz, hl, hw, cell) => {
    const o = b.count;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.v([x + dx * hl * u - dz * hw * v, 0, z + dz * hl * u + dx * hw * v], [0, 1, 0], [1, 1, 1], [cell * 0.5 + (u + 1) / 4, (v + 1) / 2]);
    b.tri(o, o + 2, o + 1); b.tri(o, o + 3, o + 2);
  };
  for (const road of surfaces.roads) {
    if (road.path || road.pts.length < 2) continue;
    let next = 12 + r() * 40;
    walk(road.pts, 1, (x, z, dx, dz, s) => {
      if (s < next) return;
      next = s + 35 + r() * 45;
      const o = (r() - 0.5) * road.half * 1.3; quad(x - dz * o, z + dx * o, dx, dz, 0.42, 0.42, 0);
    });
  }
  for (const line of field.lines) {
    let next = 8;
    for (const c of line) if (c.s > next && c.drop === 0) { next = c.s + 32; quad(c.x - c.nx * 0.26, c.z - c.nz * 0.26, c.tx, c.tz, 0.34, 0.2, 1); }
  }
  if (!b.index.length) return null;
  const m = new THREE.Mesh(toGeometry(b), new THREE.MeshLambertMaterial({ map: coverTexture(), alphaTest: 0.5, depthWrite: false }));
  m.renderOrder = order; m.name = 'covers'; m.receiveShadow = true;
  return m;
}
