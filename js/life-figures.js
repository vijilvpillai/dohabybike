// Three pedestrian figures, 1.75 m tall before scaling, facing -z, with a walk cycle in the vertex shader.
// aCol picks a dye: red channel = share of colour A (top), green = colour B (trousers, veil), blue = skin; sum 0 means fixed grey aFin.w.
// aPart = [limb: 0 body, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 head, 6 robe; side; option; free]
import * as THREE from 'three';
import { Shape } from './life-mesh.js';
import { ball, loft, tube, vec } from './bike-parts.js';

export const JOINT = { hip: 0.92, knee: 0.49, ankle: 0.085, shoulder: 1.43, elbow: 1.13, hipX: 0.09, shoulderX: 0.166 };
// Dyes are written as plain colours: A = red, B = green, skin = blue, anything else is taken as it is through aFin.w.
const A = [1, 0, 0], B = [0, 1, 0], SKIN = [0, 0, 1], CLOTH = 0.9;

function maker(low) {
  const s = new Shape(), n = low ? 6 : 12;
  s.low = low;
  s.put = (g, dye, rough, grey = 0) => { // stores the dye weights where a colour would go
    const start = s.count; s.geo(g, '#000000', [grey, rough, 0, 0]);
    for (let i = start; i < s.count; i++) { s.c[i * 3] = dye[0]; s.c[i * 3 + 1] = dye[1]; s.c[i * 3 + 2] = dye[2]; }
  };
  s.fixed = (g, grey, rough = 0.8) => s.put(g, [0, 0, 0], rough, grey);
  s.n12 = n;
  return s;
}
const sec = (list) => list.map(([y, rx, rz, z = 0, x = 0, sq = 2]) => ({ y, rx, rz, z, x, sq }));

