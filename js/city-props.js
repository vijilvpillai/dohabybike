// Instanced things: date palms, broadleaf trees and street lamps. Exports the foliage kit for hedges and shrubs.
// Each tree species has a detailed and a cheap geometry; update() deals every tree to one of
// them by distance, so 5000 trees cost about as much as a few hundred.
import * as THREE from 'three';
import { Buf, hashId, rng } from './city-util.js';
import { toGeometry } from './city-shared.js';

export const LAYOUT = { position: 3, normal: 3, color: 3, uv: 2 };
const PALM_H = 8, BROAD_H = 7; // heights the unit geometries are modelled at

// ---------------------------------------------------------------------- trees

export function buildTrees(city, material, high) {
  const list = (city.trees || []).filter((t) => Number.isFinite(t.x) && Number.isFinite(t.z));
  if (!list.length) return { meshes: [], place() {}, count: 0 };
  const nearR = high ? 85 : 45, farR = high ? 1100 : 500;
  const species = ['palm', 'broad'].map((kind) => {
    const trees = list.filter((t) => (t.kind === 'palm') === (kind === 'palm'));
    const n = trees.length, xz = new Float32Array(n * 2), mats = new Float32Array(n * 16), tints = new Float32Array(n * 3);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
    trees.forEach((t, i) => {
      const r = rng(hashId(`${t.x.toFixed(1)},${t.z.toFixed(1)}`));
      const h = Number.isFinite(t.height) && t.height > 0 ? Math.min(t.height, 30) : kind === 'palm' ? 8 : 6;
      const sy = (h / (kind === 'palm' ? PALM_H : BROAD_H)) * (0.88 + r() * 0.24);
      // Crowns should not balloon on tall trunks, so width grows more slowly than height.
      const sx = Math.sqrt(sy) * (0.88 + r() * 0.24);
      E.set((r() - 0.5) * 0.1, r() * Math.PI * 2, (r() - 0.5) * 0.1);
      M.compose(P.set(t.x, 0, t.z), Q.setFromEuler(E), S.set(sx, sy, sx)).toArray(mats, i * 16);
      C.setHSL(0.14 + r() * 0.12, 0.1 + r() * 0.22, 0.7 + r() * 0.24).toArray(tints, i * 3);
      xz[i * 2] = t.x; xz[i * 2 + 1] = t.z;
    });
    const mesh = (geometry, shadow) => {
      const m = new THREE.InstancedMesh(geometry, material, Math.max(n, 1));
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(n, 1) * 3), 3);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; // instances surround the camera by construction
      m.castShadow = shadow; m.receiveShadow = false; m.count = 0; m.visible = false;
      m.name = `trees-${kind}-${shadow ? 'near' : 'far'}`;
      return m;
    };
    const make = kind === 'palm' ? palmGeometry : broadGeometry;
    return { n, xz, mats, tints, near: mesh(make(true), true), far: mesh(make(false), false) };
  });

  const put = (s, i, m) => {
    const k = m.count++, a = m.instanceMatrix.array, c = m.instanceColor.array;
    for (let j = 0; j < 16; j++) a[k * 16 + j] = s.mats[i * 16 + j];
    for (let j = 0; j < 3; j++) c[k * 3 + j] = s.tints[i * 3 + j];
  };
  function place(x, z) {
    for (const s of species) {
      s.near.count = s.far.count = 0;
      for (let i = 0; i < s.n; i++) {
        const dx = s.xz[i * 2] - x, dz = s.xz[i * 2 + 1] - z, d = dx * dx + dz * dz;
        if (d < nearR * nearR) put(s, i, s.near); else if (d < farR * farR) put(s, i, s.far);
      }
      finish(s.near); finish(s.far);
    }
  }
  return { meshes: species.flatMap((s) => [s.near, s.far]), place, count: list.length };
}

/** Upload only the instances in use. */
export function finish(m) {
  m.visible = m.count > 0;
  for (const a of [m.instanceMatrix, m.instanceColor]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, m.count * a.itemSize);
    a.needsUpdate = true;
  }
}

/** Atlas cells in uv (rows from the top of the canvas): frond, leaf clump, bark, solid leaf, blossom. */
export const UV = { frond: [0, 0, 1, 0.3], leaves: [0, 0.32, 0.5, 0.82], bark: [0.52, 0.32, 0.98, 0.82], solid: [0.1, 0.88, 0.8, 0.98], flower: [0.868, 0.866, 0.996, 0.996] };
export const uvIn = (c, u, v) => [c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v];

