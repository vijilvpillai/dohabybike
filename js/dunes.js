// The desert at the Inland Sea: draws the ground of dune-field.js around the camera, the water, and a camp.
// buildDunes() returns the same things as buildCity() in city.js, plus `hilly`, which turns on slopes and jumps.
import * as THREE from 'three';
import { createField, CELL } from './dune-field.js';
import { createUniforms } from './city-shared.js';
import { waterMaterial } from './city-street-surface.js';
import { PHOTO_GLSL, loadPhotos } from './photo.js';
import { PartKit, vec, tube, bentTube, ball, box, loft } from './bike-parts.js';
import { vehicleMaterials, lampSwitch } from './moto-mesh.js';
import { rng } from './city-util.js';

const TILE = 64;   // cells along a tile of ground, 256 m
const SAND = { type: 'sand', grip: .86, roll: 1.7, road: null }, SHORE = { type: 'sand', grip: 1, roll: 1, road: null }, WATER = { type: 'water', grip: .3, roll: 12, road: null };

/** The city object that the menus, the small map and the boats expect, for a place without streets. */
export function dunesCity(map, field) {
  const h = map.half;
  // The water as a polygon, for the small map and the boats: the edge of the wet cells, traced coarsely.
  const S = 32, wet = (x, z) => field.shore(x, z) < 0, areas = [];
  for (let z = -h; z < h; z += S) { let from = null; for (let x = -h; x <= h; x += S) { const w = x < h && wet(x + S / 2, z + S / 2); if (w && from === null) from = x; if (!w && from !== null) { areas.push({ kind: 'water', ring: [[from, z], [x, z], [x, z + S], [from, z + S]], holes: [] }); from = null; } } }
  return { wild: true, sea: true, origin: map.origin, bounds: { minX: -h, maxX: h, minZ: -h, maxZ: h }, roads: [], buildings: [], trees: [], areas, spawn: { x: 0, z: 0, heading: 0 } };
}

