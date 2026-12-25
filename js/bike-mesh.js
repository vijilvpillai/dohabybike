// A modern urban bicycle with a belt drive, and its rider: geometry and pose.
//
// Bike space: -Z is forward, +X the rider's right, +Y up, metres, with the
// origin on the ground halfway between the wheels.

import * as THREE from 'three';
import {
  PartKit, vec, tube, bentTube, ball, box, axleCylinder, hoop, loft, aimLimb, solveJoint,
} from './bike-parts.js';
import { addBoxPrint, addHelmetPrint, addJacketPrint } from './outfits.js';
import { WHEEL_RADIUS as R, WHEELBASE, TUNING } from './bike-physics.js';

// Colours of the casual rider; an outfit (see outfits.js) replaces some of them.
const BASE = {
  frame: '#8a1538', trim: '#f2e6cf', steel: '#c4c8cc', alloy: '#d3d6d9', dark: '#24262a', rubber: '#1d1d1f',
  wall: '#c9a878', leather: '#9a5b2e', wicker: '#c49a5e', wickerDark: '#9c7440', chain: '#6d6a66',
  shirt: '#eef0ea', stripe: '#2f7f86', shorts: '#2c3a55', skin: '#b87a52', hair: '#1f1713',
  helmet: '#f4f1ea', helmetDark: '#33373d', shoe: '#f1efe9', sole: '#d86f45', sock: '#e8b04a',
  armSkin: '#b87a52', legSkin: '#b87a52', pack: 'backpack', box: '#ffffff', boxTrim: '#dddddd', motorHelmet: false, fork: null,
  bag: '#454b53', bagDark: '#25282d', glasses: '#17191c', leaf: '#4f7a3a', paper: '#d9bd8f',
};

export const COLORS = { ...BASE };
export const wear = (outfit) => Object.assign(COLORS, BASE, outfit?.colors);

// Key points of the frame.
const REAR = vec(0, R, WHEELBASE / 2);
const FRONT = vec(0, R, -WHEELBASE / 2);
const CRANK = vec(0, 0.285, 0.07);              // bottom bracket
const CRANK_LENGTH = 0.165;
const PEDAL_X = 0.145;
const HEAD_ANGLE = THREE.MathUtils.degToRad(70);
const STEER_AXIS = vec(0, Math.sin(HEAD_ANGLE), Math.cos(HEAD_ANGLE));
// The steering axis passes a little behind the front axle (fork rake).
const STEER_BASE = FRONT.clone().addScaledVector(vec(0, Math.cos(HEAD_ANGLE), -Math.sin(HEAD_ANGLE)), -0.05);
const steerPoint = (t) => STEER_BASE.clone().addScaledVector(STEER_AXIS, t);
const SADDLE = vec(0, 0.985, 0.315);
const GRIP = vec(0.275, 1.035, -0.225);         // right hand

// Rider proportions, about 1.75 m standing.
const HIP = vec(0, 1.055, 0.295);
export const HIP_X = 0.088;
export const THIGH = 0.45, SHIN = 0.45;
export const SHOULDER = vec(0.178, 0.445, 0);          // in torso space
export const UPPER_ARM = 0.285, FOREARM = 0.262;
export const FOOT_DROP = 0.085, BALL_FORWARD = 0.105;  // ankle to sole, ankle to ball

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mirror = (p, s) => vec(p.x * s, p.y, p.z);

// ------------------------------------------------------------------ bike

function buildWheel(kit, bone, rear) {
  const C = COLORS, turn = Math.PI * 2;
  // Slick road tyre with a thin reflective line on the sidewall.
  kit.add(bone, hoop(R - 0.0175, 0.0175, 0.98, turn, 72, 14), C.rubber, 'rubber');
  for (const s of [-1, 1]) kit.add(bone, hoop(R - 0.026, 0.0011, 1, turn, 64, 5).translate(0.0152 * s, 0, 0), '#c9ced2', 'metal');
  // Deep carbon rim, drawn as a turned profile, with a coloured band.
  const deep = R - 0.092, rim = [[-0.0125, R - 0.031], [-0.0145, R - 0.045], [-0.0135, R - 0.066], [-0.007, deep + 0.004], [0, deep], [0.007, deep + 0.004], [0.0135, R - 0.066], [0.0145, R - 0.045], [0.0125, R - 0.031]];
  kit.add(bone, new THREE.LatheGeometry(rim.map(([x, y]) => new THREE.Vector2(y, x)), 72).rotateZ(-Math.PI / 2), '#17181b', 'paint');
  for (const s of [-1, 1]) for (const a of [0.2, 0.2 + Math.PI]) kit.add(bone, hoop(R - 0.055, 0.0024, 0.5, 0.95, 22, 6).rotateX(a).translate(0.0141 * s, 0, 0), C.trim, 'paint');
  // Slim hub and sixteen bladed spokes.
  const w = rear ? 0.036 : 0.03, flange = 0.02;
  kit.add(bone, new THREE.LatheGeometry([[flange, -w], [flange, -w + 0.005], [0.0135, -w + 0.012], [0.012, 0], [0.0135, w - 0.012], [flange, w - 0.005], [flange, w]].map(([y, x]) => new THREE.Vector2(y, x)), 24).rotateZ(-Math.PI / 2), C.dark, 'metal');
  kit.add(bone, axleCylinder(0, 0, 0, 0.0085, 0.122, 14), C.dark, 'metal');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * turn, lead = (i % 4 < 2 ? 1 : -1) * 0.75, x = i % 2 ? w - 0.003 : -w + 0.003;
    kit.add(bone, tube(vec(x, Math.cos(a + lead) * (flange - 0.003), Math.sin(a + lead) * (flange - 0.003)), vec(x * 0.05, Math.cos(a) * (deep + 0.004), Math.sin(a) * (deep + 0.004)), 0.0017, 0.0017, 5), '#2a2c30', 'metal');
  }
  // Disc rotor on the left on a dark spider.
  kit.add(bone, hoop(0.0755, 0.0052, 0.26, turn, 48, 6).translate(-0.043, 0, 0), C.steel, 'metal');
  for (let i = 0; i < 6; i++) { const a = (i / 6) * turn; kit.add(bone, tube(vec(-0.043, Math.cos(a + 0.5) * 0.018, Math.sin(a + 0.5) * 0.018), vec(-0.043, Math.cos(a) * 0.072, Math.sin(a) * 0.072), 0.0038, 0.0024, 5), C.dark, 'metal'); }
  if (rear) { kit.add(bone, axleCylinder(0.05, 0, 0, 0.034, 0.013, 28), C.dark, 'metal'); kit.add(bone, axleCylinder(0.0575, 0, 0, 0.02, 0.004, 20), C.steel, 'metal'); }   // belt sprocket
}

