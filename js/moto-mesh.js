// A modern naked street bike of no particular make, with the same rider as the bicycle. Same axes as bike-mesh.js.
import * as THREE from 'three';
import { PartKit, vec, tube, bentTube, ball, box, axleCylinder, hoop, loft, aimLimb, solveJoint } from './bike-parts.js';
import { COLORS, wear, buildTorso, buildHead, buildLimbs, HIP_X, THIGH, SHIN, SHOULDER, UPPER_ARM, FOREARM } from './bike-mesh.js';
import { addPrints, addHelmetPrint, addJacketPrint } from './outfits.js';
import { addPlates } from './plates.js';

export const MOTO_WHEELBASE = 1.38;
const R = .3, REAR = vec(0, R, .69), FRONT = vec(0, R, -.69);
const ANGLE = THREE.MathUtils.degToRad(66), AXIS = vec(0, Math.sin(ANGLE), Math.cos(ANGLE));
const BASE = vec(0, R + .03, -.64), at = t => BASE.clone().addScaledVector(AXIS, t);
const GRIP = vec(.325, 1.0, -.285), HIP = vec(0, .9, .21), PEG = vec(.19, .335, .1), BOX_Z = .72;
const GOLD = '#c79a3e', BRONZE = '#8a6a45', GRAPHITE = '#4a4e54', SPRING = '#d9b13b';
const { clamp } = THREE.MathUtils;

export function vehicleMaterials() {
  return {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .25 }),
    headLight: new THREE.MeshBasicMaterial({ vertexColors: true }),
    tailLight: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
}
export function lampSwitch(materials) {
  let on = 0, brake = 0, seat = false;   // seat: seen from the driver's seat, where only a sliver of the headlamps shows and its glare would flicker
  const apply = () => { materials.headLight.color.setScalar(seat ? .5 : .75 + on * 1.85); materials.tailLight.color.setScalar(.45 + on * 1.05 + brake * 1.2); };
  apply();
  return { set(v) { on = v; apply(); }, seat(v) { seat = v; apply(); }, brake(v) { if (Math.abs(v - brake) > .02) { brake = v; apply(); } } };
}

function wheel(kit, bone, rear) {
  const C = COLORS, fat = rear ? 1.55 : 1.12, turn = Math.PI * 2;
  kit.add(bone, hoop(R - .05, .05, fat, turn, 56, 16), C.rubber);
  const w = .036 * fat, rim = [[-w, R - .078], [-w * 1.05, R - .094], [-w * .7, R - .108], [0, R - .114], [w * .7, R - .108], [w * 1.05, R - .094], [w, R - .078]];
  kit.add(bone, new THREE.LatheGeometry(rim.map(([x, y]) => new THREE.Vector2(y, x)), 56).rotateZ(-Math.PI / 2), C.dark, 'gloss');
  for (const s of [-1, 1]) kit.add(bone, hoop(R - .084, .0022, 1, turn, 56, 6).translate(w * s, 0, 0), C.trim, 'gloss');   // pinstripe
  kit.add(bone, axleCylinder(0, 0, 0, .04, .1, 24), C.dark, 'gloss'); kit.add(bone, axleCylinder(0, 0, 0, .014, .19, 12), C.steel, 'gloss');
  for (let i = 0; i < 5; i++) for (const d of [-.16, .16]) { // five forked spokes
    const a = i / 5 * turn, m = vec(0, Math.cos(a) * .085, Math.sin(a) * .085); if (d < 0) kit.add(bone, strut(vec(0, Math.cos(a) * .03, Math.sin(a) * .03), m, .017, .017, .014, .015), C.dark, 'gloss');
    kit.add(bone, strut(m, vec(0, Math.cos(a + d) * (R - .1), Math.sin(a + d) * (R - .1)), .013, .011, .012, .009), C.dark, 'gloss');
  }
  for (const s of rear ? [-1] : [-1, 1]) { // wave discs
    const q = rear ? .1 : .135, x = (rear ? .075 : .064) * s; kit.add(bone, hoop(q, .015, .18, turn, 48, 8).translate(x, 0, 0), C.steel, 'gloss');
    for (let i = 0; i < 6; i++) { const a = i / 6 * turn; kit.add(bone, tube(vec(x, Math.cos(a) * .035, Math.sin(a) * .035), vec(x, Math.cos(a + .3) * (q - .012), Math.sin(a + .3) * (q - .012)), .005, .004, 6), (COLORS.fork || GOLD), 'gloss'); }
  }
  if (rear) kit.add(bone, axleCylinder(.075, 0, 0, .092, .006, 40), '#85888b', 'gloss');   // sprocket
}