export function buildDunes(map, { quality = 'high' } = {}) {
  const high = quality !== 'low', field = createField(map), city = dunesCity(map, field), group = new THREE.Group(); group.name = 'dunes';
  // The camp stands on a level place with dunes behind it and the water in sight.
  const camp = findCamp(field); field.pads.push([camp.x, camp.z, 46, Math.max(2.2, field.plain(camp.x, camp.z))]);
  const uniforms = createUniforms(high); let gone = false;
  const photos = loadPhotos(high).then((p) => { if (gone) return; uniforms.uPhC.value = p.colour; uniforms.uPhN.value = p.relief; uniforms.uPh.value = 1; }).catch((e) => console.warn('Photo textures not loaded:', e));
  const material = sandMaterial(uniforms);

  // --- ground near by: tiles that get coarser with distance; skirts hide the cracks between them
  const count = field.n / TILE, tiles = [], RANGE = high ? [190, 420, 900] : [130, 300, 700];
  function geometry(ti, tj, step) {
    const q = TILE / step, w = q + 1, pos = [], nor = [], shore = [], idx = [], add = (i, j, drop) => {
      const x = i * CELL - field.half, z = j * CELL - field.half, y = field.node(i, j), dx = (field.node(i + 1, j) - field.node(i - 1, j)) / (2 * CELL), dz = (field.node(i, j + 1) - field.node(i, j - 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz);
      pos.push(x, y - drop, z); nor.push(-dx / l, 1 / l, -dz / l); shore.push(field.shore(x, z));
    };
    for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) add(ti * TILE + a * step, tj * TILE + b * step, 0);
    for (let b = 0; b < q; b++) for (let a = 0; a < q; a++) { const o = b * w + a; idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
    const drop = step * 1.6, edge = (at, flip) => { const s = pos.length / 3; for (let a = 0; a < w; a++) { const [i, j] = at(a); add(ti * TILE + i * step, tj * TILE + j * step, drop); } for (let a = 0; a < q; a++) { const [i, j] = at(a), [k, l] = at(a + 1), o = j * w + i, p = l * w + k; if (flip) idx.push(o, s + a, p, p, s + a, s + a + 1); else idx.push(o, p, s + a, p, s + a + 1, s + a); } };
    edge((a) => [a, 0], false); edge((a) => [a, q], true); edge((a) => [0, a], true); edge((a) => [q, a], false);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  }
  for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); mesh.receiveShadow = true; mesh.name = 'sand'; mesh.matrixAutoUpdate = false; group.add(mesh);
    tiles.push({ mesh, i, j, x: (i + .5) * TILE * CELL - field.half, z: (j + .5) * TILE * CELL - field.half, made: {}, step: 0 });
  }
  let lx = Infinity, lz = Infinity, waiting = false;
  function lay(x, z) {
    const jump = Math.hypot(x - lx, z - lz); if (jump < 12 && !waiting) return;
    let budget = jump > 200 ? Infinity : 2; lx = x; lz = z; waiting = false;   // a few new pieces per frame, so that driving never stutters
    const near = tiles.map((t) => [Math.hypot(Math.max(0, Math.abs(t.x - x) - TILE * CELL / 2), Math.max(0, Math.abs(t.z - z) - TILE * CELL / 2)), t]).sort((a, b) => a[0] - b[0]);
    for (const [d, t] of near) {
      const step = d < RANGE[0] ? 1 : d < RANGE[1] ? 2 : d < RANGE[2] ? 4 : 8; if (step === t.step) continue;
      if (!t.made[step]) { if (budget-- <= 0) { waiting = true; continue; } t.made[step] = geometry(t.i, t.j, step); }
      t.mesh.geometry = t.made[step]; t.step = step;
    }
  }

  // --- the desert beyond, one coarse sheet with the near ground sunk out of sight below it
  {
    const R = 7000, N = 100, step = R * 2 / N, pos = [], shore = [], idx = [];
    for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) { const x = a * step - R, z = b * step - R, e = Math.max(Math.abs(x), Math.abs(z)), d = field.shoreExact(x, z); let y = field.far(x, z); if (e < field.half + 10) y = Math.min(y, 0) - 14; pos.push(x, y * (e > 5500 ? .6 : 1), z); shore.push(d); if (a && b) { const o = b * (N + 1) + a, p = o - N - 1; idx.push(p - 1, o - 1, p, p, o - 1, o); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.name = 'far sand'; group.add(m);
  }
  const lagoon = new THREE.PlaneGeometry(15000, 15000).rotateX(-Math.PI / 2), tint = new THREE.Color(0x14707a);
  lagoon.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [tint.r, tint.g, tint.b]), 3));
  const water = new THREE.Mesh(lagoon, waterMaterial(uniforms)); water.name = 'water'; water.renderOrder = 1; water.receiveShadow = true; group.add(water);

  const site = buildCamp(camp, field); group.add(site.group);
  const spray = createSpray(high); group.add(spray.points);

  // --- where to go
  const crests = field.crests(7, 380), goals = [{ name: 'Desert camp', x: camp.x + 16, z: camp.z + 14 }];
  crests.forEach(([x, z, h], i) => goals.push({ name: i ? `Crest, ${Math.round(h)} m` : `Highest dune, ${Math.round(h)} m`, x, z }));
  for (const [name, x, z] of [['Inland Sea beach', 430, 560], ['Lagoon lookout', 860, 160]]) { const p = toShore(field, x, z, 26); if (p) goals.push({ name, ...p }); }
  // Set off beside the camp, facing the nearest high crest.
  const first = [...crests].sort((a, b) => Math.hypot(a[0] - camp.x, a[1] - camp.z) - Math.hypot(b[0] - camp.x, b[1] - camp.z))[0], start = { x: camp.x + 24, z: camp.z - 20 };
  city.spawn = { ...start, heading: first ? Math.atan2(first[0] - start.x, -(first[1] - start.z)) : 0 };
  const seaFront = toShore(field, 760, 420, -45); if (seaFront) city.moor = { ...seaFront, heading: 2.2 };   // where boats set off

  const DAY = { high: new THREE.Color(0x6f9cc4), low: new THREE.Color(0xf6cf9a) }, NIGHT = { high: new THREE.Color(0x070b18), low: new THREE.Color(0x2a2434) };
  function setTime(t01) { const t = Math.min(1, Math.max(0, Number(t01) || 0)), night = THREE.MathUtils.smoothstep(t, .3, .85); uniforms.uNight.value = night; uniforms.uSkyHigh.value.lerpColors(DAY.high, NIGHT.high, t); uniforms.uSkyLow.value.lerpColors(DAY.low, NIGHT.low, t); site.setNight(night); }
  function resolve(x, z, r) { for (const [cx, cz, R] of site.solid) { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); if (d < R + r && d > 1e-4) return { x: cx + dx / d * (R + r), z: cz + dz / d * (R + r), nx: dx / d, nz: dz / d }; } return null; }
  function surfaceAt(x, z) { const d = field.shore(x, z); return d < -1 ? WATER : d < 14 ? SHORE : SAND; }
  function dispose() { gone = true; for (const t of tiles) for (const g of Object.values(t.made)) g.dispose(); group.traverse((o) => { o.geometry?.dispose(); if (o.material) for (const m of [o.material].flat()) m.dispose(); }); for (const u of Object.values(uniforms)) if (u.value?.isTexture && u !== uniforms.uPhC && u !== uniforms.uPhN) u.value.dispose(); group.removeFromParent(); }
  lay(city.spawn.x, city.spawn.z); setTime(0);
  return { city, group, hilly: true, resolve, surfaceAt, heightAt: field.heightAt, setTime, dispose, photos, goals, spray: spray.throw,
    update(dt, cam) { uniforms.uTime.value = (uniforms.uTime.value + (dt || 0)) % 10000; if (cam) lay(cam.x, cam.z); spray.update(dt || 0); site.update(dt || 0); },
    /** Shaded relief for the small map, one pixel per `step` metres. */
    relief(step = 8) {
      const n = Math.round(map.half * 2 / step), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), img = g.createImageData(n, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * step - map.half, z = j * step - map.half, h = field.heightAt(x, z), s = (field.heightAt(x + step, z) - h + field.heightAt(x, z + step) - h) / step, o = (j * n + i) * 4, k = 1 + Math.max(-.32, Math.min(.2, s * .55)) + h * .004; if (field.shore(x, z) < 0) { img.data.set([127, 185, 207, 255], o); continue; } img.data.set([226 * k, 192 * k, 146 * k, 255], o); }
      g.putImageData(img, 0, 0); return c;
    },
    stats: { crests: crests.length, highest: Math.round(crests[0]?.[2] || 0) } };
}