// A tube with an aero section: `w` is half its width across the bike, `d` half its depth.
function blade(a, b, w0, d0, w1 = w0, d1 = d0, sq = 2.5) {
  const dir = b.clone().sub(a), L = dir.length(), rows = [0, 0.33, 0.67, 1].map((t) => ({ y: L * t, rx: lerp(w0, w1, t), rz: lerp(d0, d1, t), sq }));
  return loft(rows, 20).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), dir.normalize())).translate(a.x, a.y, a.z);
}

function buildFrame(kit, frame) {
  const C = COLORS, onSeat = (t) => CRANK.clone().lerp(SADDLE, t), add = (g, c, b) => kit.add(frame, g, c, b), paint = (...a) => add(blade(...a), C.frame, 'paint');
  const headLow = steerPoint(0.43), headHigh = steerPoint(0.61), cluster = onSeat(0.7), headAt = (t) => headLow.clone().lerp(headHigh, t);

  paint(headLow, headHigh, 0.022, 0.029, 0.021, 0.026);
  paint(headAt(0.2), CRANK, 0.021, 0.034, 0.024, 0.031);                       // down tube, deep like a wing
  paint(headAt(0.82), cluster, 0.0175, 0.024, 0.0145, 0.017);                  // slim top tube
  paint(CRANK, onSeat(0.73), 0.0175, 0.026, 0.015, 0.021);
  for (const [p, w, d] of [[headAt(0.2), 0.0215, 0.034], [headAt(0.82), 0.0195, 0.027], [cluster, 0.0165, 0.024]]) add(ball(p.x, p.y, p.z, w, d, d, 16), C.frame, 'paint');
  add(axleCylinder(0, CRANK.y, CRANK.z, 0.03, 0.078, 24), C.frame, 'paint');
  for (const s of [-1, 1]) {
    const drop = vec(0.06 * s, REAR.y, REAR.z);
    paint(vec(0.027 * s, CRANK.y, CRANK.z + 0.018), drop, 0.0085, 0.017, 0.0065, 0.0105);
    paint(onSeat(0.55).add(vec(0.012 * s, 0, 0.006)), drop, 0.0065, 0.012, 0.0055, 0.009);   // dropped stays, well below the top tube
    add(loft([{ y: -0.026, rx: 0.005, rz: 0.012, sq: 3 }, { y: 0.024, rx: 0.005, rz: 0.017, sq: 3 }], 12).translate(0.0625 * s, REAR.y, REAR.z), C.dark, 'gloss');
    add(blade(headAt(0.32).lerp(CRANK, 0.12).add(vec(0.0212 * s, 0, 0)), headAt(0.32).lerp(CRANK, 0.52).add(vec(0.0222 * s, 0, 0)), 0.0012, 0.009, 0.0012, 0.004), C.trim, 'paint');   // flash on the down tube
  }

  // Aero seat post with the rear light let into it, and a short sports saddle.
  const post = SADDLE.clone().add(vec(0, -0.03, -0.012));
  add(blade(onSeat(0.71), post, 0.0115, 0.0165), C.dark, 'gloss');
  const back = onSeat(0.83).add(vec(0, 0.004, 0.0165)); add(box(back.x, back.y, back.z, 0.013, 0.062, 0.006).rotateX(0), '#ff2a1a', 'tailLight');
  add(loft([
    { y: -0.145, rx: 0.014, rz: 0.010, z: 0.010 }, { y: -0.125, rx: 0.020, rz: 0.014, z: 0.006 }, { y: -0.04, rx: 0.026, rz: 0.015, z: 0.003 },
    { y: 0.03, rx: 0.052, rz: 0.018, z: 0.000 }, { y: 0.085, rx: 0.072, rz: 0.018, z: -0.004 }, { y: 0.112, rx: 0.066, rz: 0.012, z: -0.008 },
  ], 20).rotateX(Math.PI / 2).translate(SADDLE.x, SADDLE.y + 0.006, SADDLE.z), '#1b1c1f', 'leather');
  add(loft([{ y: -0.09, rx: 0.003, rz: 0.002 }, { y: -0.02, rx: 0.009, rz: 0.003 }, { y: 0.07, rx: 0.008, rz: 0.003 }, { y: 0.1, rx: 0.003, rz: 0.002 }], 10).rotateX(Math.PI / 2).translate(0, SADDLE.y + 0.0225, SADDLE.z), '#08090a', 'leather');
  for (const s of [-1, 1]) add(bentTube([vec(0.012 * s, SADDLE.y - 0.008, SADDLE.z - 0.115), vec(0.021 * s, SADDLE.y - 0.03, SADDLE.z - 0.05), vec(0.022 * s, SADDLE.y - 0.03, SADDLE.z + 0.03), vec(0.04 * s, SADDLE.y - 0.008, SADDLE.z + 0.085)], 0.0034, 18, 7), C.steel, 'metal');

  // Slim black mudguard at the back, and the brake caliper tucked inside the stays.
  add(hoop(R + 0.017, 0.0035, 6, 1.75, 30, 8).rotateX(-0.25).translate(0, REAR.y, REAR.z), C.dark, 'gloss');
  add(loft([{ y: 0, rx: 0.010, rz: 0.011, sq: 4 }, { y: 0.02, rx: 0.012, rz: 0.017, sq: 4 }, { y: 0.048, rx: 0.010, rz: 0.011, sq: 4 }], 12).rotateX(0.9).translate(-0.047, REAR.y + 0.035, REAR.z - 0.085), C.dark, 'gloss');
  // Carbon belt: two flat runs. Its cables are all inside the frame.
  for (const e of [-1, 1]) add(blade(vec(0.05, CRANK.y + 0.079 * e, CRANK.z), vec(0.05, REAR.y + 0.0345 * e, REAR.z), 0.0055, 0.0024, 0.0055, 0.0024, 5), '#121315', 'rubber');
  // Bottle in a side cage.
  const dir = headLow.clone().sub(CRANK).normalize(), mid = headLow.clone().lerp(CRANK, 0.5).add(vec(0, 0.046, 0.047));
  add(tube(mid.clone().addScaledVector(dir, -0.09), mid.clone().addScaledVector(dir, 0.055), 0.0325, 0.0325, 18), '#24262a', 'gloss');
  add(tube(mid.clone().addScaledVector(dir, 0.02), mid.clone().addScaledVector(dir, 0.04), 0.0332, 0.0332, 18), C.trim, 'gloss');
  add(tube(mid.clone().addScaledVector(dir, 0.055), mid.clone().addScaledVector(dir, 0.09), 0.027, 0.012, 14), '#0e0f11', 'gloss');
}

