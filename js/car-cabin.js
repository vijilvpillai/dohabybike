// The inside of the car, seen from the driver's seat: dashboard, steering wheel with the driver's hands, pedals,
// mirrors and a centre screen. Built the first time it is needed. Same space as car-mesh.js; Qatar drives on the right,
// so the wheel is on the left.
import * as THREE from 'three';
import { PartKit, vec, tube, bentTube, ball, box, axleCylinder, loft, aimLimb, solveJoint } from './bike-parts.js';
import { COLORS, wear, UPPER_ARM, FOREARM } from './bike-mesh.js';
import { vehicleMaterials } from './moto-mesh.js';

export const EYE = vec(-.37, 1.37, .06);
const WHEEL = vec(-.37, .985, -.405), TILT = -.42, RIM = .182, RATIO = 4.4;   // turns of the steering wheel per turn of the front wheels
const DARK = '#1b1d20', SOFT = '#2a2d31', PALE = '#cfcac0', WOOD = '#86654a', STEEL = '#b9bec3';
const across = (y, z, half, h, d, sq = 4, end = .97) => loft([{ y: -half, rx: h * end, rz: d * end, sq }, { y: -half + .02, rx: h, rz: d, sq }, { y: half - .02, rx: h, rz: d, sq }, { y: half, rx: h * end, rz: d * end, sq }], 22).rotateZ(Math.PI / 2).translate(0, y, z);
const beam = (a, b, w, d = w, sq = 3) => { const v = b.clone().sub(a), L = v.length(); return loft([{ y: 0, rx: w, rz: d, sq }, { y: L, rx: w, rz: d, sq }], 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), v.normalize())).translate(a.x, a.y, a.z); };