function findCamp(field) {
  let best = null, score = -1e9;
  for (let x = -500; x <= 800; x += 40) for (let z = -500; z <= 700; z += 40) { const d = field.shore(x, z); if (d < 190 || d > 520) continue; let lo = 1e9, hi = -1e9; for (let a = 0; a < 8; a++) { const h = field.plain(x + Math.cos(a * .785) * 45, z + Math.sin(a * .785) * 45); lo = Math.min(lo, h); hi = Math.max(hi, h); } const s = -(hi - lo) * 3 - Math.abs(d - 300) * .01; if (s > score) { score = s; best = { x, z }; } }
  return best || { x: 0, z: 0 };
}
function toShore(field, x, z, off) { // the point near (x, z) that lies `off` metres inland of the water's edge
  for (let i = 0; i < 60; i++) { const e = field.shore(x, z) - off, gx = field.shore(x + 12, z) - field.shore(x - 12, z), gz = field.shore(x, z + 12) - field.shore(x, z - 12), l = Math.hypot(gx, gz) || 1; if (Math.abs(e) < 3) return Math.max(Math.abs(x), Math.abs(z)) < field.half - 40 ? { x, z } : null; x -= gx / l * e * .6; z -= gz / l * e * .6; }
  return null;
}

/** Wind ripples close by, photographed sand, darker where it is wet. */
function sandMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: .96, metalness: 0, envMapIntensity: .8 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShore; varying float vShore; varying vec3 vPosW, vNorW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPosW = (modelMatrix * vec4(position, 1.0)).xyz; vNorW = normal; vShore = aShore;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNoise; varying float vShore; varying vec3 vPosW, vNorW; vec3 sandTilt; ${PHOTO_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 P = vPosW.xz; float away = distance(vPosW, cameraPosition), steep = smoothstep(0.86, 0.76, normalize(vNorW).y);
      vec3 n1 = texture2D(uNoise, P * 0.0041).rgb, n2 = texture2D(uNoise, P * 0.031).rgb;
      vec3 sandc = mix(vec3(0.60, 0.395, 0.215), vec3(0.72, 0.51, 0.30), n1.r); sandc *= 0.9 + 0.16 * n2.g; sandc = mix(sandc, sandc * vec3(1.06, 1.0, 0.92), steep);
      vec3 pc; vec2 ps; float pr; photo(2.0, P / 2.1, n2.g, pc, ps, pr); sandc *= mix(1.0, dot(pc, vec3(0.333)) / 0.36, uPh * 0.55 * (1.0 - smoothstep(20.0, 120.0, away)));
      // Ripples lie across the wind and never on the slip faces, where the sand slides.
      float near_ = (1.0 - smoothstep(12.0, 46.0, away)) * (1.0 - steep) * smoothstep(6.0, 20.0, vShore), w = dot(P, vec2(0.342, 0.94)) * 38.0 + (n2.r * 9.0 + texture2D(uNoise, P * 0.11).g * 5.0);
      float px = fwidth(w); float rip = near_ * (1.0 - smoothstep(0.8, 2.4, px)); sandc *= 1.0 + 0.09 * rip * sin(w);
      sandTilt = vec3(0.342, 0.0, 0.94) * cos(w) * 0.24 * rip + vec3(ps.x, 0.0, ps.y) * uPh * 0.35 * (1.0 - smoothstep(8.0, 40.0, away));
      float wet = 1.0 - smoothstep(1.0, 16.0, vShore + n2.r * 5.0); sandc = mix(sandc, sandc * vec3(0.50, 0.49, 0.50), wet); sandc = mix(sandc, vec3(0.80, 0.72, 0.60), (1.0 - smoothstep(16.0, 60.0, vShore)) * (1.0 - wet) * 0.35);
      diffuseColor.rgb = sandc;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, wet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(sandTilt, 0.0)).xyz);');
  };
  return m;
}

