// Qatari number plates, drawn on a canvas. The private plate follows the design in use since 2012:
// 520 x 110 mm, white with a black rim, the flag's maroon and nine points at the left with QATAR
// down it, then the country's name in Arabic and up to six black digits. All numbers are made up.
import * as THREE from 'three';
import { rng } from './city-util.js';

const MAROON = '#8a1538', INK = '#111214', ARABIC = '"Geeza Pro","Noto Naskh Arabic","Noto Sans Arabic","Segoe UI","Times New Roman",serif', LATIN = 'Arial,Helvetica,sans-serif';
export const PLATE = { w: .52, h: .11 }, MOTO_PLATE = { w: .2, h: .13 };

// Digits as pen strokes in a 30 x 64 box, so that they look the same on every device.
const oval = (c, x, y, rx, ry) => { c.moveTo(x + rx, y); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
const DIGIT = [
  c => c.roundRect(0, 0, 30, 64, 15),
  c => { c.moveTo(5, 13); c.lineTo(19, 1); c.lineTo(19, 69); },
  c => { c.moveTo(0, 16); c.bezierCurveTo(0, -5, 30, -5, 30, 17); c.bezierCurveTo(30, 32, 6, 44, 2, 64); c.lineTo(33, 64); },
  c => { c.moveTo(1, 13); c.bezierCurveTo(3, -5, 29, -4, 29, 15); c.bezierCurveTo(29, 27, 20, 30, 11, 30); c.bezierCurveTo(22, 30, 30, 34, 30, 47); c.bezierCurveTo(30, 69, 2, 69, 0, 50); },
  c => { c.moveTo(17, -5); c.lineTo(0, 47); c.lineTo(35, 47); c.moveTo(24, 27); c.lineTo(24, 69); },
  c => { c.moveTo(30, 0); c.lineTo(4, 0); c.lineTo(2, 30); c.bezierCurveTo(9, 21, 30, 20, 30, 43); c.bezierCurveTo(30, 70, 2, 69, 0, 52); },
  c => { c.moveTo(21, -4); c.bezierCurveTo(9, 14, 0, 30, 0, 46); oval(c, 15, 46, 15, 18); },
  c => { c.moveTo(-3, 0); c.lineTo(29, 0); c.lineTo(9, 69); },
  c => { oval(c, 15, 15, 13, 15); oval(c, 15, 47, 15, 17); },
  c => { c.moveTo(9, 68); c.bezierCurveTo(21, 50, 30, 34, 30, 18); oval(c, 15, 18, 15, 18); },
];
/** Digits centred on (x, y), `h` tall; a pale edge below right makes them look pressed into the metal. */
function digits(c, text, x, y, h, gap = 51) {
  const k = h / 75, left = x - ((text.length - 1) * gap + 30) * k / 2;
  c.lineJoin = 'round'; c.lineCap = 'butt';
  for (const [d, ink] of [[1.6, 'rgba(0,0,0,.22)'], [0, INK]]) for (let i = 0; i < text.length; i++) {
    c.save(); c.translate(left + i * gap * k + d, y - 32 * k + d); c.scale(k, k); c.beginPath(); DIGIT[+text[i]](c); c.strokeStyle = ink; c.lineWidth = 11; c.stroke(); c.restore();
  }
}
function base(c, w, h, fill) {
  c.fillStyle = '#17181a'; c.fillRect(0, 0, w, h);
  c.beginPath(); c.roundRect(1.5, 1.5, w - 3, h - 3, 9); c.fillStyle = fill; c.fill();
  c.beginPath(); c.roundRect(4.5, 4.5, w - 9, h - 9, 7); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
}
/** The flag at the left: maroon, with the nine points along its right edge. */
function flag(c, h, x0, x1, tip, points = 9) {
  const top = 6.5, step = (h - 13) / points;
  c.beginPath(); c.moveTo(x0, top); c.lineTo(x1, top);
  for (let i = 0; i < points; i++) { c.lineTo(tip, top + (i + .5) * step); c.lineTo(x1, top + (i + 1) * step); }
  c.lineTo(x0, h - top); c.closePath(); c.fillStyle = MAROON; c.fill();
}
function words(c, text, x, y, size, font, ink, weight = 'bold', max) { c.font = `${weight} ${size}px ${font}`; c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y, max); }
const bolt = (c, x, y) => { c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fillStyle = '#8f9294'; c.fill(); c.beginPath(); c.arc(x - .6, y - .6, 1.7, 0, 7); c.fillStyle = '#d5d7d8'; c.fill(); };