function buildSteering(kit, steer, toSteer) {
  const C = COLORS;
  const add = (g, color, bucket) => kit.add(steer, g.applyMatrix4(toSteer), color, bucket);
  const crown = steerPoint(0.42);

  // Aero fork growing out of the head tube.
  add(loft([{ y: -0.03, rx: 0.046, rz: 0.022, sq: 3 }, { y: 0.012, rx: 0.03, rz: 0.028, sq: 2.6 }, { y: 0.03, rx: 0.022, rz: 0.028 }], 20).rotateX(0.35).translate(crown.x, crown.y, crown.z), C.frame, 'paint');
  for (const s of [-1, 1]) {
    const knee = steerPoint(0.16).add(vec(0.047 * s, 0, -0.008));
    add(blade(vec(0.04 * s, crown.y - 0.008, crown.z - 0.004), knee, 0.0085, 0.021, 0.0075, 0.0145), C.frame, 'paint');
    add(blade(knee, vec(0.049 * s, FRONT.y - 0.012, FRONT.z), 0.0075, 0.0145, 0.0065, 0.010), C.frame, 'paint');
    add(axleCylinder(0.056 * s, FRONT.y, FRONT.z, 0.0095, 0.008, 12), C.dark, 'metal');
  }
  add(loft([{ y: 0, rx: 0.010, rz: 0.011, sq: 4 }, { y: 0.02, rx: 0.012, rz: 0.017, sq: 4 }, { y: 0.048, rx: 0.010, rz: 0.011, sq: 4 }], 12).rotateX(-0.35).translate(-0.047, FRONT.y + 0.05, FRONT.z + 0.052), C.dark, 'gloss');

  // One-piece stem and flat bar. Hoses run inside it.
  const bar = vec(0, GRIP.y + 0.002, GRIP.z - 0.045), top = steerPoint(0.67);
  add(tube(steerPoint(0.6), top, 0.0205, 0.0185, 18), C.dark, 'gloss');
  add(blade(top.clone().add(vec(0, 0.002, 0.012)), bar, 0.019, 0.0165, 0.024, 0.0125, 3), C.dark, 'gloss');
  const gripDir = vec(1, 0, 0.13).normalize();
  for (const s of [-1, 1]) {
    const g = mirror(GRIP, s), d = mirror(gripDir, s);
    add(bentTube([bar.clone(), vec(0.07 * s, bar.y, bar.z), vec(0.15 * s, GRIP.y + 0.001, GRIP.z - 0.03), g.clone().addScaledVector(d, -0.06), g.clone().addScaledVector(d, 0.068)], 0.0105, 26, 10), C.dark, 'gloss');
    add(tube(g.clone().addScaledVector(d, -0.062), g.clone().addScaledVector(d, 0.066), 0.0158, 0.0165, 14), '#1a1b1d', 'rubber');
    for (const q of [-0.066, 0.069]) add(tube(g.clone().addScaledVector(d, q - 0.003), g.clone().addScaledVector(d, q + 0.003), 0.0175, 0.0175, 14), C.frame, 'paint');   // lock rings
    // Short two-finger lever.
    add(bentTube([g.clone().addScaledVector(d, -0.085).add(vec(0, -0.01, -0.012)), g.clone().addScaledVector(d, -0.07).add(vec(0, -0.014, -0.045)), g.clone().addScaledVector(d, 0.012).add(vec(0, -0.017, -0.052))], 0.0048, 12, 7), C.steel, 'metal');
    add(loft([{ y: -0.018, rx: 0.011, rz: 0.012, sq: 3 }, { y: 0.02, rx: 0.009, rz: 0.010, sq: 3 }], 12).rotateZ(Math.PI / 2).translate(g.x - 0.088 * s, g.y - 0.007, g.z - 0.022), C.dark, 'gloss');

    // Hand: wraps the grip, so it always follows the bars.
    const roll = -Math.atan2(gripDir.z, gripDir.x) * s;
    const hand = (geometry) => geometry.rotateY(roll).translate(g.x, g.y, g.z);
    add(hand(loft([ // back of the hand, wrist to knuckles
      { y: -0.052, rx: 0.024, rz: 0.017 }, { y: -0.03, rx: 0.031, rz: 0.019, z: 0.002 }, { y: 0, rx: 0.038, rz: 0.0175, z: 0.003 }, { y: 0.024, rx: 0.039, rz: 0.0145, z: 0 }, { y: 0.036, rx: 0.034, rz: 0.009, z: -0.003 },
    ], 16).rotateX(-Math.PI / 2 - 0.12).rotateY(-Math.PI / 2 * 0).translate(0, 0.0235, 0.008)), C.skin);
    for (let i = 0; i < 4; i++) { // four fingers curling over the bar and under it
      const x = (-0.029 + i * 0.0195) * s, q = [0.0088, 0.0094, 0.0091, 0.0078][s > 0 ? 3 - i : 3 - i], len = 1 - Math.abs(i - 1.4) * 0.05;
      add(hand(bentTube([vec(x, 0.026, -0.022), vec(x, 0.0215, -0.036 * len), vec(x, 0.002, -0.0405 * len), vec(x, -0.0195, -0.028 * len), vec(x * 0.98, -0.0255, -0.01)], q, 14, 9)), C.skin);
      add(hand(ball(x, 0.0255, -0.023, q * 1.12, q, q * 1.12, 10)), C.skin); add(hand(ball(x * 0.98, -0.0255, -0.009, q, q * 0.95, q, 10)), C.skin);
    }
    add(hand(bentTube([vec(-0.03 * s, 0.014, 0.018), vec(-0.043 * s, 0.004, 0.004), vec(-0.044 * s, -0.012, -0.012), vec(-0.036 * s, -0.021, -0.022)], 0.0098, 14, 9)), C.skin);
    add(hand(ball(-0.036 * s, -0.021, -0.022, 0.0098, 0.0092, 0.0098, 10)), C.skin);
  }
  // Cockpit: a small glowing display on the stem, a bell, and a wide LED light under the bar.
  add(box(0, 0, 0, 0.034, 0.008, 0.062).rotateX(0.12).translate(0, bar.y + 0.019, bar.z + 0.026), '#0c0d0f', 'gloss');
  add(box(0, 0, 0, 0.026, 0.001, 0.048).rotateX(0.12).translate(0, bar.y + 0.0238, bar.z + 0.026), '#7fc4d6', 'headLight');
  add(ball(-0.105, bar.y + 0.012, bar.z + 0.004, 0.015, 0.011, 0.015), C.steel, 'metal');
  const lamp = vec(0, bar.y - 0.03, bar.z - 0.016);
  add(loft([{ y: -0.036, rx: 0.011, rz: 0.012, sq: 4 }, { y: -0.03, rx: 0.014, rz: 0.016, sq: 4 }, { y: 0.03, rx: 0.014, rz: 0.016, sq: 4 }, { y: 0.036, rx: 0.011, rz: 0.012, sq: 4 }], 16).rotateZ(Math.PI / 2).translate(lamp.x, lamp.y, lamp.z + 0.008), C.dark, 'gloss');
  add(box(lamp.x, lamp.y, lamp.z - 0.009, 0.058, 0.011, 0.004), '#f4f8ff', 'headLight');
  return lamp.applyMatrix4(toSteer);
}