/** Sand thrown up by the wheels: soft puffs that rise, spread and fall. */
function createSpray(high) {
  const N = high ? 220 : 110, pos = new Float32Array(N * 3).fill(-999), age = new Float32Array(N).fill(9), vel = new Float32Array(N * 3), g = new THREE.BufferGeometry();
  const a = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), b = new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', a); g.setAttribute('aAge', b);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { tint: { value: new THREE.Color(.78, .60, .40) }, scale: { value: 520 } },
    vertexShader: 'attribute float aAge; varying float k; uniform float scale; void main(){ k = clamp(aAge, 0., 1.); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = aAge >= 1. ? 0. : min(260., scale * (.5 + 2.1 * k) / max(1., -p.z)); }',
    fragmentShader: 'varying float k; uniform vec3 tint; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = (1. - smoothstep(.1, 1., d)) * (1. - k) * .42; if (a < .01) discard; gl_FragColor = vec4(tint, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const points = new THREE.Points(g, m); points.frustumCulled = false; points.renderOrder = 6; points.name = 'spray'; let next = 0, owed = 0;
  return { points,
    throw(dt, s, y, amount, wide) { // s: vehicle state; y: ground height; amount 0..1
      owed += amount * (high ? 95 : 48) * dt; const fx = Math.sin(s.heading), fz = -Math.cos(s.heading);
      while (owed >= 1) { owed--; const i = next++ % N, side = (Math.random() < .5 ? -1 : 1) * wide, o = i * 3; pos[o] = s.x - fx * 1.4 - fz * side; pos[o + 1] = y + .15; pos[o + 2] = s.z - fz * 1.4 + fx * side; const v = Math.abs(s.speed); vel[o] = fx * v * .25 + (Math.random() - .5) * 2.4 - fz * side * .8; vel[o + 1] = 1 + Math.random() * (1.4 + v * .13); vel[o + 2] = fz * v * .25 + (Math.random() - .5) * 2.4 + fx * side * .8; age[i] = Math.random() * .12; }
    },
    update(dt) { let live = false; for (let i = 0; i < N; i++) if (age[i] < 1) { live = true; age[i] += dt / 1.15; const o = i * 3; vel[o + 1] -= 3.4 * dt; const d = Math.exp(-1.7 * dt); vel[o] *= d; vel[o + 2] *= d; pos[o] += (vel[o] + .8) * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += (vel[o + 2] + 1.6) * dt; } if (live) { a.needsUpdate = b.needsUpdate = true; } points.visible = live; } };
}

