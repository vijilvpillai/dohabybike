// Pedestrians: they stroll along footways and pavements, stand and chat, jog by the sea, and step out of the player's way.
// Nobody is ever knocked over; someone in the way simply moves aside.
//   life-figures.js  the figures and their walk cycle
import * as THREE from 'three';
import { cleanLine, isAirfield, rng, roadClass } from './city-util.js';
import { offsetLine, resample } from './life-graph.js';
import { figureGeometries, figureMaterials } from './life-figures.js';
import { commit, flatAt, instanced, softDisc } from './life-mesh.js';

const STEP = 1.5, SKINS = ['#f0c8a4', '#d9a679', '#c08a5e', '#a06a42', '#7d4e30', '#5a3722'];
const SHIRTS = ['#dfe6ee', '#ffffff', '#8fb0cf', '#2f3e57', '#6b7d5c', '#a5483c', '#d8c9a8', '#3b3d42', '#c08a3a', '#7f8f9c', '#4d6d86', '#b7a9c4'];
const TROUSERS = ['#23262e', '#2f3a50', '#54575c', '#8a7a5f', '#3d3a36', '#1c1d21', '#6a6f78'];
const ABAYAS = ['#0d0d10', '#0d0d10', '#121118', '#1a1720', '#2a2430', '#3a3129'], SCARVES = ['#0e0e11', '#0e0e11', '#1a181d', '#8c7d72', '#b9a99b', '#43465a'];
const HAIR = 1, CAP = 2, HARDHAT = 4, PACK = 8, SLEEVES = 16, BAG = 1;

/** Lines that can be walked: the middle of mapped footways, and pavements beside streets, cut wherever they are not clear. */
function walkways(city, surfaceAt, resolve) {
  const lines = [], clear = (x, z, r = 0.45) => { const t = surfaceAt(x, z).type; return t !== 'asphalt' && t !== 'water' && !resolve(x, z, r); };
  const cut = (pts, half, weight, sea) => {
    let run = [];
    const flush = () => { if (run.length * STEP >= 14) lines.push(make(run, half, weight, sea)); run = []; };
    for (const p of pts) if (clear(p[0], p[1])) run.push(p); else flush();
    flush();
  };
  const b = city.bounds, within = (p) => p[0] > b.minX - 20 && p[0] < b.maxX + 20 && p[1] > b.minZ - 20 && p[1] < b.maxZ + 20;
  for (const r of city.roads) {
    if (r.tunnel || r.kind === 'steps') continue;
    const k = roadClass(r), pts = cleanLine(r.pts); if (pts.length < 2 || !pts.some(within)) continue;
    const even = resample(pts, STEP);
    if (k.path) {
      if (r.kind === 'track' || r.kind === 'cycleway' || isAirfield(r)) continue;
      cut(even, Math.max(0.25, k.half - 0.45), 1.6, null);
    } else if (k.rank >= 2) for (const side of [1, -1]) cut(offsetLine(even, side * (k.half + k.side * 0.74)), 0.22, k.rank >= 3 ? 0.8 : 1, null);
  }
  for (const l of lines) { // the waterfront is where people jog
    let wet = 0, seen = 0;
    for (let i = 0; i < l.n; i += 12) { seen++; for (let a = 0; a < 6; a++) if (surfaceAt(l.x[i] + Math.cos(a * 1.047) * 28, l.z[i] + Math.sin(a * 1.047) * 28).type === 'water') { wet++; break; } }
    l.sea = wet / seen > 0.4 && l.len > 60; if (l.sea) l.weight *= 2.2;
  }
  // Join ends to other lines close by, if the few steps between them are clear.
  const cells = new Map(), key = (x, z) => Math.floor(x / 6) + ',' + Math.floor(z / 6);
  for (const l of lines) for (let i = 0; i < l.n; i += 2) { const k = key(l.x[i], l.z[i]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([l, i]); }
  for (const l of lines) for (const end of [0, 1]) {
    const i = end ? l.n - 1 : 0, x = l.x[i], z = l.z[i], found = new Map();
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const [o, j] of cells.get(key(x + a * 6, z + c * 6)) || []) { const d = Math.hypot(o.x[j] - x, o.z[j] - z); if (o !== l && d < 6 && (!found.has(o) || found.get(o)[1] > d)) found.set(o, [j, d]); }
    for (const [o, [j, d]] of found) { let ok = true; for (let t = 0.5; t < d && ok; t += 0.5) ok = clear(x + ((o.x[j] - x) * t) / d, z + ((o.z[j] - z) * t) / d); if (ok) l.links[end].push({ line: o, s: j * o.ds }); }
  }
  return { lines, clear };
}
function make(run, half, weight) {
  const n = run.length, l = { n, x: Float32Array.from(run, (p) => p[0]), z: Float32Array.from(run, (p) => p[1]), half, weight, len: 0, ds: 0, sea: false, links: [[], []] };
  for (let i = 1; i < n; i++) l.len += Math.hypot(l.x[i] - l.x[i - 1], l.z[i] - l.z[i - 1]);
  l.ds = l.len / (n - 1); return l;
}

