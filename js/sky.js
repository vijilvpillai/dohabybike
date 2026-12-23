// Sky, sun, moon and the light they cast. Everything outdoors is lit from here:
// a scattering sky with drifting clouds is also baked into scene.environment, so paint,
// glass and asphalt reflect the same sky you see.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const mix = THREE.MathUtils.lerp, ease = (t, a, b) => THREE.MathUtils.smoothstep(t, a, b);

export function createSky(scene, renderer, { high }) {
  const sun = new THREE.DirectionalLight(0xffffff, 3), S = high ? 125 : 80;
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(high ? 4096 : 1536);
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 900 });
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .12; sun.shadow.radius = 2.5;
  const hemi = new THREE.HemisphereLight(0xcfe0f2, 0xb99a6e, .4);
  scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2(0xffffff, .0011);

  const sky = new Sky(); sky.scale.setScalar(3200); sky.renderOrder = -100; sky.frustumCulled = false; sky.material.fog = false;
  // three's cloud maths can yield NaN on odd pixels, which bloom would spread into a black frame: keep only sane values.
  sky.material.fragmentShader = sky.material.fragmentShader.replace('texColor = mix( texColor, cloudAerial, alpha );',
    'vec3 cl = mix( texColor, cloudAerial, alpha ); if ( cl.r >= 0.0 && cl.r < 1e4 ) texColor = cl;')
    // three's sun disc is up to 60 000 bright, near the limit of the picture format; its edge flickers. Keep its colour, at a sane level.
    .replace('( 760.0 * sundisc ) * min( vSunE * Fex, 80.0 )', '( 40.0 * sundisc ) * Fex / max( max( Fex.r, Fex.g ), max( Fex.b, 1e-6 ) )');
  const u = sky.material.uniforms;
  u.turbidity.value = 5.2; u.rayleigh.value = 1.25; u.mieCoefficient.value = .0042; u.mieDirectionalG.value = .8;
  u.cloudCoverage.value = .36; u.cloudDensity.value = .3; u.cloudElevation.value = .45;

  // Night: deep blue with town glow on the horizon, stars and a moon, faded over the day sky.
  const night = new THREE.Mesh(new THREE.SphereGeometry(3100, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: { a: { value: 0 }, moon: { value: new THREE.Vector3(.45, .62, -.64).normalize() } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform float a; uniform vec3 moon;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){
        vec3 n = normalize(d); float y = max(n.y, 0.);
        vec3 c = mix(vec3(.050, .036, .040), vec3(.004, .007, .020), pow(y, .38));
        c += vec3(.05, .026, .010) * exp(-y * 14.);
        vec3 g = floor(n * 260.); float s = h(g);
        c += step(.9988, s) * smoothstep(.1, .5, y) * (.15 + .5 * h(g + 3.));
        float m = dot(n, moon); c += vec3(1.5, 1.5, 1.4) * smoothstep(.99985, .9999, m) + vec3(.03, .035, .05) * pow(max(m, 0.), 350.);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  night.renderOrder = -99; night.frustumCulled = false;
  scene.add(sky, night);

  // The environment has its own little scene: same sky, plus ground that bounces warm light up.
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  const sky2 = new THREE.Mesh(sky.geometry, sky.material), night2 = new THREE.Mesh(night.geometry, night.material); sky2.scale.setScalar(90); night2.scale.setScalar(.028);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial());
  sky2.renderOrder = 0; night2.renderOrder = 1; floor.renderOrder = 2;
  envScene.add(sky2, night2, floor);
  let target = null, baked = -1;
  function bake(t) {
    if (baked >= 0 && Math.abs(t - baked) < .12 && !(t === 0 || t === 1)) return;
    if (t === baked) return;
    baked = t;
    const disc = u.showSunDisc.value; u.showSunDisc.value = 0;   // the sun lamp already gives that highlight
    const next = pmrem.fromScene(envScene, 0, .1, 200);
    u.showSunDisc.value = disc;
    target?.dispose(); target = next; scene.environment = next.texture;
  }

  const dir = new THREE.Vector3(), day = new THREE.Vector3(), moon = night.material.uniforms.moon.value;
  const C = h => new THREE.Color(h), fogDay = C(0xcfd6da), fogDusk = C(0xd9925f), fogNight = C(0x17141f), warm = C(0xfff0da), red = C(0xff7a3c), cool = C(0x9fb6ff);
  /** t: 0 late morning, about .4 sunset, 1 night. */
  function setTime(t) {
    const el = THREE.MathUtils.degToRad(mix(36, -9, ease(t, 0, .75)));
    const az = THREE.MathUtils.degToRad(mix(142, 248, ease(t, 0, .5)));   // compass bearing: late morning over the bay, setting south-west
    day.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.sunPosition.value.copy(day); u.sunPosition.value.y = Math.max(day.y, .02);   // the scattering maths breaks down below the horizon
    const dark = ease(t, .35, .8), dusk = ease(t, .1, .4) * (1 - dark);
    night.material.uniforms.a.value = dark; night.visible = night2.visible = dark > 0; sky.visible = sky2.visible = dark < 1;
    u.rayleigh.value = mix(1.25, 3.4, dusk); u.mieCoefficient.value = mix(.0042, .0011, dusk); u.turbidity.value = mix(5.2, 3.5, dusk);
    const sunUp = 1 - ease(t, .25, .45);
    if (sunUp > 0) { dir.copy(day); dir.y = Math.max(dir.y, .06); dir.normalize(); sun.color.copy(warm).lerp(red, dusk); sun.intensity = 7.4 * sunUp; }
    else { dir.copy(moon); sun.color.copy(cool); sun.intensity = .55 * dark; }
    hemi.intensity = mix(1.15, .8, dark) + dusk * 1.3; hemi.color.setHex(0xf0e6d8).lerp(C(0x5a6fae), dark); hemi.groundColor.setHex(0xb99a6e).lerp(C(0x3a2f33), dark);
    scene.fog.color.copy(fogDay).lerp(fogDusk, dusk).lerp(fogNight, dark).multiplyScalar(mix(1.05, 1, Math.max(dark, dusk * .4)));
    scene.fog.density = mix(.00042, .0008, dark);
    floor.material.color.setRGB(.62, .52, .38).multiplyScalar(mix(1, .03, dark));
    scene.environmentIntensity = mix(.27, 2.4, dark) + dusk * .5;
    renderer.toneMappingExposure = mix(mix(.5, .34, dusk), .95, dark);
    bake(t);
  }
  const right = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  /** Keep shadows sharp round the rider. Moving by whole shadow-map pixels, as the sun sees them, stops the edges crawling. */
  function follow(cam, x, z, dt) {
    const k = 4, px = 2 * S / sun.shadow.mapSize.x, at = sun.target.position.set(Math.round(x / k) * k, 0, Math.round(z / k) * k);
    right.crossVectors(Y, dir).normalize(); up.crossVectors(dir, right);
    const a = at.dot(right), b = at.dot(up);
    at.addScaledVector(right, Math.round(a / px) * px - a).addScaledVector(up, Math.round(b / px) * px - b);
    sun.position.copy(sun.target.position).addScaledVector(dir, 420);
    sky.position.copy(cam); night.position.copy(cam); u.time.value += dt;
  }
  return { sun, setTime, follow };
}