function head(s, hair) {
  const n = s.low ? 7 : 16;
  s.part = [5, 0, 0, 0];
  s.put(loft(sec([[1.4, 0.056, 0.056, 0.012], [1.47, 0.05, 0.053, 0.006], [1.505, 0.052, 0.07, -0.008], [1.522, 0.044, 0.074, -0.018], [1.545, 0.056, 0.085, -0.014], [1.585, 0.067, 0.092, -0.008], [1.64, 0.073, 0.096, 0], [1.69, 0.071, 0.094, 0.004], [1.73, 0.055, 0.074, 0.006], [1.752, 0.026, 0.036, 0.008]].filter((_, i) => !s.low || [0, 3, 6, 9].includes(i))), n), SKIN, 0.62);
  if (s.low) { if (hair) { s.part = [5, 0, 1, 0]; s.fixed(loft(sec([[1.6, 0.07, 0.06, 0.045], [1.69, 0.08, 0.1, 0.012], [1.765, 0.04, 0.05, 0.012]]), 7), 0.02); } return; }
  s.put(loft(sec([[1.57, 0.013, 0.018, -0.1], [1.585, 0.014, 0.016, -0.103], [1.625, 0.007, 0.01, -0.094]]), 6), SKIN, 0.6); // nose
  for (const d of [-1, 1]) {
    s.put(ball(d * 0.073, 1.605, 0.012, 0.011, 0.031, 0.02, 7), SKIN, 0.65);
    s.fixed(ball(d * 0.029, 1.627, -0.0855, 0.0125, 0.006, 0.006, 7), 0.02, 0.2);
    s.fixed(ball(d * 0.03, 1.647, -0.087, 0.019, 0.0035, 0.007, 7), 0.025, 0.9);
  }
  s.fixed(ball(0, 1.549, -0.0955, 0.02, 0.0045, 0.005, 7), 0.09, 0.6);
  if (hair) { // short hair, option 1
    s.part = [5, 0, 1, 0];
    s.fixed(loft(sec([[1.56, 0.058, 0.03, 0.062], [1.6, 0.074, 0.052, 0.046], [1.655, 0.0795, 0.083, 0.019], [1.7, 0.078, 0.1, 0.004], [1.742, 0.062, 0.084, 0.004], [1.77, 0.03, 0.042, 0.008]]), 16), 0.018, 0.75);
  }
}
function shoes(s, grey, sandal) {
  for (const [d, p] of [[-1, 1], [1, 2]]) {
    s.part = [p, d, 0, 0];
    const x = d * JOINT.hipX;
    if (s.low) { s.fixed(ball(x, 0.05, -0.05, 0.045, 0.05, 0.13, 6), grey); continue; }
    if (sandal) { s.put(loft(sec([[0.02, 0.042, 0.115, -0.045, x, 2.6], [0.055, 0.04, 0.1, -0.03, x, 2.4], [0.1, 0.034, 0.045, 0.012, x]]), 12), SKIN, 0.6); s.fixed(loft(sec([[0.0, 0.05, 0.135, -0.045, x, 2.8], [0.022, 0.05, 0.135, -0.045, x, 2.8]]), 12), 0.05); s.fixed(tube(vec(x - 0.044, 0.03, -0.075), vec(x + 0.044, 0.062, -0.075), 0.011, 0.011, 5), 0.05); }
    else { s.fixed(loft(sec([[0.0, 0.049, 0.14, -0.045, x, 2.8], [0.022, 0.05, 0.142, -0.046, x, 2.8], [0.05, 0.046, 0.13, -0.045, x, 2.5], [0.082, 0.042, 0.085, -0.012, x, 2.2], [0.115, 0.04, 0.05, 0.012, x]]), 14), grey, 0.5); }
  }
}
function arms(s, dye, loose, sleeve = 0.86) {
  const n = s.low ? 5 : 11;
  for (const [d, p] of [[-1, 3], [1, 4]]) {
    s.part = [p, d, 0, 0];
    const x = d * JOINT.shoulderX, k = loose, up = [[1.452, 0.022, 0.032], [1.438, 0.04, 0.047], [1.4, 0.049 * k, 0.056 * k], [1.34, 0.049 * k, 0.054 * k], [1.24, 0.045 * k, 0.049 * k], [1.13, 0.044 * k, 0.045 * k], [1.02, 0.041 * k, 0.041 * k], [sleeve + 0.015, 0.037 * k, 0.037 * k], [sleeve, 0.031, 0.031]];
    const list = up.map(([y, a, b], i) => [y, a, b, 0, x + d * Math.min(1, Math.max(0, 1.452 - y) * 9) * 0.024 + d * (1.475 - y) * 0.055 - (i ? 0 : d * 0.012)]);
    s.put(loft(sec(s.low ? list.filter((_, i) => [1, 3, 5, 8].includes(i)) : list), n), dye, CLOTH);
    if (sleeve > 1 && !s.low) { s.put(loft(sec([[sleeve + 0.03, 0.036, 0.037, 0, x + d * 0.042], [1.13, 0.034, 0.035, 0, x + d * 0.043], [1.05, 0.034, 0.034, 0, x + d * 0.047], [0.9, 0.025, 0.028, 0, x + d * 0.055]]), 10), SKIN, 0.6); }
    const hx = x + d * 0.056;
    s.put(s.low ? ball(hx, 0.82, 0, 0.024, 0.07, 0.036, 5) : loft(sec([[0.885, 0.022, 0.026, 0, hx], [0.85, 0.021, 0.036, -0.004, hx], [0.81, 0.021, 0.041, -0.006, hx], [0.765, 0.018, 0.036, -0.004, hx - d * 0.006], [0.72, 0.013, 0.026, -0.004, hx - d * 0.012], [0.705, 0.006, 0.012, -0.004, hx - d * 0.013]]), 9), SKIN, 0.6);
    if (!s.low) s.put(ball(hx - d * 0.004, 0.815, -0.042, 0.011, 0.032, 0.012, 6), SKIN, 0.6);
  }
}