const DRAW = {
  private(c, n) {
    base(c, 520, 110, '#f6f6f2'); flag(c, 110, 6.5, 42, 54);
    [...'QATAR'].forEach((q, i) => words(c, q, 25, 18 + i * 18.7, 19, LATIN, '#fff'));
    words(c, 'قطر', 122, 52, 58, ARABIC, INK, 'bold', 96); digits(c, n, 335, 55, 76); bolt(c, 66, 55); bolt(c, 504, 55);
  },
  taxi(c, n) {
    base(c, 520, 110, '#cfd2d3'); words(c, 'تاكسي', 88, 34, 38, ARABIC, INK, 'bold', 136); words(c, 'TAXI', 88, 77, 34, LATIN, INK);
    c.fillStyle = INK; c.fillRect(168, 7, 3, 96); digits(c, n, 340, 55, 76); bolt(c, 502, 55);
  },
  bus(c, n) {
    base(c, 520, 110, '#f6f6f2'); c.fillStyle = MAROON; c.fillRect(6.5, 6.5, 142, 97);
    words(c, 'قطر', 78, 34, 44, ARABIC, '#fff', 'bold', 120); words(c, 'QATAR', 78, 78, 28, LATIN, '#fff'); digits(c, n, 332, 55, 76); bolt(c, 502, 55);
  },
  moto(c, n) {
    base(c, 200, 130, '#f6f6f2'); flag(c, 130, 6.5, 34, 45);
    [...'QATAR'].forEach((q, i) => words(c, q, 20, 23 + i * 21, 19, LATIN, '#fff'));
    words(c, 'قطر', 118, 34, 42, ARABIC, INK, 'bold', 90); digits(c, n, 119, 88, 58, 47);
  },
};
const number = (rand, kind) => String(kind === 'moto' ? 10 + Math.floor(rand() * 990) : rand() < .12 ? 10000 + Math.floor(rand() * 90000) : 100000 + Math.floor(rand() * 900000));
function cell(c, kind, n, x, y, w, h) {
  const size = kind === 'moto' ? [200, 130] : [520, 110];
  c.save(); c.translate(x, y); c.scale(w / size[0], h / size[1]); DRAW[kind](c, n); c.restore();
}
function texture(canvas) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const finish = map => new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0, roughness: .45, envMapIntensity: .6 });

// At night: the small lamp above a plate, and less white, so that headlights behind it do not wash the number out.
const lit = (m, v) => { m.emissiveIntensity = v * .22; m.color.setScalar(1 - v * .65); };

// ---------- traffic: many plates in one draw call, each showing its own cell of a shared sheet ----------
const COLS = 4, ROWS = 16, SHEET = { private: [0, 42], taxi: [42, 7], bus: [49, 4], moto: [53, 11] };
export function trafficPlates(max, high) {
  const W = high ? 512 : 256, H = W / 4, el = document.createElement('canvas'), rand = rng(974); el.width = W * COLS; el.height = H * ROWS;
  const c = el.getContext('2d');
  for (const [kind, [from, count]] of Object.entries(SHEET)) for (let i = from; i < from + count; i++) cell(c, kind, number(rand, kind), (i % COLS) * W, Math.floor(i / COLS) * H, W, H);
  const map = texture(el), material = finish(map);
  material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float iCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec2 at_ = (vec2(mod(iCell, ${COLS}.0), ${ROWS - 1}.0 - floor(iCell / ${COLS}.0)) + mix(vec2(0.004, 0.012), vec2(0.996, 0.988), uv)) / vec2(${COLS}.0, ${ROWS}.0);
        vMapUv = at_; vEmissiveMapUv = at_;`)
      // Drawn a little nearer than it is, in depth only, to stay in front of the plate holder (see life-vehicles.js).
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 near_ = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.13 / max(1.0, length(mvPosition.xyz))), 1.0); gl_Position.z = near_.z / near_.w * gl_Position.w;`);
  };
  const geometry = new THREE.PlaneGeometry(1, 1), mesh = new THREE.InstancedMesh(geometry, material, max), cells = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('iCell', cells); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.name = 'traffic-plates'; mesh.data = { iCell: cells };
  return {
    mesh, setNight(v) { lit(material, v); },
    /** Which cell a vehicle wears: `t` in 0..1 stays with it for as long as it is on the road. */
    cellFor(kind, t) { const [from, count] = SHEET[kind] || SHEET.private; return from + Math.floor((t * 7919 % 1) * count); },
    /** Plate i on the vehicle whose matrix is at v[o]. at = [side, y, z, moto]; side 1 faces back, -1 forward. */
    put(i, v, o, [side, y, z, moto], pitch, index) {
      const c = Math.cos(pitch), s = Math.sin(pitch), size = moto ? MOTO_PLATE : PLATE, m = mesh.instanceMatrix.array, q = i * 16;
      const py = .5 + c * (y - .5) - s * z, pz = s * (y - .5) + c * z;   // the body pitches about a point half a metre up
      for (let k = 0; k < 3; k++) {
        const X = v[o + k], Y = v[o + 4 + k], Z = v[o + 8 + k];
        m[q + k] = X * side * size.w; m[q + 4 + k] = (Y * c + Z * s) * size.h; m[q + 8 + k] = (Z * c - Y * s) * side; m[q + 12 + k] = v[o + 12 + k] + Y * py + Z * pz;
      }
      m[q + 3] = m[q + 7] = m[q + 11] = 0; m[q + 15] = 1; cells.array[i] = index;
    },
    dispose() { map.dispose(); material.dispose(); geometry.dispose(); mesh.dispose(); },
  };
}

// ---------- the player's own plates ----------
const mine = { private: number(Math.random, 'private'), moto: number(Math.random, 'moto') };   // the same all visit
/** at: [x, y, z, turn about Y, width, height]. Returns { setNight, dispose }. */
export function addPlates(parent, kind, panels) {
  const el = document.createElement('canvas'); el.width = kind === 'moto' ? 400 : 1040; el.height = kind === 'moto' ? 260 : 220;
  cell(el.getContext('2d'), kind, mine[kind], 0, 0, el.width, el.height);
  const map = texture(el), material = finish(map), geometry = new THREE.PlaneGeometry(1, 1), group = new THREE.Group();
  for (const [x, y, z, turn, w, h] of panels) { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.y = turn; m.scale.set(w, h, 1); m.receiveShadow = true; group.add(m); }
  parent.add(group);
  return { setNight(v) { lit(material, v); }, dispose() { map.dispose(); material.dispose(); geometry.dispose(); } };
}
