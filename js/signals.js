// Traffic lights: what a light shows, which lanes it governs, and who drives through on red. No three here, so it runs in Node.
// A signal is { x, z, dx, dz, half, oneway }: the kerb end of its stop line, the direction of travel, half the road's width.
const CYCLE = 44, GREEN = .4, AMBER = .46;   // the same numbers as signalMaterial() in city-street-props.js

/** What the traffic heading (dx, dz) sees at `time` seconds, and for how long it has been so. */
export function light(dx, dz, time) {
  const t = (time / CYCLE + (dx * dx - dz * dz + .6 * dx * dz > 0 ? .5 : 0)) % 1;
  return t < GREEN ? { show: 'green', since: t * CYCLE } : t < AMBER ? { show: 'amber', since: (t - GREEN) * CYCLE } : { show: 'red', since: (t - AMBER) * CYCLE };
}

// Metres past the stop line, and metres to the right of the kerb end (negative: on the road).
const past = (s, x, z) => (x - s.x) * s.dx + (z - s.z) * s.dz, right = (s, x, z) => -(x - s.x) * s.dz + (z - s.z) * s.dx;
const onLine = (s, r, slack) => r < .6 + slack && r > (s.oneway ? -2 * s.half : -s.half) - slack;

/** Gives every turn path of the traffic graph the light it has to obey (`light`) and how far its lane runs past the line. */
export function assignLights(graph, signals) {
  let n = 0;
  for (const p of graph.paths) {
    if (!p.turn || !p.junction) continue;
    const x = p.x[0], z = p.z[0], [ex, ez] = p.edge.d1; let best = null, d = 16;
    for (const s of signals) { if (s.dx * ex + s.dz * ez < .85) continue; const a = past(s, x, z); if (Math.abs(a) < d && onLine(s, right(s, x, z), .5)) { d = Math.abs(a); best = s; } }
    if (best) { p.light = best; p.lineBack = past(best, x, z); n++; }
  }
  return n;
}

/**
 * Watches the player. `step` returns { signal, photo: true } when a camera catches a vehicle: its front has to cross the line
 * on red and then go on into the junction. Stopping just over the line is let off, as is the first moment of red.
 */
export function createWatch(signals, time) {
  const GRACE = .35, INTO = 5; let last = null, crossed = null;
  return {
    step(dt, x, z, heading, speed, nose) {
      const hx = Math.sin(heading), hz = -Math.cos(heading), fx = x + hx * nose, fz = z + hz * nose, was = last; last = [fx, fz];
      if (!was || Math.hypot(fx - was[0], fz - was[1]) > 12) { crossed = null; return null; }   // moved by the game, not driven
      if (crossed) {
        crossed.t += dt; const gone = past(crossed.signal, fx, fz);
        if (gone > INTO) { const { signal } = crossed; crossed = null; return { signal }; }
        if (gone < -.5 || crossed.t > 12 || Math.hypot(fx - signalX(crossed), fz - signalZ(crossed)) > 60) crossed = null;
        return null;
      }
      if (speed < .8) return null;
      for (const s of signals) {
        if (Math.abs(s.x - fx) > 45 || Math.abs(s.z - fz) > 45 || s.dx * hx + s.dz * hz < .5) continue;
        if (past(s, was[0], was[1]) >= 0 || past(s, fx, fz) < 0 || !onLine(s, right(s, fx, fz), 0)) continue;
        const l = light(s.dx, s.dz, time()); if (l.show === 'red' && l.since > GRACE) crossed = { signal: s, t: 0 };
        return null;
      }
      return null;
    },
    reset() { last = crossed = null; },
  };
}
const signalX = (c) => c.signal.x, signalZ = (c) => c.signal.z;