export function createPeople(city, { quality = 'high', surfaceAt, resolve, heightAt, count } = {}) {
  const high = quality !== 'low', max = count ?? (high ? 90 : 30), NEAR = high ? 26 : 16, SHOW = 170;
  resolve ||= () => null;
  const rand = rng(29), { lines, clear } = walkways(city, surfaceAt, resolve), group = new THREE.Group(); group.name = 'people';
  const spots = [];
  for (const l of lines) for (let s = 3; s < l.len - 2; s += 5) { const i = Math.round(s / l.ds); for (let k = Math.round(l.weight * 1.5); k > 0; k--) spots.push({ l, s, x: l.x[i], z: l.z[i] }); }

  const shapes = figureGeometries(), { body, depth } = figureMaterials(), sets = {}, attrs = { iGait: 4, iTop: 4, iLow: 4, iSkin: 4 };
  for (const k in shapes) {
    const near = instanced(shapes[k].near, body, max, attrs, k), far = instanced(shapes[k].far, body, max, attrs, k + '-far');
    near.castShadow = true; near.receiveShadow = true; near.customDepthMaterial = depth; far.castShadow = high; far.customDepthMaterial = depth;
    sets[k] = { near, far, n: 0, f: 0 }; group.add(near, far);
  }
  const disc = softDisc(1.3), underMat = new THREE.MeshBasicMaterial({ map: disc, color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const under = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), underMat, max, {}, 'people-contact'); under.renderOrder = -2; group.add(under);

  const people = [], c = new THREE.Color(), pick = (list) => list[(rand() * list.length) | 0];
  for (let i = 0; i < max; i++) people.push({ on: false, id: i, x: 0, z: 0, heading: 0, line: null, s: 0, dir: 1, v: 0, pace: 1.3, lat: 0, latTo: 0, dodge: 0, away: 0, phase: 0, gait: 0, bend: 0.12, look: 0, lookTo: 0, pause: 0, still: false, jog: false, leader: null, side: 0, back: 0, fade: 0, kind: 'casual', size: 1, bits: 0, col: new Float32Array(9), cross: 0, fx: 0, fz: 0, tx: 0, tz: 0, far: 0, near: false, tight: false, y: 0, leaving: false });

  function dress(p, l, jog, like) {
    const r = rand(), dye = (hex, o) => { c.set(hex); p.col[o] = c.r; p.col[o + 1] = c.g; p.col[o + 2] = c.b; };
    p.kind = jog ? 'casual' : like === 'thobe' ? (r < 0.75 ? 'thobe' : 'casual') : like === 'abaya' ? (r < 0.7 ? 'abaya' : 'casual') : r < 0.27 ? 'thobe' : r < 0.49 ? 'abaya' : 'casual';
    const tone = rand(); p.bits = 0;
    if (p.kind === 'thobe') { dye(rand() < 0.86 ? '#f4f3ee' : pick(['#e6dcc6', '#cfd3d6']), 0); dye(rand() < 0.8 ? '#f7f6f2' : '#e9dcd6', 3); dye(SKINS[1 + ((tone * 3) | 0)], 6); p.size = 0.97 + rand() * 0.09; }
    else if (p.kind === 'abaya') { dye(pick(ABAYAS), 0); dye(pick(SCARVES), 3); dye(SKINS[(tone * 4) | 0], 6); p.size = 0.905 + rand() * 0.07; p.bits = rand() < 0.6 ? BAG : 0; }
    else {
      dye(pick(SHIRTS), 0); dye(pick(TROUSERS), 3); dye(SKINS[(tone * SKINS.length) | 0], 6); p.size = 0.92 + rand() * 0.135; p.bits = HAIR;
      const w = rand();
      if (jog) { dye(pick(['#c8d64a', '#e4e6e8', '#3f7fa8', '#d1603a', '#2c2f36']), 0); dye(pick(['#1d1f25', '#2c3444']), 3); if (w < 0.4) p.bits = CAP; }
      else if (w < 0.17) { dye(pick(['#2f4a78', '#38558a', '#8b5a2b']), 0); p.col[3] = p.col[0] * 0.92; p.col[4] = p.col[1] * 0.92; p.col[5] = p.col[2] * 0.92; p.bits = HARDHAT | SLEEVES; }
      else if (w < 0.4) { dye(pick(['#ffffff', '#dfe8f2', '#c9d8ea']), 0); dye(pick(['#22252d', '#2c3242', '#4c4f55']), 3); p.bits = HAIR | SLEEVES; }
      else { if (rand() < 0.25) p.bits = CAP; if (rand() < 0.3) p.bits |= PACK; if (rand() < 0.3) p.bits |= SLEEVES; }
    }
  }
  /** Position on p's line at s, moved sideways. */
  let px = 0, pz = 0, tx = 0, tz = 0;
  function at(l, s, off) {
    const f = Math.max(0, Math.min(l.n - 1.001, s / l.ds)), i = f | 0, t = f - i;
    tx = l.x[i + 1] - l.x[i]; tz = l.z[i + 1] - l.z[i]; const d = Math.hypot(tx, tz) || 1; tx /= d; tz /= d;
    px = l.x[i] + (l.x[i + 1] - l.x[i]) * t - tz * off; pz = l.z[i] + (l.z[i + 1] - l.z[i]) * t + tx * off;
  }
  function put(p, sp, visible) {
    Object.assign(p, { on: true, line: sp.l, s: sp.s, dir: rand() < 0.5 ? 1 : -1, dodge: 0, away: 0, phase: rand() * 6.28, pause: 0, still: false, jog: false, leader: null, back: 0, side: 0, fade: visible ? 1 : 0, v: 0, look: 0, lookTo: 0, cross: 0, leaving: false, bend: 0.08 + rand() * 0.14 });
    p.lat = (rand() * 0.7 + 0.2) * sp.l.half; // keep to the right, more or less
    const r = rand(); p.jog = sp.l.sea && r < 0.24; p.still = !p.jog && rand() < 0.2; p.pace = p.jog ? 2.5 + rand() * 0.6 : 1.05 + rand() * 0.45;
    dress(p, sp.l, p.jog, null); at(p.line, p.s, p.lat * p.dir); p.x = px; p.z = pz; p.heading = p.still ? rand() * 6.28 : Math.atan2(tx * p.dir, -tz * p.dir); p.gait = p.v = 0;
  }
  function join(p, lead, n) { // walks beside or stands with someone already placed
    put(p, { l: lead.line, s: lead.s }, lead.fade >= 1); p.jog = lead.jog; p.still = lead.still; p.dir = lead.dir; p.pace = lead.pace; p.leader = lead; p.fade = lead.fade;
    dress(p, lead.line, lead.jog, lead.kind);
    if (lead.still) { const a = n * 2.1 + 0.6; p.x = lead.x + Math.cos(a) * 0.95; p.z = lead.z + Math.sin(a) * 0.95; if (!clear(p.x, p.z, 0.3)) { p.on = false; return; } p.heading = Math.atan2(lead.x - p.x, -(lead.z - p.z)); if (n === 1) lead.heading = Math.atan2(p.x - lead.x, -(p.z - lead.z)); }
    else { p.side = n === 1 ? -0.72 : 0; p.back = n === 1 ? 0.12 : 0.95; if (lead.line.half < 0.5) { p.side = 0; p.back = n * 0.95; } }
  }

  let lastX = 1e9, lastZ = 1e9, frame = 0;
  function populate(cam, vx, vz, first) {
    let tries = first ? 4000 : 3;
    for (let i = 0; i < max && tries > 0; i++) {
      const p = people[i]; if (p.on) continue;
      let done = false;
      while (tries-- > 0 && !done) {
        const sp = spots[(rand() * spots.length) | 0]; if (!sp) return;
        const dx = sp.x - cam.x, dz = sp.z - cam.z, d = Math.hypot(dx, dz); if (d > SHOW * 0.9 || d < 5) continue;
        if (!first && d < (dx * vx + dz * vz > d * 0.2 ? 95 : 35)) continue;
        let busy = false; for (const o of people) if (o.on && Math.abs(o.x - sp.x) < 1.6 && Math.abs(o.z - sp.z) < 1.6) { busy = true; break; } if (busy) continue;
        put(p, sp, first); done = true;
        const mates = rand() < (p.jog ? 0.25 : 0.36) || p.still ? (rand() < 0.3 ? 2 : 1) : 0;
        for (let k = 1, j = i + 1; k <= mates && j < max; j++) if (!people[j].on) join(people[j], p, k++);
      }
      if (!first) return;
    }
  }
  function arrive(p) { // end of the line: carry on along a connecting one, or turn round
    const l = p.line, e = p.dir > 0 ? 1 : 0, list = l.links[e];
    if (list.length && rand() < 0.9) {
      const q = list[(rand() * list.length) | 0], o = q.line, room = q.s < 6 ? 1 : q.s > o.len - 6 ? -1 : rand() < 0.5 ? 1 : -1;
      p.line = o; p.s = q.s; p.dir = room; p.lat = Math.min(p.lat, o.half);
    } else { p.dir = -p.dir; p.s = Math.max(0, Math.min(l.len, p.s)); if (!p.jog) p.pause = 1.5 + rand() * 4; }
  }
  const turn = (a, b, m) => { let d = (b - a) % 6.2831853; if (d > Math.PI) d -= 6.2831853; if (d < -Math.PI) d += 6.2831853; return a + Math.max(-m, Math.min(m, d)); };

  function step(p, dt, pl) {
    const l = p.line; let goalV = p.pace, wantX, wantZ, face = p.heading;
    const L = p.leader && p.leader.on && !p.leader.leaving ? p.leader : null; if (p.leader && !L) { p.leader = null; p.side = p.back = 0; if (p.still) p.still = false; }
    if (p.pause > 0) { p.pause -= dt; goalV = 0; }
    // The player: walk on unless their way crosses ours within a second or two; then move aside, away from it.
    let danger = 0, ax = 0, az = 0;
    if (pl) {
      const dx = p.x - pl.x, dz = p.z - pl.z, d = Math.hypot(dx, dz), sp = Math.abs(pl.speed || 0), hx = Math.sin(pl.heading || 0) * Math.sign(pl.speed || 1), hz = -Math.cos(pl.heading || 0) * Math.sign(pl.speed || 1);
      const ahead = dx * hx + dz * hz, side = -dx * hz + dz * hx, need = (pl.radius || 0.4) + 0.75, reach = 2 + sp * 1.7;
      if (sp > 0.6 && ahead > -0.6 && ahead < reach && Math.abs(side) < need) { const s = side === 0 ? (p.id & 1 ? 1 : -1) : Math.sign(side); danger = 1; ax = -hz * s; az = hx * s; }
      else if (d < need) { danger = 0.7; ax = d > 1e-3 ? dx / d : 1; az = d > 1e-3 ? dz / d : 0; }
      if (d < 9 && sp > 1) { const rel = Math.atan2(-dx, dz) - p.heading; p.lookTo = Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(rel), Math.cos(rel)))); } else if ((frame + p.id * 7) % 240 === 0) p.lookTo = (rand() - 0.5) * (p.jog ? 0.3 : 0.9);
    }
    if (danger) {
      const go = Math.min(2.6, 1.4 + Math.abs(pl.speed || 0) * 0.25) * danger, r = 0.35;
      let qx = p.x + ax * go * dt, qz = p.z + az * go * dt;
      if (!clear(p.x + ax * 0.5, p.z + az * 0.5, r)) { // no room that way: along the path instead
        at(l, p.s, 0); const s = (p.x - pl.x) * tx + (p.z - pl.z) * tz > 0 ? 1 : -1; qx = p.x + tx * s * go * dt; qz = p.z + tz * s * go * dt; if (!clear(qx, qz, r)) { qx = p.x - ax * go * dt * 0.5; qz = p.z - az * go * dt * 0.5; if (!clear(qx, qz, r)) { qx = p.x; qz = p.z; } }
      }
      const m = Math.hypot(qx - p.x, qz - p.z) / (dt || 1); p.x = qx; p.z = qz; p.v += (m - p.v) * Math.min(1, dt * 10); p.away = 1.2;
      if (m > 0.2 && !p.still) p.heading = turn(p.heading, Math.atan2(ax, -az), dt * 5);
    } else {
      p.away = Math.max(0, p.away - dt);
      if (p.still) { goalV = 0; p.v += (0 - p.v) * Math.min(1, dt * 6); }
      else {
        if (L) { p.line = L.line; p.dir = L.dir; p.pause = L.pause; goalV = L.v;
          if (p.side && (frame + p.id) % 4 === 0) { at(L.line, L.s, (L.lat + p.side) * L.dir); p.tight = !clear(px, pz, 0.25); }
          const file = p.tight || !p.side; p.s = L.s - (file ? Math.max(0.95, p.back) : p.back) * L.dir; at(p.line, p.s, (L.lat + (file ? 0 : p.side)) * L.dir); }
        else {
          if (p.away > 0.5) goalV = 0;
          for (const o of people) { // do not walk into the back of someone slower; drift past instead
            if (o === p || !o.on || o.leader === p || Math.abs(o.x - p.x) > 1.8 || Math.abs(o.z - p.z) > 1.8) continue;
            const ox = o.x - p.x, oz = o.z - p.z, f = ox * p.fx + oz * p.fz, e = -ox * p.fz + oz * p.fx; if (f > 0 && f < 1.7 && Math.abs(e) < 0.55) { p.dodge = Math.max(-0.7, Math.min(0.7, p.dodge + (e >= 0 ? -1 : 1) * dt * 1.4)); if (f < 0.6) goalV = Math.min(goalV, Math.max(0.45, o.v * 0.8)); }
          }
          p.dodge -= p.dodge * dt * 0.35;
          p.s += p.v * dt * p.dir; if (p.s <= 0 || p.s >= l.len) arrive(p);
          const w = p.line.half; at(p.line, p.s, Math.max(-w - 0.32, Math.min(w + 0.2, p.lat + p.dodge)) * p.dir);
        }
        wantX = px; wantZ = pz; const dx = wantX - p.x, dz = wantZ - p.z, d = Math.hypot(dx, dz), hx = tx * p.dir, hz = tz * p.dir;
        // Walk to the wanted spot rather than sliding there.
        const most = (Math.max(p.v, p.pace * 0.6) * 1.5 + 0.1) * dt, k = d > most ? most / d : 1; let nx = p.x + dx * k, nz = p.z + dz * k;
        if ((frame + p.id) % 5 === 0 && d > 0.5 && !clear(nx, nz, 0.25)) { p.leaving = p.far > 40; }
        const moved = Math.hypot(nx - p.x, nz - p.z); p.x = nx; p.z = nz;
        if (d > 0.5 && !L) p.s -= p.v * dt * p.dir * 0.8; // wait for the body to catch up after stepping aside
        if (moved > 0.15 * dt) face = d > 0.35 ? Math.atan2(dx, -dz) : Math.atan2(hx, -hz);
        const jog = Math.max(0.5, p.jog ? 3 : 2); p.v += Math.max(-jog * dt * 2, Math.min(jog * dt, goalV - p.v));
        if (L) p.v = moved / (dt || 1) < 0.2 ? p.v * 0.9 : p.v;
      }
    }
    if (!danger) p.heading = turn(p.heading, face, dt * 3.5);
    p.fx = Math.sin(p.heading); p.fz = -Math.cos(p.heading);
    const g = p.v < 0.08 ? 0 : p.jog || p.v > 2 ? Math.min(2, 0.9 + p.v * 0.36) : Math.min(1.1, 0.25 + p.v * 0.62);
    p.gait += (g - p.gait) * Math.min(1, dt * 7);
    p.phase = (p.phase + dt * (p.v < 0.08 ? 1.1 : (p.v * 6.2832) / ((p.jog ? 2.15 : 0.72 + p.v * 0.52) * p.size))) % 6.2831853;
    p.look += (p.lookTo - p.look) * Math.min(1, dt * 3);
  }

  const zero = { x: 0, z: 0 };
  function update(dt, player, camPos) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const cam = camPos || player || zero; let vx = player ? player.x - cam.x : 0, vz = player ? player.z - cam.z : 0; const vl = Math.hypot(vx, vz); const look = !!player && vl < 60;
    if (!look) vx = vz = 0; else if (vl > 1.2) { vx /= vl; vz /= vl; } else { vx = Math.sin(player.heading || 0); vz = -Math.cos(player.heading || 0); }
    const first = Math.hypot(cam.x - lastX, cam.z - lastZ) > 90; lastX = cam.x; lastZ = cam.z;
    if (first) for (const p of people) p.on = false;
    populate(cam, vx, vz, first);
    for (const k in sets) sets[k].n = sets[k].f = 0;
    let nu = 0;
    for (const p of people) {
      if (!p.on) continue;
      p.far = Math.hypot(p.x - cam.x, p.z - cam.z); if (p.far > SHOW) { p.on = false; continue; }
      step(p, dt, player);
      if (p.leaving) { p.fade -= dt; if (p.fade <= 0) { p.on = false; continue; } } else if (p.fade < 1) p.fade = Math.min(1, p.fade + dt);
      const up = heightAt ? heightAt(p.x, p.z) : 0; p.y += (up - p.y) * Math.min(1, first ? 1 : dt * 10);
      if (look && (p.x - cam.x) * vx + (p.z - cam.z) * vz < 0.3 * p.far - 10) continue; // outside the view
      p.near = p.far < (p.near ? NEAR + 3 : NEAR);
      const set = sets[p.kind], m = p.near ? set.near : set.far, i = p.near ? set.n++ : set.f++, a = m.instanceMatrix.array, o = i * 16, z = p.size, q = i * 4, w = z * (0.97 + (p.id % 7) * 0.012);
      a[o] = -p.fz * w; a[o + 1] = 0; a[o + 2] = p.fx * w; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = z; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = -p.fx * w; a[o + 9] = 0; a[o + 10] = -p.fz * w; a[o + 11] = 0; a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z; a[o + 15] = 1;
      const G = m.data.iGait.array, T = m.data.iTop.array, B = m.data.iLow.array, S = m.data.iSkin.array;
      G[q] = p.phase; G[q + 1] = p.gait; G[q + 2] = p.still ? p.bend + (p.id % 3 === 0 ? 1.75 : 0) : p.bend; G[q + 3] = p.look;
      for (let k = 0; k < 3; k++) { T[q + k] = p.col[k]; B[q + k] = p.col[3 + k]; S[q + k] = p.col[6 + k]; } T[q + 3] = p.fade; B[q + 3] = 1; S[q + 3] = p.bits;
      if (p.fade > 0.5) flatAt(under, nu++, p.x, p.y + 0.013, p.z, p.fx, p.fz, 0.75, 0.8);
    }
    for (const k in sets) { commit(sets[k].near, sets[k].n); commit(sets[k].far, sets[k].f); }
    commit(under, nu); frame++;
  }
  function setTime(t01) { underMat.opacity = 0.45 - 0.15 * Math.min(1, Math.max(0, Number(t01) || 0)); }
  function dispose() {
    for (const k in sets) for (const m of [sets[k].near, sets[k].far]) { m.geometry.dispose(); m.dispose(); }
    under.geometry.dispose(); under.dispose(); body.dispose(); depth.dispose(); underMat.dispose(); disc.dispose(); group.removeFromParent(); group.clear();
  }
  return { group, update, setTime, dispose, people, stats: { people: max, walkways: lines.length, triangles: Object.fromEntries(Object.entries(shapes).map(([k, v]) => [k, v.triangles])) } };
}
