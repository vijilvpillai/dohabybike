// The traffic simulation: route choice, car following, giving way. No three here, so it runs in node.
//
// Every vehicle covers the ground it stands on, and the ground it needs to stop on, with small discs in a
// shared hash. A driver may only claim ground that nobody else holds, so paths can cross, merge or overlap
// in any way without two vehicles meeting. Three kinds of disc:
//   BODY  the vehicle itself    HARD  its stopping distance    SOFT  a few seconds more, respected only from side roads
import { rng } from './city-util.js';

const BODY = 0, HARD = 1, SOFT = 2;
const CELL = 5, SLOTS = 4096, POOL = 14000, STEP = 1.5;
const ACCEL = 2.1, BRAKE = 2.6, HARD_BRAKE = 7;

/** kinds: [{ name, share, len, wid, wb, front }]; front = front axle to front bumper. */
export function createDrivers(graph, kinds, { count, radius = 350, seed = 11, bounds, lamp = null }) {
  const rand = rng(seed), paths = graph.paths;
  const cars = [], route = 10;

  // Spawn points every 12 m of lane, main roads counted more often.
  const spots = [];
  for (const p of paths) if (p.good && !p.turn && p.len > 14) for (let s = 6; s < p.len - 4; s += 12) {
    const i = Math.min(p.n - 1, Math.round(s / p.ds));
    for (let k = p.rank >= 3.5 ? 2 : 1; k; k--) spots.push({ p, s, x: p.x[i], z: p.z[i] });
  }

  // --- the disc hash
  const head = new Int32Array(SLOTS), nextOf = new Int32Array(POOL), who = new Int16Array(POOL), tier = new Uint8Array(POOL);
  const X = new Float32Array(POOL), Z = new Float32Array(POOL), R = new Float32Array(POOL);
  let used = 0;
  const slot = (cx, cz) => ((cx * 73856093) ^ (cz * 19349663)) & (SLOTS - 1);
  function put(owner, kind, x, z, r) {
    if (used >= POOL) return;
    const k = slot(Math.floor(x / CELL), Math.floor(z / CELL)), i = used++;
    X[i] = x; Z[i] = z; R[i] = r; who[i] = owner; tier[i] = kind; nextOf[i] = head[k]; head[k] = i;
  }

  // Claims kept by each vehicle between its turns to think.
  const MAXC = 72;
  function makeCar(id) {
    return {
      id, on: false, kind: 0, len: 4.6, wid: 1.9, wb: 2.7, front: 0.9, path: null, s: 0, v: 0, a: 0, want: 1, bias: 0, biasTo: 0, home: 0,
      x: 0, z: 0, rx: 0, rz: 0, heading: 0, steer: 0, travel: 0, pitch: 0, brake: 0, fade: 0, leaving: false,
      lat: 0, latS: 1, latLeft: 0, gap: 1e9, lead: 0, wait: 0, slowT: 0, playerAhead: false, blocker: -1, cap: 20, lane: 0,
      queue: 0, route: new Array(route).fill(null), nr: 0, n: 0, cx: new Float32Array(MAXC), cz: new Float32Array(MAXC), ct: new Uint8Array(MAXC),
      paint: 0, seed: 0, half: 1.05,
    };
  }
  for (let i = 0; i < count; i++) cars.push(makeCar(i));

  // --- positions along a route (scratch results in px, pz, pp)
  let px = 0, pz = 0, pp = null, tx = 0, tz = 0, pLane = 0;
  function at(c, d) { // d metres ahead of the front axle
    let p = c.path, s = c.s + d, k = 0;
    while (s > p.len && k < c.nr) { s -= p.len; p = c.route[k++]; }
    pp = p; pLane = s;
    const f = Math.max(0, s) / p.ds, i = Math.min(p.n - 2, Math.floor(f)), t = s > 0 ? f - i : s / p.ds;
    tx = p.x[i + 1] - p.x[i]; tz = p.z[i + 1] - p.z[i];
    const l = Math.hypot(tx, tz) || 1, left = c.latLeft - d, u = c.latLeft > 0 && left > 0 ? left / c.latS : 0;
    const w = d < 0 ? 0 : d > 9 ? 1 : d / 9, off = c.bias + (c.biasTo - c.bias) * w * w * (3 - 2 * w) + c.lat * u * u * (3 - 2 * u);
    px = p.x[i] + tx * t - (tz / l) * off; pz = p.z[i] + tz * t + (tx / l) * off;
    tx /= l; tz /= l;
    return Math.min(i + 1, p.n - 1);
  }
  function choose(c, p) {
    let sum = 0, pick = p.next[0];
    const big = kinds[c.kind].main;
    for (const q of p.next) sum += q.weight * (big && q.next[0].rank < 3 ? 0.05 : 1);
    let r = rand() * sum;
    for (const q of p.next) { r -= q.weight * (big && q.next[0].rank < 3 ? 0.05 : 1); if (r <= 0) { pick = q; break; } }
    return pick || null;
  }
  function plan(c) {
    while (c.nr < route) {
      const p = c.nr ? c.route[c.nr - 1] : c.path;
      if (p.exit || !p.next.length) break;
      c.route[c.nr++] = p.turn ? p.next[0] : choose(c, p);
    }
  }

  // --- looking: does a disc at (x,z) touch ground held by someone else?
  let hitWho = -1, hitTier = 0;
  const player = { on: false, x: 0, z: 0, vx: 0, vz: 0, r: 0.5, speed: 0 };
  function touched(me, x, z, r, softs, patience) {
    let best = 9; hitWho = -1;
    const x0 = Math.floor((x - 2.6) / CELL), x1 = Math.floor((x + 2.6) / CELL), z0 = Math.floor((z - 2.6) / CELL), z1 = Math.floor((z + 2.6) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      for (let k = head[slot(i, j)]; k >= 0; k = nextOf[k]) {
        const o = who[k], t = tier[k];
        if (o === me || t >= best) continue;
        const d = r + R[k], dx = X[k] - x, dz = Z[k] - z;
        if (dx * dx + dz * dz > d * d) continue;
        if (t === SOFT && !(softs < cars[o].lane)) continue;
        if (t !== BODY && patience > 1 && cars[o].v < 0.3 && (patience > 2 || cars[o].wait <= cars[me].wait)) continue;
        best = t; hitWho = o; hitTier = t;
      }
    }
    return hitWho !== -1;
  }

  function think(c) {
    const reach = c.front, v = c.v, r = c.half, hard = (v * v) / (2 * BRAKE) + v * 0.35 + 3;
    plan(c);
    // Ease over within the lane to leave the player more room.
    c.biasTo = c.home;
    if (player.on && c.wid < 2.2) {
      at(c, 0); const ex = player.x - px, ez = player.z - pz, ahead = ex * tx + ez * tz;
      if (ahead > -3 && ahead < 45) {
        at(c, Math.max(0, ahead));
        const side = -(player.x - px) * tz + (player.z - pz) * tx + c.biasTo;
        if (Math.abs(side) > 0.7 && Math.abs(side) < 3) c.biasTo = side > 0 ? -0.65 : 0.65;
      }
    }
    const patience = c.wait > 30 ? 3 : c.wait > 9 ? 2 : c.wait > 4 ? 1 : 0;
    c.gap = 1e9; c.lead = 0; c.blocker = -1; c.playerAhead = false; c.n = 0; let red = false;
    const body = c.len;
    c.lane = c.path.rank;
    const soft = c.path.rank >= 2.5 && v > 5 ? hard + v * 1.6 : 0;
    let end = hard, stopLine = -1, region = null, allowed = 1e9, cap = 30, softs = 99;
    for (let d = 0; d <= Math.max(end, soft) && d < 95; d += STEP) {
      const i = at(c, reach + d), p = pp;
      if (p.exit && pLane >= p.len) break;
      if (d <= end + 25) cap = Math.min(cap, Math.sqrt(p.v[i] * p.v[i] + 2 * 1.7 * Math.max(0, d + reach - 1.5)));
      // Entering a junction: ask for all of it, and for room to clear it, before crossing the stop line.
      if (p !== region) {
        if (p.turn && p.junction && d > 0.8) { if (stopLine < 0 || d - pLane > stopLine + 12) stopLine = Math.max(0, d - pLane); softs = p.rank; if (stopLine <= hard) end = Math.max(end, Math.min(70, d + p.len + body + 1.5)); }
        else if (p.turn) softs = 99;
        region = p;
        // A red or amber light at this junction: stop at its line, unless we are over it, or too close to stop for an amber.
        if (lamp && p.light && d > 0.8) {
          const line = d - pLane - Math.max(0, p.lineBack) - 0.4, show = line > -1 ? lamp(p.light) : 'green';
          if (show === 'red' || (show === 'amber' && line > (v * v) / 7)) { allowed = Math.max(0, line); c.gap = allowed; red = true; while (c.n && c.n * STEP > allowed + STEP) c.n--; break; }
        }
      }
      if (d > end && !soft) break;
      if (!touched(c.id, px, pz, r, patience ? 99 : softs, patience)) {
        if (c.n < MAXC - 8 && allowed > 1e8) { c.cx[c.n] = px; c.cz[c.n] = pz; c.ct[c.n++] = d <= end ? HARD : SOFT; }
        continue;
      }
      if (allowed < 1e8) break;
      let along = 0;
      if (hitWho === -2) { along = Math.max(0, player.vx * tx + player.vz * tz); c.playerAhead = true; }
      else if (hitWho >= 0) { const o = cars[hitWho]; const dot = Math.sin(o.heading) * tx - Math.cos(o.heading) * tz; along = dot > 0.6 ? o.v * dot : 0; c.blocker = hitWho; }
      const hold = stopLine >= 0 && patience < 2 && d > stopLine && (hitTier === SOFT || along < 2.5);
      allowed = hold ? stopLine : Math.max(0, d - STEP * 0.4 - (hitTier === BODY ? 0 : 1));
      c.gap = allowed; c.lead = hold ? 0 : along;
      // Give back claims beyond the point where we stop.
      while (c.n && c.n * STEP > allowed + STEP) c.n--;
      break;
    }
    c.cap = Math.min(cap, c.path.v[Math.min(c.path.n - 1, Math.round(c.s / c.path.ds))] * 1.05) * c.want;
    if (patience > 1) c.cap = Math.min(c.cap, 1.8);
    // Place in the queue at a light, counted from the front. Waiting there is no reason to lose patience.
    const q = c.blocker >= 0 && c.gap < 14 ? cars[c.blocker].queue : 0; c.queue = red ? 1 : q > 0 && q < 14 ? q + 1 : 0;
  }

  function claim(c) {
    if (!c.on) return;
    const fx = Math.sin(c.heading), fz = -Math.cos(c.heading), m = Math.max(2, Math.ceil(c.len / 1.5)), tail = c.wb + c.kindOver;
    const r = c.wid / 2 + 0.1;
    for (let i = 0; i <= m; i++) { const d = -tail + r * 0.5 + ((c.len - r) * i) / m; put(c.id, BODY, c.x + fx * d, c.z + fz * d, r); }
    for (let i = 0; i < c.n; i++) put(c.id, c.ct[i], c.cx[i], c.cz[i], c.half);
  }

  // --- changing lane to pass something slow
  function tryLane(c, q) {
    if (!q || !q.good || c.path.len - c.s < 45 || q.len < 60) return false;
    const i = at(c, 0), p = c.path, sx = px, sz = pz, ex = tx, ez = tz;
    let k = Math.min(q.n - 2, Math.round((i / p.n) * q.n)), best = 1e9, bi = k;
    for (let j = Math.max(0, k - 8); j < Math.min(q.n, k + 9); j++) { const d = Math.hypot(q.x[j] - sx, q.z[j] - sz); if (d < best) { best = d; bi = j; } }
    const s = bi * q.ds; if (best > 4.6 || q.len - s < 30) return false;
    const stuck = c.wait > 2;
    for (let d = -c.len - (stuck ? 0.5 : 5) - c.v * 0.3; d < c.v * 1.8 + (stuck ? 6 : 10); d += STEP) {
      const j = Math.round((s + d) / q.ds); if (j < 0 || j >= q.n) continue;
      if (touched(c.id, q.x[j], q.z[j], c.half, -1, 0) && (hitTier === BODY || hitWho < 0 || cars[hitWho].v > 3 || c.wait < 2)) return false;
    }
    const off = -(sx - q.x[bi]) * ez + (sz - q.z[bi]) * ex;
    c.path = q; c.s = s; c.nr = 0; c.lat = off - c.bias; c.latS = c.latLeft = Math.min(q.len - s, Math.max(16, c.v * 3));
    plan(c); return true;
  }

  // --- coming and going
  function place(c, sp, visible) {
    const total = kinds.reduce((m, k) => m + (k.main && sp.p.rank < 3 ? 0 : k.share), 0);
    let r = rand() * total, kind = 0;
    for (let i = 0; i < kinds.length; i++) { const k = kinds[i]; if (k.main && sp.p.rank < 3) continue; r -= k.share; if (r <= 0) { kind = i; break; } }
    const K = kinds[kind];
    Object.assign(c, { on: true, kind, len: K.len, wid: K.wid, wb: K.wb, front: K.front, kindOver: K.len - K.wb - K.front, half: K.wid / 2 + (K.wid > 2.2 ? 0.3 : 0.16) });
    c.path = sp.p; c.s = sp.s; c.nr = 0; c.lat = c.latLeft = 0; c.latS = 1; c.bias = (rand() - 0.5) * (K.wid > 2.2 ? 0.1 : 0.36);
    if (K.wid < 1) c.bias = (rand() - 0.5) * 1.2;
    c.biasTo = c.home = c.bias;
    c.want = 0.84 + rand() * 0.24; c.wait = c.slowT = c.queue = 0; c.leaving = false; c.fade = visible ? 1 : 0; c.travel = 0; c.pitch = c.brake = c.a = c.steer = 0;
    c.paint = rand(); c.seed = rand(); c.n = 0; c.lane = sp.p.rank;
    at(c, 0); c.x = px; c.z = pz; at(c, -c.wb);
    c.heading = Math.atan2(tx, -tz); c.rx = c.x - tx * c.wb; c.rz = c.z - tz * c.wb;
    c.v = sp.p.v[Math.min(sp.p.n - 1, Math.round(sp.s / sp.p.ds))] * 0.7;
    // Free space for the whole body and a car length either side?
    const fx = Math.sin(c.heading), fz = -Math.cos(c.heading);
    for (let d = -c.len - 5; d < c.front + 6 + c.v; d += STEP) if (touched(c.id, c.x + fx * d, c.z + fz * d, c.half, -1, 0)) { c.on = false; return false; }
    think(c);
    if (c.gap < (c.v * c.v) / 5 + 2) c.v = Math.sqrt(Math.max(0, c.gap - 2) * 3);
    claim(c); return true;
  }
  function spawn(c, cam, vx, vz, first) {
    for (let k = 0; k < (first ? 60 : 5); k++) {
      const sp = spots[(rand() * spots.length) | 0], dx = sp.x - cam.x, dz = sp.z - cam.z, d = Math.hypot(dx, dz);
      if (d > radius * 0.96 || Math.hypot(sp.x - player.x, sp.z - player.z) < 22) continue;
      if (!first) {
        const inView = dx * vx + dz * vz > d * 0.25, enter = sp.s < 20 && !sp.p.edge.from.into.length;
        if (d < (inView ? (enter ? 130 : 230) : 85)) continue;
      }
      if (place(c, sp, first)) return true;
    }
    return false;
  }

  let frame = 0, lastX = 1e9, lastZ = 1e9, active = Math.min(count, spots.length >> 2);
  const cam0 = { x: 0, z: 0 };

  function update(dt, who_, camPos) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const cam = camPos || who_ || cam0;
    if (who_) { player.x = who_.x; player.z = who_.z; player.r = who_.radius || 0.5; player.speed = who_.speed || 0; player.vx = Math.sin(who_.heading || 0) * player.speed; player.vz = -Math.cos(who_.heading || 0) * player.speed; player.on = true; } else player.on = false;
    let vx = player.on ? player.x - cam.x : 0, vz = player.on ? player.z - cam.z : 0; const vl = Math.hypot(vx, vz);
    if (vl > 1.2 && vl < 60) { vx /= vl; vz /= vl; } else if (player.on && vl <= 1.2) { vx = Math.sin(who_.heading || 0); vz = -Math.cos(who_.heading || 0); } else { vx = 0; vz = 0; }
    const jump = Math.hypot(cam.x - lastX, cam.z - lastZ) > 150; lastX = cam.x; lastZ = cam.z;

    head.fill(-1); used = 0;
    if (player.on) {
      const long = player.r > 0.7 ? 1.3 : 0.5, hx = Math.sin(who_.heading || 0), hz = -Math.cos(who_.heading || 0);
      for (let k = -1; k <= 1; k++) put(-2, BODY, player.x + hx * long * k, player.z + hz * long * k, player.r + 0.25);
      if (Math.abs(player.speed) > 1) { put(-2, BODY, player.x + player.vx * 0.5, player.z + player.vz * 0.5, player.r + 0.25); put(-2, BODY, player.x + player.vx, player.z + player.vz, player.r + 0.2); }
    }
    if (jump) for (const c of cars) if (c.on && Math.hypot(c.x - cam.x, c.z - cam.z) > radius * 0.9) c.on = false;
    for (const c of cars) claim(c);
    let born = 0;
    for (const c of cars) {
      if (!c.on) { if (c.id < active && (jump || born < 2)) { spawn(c, cam, vx, vz, jump); born++; } continue; }
      const far = Math.hypot(c.x - cam.x, c.z - cam.z);
      if (far > radius + 15) { c.on = false; continue; }
      if ((frame + c.id) % 3 === 0 || c.gap < 3) { think(c); for (let i = 0; i < c.n; i++) put(c.id, c.ct[i], c.cx[i], c.cz[i], c.half); }

      // Intelligent-driver style following, plus a firm stop at the end of our claim.
      const v = c.v, goal = Math.max(0.5, c.cap), dv = v - c.lead, gap = Math.max(0.05, c.gap - 0.2);
      const keep = c.lead > 0.5 || c.blocker >= 0 ? 1.6 + v * 0.9 : 0.6;
      let a = v < goal ? ACCEL * (1 - (v / goal) ** 4) : Math.max(-BRAKE, (goal - v) * 1.6);
      if (c.gap < 200) {
        const star = keep + Math.max(0, (v * dv) / (2 * Math.sqrt(ACCEL * BRAKE)));
        a = Math.min(a, ACCEL * (1 - (v / goal) ** 4 - (star / gap) ** 2));
        const must = dv > 0 && gap > 0.3 ? (v * v - c.lead * c.lead) / (2 * Math.max(0.3, gap - 0.4)) : 0;
        if (must > 2) a = Math.min(a, -must);
      }
      a = Math.max(-HARD_BRAKE, a);
      c.a += Math.max(-26 * dt, Math.min(7 * dt, a - c.a));
      c.v = Math.max(0, Math.min(v + c.a * dt, v + 3 * dt));
      if (c.v < 0.05 && a <= 0.1) { c.v = 0; if (c.a < 0) c.a = Math.min(0, c.a + 8 * dt); }
      let ds = c.v * dt;
      if (ds > c.gap - 0.15 && c.gap < 50) { ds = Math.max(0, c.gap - 0.15); if (dt > 0) c.v = Math.min(c.v, ds / dt); }
      c.gap -= ds; c.gap += c.lead * dt * 0.9;
      c.s += ds; c.travel += ds; if (c.latLeft > 0) c.latLeft -= ds;
      c.bias += (c.biasTo - c.bias) * Math.min(1, ds / 5);
      while (c.s > c.path.len) {
        if (!c.nr) plan(c);
        if (!c.nr) { c.s = c.path.len; c.leaving = true; break; }
        c.s -= c.path.len; c.path = c.route[0]; for (let i = 1; i < c.nr; i++) c.route[i - 1] = c.route[i]; c.nr--;
      }
      // Where the lane leaves the mapped area the vehicle fades out over its last metres.
      if (c.path.exit && c.path.len - c.s < Math.max(3, c.v * 0.9)) c.leaving = true;

      c.wait = c.queue ? 0 : c.v < 0.25 ? c.wait + dt : c.v > 1.5 ? 0 : c.wait;
      const near = Math.hypot(c.x - player.x, c.z - player.z);
      if (c.wait > 35 && (!player.on || near > 70 || (near > 6 && (c.x - cam.x) * vx + (c.z - cam.z) * vz < -2))) c.leaving = true;
      const slow = c.gap < 30 + v && (c.playerAhead || c.blocker >= 0) && c.lead < goal * 0.6;
      c.slowT = slow && !c.path.turn && !c.queue ? c.slowT + dt : 0;
      if (c.slowT > (c.playerAhead ? 0.7 : 2.5) && c.latLeft <= 0 && kinds[c.kind].len < 9) { c.slowT = 0; if (tryLane(c, c.path.left) || tryLane(c, c.path.right)) think(c); }

      if (ds > 0) { // the rear axle is towed behind the front one
        const ph = c.heading;
        at(c, 0); c.x = px; c.z = pz;
        let dx = c.x - c.rx, dz = c.z - c.rz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        c.rx = c.x - dx * c.wb; c.rz = c.z - dz * c.wb; c.heading = Math.atan2(dx, -dz);
        let st = Math.atan2(dx * tz - dz * tx, dx * tx + dz * tz); st = Math.max(-0.6, Math.min(0.6, st));
        c.steer += (st - c.steer) * Math.min(1, dt * 8);
        c.yaw = ph === c.heading ? 0 : Math.max(-1, Math.min(1, Math.atan2(Math.sin(c.heading - ph), Math.cos(c.heading - ph)) / dt));
      }
      c.pitch += (c.a * -0.0055 - c.pitch) * Math.min(1, dt * 6);
      const braking = c.a < -0.7 || c.v < 0.1 ? 1 : 0; c.brake += (braking - c.brake) * Math.min(1, dt * 12);
      if (c.leaving) { c.fade -= dt * 1.4; if (c.fade <= 0) c.on = false; } else if (c.fade < 1) c.fade = Math.min(1, c.fade + dt * 1.2);
    }
    frame++;
  }

  return { cars, kinds, update, spots, get used() { return used; } };
}