function casual(low) { // shirt, trousers; options: 1 short hair, 2 cap, 3 helmet and vest, 4 backpack
  const s = maker(low), n = low ? 8 : 18; head(s, true); shoes(s, 0.04, false); arms(s, A, 1, low ? 0.88 : 1.16);
  if (!low) { // long sleeves for those who wear them: option 5
    for (const [d, p] of [[-1, 3], [1, 4]]) { s.part = [p, d, 5, 0]; const x = d * JOINT.shoulderX; s.put(loft(sec([[1.2, 0.05, 0.052, 0, x + d * 0.039], [1.13, 0.045, 0.047, 0, x + d * 0.042], [1.0, 0.041, 0.042, 0, x + d * 0.05], [0.885, 0.034, 0.036, 0, x + d * 0.056], [0.88, 0.028, 0.03, 0, x + d * 0.056]]), 10), A, CLOTH); }
  }
  for (const [d, p] of [[-1, 1], [1, 2]]) {
    s.part = [p, d, 0, 0]; const x = d * JOINT.hipX;
    const L = [[0.95, 0.075, 0.1, 0.012, x * 0.95], [0.88, 0.088, 0.105, 0.012, x], [0.8, 0.084, 0.1, 0.006, x], [0.65, 0.07, 0.082, 0, x], [0.52, 0.06, 0.068, -0.004, x], [0.46, 0.057, 0.064, 0, x], [0.3, 0.054, 0.062, 0.008, x], [0.12, 0.05, 0.062, 0.004, x], [0.075, 0.052, 0.066, 0, x]];
    s.put(loft(sec(low ? L.filter((_, i) => [1, 3, 5, 8].includes(i)) : L), low ? 6 : 12), B, CLOTH);
  }
  s.part = [0, 0, 0, 0];
  s.put(loft(sec([[0.86, 0.1, 0.09, 0.01], [0.9, 0.158, 0.113, 0.01], [0.965, 0.16, 0.11, 0.005]]), n), B, CLOTH);
  const T = [[0.925, 0.166, 0.116, 0.005], [0.98, 0.16, 0.11, 0.002], [1.06, 0.153, 0.104, 0], [1.17, 0.163, 0.11, -0.002], [1.28, 0.178, 0.116, -0.004], [1.37, 0.182, 0.108, 0.002], [1.42, 0.162, 0.09, 0.01], [1.455, 0.112, 0.072, 0.012], [1.482, 0.066, 0.06, 0.008]];
  s.put(loft(sec(low ? T.filter((_, i) => [0, 2, 4, 6, 8].includes(i)) : T).map((q) => ({ ...q, sq: 2.35 })), n), A, CLOTH);
  if (low) return s;
  s.fixed(loft(sec([[0.925, 0.168, 0.119, 0.005], [0.955, 0.167, 0.117, 0.004]]), 18), 0.03, 0.5); // belt
  s.put(loft(sec([[1.465, 0.07, 0.062, 0.006], [1.505, 0.062, 0.062, 0.01], [1.5, 0.054, 0.055, 0.01]]), 14), A, CLOTH); // collar
  s.fixed(tube(vec(0, 1.46, -0.066), vec(0, 0.96, -0.115), 0.0045, 0.0045, 4), 0.3, 0.7);
  s.part = [5, 0, 2, 0]; s.put(loft(sec([[1.665, 0.081, 0.104, 0.002], [1.7, 0.082, 0.105, 0.002], [1.75, 0.07, 0.09, 0.004], [1.785, 0.03, 0.04, 0.006]]), 16), B, 0.85); s.put(loft(sec([[1.672, 0.062, 0.07, -0.095], [1.682, 0.06, 0.066, -0.093]]), 14), B, 0.85);
  s.part = [5, 0, 3, 0]; s.fixed(loft(sec([[1.672, 0.1, 0.13, 0], [1.682, 0.1, 0.13, 0], [1.688, 0.086, 0.108, 0.002], [1.74, 0.08, 0.1, 0.002], [1.785, 0.055, 0.07, 0.002], [1.8, 0.02, 0.025, 0.002]]), 18), 0.85, 0.35);
  s.part = [0, 0, 3, 1]; // high-visibility vest, coloured in the shader
  s.fixed(loft(sec([[0.9, 0.176, 0.126, 0.004], [1.06, 0.166, 0.116, 0], [1.17, 0.174, 0.12, -0.002], [1.28, 0.186, 0.125, -0.004], [1.36, 0.186, 0.117, 0.002], [1.425, 0.168, 0.097, 0.01], [1.452, 0.12, 0.08, 0.012]]).map((q) => ({ ...q, sq: 2.35 })), 18), 0.6, 0.8);
  s.part = [0, 0, 3, 2]; for (const y of [1.0, 1.13]) s.fixed(loft(sec([[y, 0.174, 0.1235, 0], [y + 0.045, 0.176, 0.1245, 0]]).map((q) => ({ ...q, sq: 2.35 })), 18), 0.75, 0.4);
  s.part = [0, 0, 4, 0]; s.fixed(loft(sec([[1.02, 0.11, 0.05, 0.155, 0, 3.4], [1.05, 0.135, 0.07, 0.165, 0, 3.4], [1.25, 0.135, 0.075, 0.165, 0, 3.2], [1.4, 0.11, 0.06, 0.15, 0, 3], [1.44, 0.06, 0.035, 0.14]]), 14), 0.05, 0.85);
  for (const d of [-1, 1]) s.fixed(tube(vec(d * 0.1, 1.44, 0.07), vec(d * 0.105, 1.42, -0.09), 0.013, 0.013, 5), 0.05);
  return s;
}