function buildCrank(kit, crank) {
  const C = COLORS;
  // Belt ring on a four-armed spider, black cranks.
  kit.add(crank, hoop(0.078, 0.0042, 1.5, Math.PI * 2, 56, 8).translate(0.05, 0, 0), C.dark, 'metal');
  for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; kit.add(crank, new THREE.BoxGeometry(0.011, 0.0035, 0.004).rotateX(a).translate(0.05, Math.cos(a) * 0.0815, Math.sin(a) * 0.0815), '#2e3034', 'metal'); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; kit.add(crank, blade(vec(0.052, 0, 0), vec(0.052, Math.cos(a) * 0.076, Math.sin(a) * 0.076), 0.003, 0.013, 0.003, 0.007), C.dark, 'gloss'); }
  kit.add(crank, axleCylinder(0.053, 0, 0, 0.022, 0.012, 24), C.dark, 'gloss');
  kit.add(crank, axleCylinder(0, 0, 0, 0.011, 0.17, 10), C.steel, 'metal');
  for (const s of [-1, 1]) {
    // Right arm points up at crank angle 0, left arm down.
    kit.add(crank, blade(vec(0.076 * s, -0.012 * s, 0), vec(0.086 * s, (CRANK_LENGTH + 0.01) * s, 0), 0.0065, 0.0145, 0.006, 0.0105, 3), '#1d1f22', 'gloss');
    kit.add(crank, axleCylinder(0.0835 * s, 0, 0, 0.0085, 0.004, 14), C.frame, 'paint');
    kit.add(crank, axleCylinder(0.115 * s, CRANK_LENGTH * s, 0, 0.0055, 0.07, 8), C.dark, 'gloss');
  }
}

function buildPedal(kit, bone) { // thin flat platform with pins and reflectors
  const D = COLORS.dark;
  kit.add(bone, loft([{ y: -0.045, rx: 0.0055, rz: 0.036, sq: 5 }, { y: 0.045, rx: 0.0055, rz: 0.041, sq: 5 }], 16).rotateZ(Math.PI / 2), D, 'gloss');
  for (const z of [-0.0405, 0.0405]) kit.add(bone, box(0, 0, z, 0.05, 0.006, 0.002), '#f09a2e', 'gloss');
  for (const x of [-0.034, 0, 0.034]) for (const z of [-0.031, 0.031]) for (const e of [-1, 1]) kit.add(bone, box(x, 0.0065 * e, z, 0.0035, 0.004, 0.0035), COLORS.steel, 'metal');
}

// ----------------------------------------------------------------- rider

export function buildTorso(kit, pelvis, torso) {
  const C = COLORS;
  kit.add(pelvis, loft([
    { y: -0.075, rx: 0.09, rz: 0.085, z: 0.005 },
    { y: -0.045, rx: 0.15, rz: 0.118, z: 0.012 },
    { y: 0.02, rx: 0.160, rz: 0.120, z: 0.012 },
    { y: 0.07, rx: 0.138, rz: 0.098, z: 0.004 },
    { y: 0.11, rx: 0.110, rz: 0.075, z: 0 },
  ], 18), C.shorts);
  // T-shirt, with the back rounded and a coloured chest band.
  const body = [
    { y: 0.012, rx: 0.160, rz: 0.120, z: 0.008 },
    { y: 0.014, rx: 0.173, rz: 0.134, z: 0.010 },
    { y: 0.10, rx: 0.162, rz: 0.120, z: 0.014 },
    { y: 0.20, rx: 0.160, rz: 0.114, z: 0.026 },
    { y: 0.30, rx: 0.176, rz: 0.118, z: 0.034 },
    { y: 0.39, rx: 0.185, rz: 0.110, z: 0.028, sq: 2.3 },
    { y: 0.45, rx: 0.168, rz: 0.086, z: 0.012, sq: 2.3 },
    { y: 0.49, rx: 0.105, rz: 0.066, z: 0.0 },
    { y: 0.515, rx: 0.062, rz: 0.058, z: -0.006 },
  ];
  kit.add(torso, loft(body, 20), C.shirt);
  kit.add(torso, loft([
    { y: 0.285, rx: 0.176, rz: 0.1185, z: 0.033 }, { y: 0.29, rx: 0.180, rz: 0.1225, z: 0.034 },
    { y: 0.345, rx: 0.187, rz: 0.1205, z: 0.032 }, { y: 0.35, rx: 0.182, rz: 0.115, z: 0.031 },
  ], 20), C.stripe);
  kit.add(torso, tube(vec(0, 0.49, -0.004), vec(0, 0.59, -0.018), 0.052, 0.047, 12), C.skin);

  // What is on the rider's back: a small canvas backpack, a delivery box, or nothing.
  if (C.pack === 'backpack') {
    kit.add(torso, loft([
      { y: 0.10, rx: 0.10, rz: 0.045, z: 0.175, sq: 4 }, { y: 0.115, rx: 0.115, rz: 0.06, z: 0.178, sq: 4 },
      { y: 0.32, rx: 0.115, rz: 0.062, z: 0.198, sq: 4 }, { y: 0.40, rx: 0.10, rz: 0.05, z: 0.185, sq: 3.4 },
      { y: 0.43, rx: 0.07, rz: 0.03, z: 0.172, sq: 3 },
    ], 24), C.bag);
    kit.add(torso, loft([{ y: 0.13, rx: 0.075, rz: 0.012, sq: 4 }, { y: 0.29, rx: 0.08, rz: 0.012, sq: 4 }, { y: 0.31, rx: 0.07, rz: 0.006, sq: 4 }], 16).translate(0, 0, 0.244), C.bagDark);
    kit.add(torso, box(0, 0.335, 0.2585, 0.12, 0.006, 0.006), C.stripe);        // zip
    kit.add(torso, box(0, 0.16, 0.257, 0.09, 0.010, 0.004), '#e6e8e4', 'gloss');   // reflective tab
  } else if (C.pack === 'box') {
    kit.add(torso, box(0, 0.34, 0.335, 0.43, 0.44, 0.36), C.box);
    kit.add(torso, box(0, 0.572, 0.335, 0.45, 0.03, 0.38), C.boxTrim);
    kit.add(torso, box(0, 0.115, 0.335, 0.44, 0.02, 0.37), C.boxTrim);
    // Reflective strip round the lower edge.
    kit.add(torso, box(0, 0.165, 0.335, 0.434, 0.025, 0.364), '#e6e8e4', 'gloss');
  }
  if (C.pack) for (const s of [-1, 1]) {
    kit.add(torso, bentTube([
      vec(0.085 * s, 0.40, 0.14), vec(0.098 * s, 0.49, 0.045), vec(0.108 * s, 0.455, -0.075),
      vec(0.122 * s, 0.32, -0.082), vec(0.150 * s, 0.17, -0.02), vec(0.10 * s, 0.13, 0.14)], 0.0125, 24, 6), C.bagDark);
  }
}

