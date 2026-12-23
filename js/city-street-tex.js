// Procedural close-up textures for the street: aggregate, cracks, turf, and the decal/sign atlases.
import * as THREE from 'three';
import { rng } from './city-util.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function finish(t, aniso = 8) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

/** Crushed stone seen from above, tiling. RG: slope (0.5 = flat), B: stone tone, A: height. */
export function aggregateTexture(high) {
  const N = high ? 512 : 256, H = new Float32Array(N * N), T = new Float32Array(N * N).fill(0.35), r = rng(91), K = high ? 1 : 0.6, n = Math.round((N * N * 0.042) / (K * K));
  for (let k = 0; k < n; k++) {
    const x = r() * N, y = r() * N, R = (1.6 + Math.pow(r(), 2.2) * 4.6) * K, sq = 0.65 + r() * 0.35, a = r() * 3.14, ca = Math.cos(a), sa = Math.sin(a), tone = r(), top = 0.5 + r() * 0.5;
    for (let j = -Math.ceil(R); j <= R; j++) for (let i = -Math.ceil(R); i <= R; i++) {
      const u = (i * ca + j * sa) / R, v = (-i * sa + j * ca) / (R * sq), d = u * u + v * v;
      if (d >= 1) continue;
      const c = (((y + j) & (N - 1)) * N) + ((x + i) & (N - 1)), h = top * Math.sqrt(1 - d);
      if (h > H[c]) { H[c] = h; T[c] = tone; }
    }
  }
  const out = new Uint8Array(N * N * 4), w = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = y * N + x, sx = H[y * N + ((x + 1) & w)] - H[y * N + ((x - 1) & w)], sy = H[((y + 1) & w) * N + x] - H[((y - 1) & w) * N + x];
    out[c * 4] = 127.5 + Math.max(-1, Math.min(1, sx * 0.9)) * 127; out[c * 4 + 1] = 127.5 + Math.max(-1, Math.min(1, sy * 0.9)) * 127;
    out[c * 4 + 2] = 255 * T[c] * (0.35 + 0.65 * Math.min(1, H[c] * 1.4)); out[c * 4 + 3] = 255 * H[c];
  }
  return finish(new THREE.DataTexture(out, N, N));
}

