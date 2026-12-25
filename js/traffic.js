// Moving and parked vehicles.
//   life-graph.js     lanes and junction curves from the OpenStreetMap roads
//   life-drive.js     the drivers
//   life-vehicles.js  bodywork and paint
import { assignLights, light } from './signals.js';
import * as THREE from 'three';
import { Grid, cleanLine, rng, roadClass } from './city-util.js';
import { buildLaneGraph } from './life-graph.js';
import { createDrivers } from './life-drive.js';
import { KINDS } from './life-kinds.js';
import { BODY_OF, vehicleGeometries, vehicleMaterial } from './life-vehicles.js';
import { trafficPlates } from './plates.js';
import { commit, flatAt, instanced, softDisc } from './life-mesh.js';

const PAINTS = { // hex and share; mostly the whites and silvers seen in Doha
  car: [['#f3f3ef', 46], ['#e9e6dc', 10], ['#b4b8bb', 15], ['#7c8084', 6], ['#17181b', 11], ['#b8a588', 6], ['#39424d', 3], ['#5c1a22', 2], ['#4a3a2c', 1]],
  taxi: [['#3a7573', 1]], bus: [['#138a8c', 3], ['#1a9496', 1]], moto: [['#c9402f', 3], ['#e8e8e4', 2], ['#2c4a7a', 2], ['#26282b', 2]],
};
const palette = (name) => PAINTS[name] || PAINTS.car;
function paintFor(name, t, out) {
  const list = palette(name); let sum = 0; for (const p of list) sum += p[1];
  let r = t * sum, hex = list[0][0]; for (const p of list) { r -= p[1]; if (r <= 0) { hex = p[0]; break; } }
  return out.set(hex);
}