// Head space: origin at the top of the neck, face towards -Z.
export function buildHead(kit, head) {
  const C = COLORS;
  kit.add(head, loft([
    { y: -0.012, rx: 0.038, rz: 0.040, z: -0.045 },
    { y: 0.005, rx: 0.056, rz: 0.066, z: -0.032 },
    { y: 0.05, rx: 0.070, rz: 0.088, z: -0.016 },
    { y: 0.10, rx: 0.076, rz: 0.095, z: -0.010 },
    { y: 0.15, rx: 0.075, rz: 0.094, z: -0.006 },
    { y: 0.20, rx: 0.056, rz: 0.070, z: -0.002 },
    { y: 0.22, rx: 0.02, rz: 0.03, z: 0 },
  ], 18), C.skin);
  kit.add(head, ball(0, 0.075, -0.108, 0.012, 0.019, 0.016, 8), C.skin);
  kit.add(head, box(0, 0.035, -0.101, 0.038, 0.005, 0.006), '#8d4f3a');
  for (const s of [-1, 1]) {
    kit.add(head, ball(0.077 * s, 0.085, 0.004, 0.010, 0.024, 0.016, 8), C.skin);
    // Sunglasses: lens and arm.
    kit.add(head, ball(0.034 * s, 0.108, -0.092, 0.029, 0.019, 0.010, 12), C.glasses, 'gloss');
    kit.add(head, tube(vec(0.062 * s, 0.112, -0.082), vec(0.079 * s, 0.108, 0.006), 0.004, 0.004, 5), C.glasses);
    // Helmet strap.
    kit.add(head, bentTube([vec(0.079 * s, 0.135, -0.012), vec(0.071 * s, 0.045, -0.018),
      vec(0.03 * s, -0.012, -0.045), vec(0, -0.018, -0.05)], 0.0042, 12, 5), C.helmetDark);
  }
  kit.add(head, box(0, 0.114, -0.105, 0.016, 0.005, 0.006), C.glasses);
  kit.add(head, loft([
    { y: 0.035, rx: 0.052, rz: 0.028, z: 0.056 }, { y: 0.08, rx: 0.073, rz: 0.052, z: 0.044 },
    { y: 0.16, rx: 0.079, rz: 0.072, z: 0.028 },
  ], 16), C.hair);
  if (C.motorHelmet) { // rounder shell over the ears, with a tinted visor
    kit.add(head, loft([
      { y: 0.03, rx: 0.098, rz: 0.075, z: 0.058 }, { y: 0.09, rx: 0.114, rz: 0.098, z: 0.042 },
      { y: 0.135, rx: 0.121, rz: 0.142, z: 0.004 }, { y: 0.19, rx: 0.119, rz: 0.142, z: 0.004 },
      { y: 0.235, rx: 0.095, rz: 0.115, z: 0.006 }, { y: 0.262, rx: 0.055, rz: 0.068, z: 0.008 }, { y: 0.27, rx: 0.02, rz: 0.03, z: 0.008 },
    ], 24), C.helmet, 'gloss');
    kit.add(head, loft([ // chin bar
      { y: -0.012, rx: 0.062, rz: 0.075, z: -0.05 }, { y: 0.0, rx: 0.088, rz: 0.100, z: -0.048 }, { y: 0.045, rx: 0.108, rz: 0.118, z: -0.040 }, { y: 0.072, rx: 0.112, rz: 0.114, z: -0.034 }, { y: 0.085, rx: 0.106, rz: 0.100, z: -0.03 },
    ], 24), C.helmet, 'gloss');
    kit.add(head, loft([ // wide dark visor
      { y: 0.07, rx: 0.100, rz: 0.090, z: -0.05 }, { y: 0.09, rx: 0.1155, rz: 0.098, z: -0.052 }, { y: 0.14, rx: 0.1225, rz: 0.096, z: -0.050 }, { y: 0.172, rx: 0.117, rz: 0.086, z: -0.050 }, { y: 0.185, rx: 0.1, rz: 0.07, z: -0.05 },
    ], 26), C.glasses, 'gloss');
    kit.add(head, box(0, 0.022, -0.146, 0.05, 0.012, 0.012), C.helmetDark);   // vent
    for (const s of [-1, 1]) { kit.add(head, axleCylinder(0.121 * s, 0.125, -0.012, 0.017, 0.008, 18), C.helmetDark, 'gloss'); kit.add(head, bentTube([vec(0.04 * s, 0.243, -0.085), vec(0.052 * s, 0.262, 0.01), vec(0.045 * s, 0.232, 0.105)], 0.006, 14, 6), C.frame, 'gloss'); }
    return;
  }
  // Helmet: shell, rim and dark vents running front to back.
  kit.add(head, loft([
    { y: 0.138, rx: 0.090, rz: 0.118, z: 0.000 }, { y: 0.15, rx: 0.099, rz: 0.130, z: 0.000 },
    { y: 0.19, rx: 0.098, rz: 0.129, z: 0.004 }, { y: 0.225, rx: 0.082, rz: 0.110, z: 0.008 },
    { y: 0.250, rx: 0.052, rz: 0.074, z: 0.012 }, { y: 0.258, rx: 0.02, rz: 0.03, z: 0.014 },
  ], 22), C.helmet, 'gloss');
  kit.add(head, loft([
    { y: 0.134, rx: 0.092, rz: 0.121, z: 0 }, { y: 0.138, rx: 0.1005, rz: 0.1315, z: 0 },
    { y: 0.152, rx: 0.1015, rz: 0.1325, z: 0 }, { y: 0.156, rx: 0.095, rz: 0.125, z: 0 },
  ], 22), C.frame, 'gloss');
  for (const x of [-0.052, 0, 0.052]) {
    const drop = Math.abs(x) * 0.34;
    kit.add(head, bentTube([vec(x * 1.1, 0.188 - drop * 0.3, -0.119 + drop * 0.5), vec(x, 0.232 - drop * 0.7, -0.075),
      vec(x, 0.257 - drop, 0.012), vec(x, 0.234 - drop * 0.7, 0.094), vec(x * 1.1, 0.19 - drop * 0.3, 0.127 - drop * 0.5)],
    0.0085, 18, 6), C.helmetDark);
  }
}

