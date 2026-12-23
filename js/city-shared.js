// Things every drawing module needs: shared shader uniforms, the tiling noise texture,
// Buf -> BufferGeometry conversion, polygon triangulation and spatial tiling.
import * as THREE from 'three';
import { photoUniforms } from './photo.js';
import { rng } from './city-util.js';
import { aggregateTexture, turfTexture, wearTexture } from './city-street-tex.js';

/** Uniform objects shared by reference, so setTime/update touch each value once. */
export function createUniforms(high = true) {
  return {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSkyHigh: { value: new THREE.Color() }, // what glass and water "reflect" overhead...
    uSkyLow: { value: new THREE.Color() },  // ...and at the horizon
    uNoise: { value: noiseTexture() },
    uStone: { value: aggregateTexture(high) },
    uWear: { value: wearTexture(high) },
    uTurf: { value: turfTexture(high) },
    ...photoUniforms(),
  };
}

/** 256px tiling value noise: R broad blotches, G medium, B fine grain, A unused. */
function noiseTexture() {
  const N = 256, data = new Uint8Array(N * N * 4), rand = rng(77);
  const octave = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, rand), s = cells / N;
    return (x, y) => {
      const fx = x * s, fy = y * s, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy;
      u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const at = (i, j) => g[((iy + j) % cells) * cells + ((ix + i) % cells)];
      return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
    };
  };
  const a = octave(8), b = octave(16), c = octave(32), d = octave(64), e = octave(128);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4;
    data[o] = 255 * (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2);
    data[o + 1] = 255 * (b(x, y) * 0.35 + c(x, y) * 0.35 + d(x, y) * 0.3);
    data[o + 2] = 255 * (e(x, y) * 0.5 + rand() * 0.5);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Buf -> BufferGeometry; 16-bit indices when they fit. */
export function toGeometry(buf) {
  const g = new THREE.BufferGeometry();
  for (const n of buf.names) g.setAttribute(n, new THREE.Float32BufferAttribute(buf.data[n], buf.layout[n]));
  g.setIndex(new THREE.BufferAttribute(buf.count > 65535 ? new Uint32Array(buf.index) : new Uint16Array(buf.index), 1));
  g.computeBoundingSphere();
  return g;
}

/** Triangulate a cleaned polygon. Indices run through ring, then each hole; triangles face up. */
export function triangulate(ring, holes) {
  const v = (p) => new THREE.Vector2(p[0], p[1]);
  let faces;
  try { faces = THREE.ShapeUtils.triangulateShape(ring.map(v), holes.map((h) => h.map(v))); } catch { return []; }
  const all = holes.length ? ring.concat(...holes) : ring, out = [];
  for (const [a, b, c] of faces) {
    const A = all[a], B = all[b], C = all[c];
    if (!A || !B || !C) continue;
    const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
    if (up > 0) out.push([a, b, c]); else if (up < 0) out.push([a, c, b]);
  }
  return out;
}

/** Splits the map into at most n x n tiles so off-screen geometry can be frustum culled. */
export function createTiler(bounds, n = 4, size = 450) {
  const w = Math.max(bounds.maxX - bounds.minX, 1), d = Math.max(bounds.maxZ - bounds.minZ, 1);
  const nx = Math.min(n, Math.ceil(w / size)), nz = Math.min(n, Math.ceil(d / size));
  const clamp = (v, m) => Math.max(0, Math.min(m - 1, Math.floor(v) || 0));
  return (map, x, z, make) => {
    const key = clamp(((z - bounds.minZ) / d) * nz, nz) * nx + clamp(((x - bounds.minX) / w) * nx, nx);
    let b = map.get(key);
    if (!b) map.set(key, (b = make()));
    return b;
  };
}

/** Linear-space rgb triple from an sRGB hex. */
export function rgb(hex, scale = 1) {
  const c = new THREE.Color(hex);
  return [c.r * scale, c.g * scale, c.b * scale];
}
