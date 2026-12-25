// A generic family 4x4 of no particular make, painted to match the outfit. Same axes as bike-mesh.js.
import * as THREE from 'three';
import { PartKit, vec, tube, box, axleCylinder, hoop } from './bike-parts.js';
import { vehicleMaterials, lampSwitch } from './moto-mesh.js';
import { addPrints } from './outfits.js';
import { addPlates } from './plates.js';
import { createCabin, EYE } from './car-cabin.js';

export const CAR_WHEELBASE = 2.7;
const R = .37, AXLE = CAR_WHEELBASE / 2, WHEEL_X = .8;

// Side outline [forward, up] pushed out to the car's width.
function slab(shape, width, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 14 });
  return g.translate(0, 0, -(width / 2 - bevel)).rotateY(Math.PI / 2);
}
const outline = p => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));

export function createCarMesh(outfit) {
  const kit = new PartKit(), object = new THREE.Group(); object.name = 'car';
  const paint = outfit?.colors?.car || '#f1efe9', trim = outfit?.colors?.boxTrim || '#2a2d31', dark = '#191b1e', steel = '#c3c8cc', glass = '#1c2a33';
  const body = kit.bone(object), f = (g, c, b = 'gloss') => kit.add(body, g, c, b);

  const lower = new THREE.Shape();
  lower.moveTo(-2.2, .36); lower.lineTo(-2.26, .9); lower.quadraticCurveTo(-2.24, 1.08, -2.08, 1.1); lower.lineTo(.92, 1.1);
  lower.quadraticCurveTo(1.7, 1.06, 2.08, .97); lower.quadraticCurveTo(2.25, .9, 2.25, .72); lower.lineTo(2.2, .36);
  for (const a of [AXLE, -AXLE]) { lower.lineTo(a + .46, .32); lower.absarc(a, .36, .46, 0, Math.PI, false); lower.lineTo(a - .46, .32); }
  lower.lineTo(-2.2, .36);
  f(slab(lower, 1.84, .07), paint);
  f(slab(outline([[-2.12, 1.06], [-1.95, 1.62], [-1.75, 1.72], [.12, 1.72], [.3, 1.66], [1.0, 1.06]]), 1.56, .08), glass);
  f(slab(outline([[-1.98, 1.68], [-1.78, 1.76], [.1, 1.76], [.32, 1.68]]), 1.52, .035), paint);
  for (const s of [-1, 1]) {
    const x = .775 * s, bar = (a, b, r = .035) => f(tube(vec(x, a[1], -a[0]), vec(x * .97, b[1], -b[0]), r, r, 8), paint);
    bar([.99, 1.08], [.27, 1.69]); bar([-.42, 1.08], [-.42, 1.7]); bar([-1.42, 1.08], [-1.42, 1.7], .05); bar([-2.1, 1.08], [-1.9, 1.69], .06); bar([-1.85, 1.7], [.2, 1.7]);
    f(box(x * .93, 1.8, .8, .035, .035, 1.7), dark);                                    // roof rails
    for (const z of [.3, 1.33]) f(box(.925 * s, .93, z, .02, .03, .2), steel);           // handles
    for (const z of [-.5, .42, 1.42]) f(box(.917 * s, .76, z, .008, .6, .012), dark);    // door gaps
    f(box(.9 * s, .4, 0, .09, .09, 1.75), dark, 'matte');                               // sills
    f(box(1.0 * s, 1.16, -.62, .2, .15, .1), paint); f(box(1.0 * s, 1.16, -.565, .17, .12, .01), glass);
    f(box(.7 * s, .82, -2.215, .34, .13, .07), '#fff3cf', 'headLight');
    f(box(.8 * s, .92, 2.235, .16, .3, .05), '#ff2a1a', 'tailLight');
    for (const a of [-AXLE, AXLE]) f(hoop(.475, .03, 1.6, Math.PI, 22, 6).rotateX(-Math.PI / 2 * 0).translate(.89 * s, .36, a), dark, 'matte');
  }
  for (const a of [-AXLE, AXLE]) f(box(0, .6, a, 1.3, .55, .95), dark, 'matte');          // inside of the arches
  f(box(0, .8, -2.235, .92, .2, .05), dark); for (const y of [.75, .81, .87]) f(box(0, y, -2.262, .9, .018, .02), steel);
  f(box(0, .47, -2.2, 1.7, .2, .16), dark, 'matte'); f(box(0, .47, 2.2, 1.7, .2, .16), dark, 'matte');
  for (const z of [-2.29, 2.29]) f(box(0, z < 0 ? .5 : .74, z, .545, .132, .015), dark, 'matte');

  const wheels = [];
  for (const [a, turns] of [[-AXLE, true], [AXLE, false]]) for (const s of [-1, 1]) {
    const steer = kit.bone(object, WHEEL_X * s, R, a), w = kit.bone(steer), add = (g, c, b) => kit.add(w, g, c, b);
    add(axleCylinder(0, 0, 0, R, .24, 36), '#1b1b1d', 'matte'); add(axleCylinder(.008 * s, 0, 0, .245, .24, 28), dark); add(hoop(.24, .016, 1, Math.PI * 2, 30, 6).translate(.125 * s, 0, 0), steel, 'gloss');
    for (let i = 0; i < 6; i++) { const t = i / 6 * Math.PI * 2; add(tube(vec(.125 * s, 0, 0), vec(.125 * s, Math.cos(t) * .235, Math.sin(t) * .235), .032, .022, 6), steel, 'gloss'); }
    add(axleCylinder(.13 * s, 0, 0, .05, .03, 14), dark, 'gloss');
    wheels.push({ steer, w, turns });
  }

  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(object, materials), lamps = lampSwitch(materials);
  materials.gloss.roughness = .22; materials.gloss.metalness = .15;
  for (const m of [meshes.matte, meshes.gloss]) m.castShadow = m.receiveShadow = true;
  const plates = addPlates(body, 'private', [[0, .74, 2.2985, 0, .52, .11], [0, .5, -2.2985, Math.PI, .52, .11]]);
  const print = addPrints(body, outfit, [[.932, .76, -.04, Math.PI / 2, .56], [-.932, .76, -.04, -Math.PI / 2, .56]]);

  // From the driver's seat the outside gives way to the inside, which is built when it is first wanted.
  const outer = [...Object.values(meshes), ...body.children.filter(c => !c.isBone)], eye = new THREE.Object3D(); eye.position.copy(EYE); body.add(eye);
  let cabin = null, night = 0;
  function ownView(v) {
    lamps.seat(v); if (v && !cabin) { cabin = createCabin(object, body, outfit); cabin.setNight(night); }
    for (const o of outer) o.visible = !v; if (cabin) cabin.visible = v;
  }
  // The body moves on its springs; the wheels stay on the ground.
  function pose(state, dt = 0) {
    cabin?.pose(state, dt);
    lamps.brake(state.braking);
    object.position.set(state.x, state.y, state.z); object.rotation.y = -state.heading;
    body.rotation.set(state.pitch || 0, 0, -state.lean); body.position.y = state.heave || 0;
    for (const { steer, w, turns } of wheels) {
      if (turns) steer.rotation.y = -state.steer;
      w.rotation.x = -((turns ? state.wheelTravel : state.rearTravel) / R) % (Math.PI * 2);
    }
  }
  return { object, pose, eye, get cabin() { return cabin; }, setLights(v) { night = v; lamps.set(v); plates.setNight(v); cabin?.setNight(v); }, ownView, dispose() { cabin?.dispose(); print?.(); plates.dispose(); for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); skeleton.dispose(); object.removeFromParent(); } };
}