/** `body` is the car's sprung body. Returns { group, pose, draw, screen, mirrors, setNight, dispose }. */
export function createCabin(object, body, outfit) {
  const C = wear(outfit), paint = outfit?.colors?.car || '#f1efe9', kit = new PartKit(), group = new THREE.Group(); group.name = 'cabin'; object.add(group);
  const root = kit.bone(body), f = (g, c, b) => kit.add(root, g, c, b);

  // Bonnet, as the driver sees it, and the wipers at its foot
  const hood = new THREE.PlaneGeometry(1.74, 1.22, 16, 10).rotateX(-Math.PI / 2).translate(0, 0, -1.62), hp = hood.attributes.position;
  for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), t = (-1.01 - hp.getZ(i)) / 1.22; hp.setY(i, 1.045 - .10 * t * t - .015 * t - .09 * Math.abs(x / .87) ** 5 + .012 * Math.exp(-(((Math.abs(x) - .5) / .05) ** 2))); }
  hood.computeVertexNormals(); f(hood, paint, 'gloss');
  f(box(0, 1.03, -.99, 1.56, .03, .1), '#0e0f11'); for (const s of [-1, 1]) f(tube(vec(.05 + .33 * s, 1.052, -1.0), vec(-.18 + .33 * s, 1.075, -.985), .007, .005, 6), '#0a0a0b');

  // Dashboard: soft top, a strip of wood, a slot for the air, and a pale lower half
  f(across(.955, -.765, .755, .07, .205), DARK); f(across(.835, -.69, .75, .075, .155), PALE); f(across(.70, -.72, .74, .09, .13), DARK);
  f(box(0, .905, -.553, 1.46, .032, .02), WOOD, 'gloss'); f(box(0, .932, -.556, 1.46, .012, .016), '#08090a'); f(box(0, .8855, -.546, 1.46, .003, .006), '#8fb7c4', 'headLight');
  f(box(-.37, 1.033, -.72, .3, .012, .16), '#121315');
  // Doors, sills, pillars, roof
  for (const s of [-1, 1]) {
    f(box(.815 * s, .74, .45, .05, .62, 2.9), DARK); f(box(.787 * s, .86, -.1, .02, .13, 1.0), PALE); f(box(.785 * s, .93, -.1, .012, .022, 1.0), WOOD, 'gloss'); f(box(.745 * s, .76, .02, .08, .05, .5), SOFT); f(box(.785 * s, .55, .0, .03, .16, .9), SOFT);
    f(box(.81 * s, 1.055, .45, .07, .025, 2.95), SOFT); f(box(.768 * s, .885, -.38, .015, .02, .12), STEEL, 'gloss');
    f(beam(vec(.785 * s, 1.05, -1.0), vec(.655 * s, 1.665, -.27), .026, .036), SOFT); f(beam(vec(.655 * s, 1.665, -.29), vec(.65 * s, 1.69, 1.85), .035, .03), PALE);
    f(beam(vec(.79 * s, 1.05, .47), vec(.66 * s, 1.67, .42), .028, .06), PALE); f(beam(vec(.79 * s, 1.05, 1.42), vec(.66 * s, 1.67, 1.38), .028, .06), PALE); f(beam(vec(.77 * s, 1.05, 2.06), vec(.64 * s, 1.67, 1.86), .04, .06), PALE);
    f(box(.36 * s, 1.672, -.17, .42, .014, .13).rotateX(0), PALE);                                      // sun visor
  }
  f(box(0, 1.7, .8, 1.36, .025, 2.16), PALE); f(across(1.678, -.265, .66, .018, .035), PALE); f(across(1.67, 1.86, .64, .025, .035), PALE); f(box(0, 1.683, -.08, .2, .02, .12), SOFT);
  f(box(0, .34, .3, 1.68, .03, 2.9), '#141517'); f(box(0, .62, -1.0, 1.68, .6, .04), '#141517'); for (const s of [-1, 1]) f(box(.83 * s, .5, .3, .03, .5, 2.9), '#141517'); f(box(0, .78, 2.08, 1.56, .54, .05), DARK);
  // Console and seats
  f(box(0, .60, .0, .25, .22, 1.1), DARK); f(box(0, .715, .0, .235, .012, 1.05), SOFT, 'gloss'); f(box(0, .74, .3, .22, .05, .42), PALE); for (const z of [-.17, -.27]) f(axleCylinder(0, 0, 0, .037, .004, 24).rotateZ(Math.PI / 2).translate(-.045, .723, z), '#060607');
  const seat = (x, z, w) => { f(loft([{ y: -.25, rx: w, rz: .07, sq: 4 }, { y: .22, rx: w, rz: .085, sq: 4 }, { y: .27, rx: w * .95, rz: .06, sq: 4 }], 18).rotateX(-Math.PI / 2).translate(x, .6, z), PALE); f(loft([{ y: 0, rx: w * .92, rz: .06, sq: 4 }, { y: .1, rx: w, rz: .075, sq: 4 }, { y: .5, rx: w * .92, rz: .06, sq: 4 }, { y: .6, rx: w * .7, rz: .04, sq: 4 }], 18).rotateX(.2).translate(x, .64, z + .24), PALE); };
  seat(.37, .28, .25); seat(-.37, .42, .25); seat(0, 1.25, .68); f(loft([{ y: 0, rx: .12, rz: .045, sq: 4 }, { y: .16, rx: .11, rz: .045, sq: 4 }], 16).rotateX(.12).translate(.37, 1.27, .66), PALE);

  // Steering wheel on its column, with two stalks
  const mount = new THREE.Group(); mount.position.copy(WHEEL); mount.rotation.x = TILT; body.add(mount);
  const wheel = kit.bone(mount), w = (g, c, b) => kit.add(wheel, g, c, b), col = kit.bone(mount);
  w(new THREE.TorusGeometry(RIM, .0155, 14, 60), '#141517'); for (const a of [0, Math.PI]) w(new THREE.TorusGeometry(RIM, .0168, 12, 14, .7).rotateZ(a - .35), '#232529');
  for (const s of [-1, 1]) { w(beam(vec(.05 * s, 0, -.012), vec(.172 * s, .004, 0), .011, .02), SOFT); w(axleCylinder(.098 * s, -.002, .012, .012, .022, 16), STEEL, 'gloss'); }
  w(beam(vec(0, -.04, -.012), vec(0, -.172, 0), .016, .011), SOFT); w(loft([{ y: -.022, rx: .062, rz: .05, sq: 3 }, { y: .008, rx: .066, rz: .054, sq: 3 }, { y: .018, rx: .05, rz: .04, sq: 3 }], 24).rotateX(Math.PI / 2), DARK);
  w(new THREE.TorusGeometry(.017, .0022, 8, 24).translate(0, .004, .019), STEEL, 'gloss');
  kit.add(col, tube(vec(0, 0, -.02), vec(0, -.03, -.22), .045, .055, 18), DARK); for (const s of [-1, 1]) kit.add(col, bentTube([vec(.03 * s, .01, -.055), vec(.11 * s, .025, -.06), vec(.165 * s, .03, -.05)], .0075, 12, 8), '#0f1012');

  // Pedals: accelerator on the right, brake beside it
  const pedals = [-.285, -.42].map((x, i) => { const b = kit.bone(body, x, .62, -.74); kit.add(b, box(0, -.13, .02, i ? .095 : .055, i ? .07 : .17, .014), STEEL, 'gloss'); kit.add(b, tube(vec(0, 0, 0), vec(0, -.1, .012), .008), '#0f1012'); return b; });

  // The driver: hands on the rim, arms and lap
  const arms = [-1, 1].map((s) => {
    const hand = kit.bone(mount), upper = kit.bone(body), fore = kit.bone(body), h = (g) => kit.add(hand, g, C.skin);
    h(ball(.022 * s, -.004, .024, .030, .046, .020, 14)); h(ball(.030 * s, -.040, .036, .025, .03, .021, 12));
    for (let i = 0; i < 4; i++) { const y = .031 - i * .0205; h(bentTube([vec(.022 * s, y, .034), vec(-.006 * s, y, .029), vec(-.021 * s, y, .008), vec(-.017 * s, y, -.014), vec(.003 * s, y, -.021)], .0092, 12, 8)); h(ball(.003 * s, y, -.021, .0092, .0092, .0092, 8)); }
    h(bentTube([vec(.018 * s, .03, .035), vec(-.002 * s, .052, .028), vec(-.012 * s, .066, .012)], .0098, 10, 8)); h(ball(-.012 * s, .066, .012, .0098, .0098, .0098, 8));
    kit.add(upper, loft([{ y: -UPPER_ARM - .012, rx: .036, rz: .038 }, { y: -.12, rx: .046, rz: .05 }], 14), C.armSkin); kit.add(upper, loft([{ y: -.17, rx: .058, rz: .062 }, { y: -.05, rx: .062, rz: .068 }, { y: .04, rx: .045, rz: .05 }], 16), C.shirt);
    kit.add(fore, loft([{ y: -FOREARM - .012, rx: .023, rz: .026 }, { y: -.2, rx: .026, rz: .03 }, { y: -.08, rx: .039, rz: .041 }, { y: .01, rx: .038, rz: .039 }, { y: .03, rx: .024, rz: .026 }], 14), C.armSkin);
    if (s < 0) kit.add(fore, axleCylinder(0, 0, 0, .029, .02, 22).rotateZ(Math.PI / 2).translate(0, -.222, 0), '#101113', 'gloss');   // watch
    f(beam(vec(EYE.x + .1 * s, .70, .12), vec(EYE.x + .12 * s, .77, -.30), .075, .08, 2.2), C.shorts); f(tube(vec(EYE.x + .12 * s, .78, -.30), vec(EYE.x + .10 * s, .46, -.62), .06, .045, 14), C.legSkin);
    return { s, hand, upper, fore, at: s < 0 ? Math.PI - .16 : .16 };
  });
  // Mirror housings
  f(across(0, 0, .128, .036, .014, 4).rotateX(.05).rotateY(-.28).translate(-.03, 1.525, -.345), '#0d0e10', 'gloss'); f(tube(vec(-.03, 1.68, -.28), vec(-.03, 1.545, -.355), .008), '#0d0e10');
  for (const s of [-1, 1]) { f(loft([{ y: -.075, rx: .10, rz: .03, sq: 3.4 }, { y: 0, rx: .115, rz: .055, sq: 3.4 }, { y: .07, rx: .095, rz: .035, sq: 3.4 }], 20).scale(1, 1, .62).translate(0, 0, -.034).rotateY(s < 0 ? .30 : -.42).translate(1.0 * s, 1.135, -.722), paint, 'gloss'); f(beam(vec(.8 * s, 1.07, -.76), vec(.93 * s, 1.09, -.77), .02, .03), '#101113'); }

  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(group, materials); materials.gloss.roughness = .26;
  for (const m of [meshes.matte, meshes.gloss]) m.castShadow = true;                        // nothing is in the sun's way outside but this
  materials.matte.envMapIntensity = .75;

  // Glass that shows the picture of the road behind (main.js draws it), or plain silver where that costs too much
  const mirrorGlass = new THREE.MeshBasicMaterial({ color: 0x8d9aa3 }), panes = new THREE.Group(); body.add(panes);
  const pane = (x, y, z, pw, ph, turn, u0, u1, v0, v1) => { const g = new THREE.PlaneGeometry(pw, ph), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i)); const m = new THREE.Mesh(g, mirrorGlass); m.position.set(x, y, z); m.rotation.set(-.03, turn, 0); panes.add(m); };
  pane(-.0345, 1.525, -.3295, .236, .056, -.28, .72, .28, .3, .85); pane(-1.0, 1.137, -.717, .186, .125, .30, 1, .66, .12, .82); pane(1.0, 1.137, -.717, .186, .125, -.42, .34, 0, .12, .82);

  // Centre screen
  const el = document.createElement('canvas'); el.width = 768; el.height = 480; const c = el.getContext('2d'), map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const lit = new THREE.MeshBasicMaterial({ map }), stand = new THREE.Group(), screen = new THREE.Mesh(new THREE.PlaneGeometry(.384, .24), lit), back = new THREE.Mesh(new THREE.BoxGeometry(.4, .256, .014).translate(0, 0, -.0085), new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: .3 }));
  stand.add(back, screen); stand.position.set(.03, 1.035, -.515); stand.rotation.set(-.16, -.2, 0); body.add(stand);

  const F = '"Readex Pro",system-ui,sans-serif', say = (t, x, y, size, color = '#f4f5f6', weight = 500, align = 'left') => { c.font = `${weight} ${size}px ${F}`; c.fillStyle = color; c.textAlign = align; c.fillText(t, x, y); };
  /** `v`: { state, map (canvas), mode, regen, goal, far, clock }. Taps on it are answered by hit(). */
  function draw({ state: s, map: chart, mode, regen, goal, far }) {
    c.fillStyle = '#131518'; c.fillRect(0, 0, 768, 480);
    c.save(); c.beginPath(); c.rect(300, 0, 468, 480); c.clip(); c.drawImage(chart, 0, 0, chart.width, chart.height, 294, 0, 480, 480); c.restore();
    'PRND'.split('').forEach((g, i) => say(g, 26 + i * 34, 48, 28, g === s.shift ? '#fff' : '#646b72', g === s.shift ? 600 : 500));
    say(`${Math.round(s.battery)}%`, 276, 46, 23, '#cfd4d8', 500, 'right');
    say(String(Math.round(Math.abs(s.speed) * 3.6)), 22, 176, 128, '#fff', 500); say('km/h', 26, 214, 25, '#aab0b6');
    const esc = s.stability > .3; if (s.hold || esc) say(esc ? 'Grip' : 'Hold', 276, 214, 25, esc ? '#ffc04d' : '#fff', 600, 'right');
    c.fillStyle = '#343a40'; c.fillRect(26, 236, 250, 9); c.fillStyle = s.pull < 0 ? '#43c463' : '#fff'; if (s.pull < 0) c.fillRect(108 + 82 * s.pull, 236, -82 * s.pull, 9); else c.fillRect(108, 236, 168 * s.pull, 9); c.fillStyle = '#9aa1a8'; c.fillRect(107, 230, 3, 21);
    for (const [y, a, b] of [[270, 'Drive mode', mode], [368, 'One-pedal', regen]]) { c.fillStyle = '#292d32'; c.beginPath(); c.roundRect(22, y, 258, 86, 14); c.fill(); say(a, 40, y + 34, 21, '#aab0b6'); say(b, 40, y + 66, 28, '#fff', 600); }
    if (goal) { c.fillStyle = '#8a1538ee'; c.beginPath(); c.roundRect(316, 396, 436, 68, 12); c.fill(); c.save(); c.beginPath(); c.rect(330, 396, 408, 68); c.clip(); say(goal, 334, 426, 23, '#fff', 600); say(far, 334, 453, 20, '#f3d9e0'); c.restore(); }
    map.needsUpdate = true;
  }

  const sh = vec(0, 0, 0), wr = vec(0, 0, 0), el2 = vec(0, 0, 0), pole = vec(0, 0, 0), ahead = vec(0, .3, -1); let gas = 0, stop = 0;
  function pose(state, dt) {
    const turn = -state.steer * RATIO, held = Math.max(-1.05, Math.min(1.05, turn)); wheel.rotation.z = turn;
    gas += ((state.pull > 0 || state.pedalling ? .35 + state.sprinting * .65 : 0) - gas) * (1 - Math.exp(-dt * 10)); stop += (Math.max(0, state.braking - .3) - stop) * (1 - Math.exp(-dt * 12));
    pedals[0].rotation.x = gas * .3; pedals[1].rotation.x = stop * .3; mount.updateMatrix();
    for (const a of arms) {
      const q = a.at + held; a.hand.position.set(Math.cos(q) * RIM, Math.sin(q) * RIM, 0); a.hand.rotation.z = a.s < 0 ? q - Math.PI : q;
      sh.set(EYE.x + .2 * a.s, 1.07, .10); wr.set(.032 * a.s, -.062, .05).applyAxisAngle(ahead.set(0, 0, 1), a.hand.rotation.z).add(a.hand.position).applyMatrix4(mount.matrix);
      pole.set(.55 * a.s, -.9, .1); solveJoint(sh, wr, UPPER_ARM, FOREARM, pole, el2); ahead.set(0, .4, -1); aimLimb(a.upper, sh, el2, ahead); aimLimb(a.fore, el2, wr, ahead);
    }
  }
  return {
    group, pose, draw, screen, set visible(v) { group.visible = panes.visible = stand.visible = v; },
    /** What a tap at `uv` on the screen means: 'mode', 'regen' or 'map'. */
    hit(uv) { const x = uv.x * 768, y = (1 - uv.y) * 480; return x > 300 ? 'map' : y > 362 ? 'regen' : y > 262 ? 'mode' : null; },
    mirrors(texture) { mirrorGlass.map = texture; mirrorGlass.color.set(texture ? 0xe6ecef : 0x8d9aa3); mirrorGlass.needsUpdate = true; },
    setNight(v) { lit.color.setScalar(1.9 - 1.15 * v); if (!mirrorGlass.map) mirrorGlass.color.setScalar(.55 - .5 * v); materials.headLight.color.setScalar(.5 + v * .5); materials.matte.color.setScalar(1 + 2.2 * v); /* a little cabin light after dark */ },
    dispose() { for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); skeleton.dispose(); panes.children.forEach((m) => m.geometry.dispose()); mirrorGlass.dispose(); screen.geometry.dispose(); back.geometry.dispose(); back.material.dispose(); lit.dispose(); map.dispose(); group.removeFromParent(); },
  };
}
