// How the car moves: an electric 4x4 with a motor on each axle. No rendering code, so it can be tested in Node.
// bike-physics.js calls this in place of its own pedals and tyres; walls, hills and jumps stay there.
//
// Each axle has its own load and its own tyre curve, so braking loads the front, power loads the rear, and a tyre that
// is busy braking has less left for the corner. Axes and signs are those of bike-physics.js; v is at the car's middle.
const G = 9.81;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// push: m/s2 at full pedal; power: W; top: m/s; half: pedal position for a plain "go"; cruise: speed that pedal settles at.
export const DRIVE_MODES = {
  chill: { name: 'Chill', push: 2.9, power: 110000, top: 28, half: .5, cruise: 15, pedal: 2.6 },
  standard: { name: 'Standard', push: 4.8, power: 220000, top: 33, half: .5, cruise: 17.5, pedal: 4 },
  sport: { name: 'Sport', push: 7.6, power: 340000, top: 40, half: .55, cruise: 21, pedal: 8 },
  offroad: { name: 'Off-road', push: 6.6, power: 230000, top: 24, half: .68, cruise: 16, pedal: 5 },
};
export const REGEN = { standard: 2.1, low: .9 };   // m/s2 when the pedal is released
const PACK = 75 * 3.6e6;                            // J in a full battery

