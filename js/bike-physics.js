// Bicycle physics, free of any rendering code so it can be tested in Node.
//
// Axes follow CONTRACT.md: x east, z south, heading 0 = north, clockwise
// positive. In the bike's own frame we track
//   u  speed along the bike   (forward positive)
//   v  sideways slip speed    (rider's right positive, normally about 0)
//   w  yaw rate               (clockwise seen from above positive)

export const G = 9.81;
export const WHEELBASE = 1.02;
export const WHEEL_RADIUS = 0.34;
export const SUBSTEP = 1 / 120;

export const TUNING = {
  wheelbase: WHEELBASE,
  cruiseMax: 1e6,    // m/s, engine vehicles stop pushing here
  sprintMax: 1e6,
  leanScale: 1,           // 1 balances on two wheels; a car uses a small negative body roll
  tumbles: true,          // hard hits knock two-wheelers over

  mass: 85,               // rider + bike, kg
  airDensity: 1.15,       // warm Gulf air, kg/m3
  cda: 0.5,               // drag area, m2
  crr: 0.008,             // rolling coefficient on asphalt (surface.roll = 1)
  drivetrain: 0.97,

  cruisePower: 250,       // W
  sprintPower: 720,       // W
  launchPower: 300,       // extra W pulling away, fades out by launchFade m/s
  launchFade: 6.5,
  cruiseForce: 190,       // N at the tyre, limited by leg force in low gear
  sprintForce: 260,
  sprintSeconds: 26,      // full stamina to empty
  recoverSeconds: 20,     // empty to full

  brakeDecel: 5.6,        // both brakes, m/s2 at grip 1
  skidDecel: 3.3,         // locked rear wheel only
  reverseSpeed: 1.2,      // walking the bike backwards
  reverseDelay: 0.25,     // pause at standstill before S walks backwards

  maxSteer: 0.70,         // rad, at walking pace
  cornerG: 0.60,          // cornering the rider asks for on good asphalt
  tyreMu: 0.85,           // tyre limit at grip 1
  steerRate: 7,           // 1/s, how fast the bars follow the keys
  leanFreq: 9,            // rad/s, lean spring
  leanDamping: 0.72,

  hopSpeed: 2.4,          // m/s take-off, about 0.29 m high
  bodyRadius: 0.30,       // three collision circles: one near each wheel and one between them
  bodyOffset: 0.55,
  crashSpeed: 6,          // m/s into the wall
  crashSeconds: 1.5,
};

// Metres travelled per crank turn: an 8-speed hub gear.
export const GEARS = [2.4, 2.9, 3.5, 4.2, 5.0, 6.0, 7.1, 8.4];

// Front, rear, middle. Without the middle one, the corner of a building slips in between the wheels and pins the vehicle.
const ENDS = [1, -1, 0];
const NO_SURFACE = { type: 'asphalt', grip: 1, roll: 1, road: null };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Fraction to move towards a target this step, independent of step size.
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