function foliageTexture() {
  const N = 512, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(5);
  // Date-palm frond: many narrow, stiff leaflets swept towards the tip, grey-green, on a pale rib.
  for (let i = 0; i < 150; i++) {
    const x = 18 + i * 3.15, t = i / 149, len = 72 * Math.min(1, 0.25 + t * 5) * Math.sqrt(1.03 - t * 0.9);
    for (const s of [-1, 1]) {
      const l = len * (0.86 + r() * 0.18), sweep = 24 + r() * 16;
      g.strokeStyle = `hsl(${76 + r() * 20} ${20 + r() * 14}% ${27 + r() * 22}%)`;
      g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(x, 77); g.quadraticCurveTo(x + sweep * 0.5, 77 + s * l * 0.55, Math.min(x + sweep, 508), 77 + s * l); g.stroke();
    }
  }
  g.strokeStyle = '#a09a62'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, 77); g.lineTo(480, 77); g.stroke();
  // Leaf clump: sprigs of small leaves, ragged at the rim, darker inside.
  for (let i = 0; i < 900; i++) {
    const a = r() * 6.283, d = Math.pow(r(), 0.8) * 122, x = 128 + Math.cos(a) * d, y = 292 + Math.sin(a) * d;
    g.fillStyle = `hsl(${74 + r() * 30} ${28 + r() * 20}% ${17 + (d / 116) * 12 + r() * 20}%)`;
    g.beginPath(); g.ellipse(x, y, 5.5 + r() * 3, 2.4 + r(), r() * 6.283, 0, 6.283); g.fill();
  }
  // Bark: overlapping cut leaf bases.
  g.fillStyle = '#7b6148'; g.fillRect(258, 160, 254, 264);
  for (let row = 0; row < 24; row++) for (let i = -1; i < 9; i++) {
    const x = 258 + i * 32 + (row % 2) * 16, y = 160 + row * 11;
    g.fillStyle = `hsl(${27 + r() * 8} ${24 + r() * 10}% ${30 + r() * 22}%)`;
    g.beginPath(); g.moveTo(Math.max(x, 258), y); g.lineTo(x + 30, y); g.lineTo(x + 15, y + 13); g.fill();
  }
  // Opaque dark leaf mass for the inside of crowns.
  g.fillStyle = '#4c5c2c'; g.fillRect(0, 436, N, 76);
  for (let i = 0; i < 500; i++) { g.fillStyle = `hsl(${76 + r() * 20} 36% ${14 + r() * 18}%)`; g.fillRect(r() * N, 438 + r() * 70, 9, 4); }
  g.clearRect(438, 438, 74, 74);
  for (let i = 0; i < 26; i++) { // white blossoms, tinted per vertex
    const x = 449 + r() * 52, y = 449 + r() * 52;
    for (let k = 0; k < 5; k++) { g.fillStyle = `hsl(40 10% ${74 + r() * 24}%)`; g.beginPath(); g.arc(x + Math.cos(k * 1.257) * 3.6, y + Math.sin(k * 1.257) * 3.6, 2.9, 0, 6.3); g.fill(); }
    g.fillStyle = '#c9b45a'; g.beginPath(); g.arc(x, y, 1.7, 0, 6.3); g.fill();
  }

  // Fully transparent texels are black; make them leaf green so mipmaps do not get dark fringes.
  const px = g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 8) { px[i] = 92; px[i + 1] = 104; px[i + 2] = 52; }
  const t = new THREE.DataTexture(new Uint8Array(px.buffer), N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function foliageMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ map: foliageTexture(), vertexColors: true, alphaTest: 0.32, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float sway = max(position.y - 2.0, 0.0);
        float ph = uTime * 1.3 + instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.09;
        transformed.xz += sway * 0.012 * vec2(sin(ph), cos(ph * 0.8));
        transformed.y += length(position.xz) * 0.03 * sin(ph * 1.9 + position.x * 1.5 + position.z);`);
    // Mipmaps thin out leaves in the distance; give the alpha back.
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 texel = fwidth(vMapUv) * 512.0;
      diffuseColor.a *= 1.0 + 0.35 * max(0.0, log2(max(texel.x, texel.y)));`);
    // Leaf normals already point out of the crown; do not flip them on back faces.
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return m;
}

