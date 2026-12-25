// Vehicles: joins the physics (one model, several sets of numbers) to the visible bicycle, motorbike, car or boat.
//
//   const v = createVehicle('bicycle' | 'motorbike' | 'car', OUTFITS.casual);
//   scene.add(v.object); v.reset(x, z, heading); v.step(dt, input, world);   // once per frame
//   v.setLights(0..1); v.dispose();
import { createPhysics } from './bike-physics.js';
import { createCarModel } from './car-physics.js';
import { createBikeMesh } from './bike-mesh.js';
import { createMotoMesh, MOTO_WHEELBASE } from './moto-mesh.js';
import { createScooterMesh, SCOOTER_WHEELBASE } from './scooter-mesh.js';
import { createCarMesh, CAR_WHEELBASE } from './car-mesh.js';
import { createDhowMesh, createYachtMesh } from './boat-mesh.js';

const ENGINE = { drivetrain: 1, sprintSeconds: 1e9, hopSpeed: 0, reverseDelay: .2 };
const HULL = { crr: .004, brakeDecel: 1.7, skidDecel: 1.2, reverseSpeed: 1.8, maxSteer: .5, cornerG: .2, tyreMu: .3, steerRate: 1.8, leanFreq: 2.2, tumbles: false };
export const VEHICLES = {
  bicycle: { name: 'Bicycle', mesh: createBikeMesh, tuning: {}, radius: 1 },
  escooter: { name: 'E-scooter', mesh: createScooterMesh, engine: true, electric: true, radius: .9, tuning: { ...ENGINE, wheelbase: SCOOTER_WHEELBASE, mass: 95, cda: .62, crr: .014,
    cruisePower: 420, sprintPower: 700, launchPower: 250, launchFade: 4, cruiseForce: 130, sprintForce: 190, cruiseMax: 6, sprintMax: 7.4,
    brakeDecel: 4.6, skidDecel: 2.8, reverseSpeed: 1, maxSteer: .6, cornerG: .42, tyreMu: .75, steerRate: 7, leanFreq: 9, hopSpeed: 1.9, bodyRadius: .28, bodyOffset: .4, crashSpeed: 4.6 },
    cams: { 0: { back: .34, up: 1.68, look: .55, ahead: 6, own: true }, 1: { back: 4.2, up: 2, look: 1.15, ahead: 5 } } },
  motorbike: { name: 'Motorbike', mesh: createMotoMesh, engine: true, radius: 1.1, tuning: { ...ENGINE, wheelbase: MOTO_WHEELBASE, mass: 200, cda: .6, crr: .014,
    cruisePower: 6000, sprintPower: 13000, launchPower: 5000, launchFade: 14, cruiseForce: 620, sprintForce: 950, cruiseMax: 17, sprintMax: 25,
    brakeDecel: 7.5, skidDecel: 4, reverseSpeed: 1.4, maxSteer: .62, cornerG: .68, tyreMu: .95, steerRate: 6, leanFreq: 8, bodyRadius: .36, bodyOffset: .62, crashSpeed: 7 } },
  car: { name: 'Car', mesh: createCarMesh, engine: true, ev: true, radius: 2.4, tuning: { ...ENGINE, model: createCarModel, wheelbase: CAR_WHEELBASE, mass: 2100, cda: .85, crr: .012,
    brakeDecel: 8.8, skidDecel: 4.5, reverseSpeed: 5, maxSteer: .6, cornerG: .7, tyreMu: .98, leanFreq: 8, leanDamping: .48, leanScale: -.085, tumbles: false,
    bodyRadius: .95, bodyOffset: 1.32 } },
  // Boats sail in the world of sea.js. Water drag stands in for brakes; they answer the helm slowly and drift a little.
  yacht: { name: 'Yacht', mesh: createYachtMesh, engine: true, boat: true, radius: 7, tuning: { ...ENGINE, ...HULL, wheelbase: 7.5, mass: 9000, cda: 105,
    cruisePower: 150000, sprintPower: 460000, launchPower: 60000, launchFade: 6, cruiseForce: 14000, sprintForce: 30000, cruiseMax: 9, sprintMax: 16, bodyRadius: 2.3, bodyOffset: 5, leanScale: .5 },
    cams: { 0: { back: .5, up: 4.75, look: 3.7, ahead: 22, own: true }, 1: { back: 19, up: 7.2, look: 2.6, ahead: 14 }, 2: { back: 52, up: 38, look: 0, ahead: 22 } } },
  dhow: { name: 'Dhow', mesh: createDhowMesh, engine: true, electric: true, boat: true, radius: 8, tuning: { ...ENGINE, ...HULL, wheelbase: 9, mass: 16000, cda: 330,
    cruisePower: 90000, sprintPower: 220000, launchPower: 40000, launchFade: 4, cruiseForce: 15000, sprintForce: 27000, cruiseMax: 5.4, sprintMax: 8, bodyRadius: 2.6, bodyOffset: 5.6, leanScale: -.3 },
    cams: { 0: { back: -6.3, up: 4.1, look: 2.6, ahead: 24, own: true }, 1: { back: 23, up: 8.6, look: 3.4, ahead: 14 }, 2: { back: 56, up: 42, look: 0, ahead: 22 } } },
};

export function createVehicle(kind = 'bicycle', outfit) {
  const spec = VEHICLES[kind], physics = createPhysics(spec.tuning), mesh = spec.mesh(outfit);
  // In the rider's own view the head and torso fold away; arms, hands and bars stay in sight.
  let own = false;
  const pose = (dt, snap) => {
    for (const b of mesh.hide || []) b.scale.setScalar(1);
    mesh.pose(physics.state, dt, snap);
    if (own) for (const b of mesh.hide || []) b.scale.setScalar(1e-4);
  };
  pose(0, true);
  return {
    set ownView(v) { if (v !== own) mesh.ownView?.(v); own = v; },
    kind, spec, object: mesh.object, state: physics.state, setLights: mesh.setLights, dispose: mesh.dispose, eye: mesh.eye, get cabin() { return mesh.cabin; }, get inside() { return own; },
    reset(x, z, heading) { physics.reset(x, z, heading); pose(0, true); },
    step(dt, input, world) {
      physics.step(dt, input, world);
      pose(Number.isFinite(dt) ? Math.min(Math.max(dt, 0), .1) : 0);
    },
  };
}
