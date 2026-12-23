// An electric kick scooter with the same rider, standing. Same axes as bike-mesh.js: -Z ahead, metres.
import * as THREE from 'three';
import { PartKit, vec, tube, bentTube, ball, box, axleCylinder, hoop, loft, aimLimb, solveJoint } from './bike-parts.js';
import { COLORS, wear, buildTorso, buildHead, buildLimbs, HIP_X, THIGH, SHIN, SHOULDER, UPPER_ARM, FOREARM, FOOT_DROP } from './bike-mesh.js';
import { vehicleMaterials, lampSwitch } from './moto-mesh.js';
import { addBoxPrint, addHelmetPrint } from './outfits.js';

export const SCOOTER_WHEELBASE = .98;
const R = .115, REAR = vec(0, R, .49), FRONT = vec(0, R, -.49), DECK = .165;
const TILT = THREE.MathUtils.degToRad(77), AXIS = vec(0, Math.sin(TILT), Math.cos(TILT)), BASE = vec(0, .2, -.46), at = t => BASE.clone().addScaledVector(AXIS, t);
const BAR = at(.93), GRIP_X = .235, HIP = vec(0, 1.03, .09);
const { clamp } = THREE.MathUtils;

export function createScooterMesh(outfit) {
  const C = wear(outfit), kit = new PartKit(), object = new THREE.Group(); object.name = 'escooter';
  const frame = kit.bone(object), rear = kit.bone(frame, 0, REAR.y, REAR.z), steer = kit.bone(frame, BASE.x, BASE.y, BASE.z);
  const rest = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), AXIS); steer.quaternion.copy(rest);
  const toSteer = new THREE.Matrix4().compose(BASE, rest, vec(1, 1, 1)).invert();
  const mount = new THREE.Group(); mount.position.copy(FRONT.clone().applyMatrix4(toSteer)); mount.quaternion.copy(rest).invert(); steer.add(mount);
  const front = kit.bone(mount), pelvis = kit.bone(frame), torso = kit.bone(frame), head = kit.bone(torso, 0, .575, -.016); head.rotation.order = 'YXZ';
  const accent = C.frame;

  for (const [b, motor] of [[rear, true], [front, false]]) {
    kit.add(b, hoop(R - .024, .024, 1.1, Math.PI * 2, 32, 10), C.rubber);
    kit.add(b, axleCylinder(0, 0, 0, R - .04, .036, 24), motor ? C.dark : C.steel, 'gloss');
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; kit.add(b, box(0, Math.cos(a) * .045, Math.sin(a) * .045, .042, .012, .012), C.steel, 'gloss'); }
  }
  const f = (g, c, b) => kit.add(frame, g, c, b);
  f(loft([ // deck, lofted nose to tail
    { y: -.37, rx: .045, rz: .02, sq: 4 }, { y: -.33, rx: .072, rz: .03, sq: 5 }, { y: .28, rx: .078, rz: .032, sq: 6 }, { y: .36, rx: .05, rz: .026, sq: 4 },
  ], 24).rotateX(Math.PI / 2).translate(0, DECK - .034, 0), C.dark, 'gloss');
  f(box(0, DECK, -.02, .135, .006, .58), '#2b2d30'); for (let i = 0; i < 9; i++) f(box(0, DECK + .004, -.26 + i * .06, .12, .003, .014), '#3c3f43');
  for (const s of [-1, 1]) { f(box(.0785 * s, DECK - .034, -.02, .004, .014, .56), accent, 'gloss'); f(box(.045 * s, R + .012, .43, .012, .03, .16), C.dark, 'gloss'); }
  f(tube(vec(0, DECK - .02, -.34), at(.1), .026, .024, 14), C.dark, 'gloss'); f(tube(at(-.03), at(.14), .032, .03, 16), accent, 'gloss');
  f(hoop(R + .018, .008, 4, 1.7, 20, 8).rotateX(-.2).translate(0, REAR.y, REAR.z), C.dark, 'gloss'); f(box(0, R + .1, .615, .06, .026, .014), '#ff2a1a', 'tailLight');

  const g = (geo, c, b) => kit.add(steer, geo.applyMatrix4(toSteer), c, b);
  for (const s of [-1, 1]) {
    g(tube(vec(.036 * s, FRONT.y, FRONT.z), at(.03).add(vec(.034 * s, 0, 0)), .012, .014), C.steel, 'gloss');
    g(tube(vec((GRIP_X - .055) * s, BAR.y, BAR.z), vec((GRIP_X + .06) * s, BAR.y, BAR.z), .017), C.rubber);
    g(ball(GRIP_X * s, BAR.y + .012, BAR.z + .004, .046, .024, .036, 12), C.skin);
    for (let i = 0; i < 4; i++) g(ball((GRIP_X - .033 + i * .0215) * s, BAR.y - .004, BAR.z - .02, .0115, .025, .019, 8), C.skin);
    g(bentTube([vec(.15 * s, BAR.y - .006, BAR.z - .012), vec(.18 * s, BAR.y - .014, BAR.z - .045), vec(.27 * s, BAR.y - .012, BAR.z - .05)], .005, 10, 6), C.steel, 'gloss');
  }
  g(tube(at(0), BAR, .021, .018, 16), C.dark, 'gloss'); g(tube(vec(-.18, BAR.y, BAR.z), vec(.18, BAR.y, BAR.z), .014), C.dark, 'gloss');
  g(box(0, BAR.y + .016, BAR.z + .012, .075, .016, .06), C.dark, 'gloss'); g(box(0, BAR.y + .0255, BAR.z + .016, .05, .002, .036), '#bfeaf2', 'headLight');
  g(tube(at(.84).add(vec(0, 0, -.015)), at(.84).add(vec(0, 0, -.06)), .02, .024, 14), C.dark, 'gloss'); g(ball(0, at(.84).y, at(.84).z - .062, .021, .021, .006, 12), '#fff3cf', 'headLight');
  g(bentTube([vec(.12, BAR.y - .01, BAR.z - .02), vec(.05, BAR.y - .12, BAR.z - .06), at(.5).add(vec(.02, 0, -.02))], .0035, 14, 5), C.dark);
  g(hoop(R + .016, .008, 3.6, 1.5, 18, 8).rotateX(.9).translate(0, FRONT.y, FRONT.z), C.dark, 'gloss');

  buildTorso(kit, pelvis, torso); buildHead(kit, head);
  const sides = [1, -1].map(s => ({ s, thigh: kit.bone(frame), shin: kit.bone(frame), foot: kit.bone(frame), upper: kit.bone(frame), fore: kit.bone(frame),
    stand: vec(.035 * s, DECK + FOOT_DROP + .003, s > 0 ? -.13 : .17), wrist: vec((GRIP_X - .004) * s, BAR.y + .016, BAR.z + .048).applyMatrix4(toSteer) }));
  for (const l of sides) buildLimbs(kit, l);
  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(object, materials), lamps = lampSwitch(materials);
  for (const m of [meshes.matte, meshes.gloss]) m.castShadow = m.receiveShadow = true;
  const print = addBoxPrint(torso, outfit), badge = addHelmetPrint(head, outfit, .139);

  const hip = vec(0, 0, 0), knee = vec(0, 0, 0), ankle = vec(0, 0, 0), pole = vec(0, 0, 0), ahead = vec(0, 0, 0), sh = vec(0, 0, 0), el = vec(0, 0, 0), wr = vec(0, 0, 0), ground = vec(0, 0, 0);
  const swivel = new THREE.Quaternion(), up = vec(0, 1, 0);
  let foot = 1, turn = 0, crouch = 0, bob = 0;
  function pose(state, dt, snap) {
    const go = r => snap ? 1 : 1 - Math.exp(-r * dt), v = Math.abs(state.speed);
    foot += ((v < .7 && !state.pedalling && !state.crashed && !state.airborne ? 1 : 0) - foot) * go(8);
    turn += (state.steer * clamp(v / 3, .3, 1) - turn) * go(6);
    crouch += (clamp(state.sprinting * .5 + state.braking * v / 5 + (state.airborne ? .8 : 0), 0, 1) - crouch) * go(6);
    bob += v * dt * 9; lamps.brake(state.braking);
    let fall = 0;
    if (state.crashed) { const t = state.crashTime; fall = Math.min(1, (t / .42) ** 2) * (1 - THREE.MathUtils.smoothstep(t, 1, 1.5)); }
    const roll = state.lean - .05 * foot + fall * 1.3 * state.crashSide;
    object.position.set(state.x, state.y, state.z); object.rotation.y = -state.heading;
    frame.rotation.set(state.airborne ? .08 : 0, 0, -roll); frame.position.y = fall * .08;
    rear.rotation.x = -(state.rearTravel / R) % (Math.PI * 2); front.rotation.x = -(state.wheelTravel / R) % (Math.PI * 2);
    steer.quaternion.copy(rest).multiply(swivel.setFromAxisAngle(up, -state.barAngle));
    const bend = .1 + .22 * crouch, twist = .16;                        // hips turned a little, one foot ahead of the other
    pelvis.position.copy(HIP); pelvis.position.y += -.07 * crouch - .012 * foot + Math.sin(bob) * .003 * clamp(v / 4, 0, 1); pelvis.position.x -= .02 * foot;
    pelvis.rotation.set(-bend * .4, twist, 0); torso.position.copy(pelvis.position); torso.rotation.set(-bend, twist * .4 - turn * .2, 0);
    head.rotation.set(bend * .85 - .04, -twist * .4 - clamp(turn * .75, -.7, .7), roll * .4 * (1 - fall));
    torso.updateMatrix(); steer.updateMatrix();
    for (const l of sides) {
      const { s } = l, down = s < 0 ? foot : 0;
      ankle.copy(l.stand); if (down > .001) { ground.set(-.21, FOOT_DROP + .004, .1).applyAxisAngle(vec(0, 0, 1), roll); ankle.lerp(ground, down); }
      l.foot.position.copy(ankle); l.foot.rotation.set(0, s > 0 ? -.06 : .22, roll * down);
      hip.set(HIP_X * s, -.012, -.005).applyEuler(pelvis.rotation).add(pelvis.position);
      pole.set(.16 * s, .1, -1); solveJoint(hip, ankle, THIGH, SHIN, pole, knee);
      ahead.set(.05 * s, .1, -1); aimLimb(l.thigh, hip, knee, ahead); aimLimb(l.shin, knee, ankle, ahead);
      sh.copy(SHOULDER); sh.x *= s; sh.applyMatrix4(torso.matrix); wr.copy(l.wrist).applyMatrix4(steer.matrix);
      pole.set(.6 * s, -.8, .4); solveJoint(sh, wr, UPPER_ARM, FOREARM, pole, el);
      ahead.set(0, .4, -1); aimLimb(l.upper, sh, el, ahead); aimLimb(l.fore, el, wr, ahead);
    }
  }
  return { hide: [torso, pelvis, head, ...sides.map(l => l.upper)], object, pose, setLights: lamps.set,
    dispose() { print?.(); badge?.(); for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); skeleton.dispose(); object.removeFromParent(); } };
}