/** Tapered, gently curved trunk. Returns the centre line function. */
function trunk(buf, height, r0, r1, bend, rings, sides, color) {
  const at = (t) => [bend * t * t, height * t, 0];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, c = at(t), r = r0 + (r1 - r0) * Math.pow(t, 0.6);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      const id = buf.v([c[0] + x * r, c[1], c[2] + z * r], [x, 0, z], color, uvIn(UV.bark, k / sides, t));
      if (i && k) { const p = id - sides - 1; buf.tri(p - 1, id - 1, p); buf.tri(p, id - 1, id); }
    }
  }
  return at;
}

function palmGeometry(near) {
  const buf = new Buf(LAYOUT), r = rng(11);
  // Trunk: stubby rings of cut leaf bases, swelling into the crown.
  const H = 6.3, bend = 0.4, rings = near ? 22 : 3, sides = near ? 9 : 5, axis = (t) => [bend * t * t, H * t, 0];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, c = axis(t), foot = Math.exp(-t * 14) * 0.12, crown = Math.max(0, t - 0.86) * 0.9;
    const rad = 0.2 + foot + crown + (near && i % 2 ? 0.035 : 0);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides + (i % 4) * 0.06) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), s = 0.75 + (i % 2) * 0.35;
      const id = buf.v([c[0] + x * rad, c[1], c[2] + z * rad], [x, i % 2 ? 0.45 : -0.2, z], [s, s * 0.93, s * 0.86], uvIn(UV.bark, k / sides, (t * 3) % 1));
      if (i && k) { const p = id - sides - 1; buf.tri(p - 1, id - 1, p); buf.tri(p, id - 1, id); }
    }
  }
  const top = axis(1), n = near ? 46 : 16, segs = near ? 5 : 3;
  for (let i = 0; i < n; i++) {
    // Golden-angle spiral: young fronds stand up in the middle, old ones hang and dry out.
    const t = (i + 0.5) / n, yaw = i * 2.39996 + r() * 0.35, len = (2.75 + r() * 0.75) * (0.72 + 0.4 * Math.sin(Math.min(1, t * 1.6) * 1.57));
    const old = t > 0.88, width = (near ? 0.5 : 0.8) * (old ? 0.6 : 1), arc = 1.35 + r() * 0.6 - t * 0.35;
    let pitch = 1.38 - t * 1.75 + (r() - 0.5) * 0.25;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), shade = 0.66 + 0.52 * (1 - t) * (0.85 + r() * 0.3), twist = (r() - 0.5) * 0.7;
    const color = old ? [1.15, 0.86, 0.55] : [shade * (1 + r() * 0.12), shade * 1.02, shade * 0.95];
    let out = 0.12 + (near ? 0.05 : 0), y = top[1] - 0.15 + (1 - t) * 0.25, prev = -1;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs, sp = Math.sin(pitch), cp = Math.cos(pitch), c = [top[0] + cy * out, y, sy * out];
      const N = [cy * (0.4 - sp * 0.5), 0.8, sy * (0.4 - sp * 0.5)], nl = Math.hypot(...N), nn = N.map((v) => v / nl);
      const w = width * (0.75 + 0.45 * Math.sin(u * 2.6)), droop = w * 0.55, tilt = twist * w * u; // leaflets hang from the rib in a V
      const L = buf.v([c[0] - sy * w, c[1] - droop + tilt, c[2] + cy * w], nn, color, uvIn(UV.frond, u, 0));
      buf.v(c, nn, color, uvIn(UV.frond, u, 0.5));
      buf.v([c[0] + sy * w, c[1] - droop - tilt, c[2] - cy * w], nn, color, uvIn(UV.frond, u, 1));
      if (prev >= 0) for (let k = 0; k < 2; k++) { buf.tri(prev + k, L + k, prev + k + 1); buf.tri(prev + k + 1, L + k, L + k + 1); }
      prev = L;
      out += (cp * len) / segs; y += (sp * len) / segs;
      pitch -= arc / segs;
    }
  }
  if (near) for (let i = 0; i < 6; i++) { // bunches of dates on arching stalks
    const a = i * 1.05 + 0.4, d = 0.62 + r() * 0.2, x = top[0] + Math.cos(a) * d, z = Math.sin(a) * d, y = top[1] - 0.55 - r() * 0.3;
    blob(buf, [x, y, z], [0.15, 0.34, 0.15], [1.9 + r() * 0.5, 0.85 + r() * 0.3, 0.3], UV.bark, 0);
    blob(buf, [top[0] + Math.cos(a) * d * 0.6, y + 0.42, Math.sin(a) * d * 0.6], [0.2, 0.03, 0.05], [2, 1.6, 0.8], UV.bark, 0);
  }
  return toGeometry(buf);
}