function robe(s, dye, list, n) { s.part = [6, 0, 0, 0]; s.put(loft(sec(list), n), dye, CLOTH); }

function thobe(low) { // long white robe with ghutra (option 1 cloth, 2 none but a cap)
  const s = maker(low); head(s, false); shoes(s, 0.05, true); arms(s, A, 1.14, 0.87);
  const L = [[0.1, 0.182, 0.145, 0.004], [0.115, 0.186, 0.15, 0.004], [0.3, 0.176, 0.142, 0.004], [0.5, 0.17, 0.138, 0.004], [0.7, 0.17, 0.135, 0.004], [0.88, 0.173, 0.13, 0.004], [0.98, 0.168, 0.124, 0.002], [1.08, 0.163, 0.12, 0], [1.18, 0.168, 0.118, -0.002], [1.29, 0.181, 0.12, -0.004], [1.375, 0.186, 0.11, 0.002], [1.43, 0.168, 0.09, 0.01], [1.465, 0.115, 0.072, 0.012], [1.49, 0.062, 0.06, 0.008], [1.525, 0.057, 0.06, 0.008]];
  robe(s, A, low ? L.filter((_, i) => [0, 3, 5, 7, 9, 11, 13].includes(i)) : L, low ? 9 : 24);
  if (!low) { s.part = [6, 0, 0, 0]; s.fixed(tube(vec(0, 1.5, -0.054), vec(0, 1.1, -0.121), 0.004, 0.004, 4), 0.55, 0.7); s.put(loft(sec([[1.24, 0.034, 0.006, -0.121, 0.09, 5], [1.33, 0.034, 0.006, -0.1185, 0.09, 5]]), 8), A, CLOTH); }
  // Ghutra: a cap of cloth over the head that falls behind the shoulders and frames the face.
  s.part = [5, 0, 0, 0]; const N = low ? 9 : 22, rows = [];
  for (const [y, rx, rz, z, open] of low ? [[1.36, 0.17, 0.1, 0.075, 0.9], [1.56, 0.105, 0.1, 0.03, 0.62], [1.69, 0.086, 0.11, 0.004, 0.3], [1.775, 0.03, 0.04, 0.006, 0]] : [[1.3, 0.165, 0.085, 0.105, 1.0], [1.39, 0.172, 0.1, 0.075, 0.92], [1.46, 0.15, 0.105, 0.055, 0.8], [1.54, 0.115, 0.105, 0.035, 0.66], [1.62, 0.097, 0.108, 0.018, 0.5], [1.675, 0.09, 0.112, 0.006, 0.22], [1.71, 0.086, 0.11, 0.004, 0.0], [1.755, 0.066, 0.085, 0.005, 0], [1.782, 0.03, 0.04, 0.006, 0]]) {
    const row = []; // from the left cheek round the back to the right cheek
    for (let i = 0; i <= N; i++) { const half = Math.PI - open * 1.15, a = -half + (i / N) * half * 2, fold = 1 + 0.035 * Math.sin(i * 2.4) * Math.min(1, (1.7 - y) * 6); row.push([Math.sin(a) * rx * fold, y, z + Math.cos(a) * rz * fold]); }
    rows.push(row);
  }
  const start = s.count; s.grid(rows, () => ['#000000', [0, CLOTH, 0, 0]], true); const back = s.count; s.grid(rows.map((r) => r.map(([x, y, z]) => [x * 0.985, y - 0.002, z * 0.985])), () => ['#000000', [0, CLOTH, 0, 0]], false);
  for (let i = start; i < s.count; i++) { s.c[i * 3 + 1] = 1; } void back;
  if (!low) for (const y of [1.712, 1.728]) s.fixed(new THREE.TorusGeometry(0.088, 0.0085, 6, 22).rotateX(Math.PI / 2).scale(0.93, 1, 1.2).translate(0, y, 0.004), 0.012, 0.6); // agal
  else s.fixed(loft(sec([[1.7, 0.088, 0.112, 0.004], [1.735, 0.085, 0.108, 0.004]]), 9), 0.012);
  return s;
}