/** Black goat-hair tents round a fire, carpets, lanterns, flags and resting camels. */
function buildCamp({ x: cx, z: cz }, field) {
  const kit = new PartKit(), group = new THREE.Group(); group.name = 'camp'; const root = kit.bone(group), y0 = field.heightAt(cx, cz), rand = rng(8), solid = [], f = (g, c, b = 'matte') => kit.add(root, g, c, b);
  const put = (g, x, z, turn = 0) => g.rotateY(turn).translate(cx + x, field.heightAt(cx + x, cz + z), cz + z);
  const sheet = (p) => { const g = new THREE.BufferGeometry(), a = [], i = []; p.forEach((q) => { const o = a.length / 3; a.push(...q.flat()); i.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2); }); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setIndex(i); g.computeVertexNormals(); const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat; };
  const tent = (x, z, turn, w, cloth, band) => { // open towards +z
    const h = w / 2, P = (g, c, b) => f(put(g, x, z, turn), c, b);
    P(sheet([[[-h, 2.1, 2.6], [h, 2.1, 2.6], [h, 2.9, 0], [-h, 2.9, 0]], [[-h, 2.9, 0], [h, 2.9, 0], [h, 1.7, -2.8], [-h, 1.7, -2.8]], [[-h, 1.7, -2.8], [h, 1.7, -2.8], [h, 0, -3.1], [-h, 0, -3.1]], [[-h, 2.9, 0], [-h, 1.7, -2.8], [-h, 0, -3.1], [-h, 0, 0]], [[h, 2.9, 0], [h, 1.7, -2.8], [h, 0, -3.1], [h, 0, 0]]]), cloth);
    P(sheet([[[-h, 1.05, -2.98], [h, 1.05, -2.98], [h, .7, -3.03], [-h, .7, -3.03]], [[-h, 2.13, 2.62], [h, 2.13, 2.62], [h, 1.9, 2.66], [-h, 1.9, 2.66]]]), band);
    for (let i = 0; i <= 3; i++) { const px = -h + .2 + (w - .4) * i / 3; P(tube(vec(px, 0, 2.55), vec(px, 2.12, 2.55), .05, .04, 6), '#7a5a3a'); P(tube(vec(px, 0, 0), vec(px, 2.9, 0), .06, .05, 6), '#7a5a3a'); P(tube(vec(px, 2.1, 2.6), vec(px * 1.05, .05, 5.2), .012, .012, 4), '#cbb893'); }
    P(box(0, .04, -.2, w - .6, .06, 5), '#8a1538'); P(box(0, .06, -.2, w - 1.4, .06, 4.2), '#c7a56b'); P(box(0, .075, -.2, w - 1.8, .06, 3.8), '#6e1230');
    for (let i = 0; i < Math.floor(w / 1.7); i++) P(loft([{ y: .1, rx: .72, rz: .3, sq: 4 }, { y: .42, rx: .7, rz: .24, sq: 4 }, { y: .5, rx: .55, rz: .14, sq: 4 }], 12).translate(-h + 1.1 + i * 1.7, 0, -2.4), i % 2 ? '#8a1538' : '#e6d3ae');
    P(ball(h - .8, 1.95, 2.2, .11, .15, .11, 8), '#ffd38a', 'headLight'); P(ball(-h + .8, 1.95, 2.2, .11, .15, .11, 8), '#ffd38a', 'headLight');
    for (let a = -h + 1.6; a <= h - 1.5; a += 2.4) solid.push([cx + x + Math.cos(turn) * a - Math.sin(turn) * .4, cz + z - Math.sin(turn) * a - Math.cos(turn) * .4, 2.9]);
  };
  tent(0, -15, 0, 12, '#2b2622', '#e8ddc6'); tent(-17, -5, 1.15, 9, '#2f2925', '#a8322d'); tent(16, -6, -1.05, 9, '#e9dfca', '#8a1538');
  // Fire, logs and coffee pots
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; f(put(ball(0, .1, 0, .2, .15, .18, 7), Math.cos(a) * .95, Math.sin(a) * .95), '#6b6259'); }
  for (let i = 0; i < 5; i++) { const a = i * 1.26; f(put(tube(vec(Math.cos(a) * .6, .08, Math.sin(a) * .6), vec(-Math.cos(a) * .12, .42, -Math.sin(a) * .12), .06, .04, 6), 0, 0), '#4a3322'); }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.34, 1.05, 9, 1, true).translate(0, .62, 0), new THREE.MeshBasicMaterial({ color: 0xffa23c, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, fog: false })); flame.position.set(cx, y0, cz); group.add(flame);
  const glow = new THREE.PointLight(0xff9a45, 0, 30, 1.6); glow.position.set(cx, y0 + 1.4, cz); group.add(glow); solid.push([cx, cz, 1.1]);
  for (let i = 0; i < 7; i++) { const a = .5 + i * .8, c = ['#8a1538', '#e6d3ae', '#2f4b5c'][i % 3]; f(put(loft([{ y: 0, rx: .55, rz: .5, sq: 3 }, { y: .22, rx: .58, rz: .52, sq: 3 }, { y: .3, rx: .4, rz: .36, sq: 3 }], 12), Math.cos(a) * 3.4, Math.sin(a) * 3.4), c); }
  for (const [x, z, h] of [[-9, 9, 7], [10, 9, 7]]) { f(put(tube(vec(0, 0, 0), vec(0, h, 0), .06, .04, 8), x, z), '#d8dadc', 'gloss'); f(put(box(.28, h - .55, 0, .5, .95, .02), x, z), '#ffffff'); f(put(box(1.2, h - .55, 0, 1.4, .95, .02), x, z), '#8a1538'); solid.push([cx + x, cz + z, .3]); }
  // Camels: some up, some couched
  const camel = (x, z, turn, down) => {
    const c = ['#b98a55', '#a67845', '#c99f6b'][Math.floor(rand() * 3)], L = down ? .62 : 1.62, P = (g, col = c) => f(put(g, x, z, turn), col);
    P(ball(0, L, 0, .46, .5, 1.0, 14)); P(ball(0, L + .5, .05, .3, .42, .42, 12)); P(ball(0, L + .02, .8, .38, .42, .42, 10)); P(bentTube([vec(0, L + .1, -.85), vec(0, L - .12, -1.32), vec(0, L + .4, -1.72), vec(0, L + .92, -1.78)], .16, 14, 8)); P(ball(0, L + 1.02, -1.95, .13, .15, .33, 10)); P(ball(0, L + .95, -2.2, .09, .09, .13, 8), '#8d6238');
    for (const s of [-1, 1]) { P(ball(s * .1, L + 1.17, -1.76, .035, .09, .04, 6)); for (const e of [-.62, .62]) if (down) P(ball(s * .34, .16, e, .13, .14, .46, 8)); else { P(tube(vec(s * .24, L - .15, e), vec(s * .24, .75, e * 1.04), .13, .075, 8)); P(tube(vec(s * .24, .75, e * 1.04), vec(s * .24, .05, e), .07, .055, 8)); P(ball(s * .24, .06, e - .04, .1, .07, .13, 8), '#7d5836'); } }
    P(box(0, L + .42, .05, .98, .07, 1.0), '#8a1538'); P(box(0, L + .46, .05, .7, .07, .7), '#e6c277'); P(tube(vec(0, L + .1, 1.0), vec(0, L - .55, 1.12), .035, .02, 6)); solid.push([cx + x, cz + z, 1.15]);
  };
  camel(-13, 14, .6, true); camel(-9, 17, 1.0, true); camel(-16.500, 18, .2, false); camel(-5, 19, -.5, false); camel(-11.500, 21.500, 1.9, true); camel(-20, 13, -.4, false);
  const materials = vehicleMaterials(), { meshes } = kit.build(group, materials), lamps = lampSwitch(materials); for (const m of Object.values(meshes)) { m.castShadow = m.receiveShadow = true; }
  let night = 0, t = 0;
  return { group, solid, setNight(v) { night = v; lamps.set(v); }, update(dt) { t += dt; const k = .85 + .15 * Math.sin(t * 11) + .1 * Math.sin(t * 17.300); flame.scale.set(k, .8 + .35 * k, k); flame.rotation.y = t * 2; glow.intensity = (6 + night * 60) * k; } };
}
