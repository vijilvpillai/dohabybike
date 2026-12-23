// Vehicles: joins the physics (one model, three sets of numbers) to the visible bicycle, motorbike or car.
//
//   const v = createVehicle('bicycle' | 'motorbike' | 'car', OUTFITS.casual);
//   scene.add(v.object); v.reset(x, z, heading); v.step(dt, input, world);   // once per frame
//   v.setLights(0..1); v.dispose();
import { createPhysics } from './bike-physics.js';
import { createBikeMesh } from './bike-mesh.js';
import { createMotoMesh, MOTO_WHEELBASE } from './moto-mesh.js';
import { createScooterMesh, SCOOTER_WHEELBASE } from './scooter-mesh.js';
import { createCarMesh, CAR_WHEELBASE } from './car-mesh.js';

const ENGINE = { drivetrain: 1, sprintSeconds: 1e9, hopSpeed: 0, reverseDelay: .2 };
export const VEHICLES = {
  bicycle: { name: 'Bicycle', mesh: createBikeMesh, tuning: {}, radius: 1 },
  escooter: { name: 'E-scooter', mesh: createScooterMesh, engine: true, electric: true, radius: .9, tuning: { ...ENGINE, wheelbase: SCOOTER_WHEELBASE, mass: 95, cda: .62, crr: .014,
    cruisePower: 420, sprintPower: 700, launchPower: 250, launchFade: 4, cruiseForce: 130, sprintForce: 190, cruiseMax: 6, sprintMax: 7.4,
    brakeDecel: 4.6, skidDecel: 2.8, reverseSpeed: 1, maxSteer: .6, cornerG: .42, tyreMu: .75, steerRate: 7, leanFreq: 9, hopSpeed: 1.9, bodyRadius: .28, bodyOffset: .4, crashSpeed: 4.6 },
    cams: { 0: { back: .34, up: 1.68, look: .55, ahead: 6, own: true }, 1: { back: 4.2, up: 2, look: 1.15, ahead: 5 } } },
  motorbike: { name: 'Motorbike', mesh: createMotoMesh, engine: true, radius: 1.1, tuning: { ...ENGINE, wheelbase: MOTO_WHEELBASE, mass: 200, cda: .6, crr: .014,
    cruisePower: 6000, sprintPower: 13000, launchPower: 5000, launchFade: 14, cruiseForce: 620, sprintForce: 950, cruiseMax: 17, sprintMax: 25,
    brakeDecel: 7.5, skidDecel: 4, reverseSpeed: 1.4, maxSteer: .62, cornerG: .68, tyreMu: .95, steerRate: 6, leanFreq: 8, bodyRadius: .36, bodyOffset: .62, crashSpeed: 7 } },
  car: { name: 'Car', mesh: createCarMesh, engine: true, radius: 2.4, tuning: { ...ENGINE, wheelbase: CAR_WHEELBASE, mass: 1700, cda: .85, crr: .013,
    cruisePower: 45000, sprintPower: 95000, launchPower: 20000, launchFade: 12, cruiseForce: 5200, sprintForce: 7400, cruiseMax: 17, sprintMax: 28,
    brakeDecel: 7.5, skidDecel: 4.5, reverseSpeed: 4, maxSteer: .6, cornerG: .66, tyreMu: .92, steerRate: 5, leanFreq: 7, leanScale: -.07, tumbles: false,
    bodyRadius: .95, bodyOffset: 1.32 } },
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
    kind, spec, object: mesh.object, state: physics.state, setLights: mesh.setLights, dispose: mesh.dispose,
    reset(x, z, heading) { physics.reset(x, z, heading); pose(0, true); },
    step(dt, input, world) {
      physics.step(dt, input, world);
      pose(Number.isFinite(dt) ? Math.min(Math.max(dt, 0), .1) : 0);
    },
  };
}