export function createTraffic(city, { quality = 'high', surfaceAt, resolve, heightAt, count, parked: parkedCount, signals = [], signalTime = () => 0 } = {}) {
  const high = quality !== 'low', max = count ?? (high ? 80 : 36), LOD = high ? 48 : 30, SHOW = 360;
  const graph = buildLaneGraph(city); assignLights(graph, signals);
  const drivers = createDrivers(graph, KINDS, { count: max, bounds: city.bounds, lamp: (s) => light(s.dx, s.dz, signalTime()).show });
  const parked = parkCars(city, surfaceAt, resolve, parkedCount ?? (high ? 110 : 45));

  const uniforms = { uLights: { value: 0 }, uSkyHi: { value: new THREE.Color(0x7fa6cc) }, uSkyLo: { value: new THREE.Color(0xf0cfa4) } };
  const material = vehicleMaterial(uniforms), shapes = vehicleGeometries(), group = new THREE.Group();
  group.name = 'traffic';
  const attrs = { iPaint: 4, iState: 4, iTaxi: 1 }, sets = {};
  for (const k in shapes) {
    const cap = max + parked.length;
    const near = instanced(shapes[k].near, material, Math.min(cap, 60), attrs, k), far = instanced(shapes[k].far, material, cap, attrs, k + '-far');
    near.castShadow = true; far.castShadow = high; near.receiveShadow = true;
    sets[k] = { near, far, n: 0, f: 0, cap: Math.min(cap, 60), plates: shapes[k].plates }; group.add(near, far);
  }
  const plates = trafficPlates(240, high); group.add(plates.mesh);
  // Soft contact shadow under every vehicle, and the pool its headlamps throw on the road at night.
  const disc = softDisc(1.1), flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const underMat = new THREE.MeshBasicMaterial({ map: disc, color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const beamMat = new THREE.MeshBasicMaterial({ map: disc, color: 0xffdca0, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const under = instanced(flat(), underMat, max + parked.length, {}, 'traffic-contact'), beam = instanced(flat().translate(0, 0, -0.36), beamMat, max, {}, 'traffic-beams');
  under.renderOrder = -2; beam.renderOrder = -1; group.add(under, beam);

  // Small halos round lit lamps, four a vehicle.
  const glowGeo = new THREE.BufferGeometry(), gp = new Float32Array(max * 12), gc = new Float32Array(max * 12);
  const gpa = new THREE.BufferAttribute(gp, 3).setUsage(THREE.DynamicDrawUsage), gca = new THREE.BufferAttribute(gc, 3).setUsage(THREE.DynamicDrawUsage);
  glowGeo.setAttribute('position', gpa); glowGeo.setAttribute('color', gca);
  const glowMat = new THREE.PointsMaterial({ map: disc, size: 1.15, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), glow = new THREE.Points(glowGeo, glowMat);
  glow.frustumCulled = false; glow.name = 'traffic-glow'; group.add(glow);
  let ng = 0;
  function halo(x, y, z, r, g, b) { const o = ng++ * 3; gp[o] = x; gp[o + 1] = y; gp[o + 2] = z; gc[o] = r; gc[o + 1] = g; gc[o + 2] = b; }

  const color = new THREE.Color();
  for (const p of parked) { paintFor(KINDS[p.kind].name, p.paint, color); p.r = color.r; p.g = color.g; p.b = color.b; p.y = heightAt ? heightAt(p.cx, p.cz) : 0; }
  for (const c of drivers.cars) { c.r = c.g = c.b = 1; c.painted = -1; }

  let nu = 0, nb = 0, np = 0, night = 0;
  function write(c, moving, camX, camZ) {
    const dx = c.x - camX, dz = c.z - camZ, d2 = dx * dx + dz * dz; if (d2 > SHOW * SHOW) return;
    if (dx * vx + dz * vz < 0.3 * Math.sqrt(d2) - 13 && look) return; // well outside the view (vx = vz = 0 when the view is unknown)
    const K = KINDS[c.kind], set = sets[BODY_OF[c.kind]], fx = Math.sin(c.heading), fz = -Math.cos(c.heading), limit = c.near ? LOD + 5 : LOD;
    c.near = d2 < limit * limit && set.n < set.cap;
    const mesh = c.near ? set.near : set.far, i = c.near ? set.n++ : set.f++;
    // Origin midway between the axles; the simulation tracks the front axle.
    const mx = c.x - (fx * K.wb) / 2, mz = c.z - (fz * K.wb) / 2, m = mesh.instanceMatrix.array, o = i * 16;
    const roll = moving ? c.lean || 0 : 0, cr = Math.cos(roll), sr = Math.sin(roll);
    m[o] = -fz * cr; m[o + 1] = sr; m[o + 2] = fx * cr; m[o + 3] = 0;
    m[o + 4] = fz * sr; m[o + 5] = cr; m[o + 6] = -fx * sr; m[o + 7] = 0;
    m[o + 8] = -fx; m[o + 9] = 0; m[o + 10] = -fz; m[o + 11] = 0;
    m[o + 12] = mx; m[o + 13] = c.y || 0; m[o + 14] = mz; m[o + 15] = 1;
    const p = mesh.data.iPaint.array, s = mesh.data.iState.array, q = i * 4;
    p[q] = c.r; p[q + 1] = c.g; p[q + 2] = c.b; p[q + 3] = moving ? c.fade : 1;
    s[q] = moving ? (c.travel / K.wheel) % 6.2831853 : 0; s[q + 1] = moving ? -c.steer : c.steer; s[q + 2] = moving ? c.brake : 0; s[q + 3] = moving ? c.pitch : 0;
    mesh.data.iTaxi.array[i] = K.name === 'taxi' ? 1 : 0;
    if (moving && c.fade < 0.5) return;
    if (c.near) for (const at of set.plates) if (np < 240) plates.put(np++, m, o, at, s[q + 3], plates.cellFor(K.name, moving ? c.seed : c.paint));
    const ahead = K.front - K.len / 2;
    flatAt(under, nu++, c.x + fx * ahead, (c.y || 0) + 0.012, c.z + fz * ahead, fx, fz, K.wid * 1.42, K.len * 1.17);
    if (moving && night > 0.02) {
      const bike = K.wid < 1, e = K.wid / 2 - 0.32, y = K.lampY, y2 = K.tailY, f = K.front + 0.16, b = K.front - K.len - 0.14, h = 0.55 * night, t = night * (0.2 + 0.45 * c.brake);
      for (let k = bike ? 0 : -1; k <= 1; k += 2) { const s = bike ? 0 : e * k; halo(c.x + fx * f - fz * s, y, c.z + fz * f + fx * s, h, h * 0.9, h * 0.72); halo(c.x + fx * b - fz * s, y2, c.z + fz * b + fx * s, t, t * 0.05, t * 0.03); }
    }
    if (moving && night > 0.02 && d2 < 48400) flatAt(beam, nb++, c.x + fx * (K.front + 1), 0.02, c.z + fz * (K.front + 1), fx, fz, K.wid < 1 ? 3.4 : 5.6, K.wid < 1 ? 9 : 15);
  }

  // The camera follows the player, so the line from one to the other gives the direction of view.
  let vx = 0, vz = 0, look = 0;
  const cam = { x: 0, z: 0 };
  function update(dt, player, camPos) {
    drivers.update(dt, player, camPos);
    const e = camPos || player || cam;
    vx = player && camPos ? player.x - e.x : 0; vz = player && camPos ? player.z - e.z : 0; const vl = Math.hypot(vx, vz); look = player && vl < 60 ? 1 : 0;
    if (!look) vx = vz = 0; else if (vl > 1.2) { vx /= vl; vz /= vl; } else { vx = Math.sin(player.heading || 0); vz = -Math.cos(player.heading || 0); } // close up it is the rider's own view
    for (const k in sets) sets[k].n = sets[k].f = 0;
    nu = nb = ng = np = 0;
    for (const c of drivers.cars) {
      if (!c.on) { c.near = false; continue; }
      if (c.painted !== c.seed) { paintFor(KINDS[c.kind].name, c.seed, color); c.r = color.r; c.g = color.g; c.b = color.b; c.painted = c.seed; }
      // Motorbikes lean into bends, cars roll a little out of them.
      const g = ((c.yaw || 0) * c.v) / 9.8, goal = KINDS[c.kind].wid < 1 ? Math.max(-0.5, Math.min(0.5, -g)) : Math.max(-0.03, Math.min(0.03, g * 0.06));
      c.lean = (c.lean || 0) + (goal - (c.lean || 0)) * Math.min(1, (dt || 0) * 5);
      write(c, true, e.x, e.z);
    }
    for (const p of parked) write(p, false, e.x, e.z);
    for (const k in sets) { commit(sets[k].near, sets[k].n); commit(sets[k].far, sets[k].f); }
    commit(under, nu); commit(beam, nb); commit(plates.mesh, np);
    glowGeo.setDrawRange(0, ng); glow.visible = ng > 0; if (ng) { gpa.clearUpdateRanges(); gpa.addUpdateRange(0, ng * 3); gpa.needsUpdate = true; gca.clearUpdateRanges(); gca.addUpdateRange(0, ng * 3); gca.needsUpdate = true; }
  }

  // --- the player against vehicles, as boxes with rounded corners
  const grid = new Grid(city.bounds.minX - 60, city.bounds.minZ - 60, city.bounds.maxX + 60, city.bounds.maxZ + 60, 24);
  parked.forEach((p, i) => grid.addBox(i, p.x - 5, p.z - 5, p.x + 5, p.z + 5)); grid.build();
  let hx = 0, hz = 0, nx = 0, nz = 0, struck = false;
  function against(c, r) {
    const K = KINDS[c.kind], fx = Math.sin(c.heading), fz = -Math.cos(c.heading), mid = K.front - K.len / 2, dx = hx - c.x - fx * mid, dz = hz - c.z - fz * mid;
    if (dx * dx + dz * dz > (K.len / 2 + r + 1.5) ** 2) return;
    const f = dx * fx + dz * fz, s = -dx * fz + dz * fx, L = K.len / 2 - 0.12, W = K.wid / 2 - 0.12, R = r + 0.12;
    const cf = Math.max(-L, Math.min(L, f)), cs = Math.max(-W, Math.min(W, s)); let ef = f - cf, es = s - cs, d = Math.hypot(ef, es);
    if (d >= R) return;
    let of = cf, os = cs;
    if (d < 1e-6) { if (L - Math.abs(f) < W - Math.abs(s)) { ef = f < 0 ? -1 : 1; es = 0; of = ef * L; } else { ef = 0; es = s < 0 ? -1 : 1; os = es * W; } d = 1; }
    ef /= d; es /= d; const pf = of + ef * (R + 1e-3), ps = os + es * (R + 1e-3);
    hx = c.x + fx * (mid + pf) - fz * ps; hz = c.z + fz * (mid + pf) + fx * ps; nx = fx * ef - fz * es; nz = fz * ef + fx * es; struck = true;
  }
  function hitVehicles(x, z, r) {
    hx = x; hz = z; struck = false;
    for (const c of drivers.cars) if (c.on && c.fade > 0.5) against(c, r);
    const g = grid.cz(z) * grid.nx + grid.cx(x);
    for (let k = grid.start[g]; k < grid.start[g + 1]; k++) against(parked[grid.items[k]], r);
    return struck ? { x: hx, z: hz, nx, nz } : null;
  }

  function setTime(t01) {
    const t = Math.min(1, Math.max(0, Number(t01) || 0)); night = THREE.MathUtils.smoothstep(t, 0.2, 0.7);
    uniforms.uLights.value = night; plates.setNight(night); beamMat.opacity = 0.3 * night; underMat.opacity = 0.62 - 0.12 * night;
    uniforms.uSkyHi.value.setHex(0x7fa6cc).lerp(color.setHex(0x0a1024), t); uniforms.uSkyLo.value.setHex(0xf0cfa4).lerp(color.setHex(0x3a2f42), t);
  }
  function dispose() {
    for (const k in sets) { for (const m of [sets[k].near, sets[k].far]) { m.geometry.dispose(); m.dispose(); } }
    for (const m of [under, beam]) { m.geometry.dispose(); m.dispose(); }
    plates.dispose(); material.dispose(); underMat.dispose(); beamMat.dispose(); glowGeo.dispose(); glowMat.dispose(); disc.dispose(); group.removeFromParent(); group.clear();
  }
  setTime(0);
  return { group, update, resolve: hitVehicles, setTime, dispose, cars: drivers.cars, parked, stats: { vehicles: max, parked: parked.length, triangles: Object.fromEntries(Object.entries(shapes).map(([k, v]) => [k, v.triangles])) } };
}

/** Rows of parked cars on open ground beside quiet streets: never on a road, path, lawn, building or water. */
function parkCars(city, surfaceAt, resolve, want) {
  if (!surfaceAt) return [];
  const out = [], rand = rng(5), b = city.bounds, cand = [];
  const clear = (x, z, fx, fz, K) => {
    const mid = K.front - K.len / 2, cx = x + fx * mid, cz = z + fz * mid;
    if (cx < b.minX || cx > b.maxX || cz < b.minZ || cz > b.maxZ) return false;
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) {
      const f = (i / 2) * (K.len / 2 + 0.3), s = j * (K.wid / 2 + 0.25), px = cx + fx * f - fz * s, pz = cz + fz * f + fx * s, q = surfaceAt(px, pz);
      if ((q.type !== 'sand' && q.type !== 'paving') || q.road !== null) return false;
      if (!j && resolve && resolve(px, pz, K.wid / 2 + 0.25)) return false;
    }
    for (const o of out) if (Math.hypot(o.cx - cx, o.cz - cz) < 7 && !apart(o, { cx, cz, fx, fz, K })) return false;
    return true;
  };
  for (const r of city.roads) {
    const k = roadClass(r); if (r.foot || r.tunnel || r.bridge || k.path || k.rank > 3 || /_link$/.test(r.kind)) continue;
    const pts = cleanLine(r.pts);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [cx, cz] = pts[i], l = Math.hypot(cx - ax, cz - az); if (l < 16) continue;
      for (let s = 8 + rand() * 10; s < l - 14; s += 30 + rand() * 45) for (const side of [1, -1]) if (rand() < 0.62) cand.push({ x: ax + ((cx - ax) * s) / l, z: az + ((cz - az) * s) / l, dx: (cx - ax) / l, dz: (cz - az) / l, half: k.half + k.side, side, one: r.oneway, left: l - s });
    }
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [cand[i], cand[j]] = [cand[j], cand[i]]; }
  for (const c of cand) {
    if (out.length >= want) break;
    const nose = rand() < 0.6, n = 2 + ((rand() * 5) | 0), pitch = nose ? 2.75 : 6.1; // nose-in bays or a line along the kerb
    for (let k = 0; k < n && k * pitch < c.left - 6 && out.length < want; k++) {
      if (rand() < 0.18) continue;
      const pick = rand(), kind = pick < 0.56 ? 0 : pick < 0.88 ? 1 : 3, K = KINDS[kind], rx = -c.dz * c.side, rz = c.dx * c.side;
      const off = nose ? c.half + 0.7 + K.len / 2 + rand() * 0.35 : c.half + 0.35 + K.wid / 2 + rand() * 0.15, along = k * pitch + (rand() - 0.5) * 0.3;
      let fx, fz;
      if (nose) { const s = rand() < 0.75 ? 1 : -1; fx = rx * s; fz = rz * s; } else { const s = c.one || c.side > 0 ? 1 : -1; fx = c.dx * s; fz = c.dz * s; }
      const w = (rand() - 0.5) * 0.07, gx = fx - fz * w, gz = fz + fx * w, gl = Math.hypot(gx, gz); fx = gx / gl; fz = gz / gl;
      const cx = c.x + c.dx * along + rx * off, cz = c.z + c.dz * along + rz * off, mid = K.front - K.len / 2, x = cx - fx * mid, z = cz - fz * mid;
      if (!clear(x, z, fx, fz, K)) continue;
      out.push({ x, z, cx, cz, fx, fz, K, kind, heading: Math.atan2(fx, -fz), steer: (rand() - 0.5) * 0.5, paint: rand(), near: false });
    }
  }
  return out;
}
function apart(a, b) { // separating axes of two boxes, with 35 cm to spare
  const dx = b.cx - a.cx, dz = b.cz - a.cz;
  for (const [x, z] of [[a.fx, a.fz], [-a.fz, a.fx], [b.fx, b.fz], [-b.fz, b.fx]]) {
    const e = (o) => (Math.abs(o.fx * x + o.fz * z) * o.K.len + Math.abs(-o.fz * x + o.fx * z) * o.K.wid) / 2;
    if (Math.abs(dx * x + dz * z) > e(a) + e(b) + 0.35) return true;
  }
  return false;
}