/** Squashed icosahedron, for crown cores and fruit. */
export function blob(buf, c, R, color, uv, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], s = 0.72 + 0.28 * v[1];
    buf.v([c[0] + v[0] * R[0], c[1] + v[1] * R[1], c[2] + v[2] * R[2]], v, color.map((q) => q * s), uvIn(uv, 0.5 + v[0] * 0.5, 0.5 + v[2] * 0.5));
    if (i % 3 === 2) buf.tri(buf.count - 3, buf.count - 2, buf.count - 1);
  }
  g.dispose();
}

/** Leaf-clump cards wrapped round an ellipsoid: a billow of foliage. */
export function billow(buf, c, R, n, size, r, tone = 1) {
  for (let i = 0; i < n; i++) {
    const y = 1 - (1.75 * (i + 0.5)) / n, a = i * 2.39996 + r(), q = Math.sqrt(Math.max(0, 1 - y * y)), N = [Math.cos(a) * q, y, Math.sin(a) * q];
    const lump = 0.72 + r() * 0.3, p = [0, 1, 2].map((k) => c[k] + N[k] * R[k] * lump), e0 = size * (0.75 + r() * 0.5), spin = r() * 6.283;
    const tx = [-N[2] / (q || 1), 0, N[0] / (q || 1)], ty = [N[1] * tx[2], N[2] * tx[0] - N[0] * tx[2], -N[1] * tx[0]];
    const tilt = (r() - 0.5) * 1.7, shade = tone * (0.6 + 0.5 * (y * 0.5 + 0.5)) * (0.85 + r() * 0.3), base = buf.count;
    // Shade from the crown as a whole rather than each card.
    const nn = [N[0] * 0.8, N[1] * 0.8 + 0.35, N[2] * 0.8];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const e = (u - 0.5) * 2 * e0, f = (v - 0.5) * 2 * e0, g = e * Math.cos(spin) - f * Math.sin(spin), h = e * Math.sin(spin) + f * Math.cos(spin);
      buf.v([0, 1, 2].map((k) => p[k] + tx[k] * g + ty[k] * h + N[k] * h * tilt), nn, [shade, shade, shade * 0.95], uvIn(UV.leaves, u, v));
    }
    buf.tri(base, base + 1, base + 2); buf.tri(base, base + 2, base + 3);
  }
}

function broadGeometry(near) {
  const buf = new Buf(LAYOUT), r = rng(23);
  trunk(buf, 2.9, 0.2, 0.12, 0.15, near ? 4 : 1, near ? 7 : 4, [0.8, 0.8, 0.8]);
  // Several overlapping billows make an irregular, spreading crown.
  const lobes = [[0, 5.2, 0, 1.65, 1.35], [1.25, 4.5, 0.4, 1.3, 1.05], [-1.05, 4.6, 0.85, 1.35, 1.1], [-0.35, 4.35, -1.3, 1.35, 1.05], [0.7, 4.2, -1.05, 1.1, 0.9], [0.45, 4.25, 1.35, 1.15, 0.9]];
  for (const [x, y, z, w, h] of near ? lobes : lobes.slice(0, 4)) {
    blob(buf, [x, y, z], [w * 0.66, h * 0.62, w * 0.66], [0.62, 0.62, 0.58], UV.solid, near ? 1 : 0);
    billow(buf, [x, y, z], [w, h, w], near ? 24 : 7, near ? 0.62 : 1.15, r, 1.05);
  }
  if (near) for (let i = 0; i < 4; i++) { // limbs
    const a = i * 1.7 + 0.5, e = [Math.cos(a) * 0.9, 4.2, Math.sin(a) * 0.9], s = [0.12, 2.5, 0], b0 = buf.count;
    for (const [p, w] of [[s, 0.08], [e, 0.04]]) for (let k = 0; k < 4; k++) { const q = k * 1.571, x = Math.cos(q), z = Math.sin(q); buf.v([p[0] + x * w, p[1], p[2] + z * w], [x, 0, z], [0.75, 0.75, 0.75], uvIn(UV.bark, k / 4, 0.5)); }
    for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; buf.tri(b0 + k, b0 + 4 + k, b0 + j); buf.tri(b0 + j, b0 + 4 + k, b0 + 4 + j); }
  }
  return toGeometry(buf);
}