export function createCarModel(T, state) {
  const L = T.wheelbase, a = L * .51, b = L - a, H = .56, SPIN = 1.75;   // centre of mass: near the middle and low, over the battery
  let pedal = 0, brake = 0, reverse = false, wait = 0, push = 0, pitchV = 0, heaveV = 0, used = 0;

  function reset() {
    pedal = brake = wait = push = pitchV = heaveV = 0; reverse = false;
    Object.assign(state, { mode: state.mode || 'standard', regen: state.regen || 'standard', shift: 'P', hold: true, pull: 0, pitch: 0, heave: 0, accel: 0, battery: state.battery ?? 80, stability: 0 });
  }

  /** The front wheels. Quick when parking, slower and with less lock at speed; in a slide they turn into it by themselves. */
  function steer(dt, cmd, m, grip) {
    const v = Math.abs(m.u), limit = Math.min(T.maxSteer, Math.atan(L * T.cornerG * G * (.35 + .65 * grip) / Math.max(v * v, .01)) + .018 * smooth(v / 10));
    let want = cmd.steer * limit; const drift = v > 4 && m.u > 0 ? Math.atan2(m.v, m.u) : 0;
    if (Math.abs(drift) > .07) want += (drift - Math.sign(drift) * .07) * .75;
    const back = Math.abs(want) < Math.abs(state.steer), rate = (back ? 7 : 5.2) / (1 + v / 26);
    state.steer += clamp((clamp(want, -T.maxSteer, T.maxSteer) - state.steer) * ease(rate, dt), -1.5 * dt, 1.5 * dt);
  }

  const tyre = (slip, soft) => Math.sin(1.42 * Math.atan(slip * soft));

  /** One small step on the ground. `m` holds u, v and w; `pull` is gravity along and across the slope, m/s2. */
  function drive(dt, cmd, m, surface, pull, scrape) {
    const D = DRIVE_MODES[state.mode] || DRIVE_MODES.standard, sand = surface.type === 'sand', wet = surface.type === 'water', grip = surface.grip * (scrape ? .3 : 1), mu = T.tyreMu * grip, v = Math.abs(m.u);

    // Pedals travel; they are not switches. S brakes, and from a standstill it reverses.
    const backing = cmd.brake > .01 && cmd.throttle < .01 && !cmd.skid;
    if (cmd.throttle > .01 && m.u > -.3) reverse = false;
    if (reverse && !backing && v < .35) reverse = false;
    if (backing && !reverse && m.u < .05) { wait += dt; if (wait > T.reverseDelay) reverse = true; } else if (!backing) wait = 0;
    const go = reverse ? (backing ? .55 : 0) : cmd.throttle * (cmd.sprint ? 1 : D.half), stop = reverse ? cmd.throttle : cmd.brake;
    pedal += (go - pedal) * ease(go > pedal ? D.pedal : 14, dt); if (go === 0 && pedal < .01) pedal = 0;
    brake += (stop - brake) * ease(stop > brake ? 9 : 16, dt); if (stop === 0 && brake < .01) brake = 0;

    // One pedal: where it neither pulls nor slows depends on speed. Above that it drives, below it charges the battery.
    const dir = reverse ? -1 : 1, along = m.u * dir, neutral = clamp(D.half * along / D.cruise, 0, .92), regen = REGEN[state.regen] || REGEN.standard;
    let motor;
    if (pedal > neutral) {
      motor = D.push * Math.pow((pedal - neutral) / (1 - neutral), .65);
      motor = Math.min(motor, D.power / T.mass / Math.max(along, 1)) * clamp(((reverse ? T.reverseSpeed : D.top) - along) / 2, 0, 1);
    } else motor = -regen * (1 - pedal / Math.max(neutral, .01)) * smooth(along / 1.2 + .25);
    if (cmd.skid) motor = Math.min(motor, 0);
    push += (motor - push) * ease(motor > push ? 26 : 12, dt);                    // electric: the pull is there at once

    // Loads on the axles, from the acceleration of the last step.
    const shift = clamp(state.accel * H / (G * L), -.3, .3), front = b / L - shift, rear = a / L + shift;   // shares of the weight
    const room = mu * G; let force = push * dir;
    const spin = Math.max(0, Math.abs(force) - room * .92); force = clamp(force, -room * .92, room * .92);  // traction control
    const slow = Math.min(brake * T.brakeDecel, room * .97), hand = cmd.skid ? room * rear * .8 : 0;           // brakes stop short of locking
    const drag = (.5 * T.airDensity * T.cda * v * v) / T.mass + T.crr * surface.roll * G + (sand ? .38 * smooth(v / 2) : 0) + (wet ? .035 * v : 0);
    const resist = slow + hand + drag;

    // Standing still: held by the brakes until a pedal is pressed, on slopes too, as far as the tyres grip.
    const idle = pedal < .02 && !reverse || brake > .5 && !reverse, still = v < .35 && idle && Math.hypot(pull.along, pull.across) < room * .95;
    let ax;
    if (still) { ax = -m.u / Math.max(dt, .05); m.v *= 1 - ease(14, dt); m.w *= 1 - ease(14, dt); }
    else { ax = force + pull.along; const free = m.u + ax * dt, lost = resist * dt; ax = (Math.abs(free) <= lost ? 0 : free - Math.sign(free) * lost) - m.u; ax /= dt; }
    const effort = still ? 0 : force - Math.sign(m.u) * slow;

    // Tyres sideways, in two halves because they are stiff at low speed.
    const fx = clamp(Math.abs(effort) / room, 0, .96), left = Math.sqrt(1 - fx * fx), rearLeft = left * (cmd.skid ? .5 : 1), soft = sand ? 8 : surface.type === 'grass' ? 10 : 15, h = dt / 2;
    let slide = 0;
    for (let i = 0; i < 2 && !still; i++) {
      const s = Math.max(Math.abs(m.u), .8), sign = m.u < 0 ? -1 : 1;
      const af = sign * state.steer - Math.atan2(m.v + a * m.w, s), ar = -Math.atan2(m.v - b * m.w, s);
      const Ff = tyre(af, soft) * mu * .97 * front * G * left, Fr = tyre(ar, soft) * mu * 1.03 * rear * G * rearLeft; slide = Math.max(Math.abs(af), Math.abs(ar));
      let turn = (a * Ff * Math.cos(state.steer) - b * Fr) / SPIN;
      // Stability control brakes single wheels when the car turns more than it is steered. The handbrake switches it off; sport lets more through.
      const asked = m.u * Math.tan(state.steer) / L, extra = Math.abs(m.w) - Math.max(Math.abs(asked), .12) * 1.08;
      const help = !cmd.skid && extra > 0 ? Math.min(extra * 14, state.mode === 'sport' ? 2.2 : 5) : 0; turn -= Math.sign(m.w) * help; state.stability += ((help > .8 ? 1 : 0) - state.stability) * ease(10, h);
      const oldU = m.u; m.u += (ax - Ff * Math.sin(state.steer) + m.v * m.w) * h; m.v += (Ff * Math.cos(state.steer) + Fr + pull.across - oldU * m.w) * h; m.w += turn * h;
      // At walking pace the wheels simply roll where they point.
      const roll = 1 - smooth((Math.abs(m.u) - 1.2) / 3); if (roll > 0) { const w = m.u * Math.tan(state.steer) / L, k = roll * ease(40, h); m.w += (w - m.w) * k; m.v += (w * (b - L / 2) - m.v) * k; }
    }
    if (still) m.u += ax * dt;

    state.accel += (clamp(ax, -12, 12) - state.accel) * ease(12, dt);
    // Battery: motors take power and give most of it back; the friction brakes only make heat.
    const watts = force * dir * along * T.mass; used = watts > 0 ? watts / .9 : watts * .82;
    state.battery = clamp(state.battery - (used + 900) * dt / PACK * 100, 5, 100);
    state.pull = still ? 0 : push > 0 ? clamp(push / DRIVE_MODES.sport.push, 0, 1) : -clamp(-push / REGEN.standard, 0, 1) * smooth(along);
    state.power = used; state.pedalling = pedal > neutral + .02;
    state.hold = still && state.shift !== 'P'; if (!still) state.shift = reverse ? 'R' : 'D';
    state.braking = clamp(slow / T.brakeDecel + (push < -1 && along > .5 ? .35 : 0) + (still ? .35 : 0), 0, 1);
    state.sprinting = cmd.sprint && pedal > .7 ? 1 : 0;
    state.slip = clamp(Math.max((slide - .12) * 3.2 * smooth(v / 4), spin * .25, cmd.skid ? smooth(v / 3) * .8 : 0), 0, 1);
  }

  /** The body on its springs: squat, dive and the bounce after a landing. */
  function body(dt, airborne) {
    const want = airborne ? 0 : clamp(state.accel / G * .055, -.06, .05);
    pitchV += (72 * (want - state.pitch) - 7.6 * pitchV) * dt; state.pitch += pitchV * dt;
    heaveV += (90 * ((airborne ? .07 : 0) - state.heave) - 7 * heaveV) * dt; state.heave = clamp(state.heave + heaveV * dt, -.13, .09);
  }
  return { reset, steer, drive, body, land(hit) { heaveV -= Math.min(2.4, hit * .28); } };
}
