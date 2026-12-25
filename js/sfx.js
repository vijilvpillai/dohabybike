// Short game sounds, made on the spot with Web Audio, so there are no files to download.
// `mixer()` gives { ctx, out, noise } while sound is on, or null while it is off.
export function createSfx(mixer) {
  // One note: pitch, length, volume, delay, wave shape and an optional pitch to slide to.
  function note(f, len, vol, when = 0, type = 'sine', to = 0) {
    const m = mixer(); if (!m) return;
    const o = m.ctx.createOscillator(), g = m.ctx.createGain(), t = m.ctx.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(m.out); o.start(t); o.stop(t + len + .02);
  }
  // A puff of filtered noise that slides from one pitch to another: air, water, impact.
  function puff(f, to, len, vol, when = 0, type = 'bandpass') {
    const m = mixer(); if (!m) return;
    const n = m.ctx.createBufferSource(), q = m.ctx.createBiquadFilter(), g = m.ctx.createGain(), t = m.ctx.currentTime + when;
    n.buffer = m.noise; q.type = type; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    n.connect(q).connect(g).connect(m.out); n.start(t, Math.random()); n.stop(t + len + .02);
  }
  const run = (list, gap, len, vol, type) => list.forEach((f, i) => note(f, len, vol, i * gap, type));
  const sounds = {
    freewheel: () => note(3000, .02, .025),
    tap: () => note(620, .06, .07, 0, 'triangle', 880),
    swap: () => { puff(300, 1600, .18, .12); note(330, .1, .08, .05, 'triangle'); note(495, .16, .08, .13, 'triangle'); },
    bell: () => { for (const t of [0, .13]) { note(2100, .7, .12, t); note(3370, .5, .06, t); } },
    horn: () => { for (const f of [392, 494]) note(f, .38, .07, 0, 'sawtooth'); },
    hop: () => { note(260, .2, .12, 0, 'sine', 620); puff(500, 1800, .16, .06); },
    crash: (hard = 1) => { puff(1400, 120, .35, .15 + .25 * hard, 0, 'lowpass'); note(110, .3, .15 + .2 * hard, 0, 'triangle', 45); },
    splash: () => { puff(2600, 350, .7, .3); for (let i = 0; i < 4; i++) note(500 + Math.random() * 500, .09, .05, .2 + i * .09, 'sine', 1300); },
    travel: () => { puff(250, 2600, .5, .12); note(300, .45, .06, 0, 'sine', 900); },
    // Each landmark reached in a row sounds a step higher.
    arrive: (streak = 0) => { const k = 2 ** (Math.min(streak, 7) / 12); run([523, 659, 784, 1047].map(f => f * k), .09, .4, .11, 'triangle'); },
    start: () => run([392, 523, 659], .1, .22, .1, 'triangle'),
    stop: () => run([523, 392], .13, .25, .08, 'triangle'),
    collect: () => { puff(900, 2200, .12, .08); run([784, 1175], .08, .3, .12, 'triangle'); },
    // One coin for every star earned, then a flourish for all five.
    deliver: (stars = 3) => {
      for (let i = 0; i < stars; i++) { note(988, .07, .09, i * .15, 'square'); note(1319, .28, .06, i * .15 + .06, 'square'); }
      if (stars >= 5) run([1047, 1319, 1568, 2093], .07, .5, .09, 'triangle');
    },
    camera: () => { puff(5200, 1800, .05, .3); puff(3800, 1200, .07, .25, .09); note(2400, .12, .05, .02, 'triangle', 700); },
    tick: () => note(1200, .05, .09, 0, 'square'),
    late: () => { note(233, .22, .09, 0, 'sawtooth'); note(196, .35, .09, .2, 'sawtooth'); },
    cancel: () => run([392, 330, 262, 196], .16, .32, .1, 'triangle'),
  };
  return (name, value) => sounds[name](value);
}