export function createPhysics(changes = {}) {
  const T = { ...TUNING, ...changes };
  let model = null;       // four wheels: car-physics.js does the pedals and the tyres
  const m = { u: 0, v: 0, w: 0 }, pull = { along: 0, across: 0 };

  // Public state. x, z, heading, lean, y are interpolated between substeps so
  // motion is smooth at any refresh rate.
  const state = {
    x: 0, z: 0, y: 0, heading: 0,
    speed: 0,             // m/s, signed
    lean: 0,              // rad, positive = to the rider's right
    steer: 0,             // rad at the front wheel, positive = right
    barAngle: 0,          // what the bars show: steer plus counter-steer flick
    yawRate: 0,
    cadence: 0,           // rpm
    gear: 1,
    crankAngle: 0,        // rad, 0 = right pedal at the top
    distance: 0,          // m ridden (never decreases)
    wheelTravel: 0,       // m, signed, front wheel
    rearTravel: 0,        // m, signed, stops while the rear wheel is locked
    slip: 0,              // 0..1 tyre slide amount, for sound and skid marks
    slipAngle: 0,         // rad between where the bike points and travels
    skidding: false,      // rear wheel locked by Space
    stamina: 1,
    power: 0,             // W the rider is producing
    sprinting: 0,         // 0..1
    braking: 0,           // 0..1
    pedalling: false,
    airborne: false,
    crashed: false,
    crashTime: 0,         // s since the crash
    crashSide: 1,         // side the bike falls to, +1 = right
    impact: 0,            // m/s into the last obstacle, decays in about 0.5 s
    hits: 0,              // counts distinct knocks, for one-shot sounds
    surface: 'asphalt',
    road: null,
    grip: 1,
    air: 0,               // s off the ground in the present jump, on hilly ground
    landed: null,         // { time, length, hit } of the last jump, until somebody reads it
  };

  model = T.model ? T.model(T, state) : null;

  // Simulation values at the latest and previous substep.
  let x, z, y, h, lean, px, pz, py, ph, pLean;
  let u, v, w, vy, leanVel, power, cadence;
  let accumulator, surfaceTimer, surface, reverseTimer, shiftTimer;
  let hopHeld, hopQueued, wallTimer, hitCooldown, skidAmount;
  let recovery;           // where the bike stands up again after a crash
  let rise = 0, flying = false, leapX = 0, leapZ = 0;   // on hills: how fast the ground carries us up, and where a jump began

  function reset(nx = 0, nz = 0, nh = 0) {
    x = px = finite(nx); z = pz = finite(nz); h = ph = finite(nh);
    y = py = 0; lean = pLean = 0;
    u = v = w = vy = leanVel = power = cadence = 0;
    accumulator = 0; surfaceTimer = 0; surface = NO_SURFACE;
    reverseTimer = shiftTimer = wallTimer = hitCooldown = skidAmount = 0;
    hopHeld = hopQueued = false;
    recovery = null; rise = 0; flying = false; state.air = 0; state.landed = null;
    Object.assign(state, {
      steer: 0, barAngle: 0, gear: 1, stamina: 1, impact: 0, hits: 0,
      distance: 0, wheelTravel: 0, rearTravel: 0, crankAngle: Math.PI / 2,
      crashed: false, crashTime: 0, sprinting: 0, braking: 0, slip: 0,
      slipAngle: 0, skidding: false, pedalling: false, airborne: false,
    });
    model?.reset();
    publish(1);
  }

  function publish(alpha) {
    state.x = lerp(px, x, alpha);
    state.z = lerp(pz, z, alpha);
    state.y = lerp(py, y, alpha);
    state.heading = ph + wrapAngle(h - ph) * alpha;
    state.lean = lerp(pLean, lean, alpha);
    state.speed = u;
    state.yawRate = w;
    if (!model) state.power = power;
    state.cadence = cadence;
    state.surface = surface.type;
    state.road = surface.road ?? null;
    state.grip = surface.grip;
  }

  function step(dt, input = {}, world = null) {
    dt = clamp(finite(dt), 0, 0.1);
    const cmd = {
      throttle: clamp(finite(+input.throttle), 0, 1),
      brake: clamp(finite(+input.brake), 0, 1),
      steer: clamp(finite(+input.steer), -1, 1),
      sprint: !!input.sprint,
      skid: !!input.skid,
    };
    // One hop per key press, however long it is held.
    if (input.hop && !hopHeld) hopQueued = true;
    hopHeld = !!input.hop;

    accumulator += dt;
    while (accumulator >= SUBSTEP - 1e-9) {
      accumulator -= SUBSTEP;
      px = x; pz = z; py = y; ph = h; pLean = lean;
      if (state.crashed) crashStep(SUBSTEP, world);
      else rideStep(SUBSTEP, cmd, world);
    }
    publish(clamp(accumulator / SUBSTEP, 0, 1));
  }

  // ---------------------------------------------------------------- riding

  function rideStep(dt, cmd, world) {
    sampleSurface(dt, world);
    const grip = surface.grip;
    const hills = world?.hilly ? world.heightAt : null;
    const grounded = hills ? !flying : y <= 0;
    const speed = Math.abs(u);

    // Bars: the faster we go, the less steering is needed for the same corner.
    // The rider eases off on loose ground, but not quite enough, so hard
    // turns on sand and grass still wash out.
    if (model) { m.u = u; m.v = v; m.w = w; model.steer(dt, cmd, m, grip); }
    const wantedAccel = T.cornerG * G * (0.65 + 0.35 * grip);
    const steerLimit = Math.min(T.maxSteer,
      Math.atan(T.wheelbase * wantedAccel / Math.max(u * u, 0.01)));
    if (!model) state.steer += (cmd.steer * steerLimit - state.steer) * ease(T.steerRate, dt);

    // Rear wheel lock builds and releases quickly but not instantly.
    const locked = cmd.skid && speed > 0.2 && grounded;
    skidAmount += ((locked ? 1 : 0) - skidAmount) * ease(locked ? 14 : 6, dt);
    state.skidding = locked;

    if (model && grounded) {
      if (hills) gravity(hills); else pull.along = pull.across = 0;
      model.drive(dt, cmd, m, surface, pull, wallTimer > 0);
      u = m.u; v = m.v; w = m.w;
    } else if (grounded) {
      const accel = longitudinal(dt, cmd, grip, locked);
      lateral(dt, cmd, grip, accel);
      if (hopQueued && T.hopSpeed) { vy = T.hopSpeed + (hills ? rise : 0); y = 1e-4; if (hills) takeOff(); }
    } else {
      // In the air nothing pushes on the tyres; only a little air drag.
      u -= 0.5 * T.airDensity * T.cda * u * speed / T.mass * dt;
      cadence *= 1 - ease(3, dt);
      power = 0;
      state.pedalling = false;
      vy -= G * dt;
      y += vy * dt;
      if (y <= 0 && !hills) { y = 0; vy = 0; }
    }
    hopQueued = false;
    state.airborne = y > 0;

    const before = hills ? hills(x, z) : 0;
    if (hills && !flying && !model) { gravity(hills); u += pull.along * dt; v += pull.across * dt * 1.25; }
    leanStep(dt); model?.body(dt, state.airborne);
    move(dt, world, cmd);
    if (hills) follow(dt, before, hills(x, z));

    const travelled = u * dt;
    state.distance += Math.hypot(u, v) * dt;
    state.wheelTravel += travelled;
    state.rearTravel += travelled * (locked ? 0 : 1);
    state.slipAngle = speed > 0.5 ? Math.atan2(v, speed) : 0;
    const slide = Math.max(Math.abs(v) / 2.5,
      skidAmount * clamp(speed / 2, 0, 1) * 0.8);
    if (!model || !grounded) state.slip = grounded ? clamp(slide, 0, 1) : 0;
    state.impact *= Math.exp(-dt * 6);
    if (state.impact < 0.01) state.impact = 0;
    wallTimer = Math.max(0, wallTimer - dt);
    hitCooldown = Math.max(0, hitCooldown - dt);
  }

  // Gravity along a slope: it slows the climb, hurries the descent and pulls sideways on a traverse.
  function gravity(h_) {
    const sin = Math.sin(h), cos = Math.cos(h), d = 1.3;
    const ahead = (h_(x + sin * d, z - cos * d) - h_(x - sin * d, z + cos * d)) / (2 * d), right = (h_(x + cos * d, z + sin * d) - h_(x - cos * d, z - sin * d)) / (2 * d), k = G / Math.sqrt(1 + ahead * ahead + right * right);
    pull.along = -ahead * k; pull.across = -right * k;
  }

  function takeOff() { flying = true; state.air = 0; leapX = x; leapZ = z; }

  // Keeps the wheels on the ground, or lets go of it over a crest. `y` is height above the ground.
  function follow(dt, before, after) {
    const ground = (after - before) / dt;
    if (flying) {
      y += before - after; state.air += dt;
      if (y <= 0) {
        const hit = Math.max(0, ground - vy); y = 0; vy = 0; rise = ground; flying = state.airborne = false; model?.land(hit);
        state.landed = { time: state.air, length: Math.hypot(x - leapX, z - leapZ), hit }; state.air = 0;
        u *= 1 - Math.min(0.35, Math.max(0, hit - 5) * 0.035); state.impact = Math.max(state.impact, hit * 0.45);
      }
      return;
    }
    rise = Math.max(ground, rise - G * dt);          // what a free fall from the last moment would give
    if (rise - ground > 1.3 && Math.abs(u) > 4) { vy = rise; y = 0.02; takeOff(); }   // the springs reach only so far
  }

  function sampleSurface(dt, world) {
    surfaceTimer -= dt;
    if (surfaceTimer > 0) return;
    surfaceTimer = SUBSTEP * 4 - 1e-6;    // 30 lookups a second is plenty
    const s = world?.surfaceAt?.(x, z) ?? NO_SURFACE;
    surface = {
      type: s.type ?? 'asphalt',
      grip: clamp(finite(s.grip, 1), 0.1, 1),
      roll: Math.max(0.5, finite(s.roll, 1)),
      road: s.road ?? null,
    };
  }

  // Pedals, brakes, drag. Updates u and returns the braking part of the
  // acceleration, which eats into the cornering grip.
  function longitudinal(dt, cmd, grip, locked) {
    const braking = cmd.brake > 0.01;
    const pushing = cmd.throttle > 0.01 && !braking && !locked;

    // Sprint fades out over the last bit of stamina rather than cutting out.
    const wantSprint = cmd.sprint && pushing ? smooth(state.stamina / 0.2) : 0;
    state.sprinting += (wantSprint - state.sprinting) * ease(6, dt);
    if (cmd.sprint && pushing) {
      state.stamina -= state.sprinting * dt / T.sprintSeconds;
    } else {
      state.stamina += dt / T.recoverSeconds * (pushing ? 0.6 : 1);
    }
    state.stamina = clamp(state.stamina, 0, 1);

    const launch = T.launchPower * (1 - smooth(u / T.launchFade));
    const wantedPower = pushing
      ? cmd.throttle * (lerp(T.cruisePower + launch, T.sprintPower, state.sprinting)) : 0;
    power += (wantedPower - power) * ease(pushing ? 8 : 20, dt);
    state.pedalling = pushing && u > -0.05;

    let drive = 0;
    if (pushing) {
      const forceCap = lerp(T.cruiseForce, T.sprintForce, state.sprinting) * cmd.throttle;
      drive = Math.min(power * T.drivetrain / Math.max(u, 0.5), forceCap);
      drive *= clamp((lerp(T.cruiseMax, T.sprintMax, state.sprinting) - u) / 1.5, 0, 1);
      drive = Math.min(drive, 0.45 * T.mass * G * grip);     // rear tyre traction
    }
    u += drive / T.mass * dt;

    // Everything below only ever slows the bike, never pushes it backwards.
    const speed = Math.abs(u);
    const aero = 0.5 * T.airDensity * T.cda * speed * speed;
    const rolling = T.crr * surface.roll * T.mass * G;
    const wading = surface.type === 'water' ? 60 * speed : 0;
    let resist = (aero + rolling + wading) / T.mass;

    const reversing = braking && !cmd.skid && u <= 0.02;
    let brakeDecel = 0;
    if (!reversing) brakeDecel = cmd.brake * T.brakeDecel * grip;
    if (locked) brakeDecel = Math.max(brakeDecel * 1.1, T.skidDecel * grip);
    // Feet stop a backwards walk as soon as S is released.
    if (u < 0 && !braking) resist += 3;
    state.braking = u > 0.02 ? clamp(brakeDecel / (T.brakeDecel * grip), 0, 1) : 0;
    resist += brakeDecel;
    if (!(reversing && reverseTimer >= T.reverseDelay)) {
      u -= Math.sign(u) * Math.min(speed, resist * dt);
    }

    // Holding S at a standstill walks the bike backwards.
    if (reversing) {
      reverseTimer += dt;
      if (reverseTimer >= T.reverseDelay) {
        u += (-T.reverseSpeed * cmd.brake - u) * ease(3, dt);
      }
    } else {
      reverseTimer = 0;
    }

    gears(dt, cmd);
    return brakeDecel;
  }

  function gears(dt, cmd) {
    const forward = Math.max(u, 0);
    const rpm = (gear) => forward / GEARS[gear - 1] * 60;
    const upAt = lerp(92, 102, state.sprinting);
    shiftTimer -= dt;
    if (shiftTimer <= 0) {
      if (rpm(state.gear) > upAt && state.gear < GEARS.length) {
        state.gear++; shiftTimer = 0.3;
      } else if (rpm(state.gear) < 64 && state.gear > 1) {
        state.gear--; shiftTimer = 0.12;
      }
    }
    const wanted = state.pedalling ? rpm(state.gear) : 0;
    cadence += (wanted - cadence) * ease(state.pedalling ? 12 : 9, dt);
    if (cadence < 0.05) cadence = 0;
    state.crankAngle += cadence / 60 * 2 * Math.PI * dt;
    if (!state.pedalling && forward > 0.5) {
      // Coasting: bring the cranks level, turning them forwards only.
      const toLevel = (((Math.PI / 2 - state.crankAngle) % Math.PI) + Math.PI) % Math.PI;
      if (toLevel < Math.PI - 0.05) state.crankAngle += Math.min(toLevel, 2.6 * dt);
    }
  }

  // Yaw and tyre side force. While the tyres can supply the sideways force
  // this is the plain kinematic bicycle; beyond that the bike slides.
  function lateral(dt, cmd, grip, brakeDecel) {
    const kinematicYaw = u * Math.tan(state.steer) / T.wheelbase;
    const slipAngle = Math.abs(u) > 0.5 ? Math.atan2(v, Math.abs(u)) : 0;

    // A locked rear wheel steps out in the direction of the turn, up to about
    // 40 degrees. slipAngle is negative in a right-hand slide.
    let yawTarget = kinematicYaw;
    if (skidAmount > 0.01 && u > 0.5) {
      const room = 1 - clamp(Math.abs(slipAngle) / 0.7, 0, 1);
      yawTarget += cmd.steer * 2.4 * skidAmount * room * clamp(u / 4, 0, 1);
    }
    // Trail turns the bike back towards the way it is really travelling, which
    // is what gathers up a slide once the wheel is released.
    if (u > 0.5) yawTarget += slipAngle * lerp(5, 1.2, skidAmount);
    w += (yawTarget - w) * ease(16, dt);

    const total = T.tyreMu * G * grip;
    let available = Math.sqrt(Math.max(total * total - brakeDecel * brakeDecel,
      (0.35 * total) ** 2));
    available *= 1 - 0.55 * skidAmount;
    if (wallTimer > 0) available *= 0.15;    // scraping along a wall

    const needed = u * w - v / 0.05;         // hold the line and kill any slip
    const side = clamp(needed, -available, available);
    const oldU = u;
    u += v * w * dt;
    v += (side - oldU * w) * dt;
    if (Math.abs(u) < 0.3) v *= 1 - ease(12, dt);
  }

  // Lean chases the balance angle for the corner through a damped spring.
  function leanStep(dt) {
    const asked = u * u * Math.tan(state.steer) / T.wheelbase * Math.sign(u);
    const balance = Math.atan(lerp(u * w, asked, 0.35) / G);
    const target = clamp(state.airborne ? lean * 0.9 : balance, -0.75, 0.75) * T.leanScale;
    leanVel += (T.leanFreq ** 2 * (target - lean)
      - 2 * T.leanDamping * T.leanFreq * leanVel) * dt;
    lean += leanVel * dt;
    // Starting a turn, the bars first flick the other way for a moment.
    const flick = clamp(-0.05 * leanVel * clamp(u / 5, 0, 1), -0.09, 0.09);
    state.barAngle = state.steer + flick;
  }

  // ------------------------------------------------------------- movement

  function move(dt, world, cmd) {
    const oldX = x, oldZ = z, oldH = h;
    h += w * dt;
    const sin = Math.sin(h), cos = Math.cos(h);
    // The bike pivots about its rear wheel, so the midpoint swings sideways.
    // In a skid the rear moves instead and the pivot shifts forwards.
    const swing = model ? v : v + w * T.wheelbase / 2 * (1 - 1.4 * skidAmount);
    x += (u * sin + swing * cos) * dt;
    z += (-u * cos + swing * sin) * dt;
    if (world?.resolve) collide(dt, world, cmd, oldX, oldZ, oldH);
  }

  // Pushes the circles clear. Returns true when nothing overlaps any more.
  function pushClear(world, onHit) {
    for (let pass = 0; pass < 5; pass++) {
      let touching = false;
      for (const end of ENDS) {
        const ox = Math.sin(h) * T.bodyOffset * end;
        const oz = -Math.cos(h) * T.bodyOffset * end;
        const hit = world.resolve(x + ox, z + oz, T.bodyRadius);
        if (!hit) continue;
        const dx = hit.x - (x + ox), dz = hit.z - (z + oz);
        if (!Number.isFinite(dx + dz)) continue;
        if (dx * dx + dz * dz > 1e-8) touching = true;
        x += dx; z += dz;
        if (onHit) onHit(hit, end);
        if (state.crashed) return true;
      }
      if (!touching) return true;
    }
    return false;
  }

  function collide(dt, world, cmd, oldX, oldZ, oldH) {
    const clear = pushClear(world, (hit, end) => bounce(dt, hit, end, cmd));
    if (clear) return;
    // Wedged in a gap too narrow for the bike: stay where we were.
    const nowX = x, nowZ = z, nowH = h;
    x = oldX; z = oldZ; h = oldH;
    if (!pushClear(world)) { x = nowX; z = nowZ; h = nowH; }
    u *= 0.2; v = 0; w = 0;
  }

  function bounce(dt, hit, end, cmd) {
    const { nx, nz } = hit;
    if (!Number.isFinite(nx + nz)) return;
    const sin = Math.sin(h), cos = Math.cos(h);
    let vx = u * sin + v * cos;
    let vz = -u * cos + v * sin;
    const into = -(vx * nx + vz * nz);

    if (into > 0) {
      if (into > 0.6 && hitCooldown === 0) { state.hits++; hitCooldown = 0.25; }
      if (into > state.impact) state.impact = into;
      if (T.tumbles && into > T.crashSpeed) { startCrash(nx, nz, into); return; }

      // Drop the part going into the wall, with a slight rebound, and scrub
      // off along-the-wall speed in proportion to how square the hit was.
      vx += nx * into * 1.08; vz += nz * into * 1.08;
      const along = Math.hypot(vx, vz);
      // Leaning on a wall is no knock: taking speed for it on every step would glue the vehicle to a corner.
      const keep = along > 1e-6 ? Math.max(0, 1 - 0.45 * Math.max(0, into - 0.4) / along) : 0;
      vx *= keep; vz *= keep;
      wallTimer = 0.12;
    }

    // The front wheel is deflected so the bike ends up running along the wall.
    if (end === 1 && (u > 0.2 || cmd.throttle > 0) && sin * nx - cos * nz < 0) {
      let tx = -nz, tz = nx;
      if (tx * sin - tz * cos < 0) { tx = -tx; tz = -tz; }
      const turn = wrapAngle(Math.atan2(tx, -tz) - h);
      h += turn * ease(5 + 1.2 * Math.abs(u), dt);
    }
    const s2 = Math.sin(h), c2 = Math.cos(h);
    u = vx * s2 - vz * c2;
    v = vx * c2 + vz * s2;
  }

  // -------------------------------------------------------------- crashing

  function startCrash(nx, nz, into) {
    const sin = Math.sin(h), cos = Math.cos(h);
    state.crashed = true;
    state.crashTime = 0;
    // Fall away from the wall if it is to one side, else to the leaning side.
    const awayRight = nx * cos + nz * sin;
    state.crashSide = Math.abs(awayRight) > 0.1 ? Math.sign(awayRight) : (lean < 0 ? -1 : 1);
    const rebound = clamp(into * 0.22, 1, 2.6);
    recovery = { nx, nz, vx: nx * rebound, vz: nz * rebound, turn: 0, placed: false };
    u = v = w = 0; power = cadence = 0;
    state.steer = state.barAngle = 0;
    state.pedalling = state.skidding = false;
    state.sprinting = state.braking = 0;
    state.slip = 0;
  }

  function crashStep(dt, world) {
    state.crashTime += dt;
    state.impact *= Math.exp(-dt * 6);
    lean += (0 - lean) * ease(6, dt); leanVel = 0;
    if (y > 0) { vy -= G * dt; y = Math.max(0, y + vy * dt); }
    else vy = 0;
    flying = false;
    state.airborne = y > 0;

    // Slide back from the wall, slowing down.
    const r = recovery;
    r.vx *= 1 - ease(2.6, dt); r.vz *= 1 - ease(2.6, dt);
    x += r.vx * dt; z += r.vz * dt;

    // For the last part, swing round to face along the wall.
    const start = T.crashSeconds - 0.5;
    if (state.crashTime > start) {
      if (!r.placed) {
        r.placed = true;
        let tx = -r.nz, tz = r.nx;
        if (tx * Math.sin(h) - tz * Math.cos(h) < 0) { tx = -tx; tz = -tz; }
        // Point a little away from the wall so W simply rides off.
        r.turn = wrapAngle(Math.atan2(tx + r.nx * 0.35, -(tz + r.nz * 0.35)) - h);
        r.from = h;
      }
      h = r.from + r.turn * smooth((state.crashTime - start) / 0.5);
    }
    if (world?.resolve) pushClear(world);

    if (state.crashTime >= T.crashSeconds) {
      state.crashed = false;
      state.crashTime = 0;
      state.impact = 0;
      recovery = null;
      u = v = w = 0; y = 0; vy = 0;
      hopQueued = false;
    }
  }

  reset(0, 0, 0);
  return { state, reset, step };
}