function abaya(low) { // long abaya with a headscarf; colour B is the scarf. option 1: shoulder bag
  const s = maker(low); head(s, false); shoes(s, 0.05, false); arms(s, A, 1.22, 0.87);
  const L = [[0.04, 0.215, 0.18, 0.012], [0.055, 0.22, 0.185, 0.012], [0.25, 0.2, 0.165, 0.01], [0.5, 0.182, 0.15, 0.008], [0.72, 0.176, 0.142, 0.008], [0.88, 0.174, 0.134, 0.008], [1.0, 0.158, 0.12, 0.004], [1.1, 0.148, 0.114, 0], [1.2, 0.156, 0.122, -0.008], [1.28, 0.166, 0.124, -0.008], [1.37, 0.17, 0.108, 0.002], [1.425, 0.155, 0.09, 0.01], [1.46, 0.11, 0.075, 0.012], [1.49, 0.07, 0.065, 0.008]];
  robe(s, A, low ? L.filter((_, i) => [0, 3, 5, 7, 9, 11, 13].includes(i)) : L, low ? 9 : 24);
  s.part = [5, 0, 0, 0]; const N = low ? 9 : 22, rows = [];
  for (const [y, rx, rz, z, open] of low ? [[1.4, 0.13, 0.1, 0.01, 0], [1.53, 0.085, 0.098, 0.006, 0.5], [1.66, 0.085, 0.108, 0.006, 0.45], [1.775, 0.03, 0.04, 0.006, 0]] : [[1.38, 0.16, 0.112, 0.012, 0], [1.44, 0.12, 0.1, 0.01, 0], [1.5, 0.083, 0.094, 0.0, 0], [1.522, 0.079, 0.095, 0.002, 0.4], [1.57, 0.082, 0.1, 0.006, 0.58], [1.625, 0.084, 0.105, 0.006, 0.58], [1.675, 0.084, 0.107, 0.004, 0.42], [1.705, 0.081, 0.104, 0.004, 0], [1.75, 0.062, 0.082, 0.005, 0], [1.778, 0.03, 0.04, 0.006, 0]]) {
    const row = []; for (let i = 0; i <= N; i++) { const half = Math.PI - open, a = -half + (i / N) * half * 2, f = 1 + 0.02 * Math.sin(i * 2.1) * Math.min(1, Math.max(0, 1.6 - y) * 8); row.push([Math.sin(a) * rx * f, y, z + Math.cos(a) * rz * f]); }
    rows.push(row);
  }
  const start = s.count; s.grid(rows, () => ['#000000', [0, CLOTH, 0, 0]], true); for (let i = start; i < s.count; i++) s.c[i * 3 + 1] = 1;
  if (!low) { s.part = [0, 0, 1, 0]; s.fixed(loft(sec([[0.92, 0.035, 0.12, 0.0, 0.245, 4], [0.95, 0.045, 0.14, 0, 0.245, 4], [1.1, 0.04, 0.125, 0, 0.24, 4], [1.13, 0.02, 0.1, 0, 0.238, 4]]), 12), 0.16, 0.45); s.fixed(tube(vec(0.235, 1.12, -0.07), vec(0.13, 1.46, 0.0), 0.007, 0.007, 5), 0.16, 0.45); s.fixed(tube(vec(0.235, 1.12, 0.07), vec(0.13, 1.46, 0.01), 0.007, 0.007, 5), 0.16, 0.45); }
  return s;
}

const FIGURES = { casual, thobe, abaya };
export function figureGeometries() {
  const out = {};
  for (const k in FIGURES) { const near = FIGURES[k](false), far = FIGURES[k](true); out[k] = { near: near.build(), far: far.build(), triangles: [near.triangles, far.triangles] }; }
  return out;
}