/** 1.0 tile = 14 m of road wear. R: hairline and sealed cracks, G: drips and stains, B: arcs left by tyres on loose ground. */
export function wearTexture(high) {
  const N = high ? 1024 : 512, S = N / 1024, c = canvas(N, N), g = c.getContext('2d'), r = rng(17);
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
  const wrapped = (draw) => { for (const x of [0, -N, N]) for (const y of [0, -N, N]) { g.save(); g.translate(x, y); draw(); g.restore(); } };
  const crack = (x, y, a, len, w, tone) => {
    const p = [[x, y]];
    for (let i = 0; i < len; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 11 * S; y += Math.sin(a) * 11 * S; p.push([x, y]); }
    wrapped(() => { g.strokeStyle = tone; g.lineWidth = w * S; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); });
    return p;
  };
  for (let i = 0; i < 9; i++) {
    const a = r() < 0.6 ? r() * 0.3 : 1.57 + r() * 0.3, sealed = i < 2, p = crack(r() * N, r() * N, a, 14 + r() * 34, sealed ? 5 : 1.5, sealed ? 'rgb(150,0,0)' : 'rgb(235,0,0)');
    for (let k = 4; k < p.length && !sealed; k += 5 + Math.floor(r() * 9)) crack(p[k][0], p[k][1], a + (r() < 0.5 ? -1 : 1) * (0.7 + r()), 3 + r() * 8, 1.1, 'rgb(190,0,0)');
  }
  for (let i = 0; i < 120; i++) { // oil drips and blotches
    const x = r() * N, y = r() * N, R = (3 + Math.pow(r(), 4) * 46) * S, v = 40 + r() * 120;
    wrapped(() => { const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgb(0,${v | 0},0)`); q.addColorStop(0.6, `rgb(0,${(v * 0.55) | 0},0)`); q.addColorStop(1, 'rgb(0,0,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, R, 0, 6.3); g.fill(); });
  }
  for (let i = 0; i < 7; i++) { // pairs of tyre ruts
    const x = r() * N, y = r() * N, R = (260 + r() * 700) * S, a = r() * 6.28, span = 0.7 + r() * 1.2, v = 50 + r() * 90;
    wrapped(() => { g.strokeStyle = `rgb(0,0,${v | 0})`; for (const o of [0, 118]) { g.lineWidth = 17 * S; g.beginPath(); g.arc(x, y, R + o * S, a, a + span); g.stroke(); } });
  }
  const t = finish(new THREE.CanvasTexture(c));
  t.userData.metres = 14;
  return t;
}

/** Mown lawn from above, tiling, sRGB. */
export function turfTexture(high) {
  const N = high ? 512 : 256, c = canvas(N, N), g = c.getContext('2d'), r = rng(33);
  g.fillStyle = '#39481d'; g.fillRect(0, 0, N, N); g.lineCap = 'round';
  for (let i = 0; i < N * 22; i++) {
    const x = r() * N, y = r() * N, a = r() * 6.28, l = (5 + r() * 9) * (N / 512), dry = r() < 0.1;
    g.strokeStyle = dry ? `hsl(${46 + r() * 10} 34% ${42 + r() * 16}%)` : `hsl(${74 + r() * 20} ${36 + r() * 16}% ${22 + r() * 22}%)`;
    g.lineWidth = 1 + r() * 0.8;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    for (const ox of x < 16 ? [0, N] : x > N - 16 ? [0, -N] : [0]) for (const oy of y < 16 ? [0, N] : y > N - 16 ? [0, -N] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke(); }
  }
  const t = finish(new THREE.CanvasTexture(c));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 2 x 1 atlas of cast-iron covers: round manhole, slotted gully. */
export function coverTexture() {
  const c = canvas(512, 256), g = c.getContext('2d'), r = rng(3);
  g.translate(128, 128);
  g.fillStyle = '#6e6b66'; g.beginPath(); g.arc(0, 0, 124, 0, 6.3); g.fill();      // concrete collar
  g.fillStyle = '#3b3937'; g.beginPath(); g.arc(0, 0, 100, 0, 6.3); g.fill();
  g.fillStyle = '#55524e'; g.beginPath(); g.arc(0, 0, 94, 0, 6.3); g.fill();
  g.save(); g.beginPath(); g.arc(0, 0, 86, 0, 6.3); g.clip();
  for (let y = -90; y < 90; y += 15) for (let x = -90; x < 90; x += 15) { g.fillStyle = r() < 0.5 ? '#403d3a' : '#4a4643'; g.fillRect(x + ((y / 15) & 1) * 7, y, 9, 6); g.fillStyle = '#74706a'; g.fillRect(x + ((y / 15) & 1) * 7, y - 1.5, 9, 1.8); }
  g.restore();
  g.fillStyle = '#24211f'; g.fillRect(-70, -5, 16, 10); g.fillRect(54, -5, 16, 10);
  g.setTransform(1, 0, 0, 1, 256, 0);
  g.fillStyle = '#716e68'; g.fillRect(8, 44, 240, 168); g.fillStyle = '#4a4744'; g.fillRect(20, 56, 216, 144);
  g.fillStyle = '#0f0e0d'; for (let i = 0; i < 11; i++) g.fillRect(30 + i * 18.4, 66, 9, 124);
  const t = finish(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Blue street-name plates, one row per name, Arabic over English when the data has it. */
export function nameAtlas(names) {
  const ROW = 128, W = 1024, cols = 2, rows = Math.max(1, Math.ceil(names.length / cols)), H = THREE.MathUtils.ceilPowerOfTwo(rows * ROW), c = canvas(W, H), g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (text, weight, size, max) => { do g.font = `${weight} ${size}px "Helvetica Neue", Arial, "Noto Sans Arabic", sans-serif`; while (g.measureText(text).width > max && --size > 12); };
  const cells = names.map(({ en, ar }, i) => {
    const x = (i % cols) * 512, y = Math.floor(i / cols) * ROW;
    g.fillStyle = '#e9edf0'; g.fillRect(x, y, 512, ROW); g.fillStyle = '#0b4a94'; g.fillRect(x + 6, y + 6, 500, ROW - 12);
    g.fillStyle = '#fff';
    if (ar && en && ar !== en) { fit(ar, 700, 50, 470); g.fillText(ar, x + 256, y + 40); fit(en, 600, 40, 470); g.fillText(en, x + 256, y + 90); }
    else { fit(en || ar, 700, 54, 470); g.fillText(en || ar, x + 256, y + ROW / 2); }
    return [x / W, 1 - (y + ROW) / H, 512 / W, ROW / H];
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { texture: t, cells };
}

/** Generic road signs on a 4 x 2 atlas. */
export const SIGNS = { giveway: 0, speed: 1, noentry: 2, crossing: 3, nostop: 4, keep: 5, roundabout: 6, parking: 7 };
export function signAtlas() {
  const S = 128, c = canvas(S * 4, S * 2), g = c.getContext('2d');
  const at = (k, draw) => { g.save(); g.translate((k % 4) * S + S / 2, Math.floor(k / 4) * S + S / 2); draw(); g.restore(); };
  const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 6.3); g.fill(); };
  const poly = (p, f) => { g.fillStyle = f; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); };
  const RED = '#b5161c', BLUE = '#0d4f9e', W = '#f1f1ee';
  at(0, () => { poly([[-60, -52], [60, -52], [0, 56]], RED); poly([[-39, -40], [39, -40], [0, 31]], W); });
  at(1, () => { disc(60, RED); disc(46, W); g.fillStyle = '#111'; g.font = '700 56px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('60', 0, 4); });
  at(2, () => { disc(60, RED); g.fillStyle = W; g.fillRect(-42, -11, 84, 22); });
  at(3, () => { g.fillStyle = BLUE; g.fillRect(-58, -58, 116, 116); poly([[-46, 46], [46, 46], [0, -48]], W); g.strokeStyle = g.fillStyle = '#111'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(3, -14, 6, 0, 6.3); g.fill(); for (const l of [[2, -4, -2, 16], [-2, 16, -12, 36], [-2, 16, 10, 36], [1, 0, -13, 10], [1, 0, 14, 12]]) { g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.stroke(); } });
  at(4, () => { disc(60, RED); disc(48, BLUE); g.strokeStyle = RED; g.lineWidth = 11; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-34 * s, -34); g.lineTo(34 * s, 34); g.stroke(); } });
  at(5, () => { disc(60, BLUE); g.rotate(-Math.PI / 4); g.fillStyle = W; g.fillRect(-7, -14, 14, 48); poly([[-24, -8], [24, -8], [0, -42]], W); });
  at(6, () => { disc(60, BLUE); g.strokeStyle = W; g.lineWidth = 10; for (let k = 0; k < 3; k++) { g.rotate(2.094); g.beginPath(); g.arc(0, 0, 32, 0.2, 1.6); g.stroke(); poly([[42, 10], [20, 10], [33, -10]], W); } });
  at(7, () => { g.fillStyle = BLUE; g.fillRect(-56, -56, 112, 112); g.fillStyle = W; g.font = '700 92px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 2, 6); });
  // Opaque colour under transparent texels keeps mipmapped edges clean.
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
