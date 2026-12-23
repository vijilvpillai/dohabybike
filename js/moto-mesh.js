// A small city motorbike with the same rider as the bicycle. Same axes as bike-mesh.js.
import * as THREE from 'three';
import { PartKit, vec, tube, bentTube, ball, box, axleCylinder, hoop, loft, aimLimb, solveJoint } from './bike-parts.js';
import { COLORS, wear, buildTorso, buildHead, buildLimbs, HIP_X, THIGH, SHIN, SHOULDER, UPPER_ARM, FOREARM } from './bike-mesh.js';
import { addPrints, addHelmetPrint } from './outfits.js';
import { addPlates } from './plates.js';

export const MOTO_WHEELBASE = 1.3;
const R = .3, REAR = vec(0, R, .65), FRONT = vec(0, R, -.65);
const ANGLE = THREE.MathUtils.degToRad(64), AXIS = vec(0, Math.sin(ANGLE), Math.cos(ANGLE));
const BASE = vec(0, R + .03, -.6), at = t => BASE.clone().addScaledVector(AXIS, t);
const GRIP = vec(.32, 1.03, -.2), HIP = vec(0, .875, .22), PEG = vec(.2, .33, -.02);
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
  const C = COLORS;
  kit.add(bone, hoop(R - .045, .046, 1.05, Math.PI * 2, 40, 12), C.rubber);
  kit.add(bone, hoop(R - .092, .012, 2.6, Math.PI * 2, 36, 8), C.steel, 'gloss');
  kit.add(bone, axleCylinder(0, 0, 0, .05, .11), C.dark, 'gloss');
  kit.add(bone, axleCylinder(rear ? .06 : -.06, 0, 0, .11, .006, 28), C.steel, 'gloss');
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    for (const d of [-.13, .13]) kit.add(bone, tube(vec(0, Math.cos(a) * .04, Math.sin(a) * .04), vec(0, Math.cos(a + d) * .205, Math.sin(a + d) * .205), .013, .01, 6), C.dark, 'gloss');
  }
}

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

  // Frame, engine and bodywork.
  const f = (g, c, b) => kit.add(frame, g, c, b), paint = C.frame;
  wheel(kit, rear, true); wheel(kit, front, false);
  f(loft([ // tank to seat hump, lofted front to back
    { y: -.36, rx: .05, rz: .06, z: -.02 }, { y: -.33, rx: .10, rz: .10, z: -.01 }, { y: -.2, rx: .145, rz: .13 },
    { y: -.04, rx: .13, rz: .115, z: .01 }, { y: .06, rx: .085, rz: .07, z: .03 },
  ], 20).rotateX(Math.PI / 2).translate(0, .77, -.02), paint, 'gloss');
  f(ball(0, .895, -.16, .035, .012, .035), C.steel, 'gloss');
  f(loft([ // seat
    { y: 0, rx: .085, rz: .035, z: .01 }, { y: .1, rx: .115, rz: .05 }, { y: .34, rx: .125, rz: .05, z: -.01 }, { y: .56, rx: .1, rz: .04, z: -.035 }, { y: .6, rx: .06, rz: .02, z: -.04 },
  ], 18).rotateX(Math.PI / 2).translate(0, .785, .02), C.dark);
  f(loft([ // tail
    { y: .2, rx: .1, rz: .05 }, { y: .45, rx: .105, rz: .05, z: -.03 }, { y: .68, rx: .06, rz: .03, z: -.07 },
  ], 16).rotateX(Math.PI / 2).translate(0, .705, .02), paint, 'gloss');
  f(box(0, .47, -.06, .2, .2, .3), C.steel, 'gloss');
  for (let i = 0; i < 5; i++) f(box(0, .42 + i * .035, -.24, .19, .014, .15), C.dark, 'gloss');
  f(axleCylinder(0, .43, .02, .1, .26, 20), C.steel, 'gloss');
  for (const s of [-1, 1]) {
    f(bentTube([at(.52).add(vec(.03 * s, 0, 0)), vec(.09 * s, .62, -.28), vec(.1 * s, .34, -.14), vec(.09 * s, .32, .22), vec(.08 * s, .62, .3)], .018, 28), C.dark, 'gloss');
    f(tube(vec(.075 * s, .36, .16), vec(.085 * s, REAR.y, REAR.z), .02, .016), C.dark, 'gloss');
    f(tube(vec(.1 * s, .7, .42), vec(.1 * s, REAR.y + .04, REAR.z - .03), .024, .024), C.steel, 'gloss');
    f(tube(vec(.09 * s, PEG.y - .06, PEG.z), vec(.27 * s, PEG.y - .06, PEG.z), .015), C.rubber);
  }
  f(bentTube([vec(.07, .5, -.3), vec(.1, .3, -.32), vec(.13, .24, -.1), vec(.14, .27, .2)], .02, 24), C.steel, 'gloss');
  f(tube(vec(.14, .27, .18), vec(.15, .4, .74), .036, .046, 14), C.steel, 'gloss');
  f(hoop(R + .035, .012, 5, 1.9, 24, 8).rotateX(-.35).translate(0, REAR.y, REAR.z), C.dark, 'gloss');
  f(box(0, .5, .985, .21, .14, .012), C.dark);
  f(tube(vec(0, .66, .72), vec(0, .5, .975), .012), C.dark);
  f(box(0, .655, .735, .13, .045, .02), '#ff2a1a', 'tailLight');

  // Fork, bars, lamp.
  const g = (geo, c, b) => kit.add(steer, geo.applyMatrix4(toSteer), c, b);
  for (const s of [-1, 1]) {
    g(tube(vec(.085 * s, FRONT.y, FRONT.z), at(.62).add(vec(.085 * s, 0, 0)), .022, .018), C.steel, 'gloss');
    g(tube(GRIP.clone().multiply(vec(s, 1, 1)).add(vec(-.06 * s, 0, -.012)), GRIP.clone().multiply(vec(s, 1, 1)).add(vec(.07 * s, 0, .012)), .018), C.rubber);
    g(ball(GRIP.x * s, GRIP.y + .008, GRIP.z, .05, .028, .038, 10), C.dark);                                   // gloves
    for (let i = 0; i < 4; i++) g(ball((GRIP.x - .034 + i * .022) * s, GRIP.y - .006, GRIP.z - .022, .0115, .024, .018, 8), C.dark);
    g(tube(vec(.2 * s, 1.03, -.26), vec(.24 * s, 1.22, -.25), .005), C.dark);
    g(ball(.245 * s, 1.25, -.25, .06, .04, .012, 12), C.dark, 'gloss');
    g(ball(.17 * s, .87, -.52, .026, .02, .03, 10), '#ff9a2e', 'gloss');
  }
  g(bentTube([vec(-.32, GRIP.y, GRIP.z), vec(-.2, 1.03, -.26), vec(-.08, .97, -.37), vec(.08, .97, -.37), vec(.2, 1.03, -.26), vec(.32, GRIP.y, GRIP.z)], .013, 40), C.steel, 'gloss');
  g(box(0, at(.62).y, at(.62).z, .22, .035, .07), C.dark, 'gloss');
  g(loft([{ y: 0, rx: .06, rz: .06 }, { y: .03, rx: .105, rz: .095 }, { y: .12, rx: .115, rz: .105 }, { y: .135, rx: .1, rz: .09 }], 20).rotateX(-Math.PI / 2).translate(0, .87, -.42), paint, 'gloss');
  g(ball(0, .87, -.55, .086, .076, .02, 16), '#fff3cf', 'headLight');
  g(loft([{ y: 0, rx: .11, rz: .012 }, { y: .16, rx: .09, rz: .008, z: .07 }], 14).translate(0, .96, -.53), C.glasses, 'gloss');
  g(hoop(R + .025, .01, 5.5, 1.9, 24, 8).rotateX(.75).translate(0, FRONT.y, FRONT.z), paint, 'gloss');

  // Delivery box on the rack.
  if (cargo) {
    f(box(0, .8, .74, .4, .03, .4), C.dark);
    f(box(0, 1.045, .74, .46, .45, .44), C.box);
    f(box(0, 1.285, .74, .48, .035, .46), C.boxTrim);
    f(box(0, .87, .74, .464, .03, .444), '#e6e8e4', 'gloss');
  }
  buildTorso(kit, pelvis, torso); buildHead(kit, head);
  const sides = [1, -1].map(s => ({ s, thigh: kit.bone(frame), shin: kit.bone(frame), foot: kit.bone(frame), upper: kit.bone(frame), fore: kit.bone(frame),
    wrist: vec((GRIP.x - .005) * s, GRIP.y + .012, GRIP.z + .05).applyMatrix4(toSteer) }));
  for (const l of sides) buildLimbs(kit, l);

  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(object, materials), lamps = lampSwitch(materials);
  for (const m of [meshes.matte, meshes.gloss]) m.castShadow = m.receiveShadow = true;
  const badge = addHelmetPrint(head, outfit, .152), plates = addPlates(frame, 'moto', [[0, .5, .9925, 0, .2, .13]]);
  const print = cargo ? addPrints(frame, outfit, [[0, 1.07, .963, 0, .35], [.233, 1.07, .74, Math.PI / 2, .35], [-.233, 1.07, .74, -Math.PI / 2, .35]]) : null;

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
    const bend = .13 + .4 * tuck - .05 * dive;
    pelvis.position.copy(HIP); pelvis.rotation.set(-bend * .4, 0, 0);
    torso.position.copy(HIP); torso.rotation.set(-bend, -turn * .2, 0);
    head.rotation.set(bend * .85, -clamp(turn * .75, -.7, .7), roll * .4 * (1 - fall));
    torso.updateMatrix(); steer.updateMatrix();
    for (const l of sides) {
      const { s } = l, down = s < 0 ? foot : 0;
      ankle.set(PEG.x * s, PEG.y + .045, PEG.z + .06).lerp(wr.set(-.34, .1, -.02), down);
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
  return { hide: [torso, pelvis, head, ...sides.map((l) => l.upper)], object, pose, setLights(v) { lamps.set(v); plates.setNight(v); }, dispose() { print?.(); badge?.(); plates.dispose(); for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); skeleton.dispose(); object.removeFromParent(); } };
}