// Beam with a rounded-box section; half widths and depths at both ends.
function strut(a, b, w0, d0, w1 = w0, d1 = d0, sq = 3.4) {
  const dir = b.clone().sub(a), L = dir.length();
  return loft([{ y: 0, rx: w0, rz: d0, sq }, { y: L, rx: w1, rz: d1, sq }], 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), dir.normalize())).translate(a.x, a.y, a.z);
}
// Flat body panel: outline as [z, y] points, standing at `x`, with crisp bevelled edges.
function panel(points, x, thick = .014, bevel = .007) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y))), { depth: thick, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  return g.translate(0, 0, -thick / 2).rotateY(-Math.PI / 2).translate(x, 0, 0);
}
// Loft along the bike: sections are { z, y, w, h } with half widths and heights.
const hull = (rows, sq = 2.6, sides = 26) => loft(rows.map(r => ({ y: r.z, rx: r.w, rz: r.h, z: -r.y, sq: r.sq || sq })), sides).rotateX(Math.PI / 2);

export function createMotoMesh(outfit) {
  const C = wear({ colors: { ...outfit?.colors, motorHelmet: true, pack: outfit?.colors?.pack === 'box' || outfit?.colors?.pack === null ? null : 'backpack' } });
  const cargo = outfit?.colors?.pack === 'box';
  const kit = new PartKit(), object = new THREE.Group(); object.name = 'motorbike';
  const frame = kit.bone(object), rear = kit.bone(frame, 0, REAR.y, REAR.z);
  const steer = kit.bone(frame, BASE.x, BASE.y, BASE.z);
  const rest = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), AXIS); steer.quaternion.copy(rest);
  const toSteer = new THREE.Matrix4().compose(BASE, rest, vec(1, 1, 1)).invert();
  const mount = new THREE.Group(); mount.position.copy(FRONT.clone().applyMatrix4(toSteer)); mount.quaternion.copy(rest).invert(); steer.add(mount);
  const front = kit.bone(mount), pelvis = kit.bone(frame), torso = kit.bone(frame), head = kit.bone(torso, 0, .575, -.016);
  head.rotation.order = 'YXZ';

  const f = (g, c, b) => kit.add(frame, g, c, b), paint = C.frame, black = '#1c1e21', cast = '#3a3d41';
  wheel(kit, rear, true); wheel(kit, front, false);

  // Bodywork: a broad-shouldered tank, sharp shrouds beside the radiator, a stepped seat and a tail that kicks up.
  f(hull([{ z: -.37, y: .80, w: .05, h: .035 }, { z: -.34, y: .815, w: .105, h: .075 }, { z: -.24, y: .84, w: .15, h: .1 }, { z: -.12, y: .84, w: .148, h: .1 }, { z: 0, y: .815, w: .112, h: .08 }, { z: .09, y: .79, w: .08, h: .055 }, { z: .12, y: .785, w: .06, h: .035 }], 2.9), paint, 'gloss');
  f(hull([{ z: -.27, y: .928, w: .012, h: .012 }, { z: -.22, y: .938, w: .032, h: .011 }, { z: -.06, y: .925, w: .026, h: .012 }, { z: .02, y: .892, w: .012, h: .01 }], 3), black, 'gloss');
  f(axleCylinder(0, 0, 0, .026, .01, 24).rotateZ(Math.PI / 2).translate(0, .948, -.19), C.steel, 'gloss');
  for (const s of [-1, 1]) {
    f(panel([[-.47, .80], [-.33, .875], [-.17, .83], [-.09, .74], [-.19, .655], [-.31, .585], [-.36, .60], [-.40, .70]], .152 * s), paint, 'gloss');
    f(panel([[-.41, .775], [-.32, .80], [-.22, .735], [-.31, .64], [-.35, .665]], .166 * s, .006, .003), black);                    // air scoop
    f(panel([[-.36, .845], [-.17, .812], [-.12, .765], [-.17, .795], [-.36, .825]], .168 * s, .004, .002), C.trim, 'gloss');       // flash
    f(panel([[.02, .775], [.24, .79], [.30, .745], [.16, .69], [.04, .71]], .083 * s), black, 'gloss');                             // side cover
  }
  f(hull([{ z: .03, y: .815, w: .06, h: .022 }, { z: .08, y: .82, w: .095, h: .036 }, { z: .2, y: .815, w: .128, h: .038 }, { z: .33, y: .825, w: .125, h: .04 }, { z: .39, y: .85, w: .1, h: .045 }], 3), '#222427');
  f(hull([{ z: .36, y: .868, w: .085, h: .03 }, { z: .44, y: .892, w: .1, h: .034 }, { z: .56, y: .915, w: .088, h: .032 }, { z: .64, y: .93, w: .055, h: .02 }], 3), '#222427');
  f(hull([{ z: .2, y: .765, w: .075, h: .03 }, { z: .36, y: .80, w: .105, h: .045 }, { z: .55, y: .868, w: .09, h: .04 }, { z: .7, y: .925, w: .056, h: .025 }, { z: .76, y: .945, w: .03, h: .012 }], 3.2), paint, 'gloss');
  f(box(0, .927, .742, .085, .012, .03), '#ff2a1a', 'tailLight'); for (const s of [-1, 1]) f(box(.047 * s, .917, .725, .012, .03, .03), '#ff2a1a', 'tailLight');

  // Trellis frame, twin-cylinder engine and radiator.
  const pivot = vec(0, .42, .17), headstock = at(.5), low = at(.3);
  f(tube(at(.24), at(.6), .034, .034, 18), black, 'gloss');
  for (const s of [-1, 1]) {
    const X = (p, x) => vec(x * s, p.y, p.z), a = X(headstock, .036), b = X(low, .036), top = [vec(.115 * s, .74, -.16), vec(.105 * s, .72, .1)], bot = [vec(.12 * s, .58, -.19), vec(.112 * s, .56, .06)], end = X(pivot, .1), bar = (p, q, r = .0135) => f(tube(p, q, r, r, 10), GRAPHITE, 'gloss');
    bar(a, top[0]); bar(top[0], top[1]); bar(b, bot[0]); bar(bot[0], bot[1]); bar(a, bot[0], .011); bar(top[0], bot[0], .011); bar(top[0], bot[1], .011); bar(top[1], bot[1], .011); bar(top[1], end); bar(bot[1], end);
    bar(top[1], vec(.085 * s, .83, .44), .011); bar(end, vec(.085 * s, .8, .38), .01);
    f(strut(vec(.105 * s, .52, .14), vec(.105 * s, .33, .18), .018, .045, .016, .03), cast, 'gloss');
    // Swingarm
    f(strut(vec(.09 * s, .42, .17), vec(.1 * s, .385, .42), .018, .042, .016, .034), GRAPHITE, 'gloss'); f(strut(vec(.1 * s, .385, .42), vec(.1 * s, REAR.y, REAR.z + .03), .016, .034, .013, .022), GRAPHITE, 'gloss');
    f(axleCylinder(.116 * s, REAR.y, REAR.z, .02, .012, 6), C.steel, 'gloss');
    // Rear-set pegs on forged hangers
    f(strut(vec(.115 * s, .46, .16), vec(.13 * s, PEG.y - .005, PEG.z), .009, .024, .009, .014), black, 'gloss'); f(tube(vec(.13 * s, PEG.y - .012, PEG.z), vec(.25 * s, PEG.y - .012, PEG.z), .011), C.steel, 'gloss');
    f(panel([[.04, .47], [.14, .5], [.15, .42], [.08, .37]], .128 * s, .005, .002), GRAPHITE, 'gloss');
  }
  f(hull([{ z: -.2, y: .43, w: .1, h: .085 }, { z: -.12, y: .42, w: .125, h: .12 }, { z: .08, y: .425, w: .125, h: .115 }, { z: .15, y: .43, w: .1, h: .08 }], 4), cast, 'gloss');
  for (const [dz, tilt] of [[-.13, -.5], [0, .12]]) for (let i = 0; i < 6; i++) f(new THREE.BoxGeometry(.19 - (i === 5 ? .03 : 0), .015, .125).translate(0, .53 + i * .024 - .5, 0).rotateX(tilt * .5).translate(0, .5, dz), i % 2 ? '#55595e' : black, 'gloss');
  for (const s of [-1, 1]) { f(axleCylinder(.128 * s, .43, .05, .075, .024, 32), s > 0 ? BRONZE : cast, 'gloss'); f(axleCylinder(.142 * s, .43, .05, .05, .006, 28), black, 'gloss'); f(axleCylinder(.127 * s, .415, -.11, .05, .02, 28), s > 0 ? BRONZE : cast, 'gloss'); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; f(axleCylinder(.142 * s, .43 + Math.cos(a) * .063, .05 + Math.sin(a) * .063, .0045, .006, 6), C.steel, 'gloss'); } }
  f(box(0, .625, -.325, .235, .2, .03), black); for (let i = 0; i < 9; i++) f(box(0, .54 + i * .021, -.342, .215, .004, .006), '#6b7075', 'gloss');
  f(hull([{ z: -.3, y: .33, w: .05, h: .025 }, { z: -.2, y: .275, w: .105, h: .05 }, { z: .05, y: .26, w: .115, h: .045 }, { z: .17, y: .285, w: .08, h: .03 }], 3.6), paint, 'gloss');   // belly pan
  // Two headers into a stubby silencer low on the right
  for (const x of [.05, -.05]) f(bentTube([vec(x, .56, -.24), vec(x * 1.1, .47, -.335), vec(x, .33, -.3), vec(.06 + x * .4, .285, -.05), vec(.12, .29, .16)], .018, 34, 10), BRONZE, 'gloss');
  f(hull([{ z: .13, y: .29, w: .022, h: .03 }, { z: .19, y: .305, w: .042, h: .055 }, { z: .4, y: .365, w: .046, h: .062 }, { z: .46, y: .385, w: .036, h: .05 }], 3.2).translate(.15, 0, 0), black, 'gloss');
  f(hull([{ z: .452, y: .384, w: .024, h: .034 }, { z: .478, y: .392, w: .026, h: .036 }], 3).translate(.15, 0, 0), C.steel, 'gloss'); f(hull([{ z: .474, y: .391, w: .019, h: .028 }, { z: .48, y: .393, w: .019, h: .028 }], 3).translate(.15, 0, 0), '#060607');
  // Coil spring, chain, hugger and the plate on its arm
  const s0 = vec(0, .73, .24), s1 = vec(0, .46, .33); f(tube(s0, s1, .014), C.steel, 'gloss'); f(bentTube(Array.from({ length: 57 }, (_, i) => { const t = i / 56, a = t * 7 * Math.PI * 2; return s0.clone().lerp(s1, .12 + t * .7).add(vec(Math.cos(a) * .032, Math.sin(a) * .01, Math.sin(a) * .03)); }), .0062, 150, 6), SPRING, 'gloss');
  for (const [y0, y1] of [[.46, REAR.y + .09], [.385, REAR.y - .09]]) f(strut(vec(.075, y0, .17), vec(.075, y1, REAR.z), .006, .006), '#75777a', 'gloss');
  f(hoop(R + .016, .006, 11, 1.25, 26, 8).rotateX(.55).translate(0, REAR.y, REAR.z), black, 'gloss');
  f(strut(vec(0, .87, .62), vec(0, .665, .955), .017, .012, .012, .008), black, 'gloss'); f(box(0, .6, .972, .205, .14, .01), black); f(box(0, .682, .975, .05, .012, .022), '#ffe9c4', 'headLight');
  for (const s of [-1, 1]) { f(tube(vec(0, .68, .945), vec(.13 * s, .69, .945), .005), black); f(box(.15 * s, .69, .945, .05, .012, .016), '#ff9a2e', 'gloss'); }

  // Upside-down fork: thick gold legs above, polished sliders below. Radial brakes, wide bar, LED face.
  const g = (geo, c, b) => kit.add(steer, geo.applyMatrix4(toSteer), c, b);
  const bars = at(.7);
  for (const s of [-1, 1]) {
    const foot = vec(.097 * s, FRONT.y, FRONT.z), topLeg = at(.64).add(vec(.097 * s, 0, -.02)), mid = foot.clone().lerp(topLeg, .42);
    g(tube(foot, mid.clone().lerp(topLeg, .05), .0185, .0185, 16), C.steel, 'gloss'); g(tube(mid, topLeg, .027, .0265, 18), (COLORS.fork || GOLD), 'gloss'); g(tube(mid.clone().lerp(foot, .03), mid.clone().lerp(topLeg, .05), .029, .029, 16), black, 'gloss');
    g(strut(foot.clone().add(vec(0, -.035, .004)), foot.clone().add(vec(0, .1, .022)), .016, .03, .014, .02), black, 'gloss');
    g(hull([{ z: -.022, y: 0, w: .016, h: .045 }, { z: .026, y: 0, w: .016, h: .05 }], 4).rotateX(-.4).translate(.083 * s, FRONT.y + .075, FRONT.z + .115), (COLORS.fork || GOLD), 'gloss');
    g(bentTube([vec(.09 * s, FRONT.y + .11, FRONT.z + .13), vec(.13 * s, .62, -.47), vec(.1 * s, .85, -.45), vec(.18 * s, bars.y, bars.z - .01)], .004, 24, 6), black);
    // grips, bar-end weights, gloves, levers, mirrors
    const G = GRIP.clone().multiply(vec(s, 1, 1)), d = vec(s, -.03, .16).normalize();
    g(tube(G.clone().addScaledVector(d, -.062), G.clone().addScaledVector(d, .066), .0175, .0175, 14), C.rubber); g(tube(G.clone().addScaledVector(d, .066), G.clone().addScaledVector(d, .092), .0165, .014, 14), C.steel, 'gloss');
    g(ball(G.x, G.y + .008, G.z, .05, .028, .038, 14), C.dark); for (let i = 0; i < 4; i++) g(ball((GRIP.x - .034 + i * .022) * s, G.y - .006, G.z - .022, .0115, .024, .018, 8), C.dark);
    g(bentTube([G.clone().addScaledVector(d, -.085).add(vec(0, 0, -.02)), G.clone().addScaledVector(d, -.05).add(vec(0, -.004, -.055)), G.clone().addScaledVector(d, .05).add(vec(0, -.008, -.06))], .0055, 14, 7), black, 'gloss');
    g(bentTube([vec(.21 * s, G.y + .01, bars.z), vec(.25 * s, G.y + .1, bars.z - .035), vec(.3 * s, G.y + .15, bars.z - .02)], .0065, 14, 8), black, 'gloss');
    g(panel([[-.028, -.004], [.028, .006], [.034, .03], [-.02, .034]].map(([a, b]) => [a * 2.1, b]), 0, .01, .004).rotateY(Math.PI / 2 - .16 * s).translate(.315 * s, G.y + .142, bars.z - .015), black, 'gloss');
    g(box(.165 * s, .80, -.53, .075, .011, .018), '#ff9a2e', 'gloss');
  }
  const near = GRIP.clone().add(vec(-.06, .002, -.01));
  g(bentTube([near.clone().multiply(vec(-1, 1, 1)), vec(-.18, bars.y + .012, bars.z + .01), vec(-.08, bars.y, bars.z), vec(.08, bars.y, bars.z), vec(.18, bars.y + .012, bars.z + .01), near], .0145, 40, 12), black, 'gloss');
  for (const t of [.38, .64]) g(hull([{ z: -.035, y: 0, w: .1, h: .014 }, { z: .0, y: 0, w: .128, h: .017 }, { z: .035, y: 0, w: .07, h: .014 }], 3.4).rotateX(-.42).translate(0, at(t).y, at(t).z - .012), black, 'gloss');
  g(box(0, bars.y - .018, bars.z, .09, .05, .036), black, 'gloss');
  // Face: a low wedge with two slanting light blades over a projector lens, and a short screen.
  const lampAt = vec(0, .80, -.52);
  g(hull([{ z: -.055, y: -.02, w: .06, h: .045 }, { z: -.03, y: -.005, w: .098, h: .075 }, { z: .04, y: .015, w: .105, h: .082 }, { z: .1, y: .02, w: .07, h: .06 }], 3).translate(0, lampAt.y, lampAt.z), paint, 'gloss');
  g(hull([{ z: -.068, y: -.028, w: .046, h: .032 }, { z: -.04, y: -.022, w: .075, h: .05 }], 3).translate(0, lampAt.y, lampAt.z), '#0b0c0e', 'gloss');
  for (const y of [-.03, -.047]) g(box(0, lampAt.y + y, lampAt.z - .067, .056, .011, .006), '#f2f7ff', 'headLight');
  for (const s of [-1, 1]) g(strut(vec(.018 * s, lampAt.y - .002, lampAt.z - .066), vec(.07 * s, lampAt.y + .028, lampAt.z - .042), .0055, .006, .004, .006), '#f2f7ff', 'headLight');
  g(hull([{ z: -.03, y: .085, w: .05, h: .006 }, { z: .03, y: .135, w: .082, h: .006 }, { z: .075, y: .2, w: .07, h: .006 }], 4).translate(0, lampAt.y, lampAt.z), C.glasses, 'gloss');
  g(box(0, 0, 0, .125, .075, .014).rotateX(-.75).translate(0, bars.y + .045, bars.z - .055), black, 'gloss'); g(box(0, 0, 0, .108, .06, .002).rotateX(-.75).translate(0, bars.y + .0505, bars.z - .049), '#6fb2c8', 'headLight');
  g(hoop(R + .014, .006, 9, 1.35, 26, 8).rotateX(.98).translate(0, FRONT.y, FRONT.z), paint, 'gloss');

  // Delivery box on a rack over the tail.
  if (cargo) {
    f(box(0, .975, .66, .36, .025, .38), C.dark); for (const s of [-1, 1]) f(tube(vec(.09 * s, .85, .5), vec(.12 * s, .97, .56), .009), black, 'gloss');
    f(box(0, 1.21, BOX_Z, .46, .45, .44), C.box);
    f(box(0, 1.45, BOX_Z, .48, .035, .46), C.boxTrim);
    f(box(0, 1.035, BOX_Z, .464, .03, .444), '#e6e8e4', 'gloss');
  }
  buildTorso(kit, pelvis, torso); buildHead(kit, head);
  const sides = [1, -1].map(s => ({ s, thigh: kit.bone(frame), shin: kit.bone(frame), foot: kit.bone(frame), upper: kit.bone(frame), fore: kit.bone(frame),
    wrist: vec((GRIP.x - .005) * s, GRIP.y + .012, GRIP.z + .05).applyMatrix4(toSteer) }));
  for (const l of sides) buildLimbs(kit, l);

  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(object, materials), lamps = lampSwitch(materials);
  for (const m of [meshes.matte, meshes.gloss]) m.castShadow = m.receiveShadow = true;
  const badge = addHelmetPrint(head, outfit, .152, true), jacket = addJacketPrint(torso, sides, outfit), plates = addPlates(frame, 'moto', [[0, .6, .979, 0, .2, .13]]);
  const print = cargo ? addPrints(frame, outfit, [[0, 1.235, BOX_Z + .223, 0, .35], [.233, 1.235, BOX_Z, Math.PI / 2, .35], [-.233, 1.235, BOX_Z, -Math.PI / 2, .35]]) : null;

  const hip = vec(0, 0, 0), knee = vec(0, 0, 0), ankle = vec(0, 0, 0), pole = vec(0, 0, 0), ahead = vec(0, 0, 0), sh = vec(0, 0, 0), el = vec(0, 0, 0), wr = vec(0, 0, 0);
  const swivel = new THREE.Quaternion(), up = vec(0, 1, 0);
  let foot = 1, turn = 0, tuck = 0, dive = 0;
  function pose(state, dt, snap) {
    const go = r => snap ? 1 : 1 - Math.exp(-r * dt), v = Math.abs(state.speed);
    foot += ((v < 1 && !state.pedalling && !state.crashed ? 1 : 0) - foot) * go(8);
    turn += (state.steer * clamp(v / 3, .3, 1) - turn) * go(6);
    tuck += (state.sprinting * clamp(v / 14, 0, 1) - tuck) * go(3);
    dive += (state.braking * clamp(v / 4, 0, 1) - dive) * go(7);
    lamps.brake(state.braking);
    let fall = 0;
    if (state.crashed) { const t = state.crashTime; fall = Math.min(1, (t / .45) ** 2) * (1 - THREE.MathUtils.smoothstep(t, 1, 1.5)); }
    const roll = state.lean - .07 * foot + fall * 1.2 * state.crashSide;
    object.position.set(state.x, state.y, state.z); object.rotation.y = -state.heading;
    frame.rotation.set(-dive * .025, 0, -roll); frame.position.y = fall * .1;
    rear.rotation.x = -(state.rearTravel / R) % (Math.PI * 2); front.rotation.x = -(state.wheelTravel / R) % (Math.PI * 2);
    steer.quaternion.copy(rest).multiply(swivel.setFromAxisAngle(up, -state.barAngle));
    const bend = .4 + .32 * tuck - .05 * dive;
    pelvis.position.copy(HIP); pelvis.rotation.set(-bend * .4, 0, 0);
    torso.position.copy(HIP); torso.rotation.set(-bend, -turn * .2, 0);
    head.rotation.set(bend * .85, -clamp(turn * .75, -.7, .7), roll * .4 * (1 - fall));
    torso.updateMatrix(); steer.updateMatrix();
    for (const l of sides) {
      const { s } = l, down = s < 0 ? foot : 0;
      ankle.set(PEG.x * s, PEG.y + .085, PEG.z + .075).lerp(wr.set(-.33, .1, .0), down);
      l.foot.position.copy(ankle); l.foot.rotation.set(-.05, 0, roll * down);
      hip.set(HIP_X * s, -.012, -.005).applyEuler(pelvis.rotation).add(pelvis.position);
      pole.set(.35 * s, .3, -1); solveJoint(hip, ankle, THIGH, SHIN, pole, knee);
      ahead.set(0, .15, -1); aimLimb(l.thigh, hip, knee, ahead); aimLimb(l.shin, knee, ankle, ahead);
      sh.copy(SHOULDER); sh.x *= s; sh.applyMatrix4(torso.matrix);
      wr.copy(l.wrist).applyMatrix4(steer.matrix);
      pole.set(.7 * s, -.7, .3); solveJoint(sh, wr, UPPER_ARM, FOREARM, pole, el);
      ahead.set(0, .4, -1); aimLimb(l.upper, sh, el, ahead); aimLimb(l.fore, el, wr, ahead);
    }
  }
  return { hide: [torso, pelvis, head, ...sides.map((l) => l.upper)], object, pose, setLights(v) { lamps.set(v); plates.setNight(v); }, dispose() { print?.(); badge?.(); jacket?.(); plates.dispose(); for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); skeleton.dispose(); object.removeFromParent(); } };
}