// Limb pieces hang down -Y from their joint; -Z is the front of the leg.
export function buildLimbs(kit, limbs) {
  const C = COLORS;
  const { thigh, shin, foot, upper, fore } = limbs;
  kit.add(thigh, loft([
    { y: -THIGH - 0.02, rx: 0.034, rz: 0.036 }, { y: -THIGH + 0.02, rx: 0.045, rz: 0.047 },
    { y: -0.30, rx: 0.056, rz: 0.060 }, { y: -0.20, rx: 0.062, rz: 0.068 },
  ], 14), C.legSkin);
  kit.add(thigh, loft([
    { y: -0.325, rx: 0.060, rz: 0.066 }, { y: -0.33, rx: 0.073, rz: 0.079 },
    { y: -0.18, rx: 0.079, rz: 0.088 }, { y: -0.04, rx: 0.082, rz: 0.096, z: 0.004 },
    { y: 0.03, rx: 0.070, rz: 0.080, z: 0.006 }, { y: 0.06, rx: 0.035, rz: 0.04, z: 0.006 },
  ], 16), C.shorts);
  kit.add(shin, loft([
    { y: -SHIN - 0.005, rx: 0.030, rz: 0.034, z: 0.004 }, { y: -0.36, rx: 0.031, rz: 0.036, z: 0.005 },
    { y: -0.24, rx: 0.043, rz: 0.050, z: 0.012 }, { y: -0.14, rx: 0.050, rz: 0.057, z: 0.013 },
    { y: -0.05, rx: 0.045, rz: 0.049, z: 0.002 }, { y: 0.0, rx: 0.050, rz: 0.053, z: -0.004 },
    { y: 0.036, rx: 0.040, rz: 0.042, z: -0.002 }, { y: 0.052, rx: 0.018, rz: 0.02 },
  ], 14), C.legSkin);
  kit.add(shin, loft([
    { y: -SHIN - 0.02, rx: 0.036, rz: 0.040, z: 0.004 }, { y: -0.36, rx: 0.036, rz: 0.041, z: 0.006 },
    { y: -0.335, rx: 0.039, rz: 0.044, z: 0.007 }, { y: -0.33, rx: 0.033, rz: 0.037, z: 0.007 },
  ], 14), C.sock);
  // Shoe, lofted heel to toe: loft Y becomes the forward direction.
  const shoe = (inflate, low, high) => loft([
    { y: -0.072, rx: 0.026, rz: 0.4 }, { y: -0.06, rx: 0.036, rz: 0.5 }, { y: 0, rx: 0.038, rz: 0.52 },
    { y: 0.07, rx: 0.044, rz: 0.40 }, { y: 0.13, rx: 0.046, rz: 0.28 }, { y: 0.175, rx: 0.036, rz: 0.22 },
    { y: 0.19, rx: 0.018, rz: 0.14 },
  ].map((s) => {
    const top = low + (high - low) * Math.min(1, s.rz / 0.5);
    return { y: s.y * inflate, rx: s.rx * inflate, rz: (top - low) / 2, z: (top + low) / 2, sq: 2.6 };
  }), 16).rotateX(-Math.PI / 2);
  kit.add(foot, shoe(1, -FOOT_DROP + 0.012, 0.02), C.shoe);
  kit.add(foot, shoe(1.05, -FOOT_DROP, -FOOT_DROP + 0.024), C.sole);
  for (const y of [0.052, 0.078, 0.102]) {
    kit.add(foot, box(0, 0.0125 - (y - 0.03) * 0.52, -y, 0.046, 0.006, 0.009), C.stripe);
  }
  kit.add(upper, loft([
    { y: -UPPER_ARM - 0.012, rx: 0.031, rz: 0.032 }, { y: -0.2, rx: 0.038, rz: 0.041 }, { y: -0.1, rx: 0.042, rz: 0.046 },
  ], 12), C.armSkin);
  kit.add(upper, loft([
    { y: -0.158, rx: 0.044, rz: 0.048 }, { y: -0.163, rx: 0.055, rz: 0.060 }, { y: -0.08, rx: 0.057, rz: 0.064 },
    { y: -0.01, rx: 0.058, rz: 0.066 }, { y: 0.035, rx: 0.044, rz: 0.052 }, { y: 0.055, rx: 0.02, rz: 0.025 },
  ], 14), C.shirt);
  kit.add(fore, loft([
    { y: -FOREARM - 0.01, rx: 0.022, rz: 0.024 }, { y: -0.2, rx: 0.025, rz: 0.028 }, { y: -0.09, rx: 0.037, rz: 0.039 },
    { y: -0.02, rx: 0.036, rz: 0.037 }, { y: 0.024, rx: 0.024, rz: 0.026 },
  ], 12), C.armSkin);
}

// -------------------------------------------------------------- assembly