// ---------------------------------------------------------------------- lamps

/**
 * Decorative street lighting beside major roads: tall double-arm masts down the middle of islands
 * between carriageways, single arms elsewhere. NOT OpenStreetMap data. At night each head glows,
 * with a halo and a pool of light painted on the ground. Returns `posts` for the collider.
 */
export function buildLamps(surfaces, collider, field, high) {
  const spots = [], CAP = high ? 3000 : 1200; // x, z, yaw towards the road, double?
  const used = new Map(), key = (x, z) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
  const crowded = (x, z, R) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of used.get(key(x + i * 20, z + j * 20)) || []) if (Math.hypot(s[0] - x, s[1] - z) < R) return true;
    return false;
  };
  const free = (x, z) => !surfaces.onCarriageway(x, z, 0.4) && field.at(x, z) > 0.35 && !collider.blocked(x, z, 0.6) && surfaces.areaAt(x, z) !== 'water' && field.dropAt(x, z) < 0.05 && surfaces.surfaceAt(x, z).type !== 'path';
  const put = (x, z, yaw, dbl) => { const s = [x, z, yaw, dbl], k = key(x, z); spots.push(s); if (!used.has(k)) used.set(k, []); used.get(k).push(s); };
  for (const line of field.lines) for (const c of line) {
    if (!c.median || c.rank < 4 || c.room < 0.7 || c.room > 7 || spots.length >= CAP) continue;
    const x = c.x + c.nx * c.room, z = c.z + c.nz * c.room;
    if (free(x, z) && !crowded(x, z, 27)) put(x, z, Math.atan2(-c.nx, -c.nz), true);
  }
  for (const line of field.lines) {
    let last = -14;
    for (const c of line) {
      if (c.rank < 3 || c.s - last < 24 || spots.length >= CAP) continue;
      const x = c.x + c.nx * 0.75, z = c.z + c.nz * 0.75;
      if (c.room > 0.95 && free(x, z) && !crowded(x, z, c.median || c.rank >= 4 ? 19 : 17)) { put(x, z, Math.atan2(-c.nx, -c.nz), false); last = c.s; }
    }
  }
  const none = { meshes: [], place() {}, setNight() {}, count: 0, posts: [] };
  if (!spots.length) return none;
  spots.sort((a, b) => a[3] - b[3]);
  const n = spots.length, heads = spots.flatMap((s, i) => (s[3] ? [[i, 1], [i, -1]] : [[i, 1]]));
  const M = new THREE.Matrix4(), mats = new Float32Array(n * 16);
  spots.forEach(([x, z, yaw], i) => M.makeRotationY(yaw).setPosition(x, 0, z).toArray(mats, i * 16));

  const H = 10, ARM = 2.3;
  const glowing = { value: 0 };
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  poleMat.onBeforeCompile = (s) => { // the head's lens is marked by a vertex colour above 1
    s.uniforms.uGlow = glowing;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', 'if (vColor.b > 1.2) { diffuseColor.rgb = vec3(0.7); totalEmissiveRadiance += vec3(5.0, 3.6, 2.1) * uGlow; }');
  };
  const glow = radialTexture();
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, color: 0xffd0a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const haloMat = new THREE.PointsMaterial({ map: glow, color: 0xffdcb4, size: 2.8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const inst = (g, m, max, name) => {
    const k = new THREE.InstancedMesh(g, m, Math.max(1, max));
    k.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    k.frustumCulled = false; k.name = name; k.count = 0; k.visible = false;
    return k;
  };
  const poles = [0, 1].map((dbl) => { const m = inst(lampGeometry(H, ARM, dbl), poleMat, spots.filter((s) => !!s[3] === !!dbl).length, dbl ? 'lamps-double' : 'lamps-single'); m.castShadow = high; return m; });
  const pool = inst(new THREE.PlaneGeometry(28, 28).rotateX(-Math.PI / 2), poolMat, heads.length, 'lamp-pools');
  const haloGeo = new THREE.BufferGeometry();
  const haloPos = new THREE.BufferAttribute(new Float32Array(heads.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  haloGeo.setAttribute('position', haloPos);
  const halo = new THREE.Points(haloGeo, haloMat);
  halo.frustumCulled = false; halo.name = 'lamp-halos';

  let night = 0;
  function place(x, z) {
    const R2 = (high ? 900 : 420) ** 2, near = (i) => { const dx = spots[i][0] - x, dz = spots[i][1] - z; return dx * dx + dz * dz < R2; };
    poles[0].count = poles[1].count = 0;
    for (let i = 0; i < n; i++) if (near(i)) { const m = poles[spots[i][3] ? 1 : 0]; m.instanceMatrix.array.set(mats.subarray(i * 16, i * 16 + 16), m.count++ * 16); }
    let k = 0;
    for (const [i, sd] of heads) if (near(i)) {
      const px = spots[i][0] + Math.sin(spots[i][2]) * ARM * sd, pz = spots[i][1] + Math.cos(spots[i][2]) * ARM * sd;
      haloPos.setXYZ(k, px, H - 0.1, pz);
      M.makeTranslation(px + Math.sin(spots[i][2]) * sd, 0.15, pz + Math.cos(spots[i][2]) * sd).toArray(pool.instanceMatrix.array, k * 16);
      k++;
    }
    pool.count = k;
    for (const m of [...poles, pool]) finish(m);
    haloGeo.setDrawRange(0, k);
    haloPos.needsUpdate = true;
    show();
  }
  const show = () => { pool.visible = halo.visible = night > 0.01 && pool.count > 0; };
  function setNight(v) {
    night = v; glowing.value = v;
    poolMat.opacity = 0.3 * v; haloMat.opacity = 0.7 * v;
    show();
  }
  return { meshes: [...poles, pool, halo], place, setNight, count: n, posts: spots.map((s) => [s[0], s[1], s[3] ? 0.2 : 0.15]) };
}

/** Tapered steel mast with one or two arms reaching towards +-z and flat LED heads. */
function lampGeometry(H, arm, dbl) {
  const buf = new Buf({ position: 3, normal: 3, color: 3 }), STEEL = [0.34, 0.345, 0.34], DARK = [0.16, 0.16, 0.16];
  const base = dbl ? 0.17 : 0.14;
  tube(buf, [0, 0, 0], [0, 0.35, 0], base + 0.1, base + 0.08, [0.36, 0.34, 0.3], 8);
  tube(buf, [0, 0.35, 0], [0, 1.5, 0], base, base * 0.94, STEEL, 8);
  tube(buf, [0, 1.5, 0], [0, H - 0.6, 0], base * 0.8, 0.07, STEEL, 8);
  box(buf, [base * 0.9, 0.95, 0], [0.03, 0.4, 0.14], DARK);
  for (const s of dbl ? [1, -1] : [1]) {
    tube(buf, [0, H - 0.75, 0], [0, H - 0.2, 0.55 * s], 0.05, 0.045, STEEL, 6);
    tube(buf, [0, H - 0.2, 0.55 * s], [0, H, (arm - 0.3) * s], 0.045, 0.035, STEEL, 6);
    box(buf, [0, H + 0.02, arm * s], [0.32, 0.08, 0.78], [0.3, 0.3, 0.31]);
    box(buf, [0, H - 0.03, arm * s], [0.24, 0.03, 0.6], [2, 2, 2]);
  }
  return toGeometry(buf);
}

/** Tapered tube from a to b; layout position, normal, color. */
export function tube(buf, a, b, ra, rb, color, sides = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize();
  const u = Math.abs(d.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const v = d.clone().cross(u).normalize(); u.copy(v).cross(d);
  for (let i = 0; i <= sides; i++) {
    const t = (i / sides) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)), N = [n.x, n.y, n.z];
    const k = buf.v([A.x + n.x * ra, A.y + n.y * ra, A.z + n.z * ra], N, color);
    buf.v([B.x + n.x * rb, B.y + n.y * rb, B.z + n.z * rb], N, color);
    if (i) { buf.tri(k - 2, k, k - 1); buf.tri(k - 1, k, k + 1); }
  }
}

/** Axis-aligned box: centre, size. */
export function box(buf, c, s, color) {
  for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = sg;
    const at = (a, b) => { const p = c.slice(); p[ax] += (sg * s[ax]) / 2; p[u] += (a * s[u]) / 2; p[v] += (b * s[v]) / 2; return buf.v(p, n, color); };
    const i = at(-1, -1); at(1, -1); at(1, 1); at(-1, 1);
    if (sg > 0) { buf.tri(i, i + 1, i + 2); buf.tri(i, i + 2, i + 3); } else { buf.tri(i, i + 2, i + 1); buf.tri(i, i + 3, i + 2); }
  }
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(0.15, 'rgba(255,255,255,.62)');
  s.addColorStop(0.45, 'rgba(255,255,255,.2)'); s.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