const POSE = `
  attribute vec3 aCol; attribute vec4 aFin, aPart, iGait, iTop, iLow; attribute vec4 iSkin;
  // iGait: phase, stride (0 standing, 1 walking, about 1.9 jogging), elbow bend, head turn.  iTop.a, iLow.a, iSkin.a: option bits
  void spin(inout vec3 p, inout vec3 n, float y, float z, float a) { float c = cos(a), s = sin(a); p.yz -= vec2(y, z); p.yz = mat2(c, s, -s, c) * p.yz; p.yz += vec2(y, z); n.yz = mat2(c, s, -s, c) * n.yz; }
  float hipAt(float ph, float g) { return sin(ph) * 0.4 * min(g, 1.5) + 0.05 * g; }
  void walk(inout vec3 p, inout vec3 n) {
    float g = iGait.y, ph = iGait.x, k = aPart.x, run = clamp(g - 1.0, 0.0, 1.0), y = p.y;
    if (k > 0.5 && k < 2.5) {                                   // legs: knee folds while the foot swings forward
      float q = ph + (k > 1.5 ? 3.14159 : 0.0), knee = (0.12 + 0.95 * pow(max(0.0, cos(q - 0.35)), 1.6) * (1.0 + 0.55 * run)) * min(g, 1.3), foot = -0.32 * g * max(0.0, -cos(q + 0.9)) * step(0.0, 1.0);
      if (y < 0.13) spin(p, n, 0.09, 0.02, foot);
      spin(p, n, ${JOINT.knee}, 0.0, -knee * smoothstep(${JOINT.knee + 0.07}, ${JOINT.knee - 0.07}, y));
      spin(p, n, ${JOINT.hip}, 0.0, hipAt(q, g) * smoothstep(${JOINT.hip + 0.05}, ${JOINT.hip - 0.12}, y));
    } else if (k > 2.5 && k < 4.5) {                            // arms swing against the legs
      float q = ph + (k > 3.5 ? 0.0 : 3.14159), hold = iGait.z * (k > 3.5 ? 1.0 : 0.22), bend = hold + 0.22 * g * (0.6 + 0.4 * sin(q)) + 1.1 * run;
      spin(p, n, ${JOINT.elbow}, 0.0, bend * smoothstep(${JOINT.elbow + 0.05}, ${JOINT.elbow - 0.05}, y));
      spin(p, n, ${JOINT.shoulder}, 0.0, (sin(q) * 0.36 * g + hold * 0.12) * smoothstep(${JOINT.shoulder + 0.05}, ${JOINT.shoulder - 0.07}, y));
    } else if (k > 5.5) {                                       // the skirt of a robe is pushed by whichever leg is in front
      float w = smoothstep(0.95, 0.15, y), l = sin(hipAt(ph, g)), r = sin(hipAt(ph + 3.14159, g)), side = smoothstep(-0.1, 0.1, p.x), len = ${JOINT.hip} - y;
      float own = mix(l, r, side), lead = n.z < 0.0 ? max(own, mix(own, max(l, r), 0.55)) : min(own, mix(own, min(l, r), 0.7));
      p.z -= lead * len * w * 0.8; p.x += 0.012 * g * sin(ph + p.y * 5.0) * w;
      n = normalize(vec3(n.x, n.y + 0.25 * w * lead * sign(-n.z), n.z));
    } else if (k > 4.5) { float a = iGait.w * smoothstep(1.42, 1.54, y), c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz; n.xz = mat2(c, -s, s, c) * n.xz; }
    if (k < 0.5 || k > 2.5) { float tw = 0.07 * g * sin(ph) * smoothstep(0.85, 1.3, y) * (k > 4.5 && k < 5.5 ? 0.0 : 1.0), c = cos(tw), s = sin(tw); p.xz = mat2(c, -s, s, c) * p.xz; p.z -= (0.03 * g + 0.09 * run) * smoothstep(0.85, 1.5, y); }
    p.y += 0.018 * min(g, 1.0) * cos(2.0 * ph) - 0.012 * g + 0.035 * run * abs(cos(ph)) + (g < 0.05 ? 0.002 * sin(ph) * smoothstep(1.0, 1.4, y) : 0.0);
    if (aPart.z > 0.5) { float bit = pow(2.0, aPart.z - 1.0); if (mod(floor(iSkin.a / bit), 2.0) < 0.5) p = vec3(0.0, 1.2, 0.0); }
  }`;

/** Adds the walk cycle to a material, used for both the visible one and the shadow. */
function animate(m, visible) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${POSE}\n${visible ? 'varying vec3 vCol; varying float vRough, vUp, vFade;' : ''}`);
    if (!visible) { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nn = vec3(0.0, 0.0, position.z > 0.0 ? 1.0 : -1.0); walk(transformed, nn);'); return; }
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, bent = position; walk(bent, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = bent;
        vCol = iTop.rgb * aCol.r + iLow.rgb * aCol.g + iSkin.rgb * aCol.b + (1.0 - min(1.0, aCol.r + aCol.g + aCol.b)) * vec3(aFin.x);
        if (aPart.x < 0.5 && aPart.w > 0.5) vCol = aPart.w < 1.5 ? vec3(0.62, 0.78, 0.03) : vec3(0.75);
        vRough = aFin.y; vUp = position.y; vFade = iTop.a;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vRough, vUp, vFade;')
      .replace('#include <color_fragment>', `
        if (vFade < 0.99 && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) > vFade) discard;
        diffuseColor.rgb = vCol * (0.72 + 0.28 * smoothstep(0.0, 0.9, vUp));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;');
  };
  m.customProgramCacheKey = () => 'life-people-' + visible;
  return m;
}
export function figureMaterials() {
  return { body: animate(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), true), depth: animate(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), false) };
}