export function createBikeMesh(outfit) {
  wear(outfit);
  const kit = new PartKit();
  const object = new THREE.Group();
  object.name = 'bike';
  object.rotation.order = 'YXZ';

  const frame = kit.bone(object);                 // leans about the tyre line
  frame.rotation.order = 'YXZ';
  const rearWheel = kit.bone(frame, REAR.x, REAR.y, REAR.z);
  const steer = kit.bone(frame, STEER_BASE.x, STEER_BASE.y, STEER_BASE.z);
  const steerRest = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), STEER_AXIS);
  steer.quaternion.copy(steerRest);
  // Steering parts are drawn in bike space and moved into the steerer's space.
  const toSteer = new THREE.Matrix4().compose(STEER_BASE, steerRest, vec(1, 1, 1)).invert();
  const axle = FRONT.clone().applyMatrix4(toSteer);
  const wheelMount = new THREE.Group();
  wheelMount.position.copy(axle);
  wheelMount.quaternion.copy(steerRest).invert();
  steer.add(wheelMount);
  const frontWheel = kit.bone(wheelMount);
  const crank = kit.bone(frame, CRANK.x, CRANK.y, CRANK.z);
  const pelvis = kit.bone(frame);
  const torso = kit.bone(frame);
  const head = kit.bone(torso, 0, 0.575, -0.016);
  head.rotation.order = 'YXZ';

  const sides = [1, -1].map((s) => ({
    s,
    pedal: kit.bone(frame), thigh: kit.bone(frame), shin: kit.bone(frame), foot: kit.bone(frame),
    upper: kit.bone(frame), fore: kit.bone(frame),
    // Wrist sits just behind the grip, fixed to the bars.
    wrist: mirror(GRIP, s).add(vec(-0.006 * s, 0.018, 0.045)).applyMatrix4(toSteer),
  }));

  buildFrame(kit, frame);
  buildWheel(kit, rearWheel, true);
  buildWheel(kit, frontWheel, false);
  const lamp = buildSteering(kit, steer, toSteer);
  buildCrank(kit, crank);
  buildTorso(kit, pelvis, torso);
  buildHead(kit, head);
  for (const limbs of sides) { buildPedal(kit, limbs.pedal); buildLimbs(kit, limbs); }

  const materials = {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.1 }),
    paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.6 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.95, envMapIntensity: 2.4 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 }),
    leather: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0 }),
    headLight: new THREE.MeshBasicMaterial({ vertexColors: true }),
    tailLight: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  const { meshes, skeleton } = kit.build(object, materials);
  const print = addBoxPrint(torso, outfit), badge = addHelmetPrint(head, outfit, 0.139), jacket = addJacketPrint(torso, sides, outfit);
  for (const mesh of ['matte', 'gloss', 'paint', 'metal', 'rubber', 'leather'].map((k) => meshes[k]).filter(Boolean)) { mesh.castShadow = true; mesh.receiveShadow = true; }

  // Marker at the lamp whose -Z looks ahead: a place to attach a SpotLight.
  const headlight = new THREE.Object3D();
  headlight.position.copy(lamp);
  headlight.quaternion.copy(steerRest).invert();
  steer.add(headlight);

  let lights = 0, brakeGlow = 0;
  function setLights(on) { lights = clamp(+on || 0, 0, 1); applyLights(); }
  function applyLights() {
    materials.headLight.color.setScalar(lerp(0.75, 2.6, lights));
    materials.tailLight.color.setScalar(lerp(0.45, 1.5, lights) + brakeGlow * 1.2);
  }
  applyLights();

  // ---------------------------------------------------------------- pose

  // Eased values that only matter for looks.
  const look = { foot: 1, sprint: 0, stand: 0, brake: 0, bob: 0, bobVel: 0, wasUp: false, fall: 0, turn: 0, scoot: 0 };
  const hip = vec(0, 0, 0), knee = vec(0, 0, 0), ankle = vec(0, 0, 0), pole = vec(0, 0, 0);
  const shoulder = vec(0, 0, 0), elbow = vec(0, 0, 0), wrist = vec(0, 0, 0), front = vec(0, 0, 0);
  const ground = vec(0, 0, 0), pedalPos = vec(0, 0, 0), ballOffset = vec(0, 0, 0);
  const xAxis = vec(1, 0, 0), yAxis = vec(0, 1, 0);
  const footTurn = new THREE.Quaternion(), swivel = new THREE.Quaternion();
  let lastTravel = 0;

  function pose(state, dt, snap = false) {
    const go = (rate) => (snap ? 1 : 1 - Math.exp(-rate * dt));
    const speed = Math.abs(state.speed);

    const resting = speed < 0.6 && !state.pedalling && !state.airborne && !state.crashed;
    look.foot += ((resting || state.speed < -0.05 ? 1 : 0) - look.foot) * go(9);
    look.sprint += (state.sprinting - look.sprint) * go(5);
    // Out of the saddle while hauling the bike up to speed in a sprint.
    const standing = state.sprinting * clamp((11 - speed) / 3, 0, 1);
    look.stand += (standing - look.stand) * go(4);
    look.brake += (state.braking * clamp(speed / 3, 0, 1) - look.brake) * go(8);
    look.turn += (state.steer * clamp(speed / 3, 0.3, 1) - look.turn) * go(6);
    if (Math.abs(brakeGlow - state.braking) > 0.02) { brakeGlow = state.braking; applyLights(); }

    // Knees soak up landings.
    if (look.wasUp && !state.airborne) look.bobVel -= 1.1;
    look.wasUp = state.airborne;
    if (snap) { look.bob = look.bobVel = 0; }
    look.bobVel += (-190 * look.bob - 17 * look.bobVel) * Math.min(dt, 1 / 30);
    look.bob = clamp(look.bob + look.bobVel * Math.min(dt, 1 / 30), -0.09, 0.05);

    // A crash topples bike and rider to one side, bounces, then gets back up.
    let fall = 0, kick = 0;
    if (state.crashed) {
      const t = state.crashTime;
      const down = Math.min(1, (t / 0.42) ** 2);
      const bounce = t > 0.42 ? Math.max(0, Math.sin((t - 0.42) * 11)) * Math.exp(-(t - 0.42) * 7) * 0.12 : 0;
      const up = smooth((t - (TUNING.crashSeconds - 0.5)) / 0.5);
      fall = (down - bounce) * (1 - up);
      kick = Math.sin(clamp(t / 0.45, 0, 1) * Math.PI);
    }

    const crankAngle = state.crankAngle;
    const rock = Math.sin(crankAngle) * (0.012 * clamp(state.cadence / 60, 0, 1) + 0.075 * look.stand);
    const footLean = -0.13 * look.foot * (1 - Math.abs(fall));
    const roll = state.lean + footLean + rock + fall * 1.32 * state.crashSide;

    object.position.set(state.x, state.y, state.z);
    object.rotation.set(0, -state.heading + kick * 0.35 * state.crashSide, 0);
    const lift = state.airborne ? 0.10 : 0;
    look.fall += (lift - look.fall) * go(10);
    frame.rotation.set(look.fall + kick * 0.30 - look.brake * 0.012, 0, -roll);
    // Lift enough for the wide parts (bars, hips) to rest on the ground.
    frame.position.set(0, fall * 0.08 + kick * 0.12, 0);

    rearWheel.rotation.x = -(state.rearTravel / R) % (Math.PI * 2);
    frontWheel.rotation.x = -(state.wheelTravel / R) % (Math.PI * 2);
    crank.rotation.x = -crankAngle;
    const bar = state.barAngle + (state.crashed ? fall * 0.6 * state.crashSide : 0)
      - 0.10 * look.foot * (1 - fall);
    steer.quaternion.copy(steerRest).multiply(swivel.setFromAxisAngle(yAxis, -bar));

    // Hips and torso.
    pelvis.position.copy(HIP);
    pelvis.position.x += -0.018 * look.foot - rock * 0.35 * HIP.y;
    pelvis.position.y += -0.045 * look.foot + 0.035 * look.stand + look.bob * (0.3 + 0.7 * look.stand)
      + Math.abs(Math.cos(crankAngle)) * 0.004 * clamp(state.cadence / 60, 0, 1);
    pelvis.position.z += -0.075 * look.foot - 0.17 * look.stand + 0.03 * look.brake;
    const tuck = look.sprint * (1 - look.stand);
    const bend = 0.60 + 0.26 * tuck + 0.16 * look.stand - 0.10 * look.brake - 0.13 * look.foot - look.bob * 2.2;
    pelvis.rotation.set(-bend * 0.45, 0, rock * 0.5);
    torso.position.copy(pelvis.position);
    torso.rotation.set(-bend, -look.turn * 0.22, rock * 0.8);
    // Eyes stay level and look through the corner.
    head.rotation.set(bend * 0.86 - 0.05, -clamp(look.turn * 0.75, -0.7, 0.7), roll * 0.45 * (1 - fall));

    // Scooting: when walking backwards the planted foot steps along.
    const travel = state.wheelTravel;
    const moved = travel - lastTravel;
    lastTravel = travel;
    look.scoot = look.foot > 0.5 && Math.abs(moved) < 1 ? look.scoot + moved : 0;
    const stride = ((look.scoot / 0.42) % 1 + 1) % 1;
    const walking = clamp(speed / 0.4, 0, 1);

    for (const limb of sides) {
      const { s } = limb;
      // Pedal position; the right one is at the top when the angle is zero.
      const cos = Math.cos(crankAngle) * s, sin = Math.sin(crankAngle) * s;
      pedalPos.set(PEDAL_X * s, CRANK.y + cos * CRANK_LENGTH, CRANK.z - sin * CRANK_LENGTH);
      // Toes dip on the way up, heel drops through the power stroke.
      const pitch = -0.16 + 0.17 * sin - 0.10 * cos - 0.12 * look.stand;
      limb.pedal.position.copy(pedalPos);
      limb.pedal.rotation.x = pitch;
      footTurn.setFromAxisAngle(xAxis, pitch);
      ballOffset.set(0, -FOOT_DROP - 0.009, -BALL_FORWARD).applyQuaternion(footTurn);
      ankle.copy(pedalPos).sub(ballOffset);
      limb.foot.quaternion.copy(footTurn);

      if (s < 0 && look.foot > 0.001) {
        // Left foot down: a spot on the ground, brought into the leaning frame.
        const phase = walking * (stride < 0.6 ? 0.16 - stride / 0.6 * 0.32 : -0.16 + (stride - 0.6) / 0.4 * 0.32);
        const step = walking * (stride > 0.6 ? Math.sin((stride - 0.6) / 0.4 * Math.PI) * 0.07 : 0);
        ground.set(-0.27, 0.132 + step + (1 - look.foot) * look.foot * 0.35, 0.10 - phase);
        ground.applyAxisAngle(vec(0, 0, 1), roll);
        ankle.lerp(ground, smooth(look.foot));
        footTurn.setFromAxisAngle(xAxis, lerp(pitch, -0.30, look.foot));
        footTurn.premultiply(swivel.setFromAxisAngle(vec(0, 0, 1), roll * look.foot));
        limb.foot.quaternion.copy(footTurn);
      }
      limb.foot.position.copy(ankle);

      hip.set(HIP_X * s, -0.012, -0.005).applyEuler(pelvis.rotation).add(pelvis.position);
      pole.set(0.10 * s + (s < 0 ? -0.25 * look.foot : 0), 0.25, -1);
      // The inside knee opens a little in a corner.
      pole.x += Math.max(0, state.lean * s) * s * 0.5;
      solveJoint(hip, ankle, THIGH, SHIN, pole, knee);
      front.set(0, 0.15, -1);
      aimLimb(limb.thigh, hip, knee, front);
      aimLimb(limb.shin, knee, ankle, front);

      // Arms: shoulders ride on the torso, wrists on the bars.
      torso.updateMatrix(); steer.updateMatrix();
      shoulder.copy(SHOULDER); shoulder.x *= s;
      shoulder.applyMatrix4(torso.matrix);
      wrist.copy(limb.wrist).applyMatrix4(steer.matrix);
      pole.set(0.5 * s, -0.8, 0.35);
      solveJoint(shoulder, wrist, UPPER_ARM, FOREARM, pole, elbow);
      front.set(0, 0.4, -1);
      aimLimb(limb.upper, shoulder, elbow, front);
      aimLimb(limb.fore, elbow, wrist, front);
    }
  }

  function dispose() {
    print?.(); badge?.(); jacket?.();
    for (const mesh of Object.values(meshes)) mesh.geometry.dispose();
    for (const material of Object.values(materials)) material.dispose();
    skeleton.dispose();
    object.removeFromParent();
  }

  return { hide: [torso, pelvis, head, ...sides.map((l) => l.upper)], object, pose, setLights, headlight, dispose };
}
