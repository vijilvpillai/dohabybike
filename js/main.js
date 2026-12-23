// App shell: loading, sky and light, camera, input, HUD, minimap, destinations and sound.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createSky } from './sky.js';
import { parseCity, DISTRICTS, overpassQuery, fetchOverpass } from './geo.js';
import { buildCity } from './city.js';
import { createVehicle, VEHICLES } from './bike.js';
import { OUTFITS } from './outfits.js';
import * as jobs from './jobs.js';
import { listStreets, createPicker } from './streets.js';
import { createSfx } from './sfx.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2, wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const touch = matchMedia('(pointer:coarse)').matches;
document.body.classList.toggle('touch', touch);

// ---------- renderer, sky, light ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: !touch, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
let ratio = Math.min(devicePixelRatio, touch ? 1.6 : 2);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .08, 4000);
const light = createSky(scene, renderer, { high: !touch }), sun = light.sun;
const lamp = new THREE.SpotLight(0xfff0d0, 0, 45, .5, .6, 1.4);
scene.add(lamp, lamp.target);

// Film pass for computers: smooth edges, glow round lights, a touch of lens shading and grain.
let film = null;
if (!touch) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .1, .55, 1);
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 v;
      void main(){
        vec3 c = texture2D(tDiffuse, v).rgb;
        c = mix(c, c * c * (3. - 2. * c), .22);
        vec2 q = v - .5; c *= 1. - dot(q, q) * .42;
        c += (fract(sin(dot(v + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022;
        gl_FragColor = vec4(c, 1.);
      }` });
  // One bad pixel (NaN) would be smeared over the screen by the glow, so clean the picture first.
  // Very bright pixels (the sun, its glint on chrome) are real: cap them, never blacken them, or they flicker.
  // The cap falls towards the rim, so that the glow of a street lamp fades as it leaves the picture instead of going out at once.
  const clean = new ShaderPass({ uniforms: { tDiffuse: { value: null }, rim: { value: 8 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float rim; varying vec2 v; void main(){ vec3 c = texture2D(tDiffuse, v).rgb; if (!(c.r >= 0. && c.g >= 0. && c.b >= 0.)) c = vec3(.02); vec2 e = min(v, 1. - v); float cap = mix(rim, 40., smoothstep(0., .14, min(e.x, e.y))); gl_FragColor = vec4(c * min(1., cap / max(max(c.r, c.g), max(c.b, 1e-4))), 1.); }' });
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(clean); composer.addPass(bloom); composer.addPass(new OutputPass());
  composer.addPass(new FXAAPass());   // smooths bright-on-dark edges (leaves, lit windows), which multisampling misses because it runs before the brightness is compressed
  composer.addPass(grade);
  film = { composer, bloom, clean, grade, on: true };
}
function draw() {
  if (film?.on) { film.grade.uniforms.time.value = (film.grade.uniforms.time.value + .017) % 10; film.composer.render(); } else renderer.render(scene, camera);
}

let night = 0, nightGoal = 0;
function applyTime(t) {
  light.setTime(t); lamp.intensity = t * 120;
  if (film) { const d = clamp((t - .5) * 2, 0, 1); film.bloom.strength = .035 + d * .22; film.bloom.threshold = film.clean.uniforms.rim.value = 8 - 7 * d; }
  world?.setTime(t); traffic?.setTime(t); people?.setTime(t); bike?.setLights(t);
}

// ---------- world ----------
const SHOWN = Object.entries(VEHICLES).filter(([, v]) => !v.hidden);
let kind = 'bicycle', outfit = 'casual', bike = createVehicle(kind, OUTFITS[outfit]);
scene.add(bike.object);
let custom = false, city = null, built = null, world = null, lastDry = null, traffic = null, people = null, life = null;

// Cars and people arrive after the city is on screen.
function populate() {
  for (const o of [traffic, people]) if (o) { scene.remove(o.group); o.dispose(); }
  traffic = people = null;
  if (!life) return;
  const opts = { quality: touch ? 'low' : 'high', surfaceAt: built.surfaceAt, resolve: built.resolve, heightAt: built.heightAt }, here = built;
  traffic = life.createTraffic(city, opts); scene.add(traffic.group); traffic.setTime(night);
  const crowd = () => { if (built !== here) return; people = life.createPeople(city, opts); scene.add(people.group); people.setTime(night); };
  if (location.hash.includes('test')) crowd(); else setTimeout(crowd, 60);   // a separate frame, so that nothing stutters
}

function setCity(json) {
  if (typeof json === 'string') json = JSON.parse(json);
  const next = parseCity(json);              // throws before anything is replaced
  const nextBuilt = buildCity(next, { quality: touch ? 'low' : 'high' });
  if (built) { scene.remove(built.group); built.dispose(); }
  city = next; built = nextBuilt;
  scene.add(built.group);
  // Same world, with a soft wall 40 m outside the mapped area.
  const b = city.bounds, m = 40;
  world = { ...built, setTime: t => built.setTime(t), surfaceAt: (x, z) => built.surfaceAt(x, z),
    resolve(x, z, r) {
      const cx = clamp(x, b.minX - m, b.maxX + m), cz = clamp(z, b.minZ - m, b.maxZ + m);
      if (cx !== x || cz !== z) { const l = Math.hypot(cx - x, cz - z); return { x: cx, z: cz, nx: (cx - x) / l, nz: (cz - z) / l }; }
      return built.resolve(x, z, r) || traffic?.resolve(x, z, r) || null;
    } };
  if (json.start) { const o = city.origin, a = json.start; city.spawn = { x: (a.lon - o.lon) * 111320 * Math.cos(o.lat * Math.PI / 180), z: -(a.lat - o.lat) * 110574, heading: a.heading }; }
  const hit = built.resolve(city.spawn.x, city.spawn.z, 1);
  if (hit) { city.spawn.x = hit.x; city.spawn.z = hit.z; }
  arabic = new Map(city.roads.filter(r => r.name && r.nameAr && r.nameAr !== r.name).map(r => [r.name, r.nameAr]));
  drawBaseMap(); makeGoals(); makeStreets(); respawn(); populate(); applyTime(night);
  const n = (v, w) => `${v.toLocaleString('en')} ${w}${v === 1 ? '' : 's'}`;
  const rows = city.trees.filter(x => x.row).length, known = city.buildings.filter(x => x.heightKnown).length;
  $('#about').textContent = `${n(city.roads.length, 'street segment')}, ${n(city.buildings.length, 'building')} and ${n(city.trees.length, 'tree')} from OpenStreetMap${rows ? ` (${rows} of them spaced along mapped tree rows)` : ''}. ` +
    `${known} of the buildings have a mapped height; the rest are estimated by type. Street lamps are decoration.`;
}

// Swap vehicle or outfit on the spot.
function choose(nextKind, nextOutfit) {
  if (order && !order.done && VEHICLES[nextKind]) jobs.changeVehicle(order, nextKind);
  const s = bike.state, at = { x: s.x, z: s.z, heading: s.heading }, ridden = s.distance;
  bike.dispose();
  kind = VEHICLES[nextKind] ? nextKind : 'bicycle'; outfit = OUTFITS[nextOutfit] ? nextOutfit : 'casual';
  bike = createVehicle(kind, OUTFITS[outfit]); scene.add(bike.object); bike.setLights(night);
  const hit = built.resolve(at.x, at.z, bike.spec.radius); if (hit) { at.x = hit.x; at.z = hit.z; }
  bike.reset(at.x, at.z, at.heading); bike.state.distance = ridden; hits = knocks = 0; sfx('swap');
  document.body.classList.toggle('engine', !!bike.spec.engine);
  for (const b of document.querySelectorAll('#shed [data-k]')) b.ariaPressed = b.dataset.k === kind;
  for (const b of document.querySelectorAll('#shed [data-o]')) b.ariaPressed = b.dataset.o === outfit;
}

function respawn(p = city.spawn) {
  bike.reset(p.x, p.z, p.heading); lastDry = { ...p }; wet = 0;
  camYaw = p.heading; camPos.set(p.x - Math.sin(p.heading) * 5, 2.4, p.z + Math.cos(p.heading) * 5);
}

// ---------- destinations: named buildings, reached at the closest street point ----------
let goals = [], goal = null, arabic = new Map();
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 60, 24, 1, true).translate(0, 30, 0),
  new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, 
    uniforms: { tint: { value: new THREE.Color(.75, .03, .16) } },
    vertexShader: 'varying float y; void main(){ y = position.y / 60.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float y; uniform vec3 tint; void main(){ gl_FragColor = vec4(tint, pow(1. - y, 1.6) * .6); }' }));
scene.add(beam);

function makeGoals() {
  const seen = new Set(), b = city.bounds;
  goals = [];
  for (const q of city.buildings) {
    if (!q.name || seen.has(q.name)) continue;
    const cx = q.ring.reduce((s, p) => s + p[0], 0) / q.ring.length, cz = q.ring.reduce((s, p) => s + p[1], 0) / q.ring.length;
    let best = null, d = 70;
    for (const r of city.roads) if (!r.tunnel && r.kind !== 'steps') for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az;
      const t = clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), x = ax + dx * t, z = az + dz * t, e = Math.hypot(x - cx, z - cz);
      if (e < d && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && !built.resolve(x, z, .8)) { d = e; best = { x, z }; }
    }
    if (best) { seen.add(q.name); goals.push({ name: q.name, ...best }); }
  }
  goal = null; order = null;
}
function setGoal(g) {
  goal = g; beam.visible = !!g; $('#goal').hidden = !g;
  if (g) { beam.position.set(g.x, 0, g.z); $('#goal b').textContent = g.name; }
  const pickup = order?.stage === 'pickup';
  beam.material.uniforms.tint.value.setRGB(...(pickup ? [.0, .3, .55] : [.75, .03, .16]));
}

// ---------- delivery jobs ----------
let working = false, order = null, orderGap = 0, knocks = 0;
let shift = { money: 0, count: 0, stars: 0 };
try { const s = JSON.parse(localStorage.getItem('doha-shift')); if (s && [s.money, s.count, s.stars].every(Number.isFinite)) shift = s; } catch { /* start from zero */ }
function showShift() {
  $('#shift').textContent = shift.count ? `QR ${shift.money} · ${(shift.stars / shift.count).toFixed(1)} ★ · ${shift.count} delivered` : 'QR 0 · first order';
}
function takeOrder() {
  order = jobs.newOrder(goals, bike.state, kind, order?.food); knocks = bike.state.hits;
  if (!order) { work(false); toast('This map has too few named buildings for deliveries.'); return; }
  $('#goal small').textContent = `Collect: ${order.food}`; setGoal(order.from);
}
function work(on) {
  working = on; order = null; orderGap = 0;
  $('#work').ariaPressed = on; $('#work').textContent = on ? 'End shift' : 'Deliver';
  $('#shift').hidden = !on; $('#goal small').textContent = ''; $('#goal').classList.remove('late'); $('#hud').classList.toggle('free', !on);
  sfx(on ? 'start' : 'stop');
  if (!on) { nextGoal(); return; }
  if (!OUTFITS[outfit].colors?.uniform) choose(kind, 'vj');
  showShift(); takeOrder();
  if (order) toast('Stop at the blue light to collect. The clock starts then.', 4500);
}
function runJob(dt) {
  if (!working || $('#shed').open || $('#streets').open) return;
  if (!order || order.done) { if ((orderGap -= dt) <= 0) takeOrder(); return; }
  const s = bike.state;
  if (s.hits !== knocks) { if (s.hits > knocks) jobs.knock(order, s.impact); knocks = s.hits; }
  const what = jobs.tick(order, dt, s, s.speed);
  if (what === 'collected') { sfx('collect'); lastTick = 11; toast(`Collected. Take it to ${order.to.name}.`); $('#goal small').textContent = `Deliver: ${order.food}`; setGoal(order.to); }
  if (!what && order.stage === 'drop') { // the last ten seconds tick, then a buzzer
    const n = Math.ceil(order.left);
    if (n <= 10 && n < lastTick) { if (n > 0) sfx('tick'); else if (lastTick > 0) sfx('late'); lastTick = n; }
  }
  if (what === 'delivered') {
    const r = jobs.settle(order);
    shift.money += r.total; shift.count++; shift.stars += r.stars;
    try { localStorage.setItem('doha-shift', JSON.stringify(shift)); } catch { /* kept for this visit only */ }
    sfx('deliver', r.stars); showShift();
    const why = order.left < 0 ? ' Late.' : ''; const shaken = order.condition < .8 ? ' The food was shaken.' : '';
    toast(`Delivered: ${r.stars} ★, QR ${r.pay}${r.tip ? ` + ${r.tip} tip` : ''}.${why}${shaken}`, 4000);
  }
  if (what === 'cancelled') sfx('cancel');
  if (what === 'cancelled') toast('Too late: the customer cancelled.', 3500);
  if (what === 'delivered' || what === 'cancelled') { order.done = true; orderGap = 3; setGoal(null); $('#goal').classList.remove('late'); }
}
function jumped() { if (working) { order = null; takeOrder(); toast('New order, starting from here'); } } // no short cuts with food on board

function nextGoal() {
  if (working) { takeOrder(); return; }
  const s = bike.state, far = goals.filter(g => g !== goal && Math.hypot(g.x - s.x, g.z - s.z) > 120), from = far.length ? far : goals.filter(g => g !== goal);
  setGoal(from[Math.floor(Math.random() * from.length)] || null);
}

// ---------- street picker ----------
const picker = createPicker({
  map: () => ({ image: base, scale: mapScale, x: city.bounds.minX - 60, z: city.bounds.minZ - 60 }),
  me: () => bike.state,
  go(s) { respawn(s.start); sfx('travel'); streak = 0; jumped(); $('#view').focus(); },
});
const makeStreets = () => picker.fill(listStreets(city, arabic, (x, z) => !built.resolve(x, z, 1)));
function openStreets() { release(); picker.open(surf?.road); }
$('#street').addEventListener('click', openStreets);

// ---------- input ----------
const keys = new Set(), input = { throttle: 0, brake: 0, steer: 0, sprint: false, skid: false, hop: false };
const pad = { steer: 0, go: false, stop: false, sprint: false };
let ridden = false, hop = false;
const RIDE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE']);
addEventListener('keydown', e => {
  if ($('#sheet').open || $('#shed').open || $('#streets').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (RIDE.has(e.code)) { if (e.code === 'Space' && e.target.closest?.('button')) e.target.blur(); e.preventDefault(); keys.add(e.code); }
  if (e.repeat) return;
  if (e.code === 'KeyE') { hop = true; if (kind === 'bicycle') sfx('hop'); }
  if (e.code === 'KeyX') setSound(!wantSound);
  if (e.code === 'KeyC') nextCamera();
  if (e.code === 'KeyT') toggleTime();
  if (e.code === 'KeyR') respawn(lastDry);
  if (e.code === 'KeyN') { sfx('tap'); nextGoal(); }
  if (e.code === 'KeyB') bell();
  if (/^Digit[1-9]$/.test(e.code) && SHOWN[e.code[5] - 1]) choose(SHOWN[e.code[5] - 1][0], outfit);
  if (e.code === 'KeyO') { const all = Object.keys(OUTFITS); choose(kind, all[(all.indexOf(outfit) + 1) % all.length]); }
  if (e.code === 'KeyV') openShed();
  if (e.code === 'KeyJ') work(!working);
  if (e.code === 'KeyM') openMenu();
  if (e.code === 'KeyG') { e.preventDefault(); openStreets(); }
});
addEventListener('keyup', e => keys.delete(e.code));
const release = () => { keys.clear(); Object.assign(pad, { steer: 0, go: false, stop: false }); knob(0); };
addEventListener('blur', release);
$('#view').addEventListener('pointerdown', () => $('#view').focus());

const padEl = $('#pad');
const knob = v => { padEl.firstElementChild.style.transform = `translateX(${v * 48}px)`; padEl.ariaValueNow = v.toFixed(1); };
const steerAt = e => { const r = padEl.getBoundingClientRect(); pad.steer = clamp((e.clientX - r.left - r.width / 2) / (r.width * .38), -1, 1); knob(pad.steer); };
padEl.addEventListener('pointerdown', e => { e.preventDefault(); padEl.setPointerCapture(e.pointerId); steerAt(e); });
padEl.addEventListener('pointermove', e => padEl.hasPointerCapture(e.pointerId) && steerAt(e));
for (const ev of ['pointerup', 'pointercancel']) padEl.addEventListener(ev, () => { pad.steer = 0; knob(0); });
// Pedal: hold to ride, double tap and hold to sprint.
let lastTap = 0;
for (const [id, k] of [['go', 'go'], ['stop', 'stop']]) {
  const el = $('#' + id);
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); pad[k] = true; el.classList.add('on');
    if (k === 'go') { pad.sprint = e.timeStamp - lastTap < 350; lastTap = e.timeStamp; el.textContent = pad.sprint ? 'Sprint' : 'Go'; }
  });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { pad[k] = false; if (k === 'go') { pad.sprint = false; el.textContent = 'Go'; } el.classList.remove('on'); });
}
addEventListener('contextmenu', e => e.target.closest('#hud,#view') && e.preventDefault());

function readInput() {
  const k = (...c) => c.some(x => keys.has(x));
  input.throttle = k('KeyW', 'ArrowUp') || pad.go ? 1 : 0;
  input.brake = k('KeyS', 'ArrowDown') || pad.stop ? 1 : 0;
  input.steer = clamp((k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + Math.sign(pad.steer) * Math.abs(pad.steer) ** 1.4, -1, 1);
  input.sprint = k('ShiftLeft', 'ShiftRight') || pad.sprint;
  input.skid = k('Space');
  input.hop = hop; hop = false;
  if (!ridden && input.throttle) { ridden = true; setTimeout(() => $('#hint').classList.add('gone'), 2500); }
}

// ---------- camera ----------
// 0 behind the handlebars, 1 following, 2 from above.
const CAMS = [{ back: .36, up: 1.6, look: .2, ahead: 7, own: true }, { back: 4.6, up: 2, look: 1.2, ahead: 5 }, { back: 24, up: 19, look: 0, ahead: 9 }];
// Four wheels or two?
const isCar = () => kind === 'car';
const OWN_CAMS = { motorbike: { 0: { back: .3, up: 1.5, look: .35, ahead: 8, own: true } }, car: { 0: { back: -1.35, up: 1.36, look: 1.05, ahead: 14, own: true }, 1: { back: 7.4, up: 2.7, look: 1.2, ahead: 6 } } };
let camI = 0, camYaw = 0, shake = 0;
let lift = 0; // height of a raised pavement under the wheels
const camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
function nextCamera() { camI = (camI + 1) % CAMS.length; }
function moveCamera(dt) {
  const s = bike.state, c = bike.spec.cams?.[camI] || OWN_CAMS[kind]?.[camI] || (isCar() && OWN_CAMS.car[camI]) || CAMS[camI], first = !!c.own; bike.ownView = first;
  camYaw += wrap(s.heading - camYaw) * (first ? 1 : 1 - Math.exp(-dt * 3.6));
  const dx = -Math.sin(camYaw), dz = Math.cos(camYaw), y = (s.y || 0) + lift;
  let back = c.back;
  if (camI === 1) for (let d = .8; d <= c.back; d += .4) if (built.resolve(s.x + dx * d, s.z + dz * d, .25)) { back = Math.max(.9, d - .4); break; }
  const want = new THREE.Vector3(s.x + dx * back, c.up + y * (first ? 1 : .5) + (c.back - back) * .25 * !first, s.z + dz * back);
  camPos.lerp(want, first ? 1 : 1 - Math.exp(-dt * 9));
  shake = Math.max(0, shake - dt * 1.8);
  camera.position.copy(camPos);
  camera.position.x += (Math.random() - .5) * shake * .25; camera.position.y += (Math.random() - .5) * shake * .25;
  camAim.set(s.x - dx * c.ahead, c.look + y * (first ? 1 : .5), s.z - dz * c.ahead);
  camera.up.set(0, 1, 0); camera.lookAt(camAim);
  if (first && !isCar()) { // the head moves with the bike, but stays more level than it
    camera.position.x += Math.cos(camYaw) * Math.sin(s.lean) * 1.1; camera.position.z += Math.sin(camYaw) * Math.sin(s.lean) * 1.1; camera.position.y -= (1 - Math.cos(s.lean)) * 1.2;
    camera.rotateZ(-s.lean * .55);
  }
  const fov = (first ? 66 : 56) + (innerWidth < innerHeight ? 8 : 0) + clamp(Math.abs(s.speed), 0, 15) * .9;
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = mix(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
}

// ---------- minimap ----------
const mapEl = $('#map'), mapC = mapEl.getContext('2d'), base = document.createElement('canvas');
let mapScale = 1;
function drawBaseMap() {
  const b = city.bounds, pad = 60, w = b.maxX - b.minX + pad * 2, h = b.maxZ - b.minZ + pad * 2;
  mapScale = Math.min(2, 2600 / Math.max(w, h));
  base.width = w * mapScale; base.height = h * mapScale;
  const c = base.getContext('2d');
  c.fillStyle = '#ecdcc4'; c.fillRect(0, 0, base.width, base.height);
  c.scale(mapScale, mapScale); c.translate(pad - b.minX, pad - b.minZ);
  const trace = (p, close) => { p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); if (close) c.closePath(); };
  const fills = { water: '#7fb9cf', grass: '#a9c183', sand: '#e3c795', paving: '#e2d3bd' };
  for (const a of city.areas) { c.beginPath(); trace(a.ring, 1); (a.holes || []).forEach(q => trace(q, 1)); c.fillStyle = fills[a.kind]; c.fill('evenodd'); }
  c.lineCap = c.lineJoin = 'round';
  for (const foot of [true, false]) for (const r of city.roads) if (r.foot === foot && !r.tunnel) {
    c.beginPath(); trace(r.pts); c.strokeStyle = foot ? '#fff8' : '#fff'; c.lineWidth = Math.max(r.width, foot ? 2 : 5); c.stroke();
  }
  c.fillStyle = '#b98f7f'; for (const q of city.buildings) { c.beginPath(); trace(q.ring, 1); q.holes.forEach(o => trace(o, 1)); c.fill('evenodd'); }
}
function drawMap() {
  const s = bike.state, b = city.bounds, S = mapEl.width, z = 1.15; // canvas pixels per metre
  mapC.setTransform(1, 0, 0, 1, 0, 0); mapC.fillStyle = '#ecdcc4'; mapC.fillRect(0, 0, S, S);
  mapC.translate(S / 2, S * .6); mapC.rotate(-camYaw);
  mapC.save(); mapC.scale(z / mapScale, z / mapScale);
  mapC.drawImage(base, -(s.x - b.minX + 60) * mapScale, -(s.z - b.minZ + 60) * mapScale); mapC.restore();
  if (goal) {
    let gx = (goal.x - s.x) * z, gz = (goal.z - s.z) * z; const d = Math.hypot(gx, gz), max = S * .36;
    if (d > max) { gx *= max / d; gz *= max / d; }
    mapC.beginPath(); mapC.arc(gx, gz, 11, 0, TAU); mapC.fillStyle = '#8a1538'; mapC.fill(); mapC.lineWidth = 4; mapC.strokeStyle = '#fff'; mapC.stroke();
  }
  mapC.rotate(s.heading);
  mapC.beginPath(); mapC.moveTo(0, -17); mapC.lineTo(12, 13); mapC.lineTo(0, 7); mapC.lineTo(-12, 13); mapC.closePath();
  mapC.fillStyle = '#0b57a4'; mapC.fill(); mapC.lineWidth = 3; mapC.strokeStyle = '#fff'; mapC.stroke();
}

// ---------- HUD ----------
const SURF = { asphalt: 'Street', path: 'Path', grass: 'On the grass', sand: 'On sand', paving: 'Pavement', water: 'In the water' };
const plateB = $('#plate b'), plateS = $('#plate span'), speedB = $('#speed b'), stam = $('#speed i'), dist = $('#speed span');
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
let toastT = 0;
function toast(t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }
let wet = 0, surf = null;
function hud() {
  const s = bike.state, ar = surf.road && arabic.get(surf.road);
  put(plateB, ar || surf.road || SURF[surf.type]); put(plateS, ar ? surf.road : ''); plateS.hidden = !ar;
  put(speedB, String(Math.round(Math.abs(s.speed) * 3.6)));
  stam.style.transform = `scaleX(${clamp(s.stamina ?? 1, 0, 1)})`;
  put(dist, `${(s.distance / 1000).toFixed(2)} km ridden`);
  if (goal) {
    const dx = goal.x - s.x, dz = goal.z - s.z, d = Math.hypot(dx, dz);
    let line = d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 5) * 5 + ' m';
    if (working && order) {
      const drop = order.stage === 'drop', left = drop ? order.left : order.limit;
      if (order.near) line = Math.abs(s.speed) < 1.5 ? 'Handing over…' : 'Stop here';
      line += drop ? (left < 0 ? ` · ${jobs.clock(-left)} late` : ` · ${jobs.clock(left)} left`) : ` · pays QR ${order.pay}`;
      if (drop && order.condition < .95) line += ` · food ${Math.round(order.condition * 100)}%`;
      $('#left i').style.transform = `scaleX(${clamp(left / order.limit, 0, 1)})`; $('#goal').classList.toggle('late', drop && left < 0);
    }
    put($('#goal span span'), line);
    $('#goal svg').style.transform = `rotate(${wrap(Math.atan2(dx, -dz) - camYaw)}rad)`;
    if (!working && d < 9) { toast(`You reached ${goal.name}`); sfx('arrive', streak++); nextGoal(); }
  }
}

// ---------- sound: on from the first tap or key (browsers allow it no sooner), unless switched off before ----------
let audio = null, soundOn = false, clickPhase = 0, hits = 0, streak = 0, lastTick = 0;
let wantSound = true;
try { wantSound = localStorage.getItem('doha-sound') !== 'off'; } catch { /* use the default */ }
function startAudio() {
  if (audio) return;
  const ctx = new AudioContext(), out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);   // keeps overlapping sounds from crackling
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (type, f) => { const n = ctx.createBufferSource(), q = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = buf; n.loop = true; q.type = type; q.frequency.value = f; g.gain.value = 0; n.connect(q).connect(g).connect(out); n.start(); return { q, g }; };
  audio = { ctx, out, noise: buf, wind: loop('bandpass', 500), tyre: loop('lowpass', 220), motor: motor(ctx, out), skid: loop('bandpass', 1500) };
}
// Engine: two detuned saws through a low-pass, pitched by speed within each gear.
function motor(ctx, out) {
  const q = ctx.createBiquadFilter(), g = ctx.createGain(); q.type = 'lowpass'; q.frequency.value = 500; g.gain.value = 0; q.connect(g).connect(out);
  const saws = [1, .503].map(k => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.connect(q); o.start(); return { o, k }; });
  return { q, g, saws };
}
const sfx = createSfx(() => soundOn ? audio : null);
const bell = () => sfx(bike.spec.engine && !bike.spec.electric ? 'horn' : 'bell');
function sound(dt) {
  if (!soundOn) return;
  const s = bike.state, v = Math.abs(s.speed), now = audio.ctx.currentTime, set = (n, val) => n.g.gain.setTargetAtTime(val, now, .08);
  set(audio.wind, Math.min(.12, v * v * .0007)); audio.wind.q.frequency.setTargetAtTime(350 + v * 45, now, .1);
  set(audio.tyre, Math.min(.25, v * .02 * (surf.roll > 1.2 ? 2 : 1))); set(audio.skid, input.skid && v > 1.5 ? .12 : 0);
  const hush = bike.spec.electric ? .35 : 1, m = audio.motor, car = isCar(), gear = Math.floor(v / 6), rev = v < .3 ? 0 : (v - gear * 6) / 6 * .7 + Math.min(.3, gear * .1);
  set(m, bike.spec.engine ? (input.throttle ? .07 : .035) * hush : 0); m.q.frequency.setTargetAtTime((car ? 260 : 500) + rev * 700 + input.throttle * 250, now, .08);
  for (const { o, k } of m.saws) o.frequency.setTargetAtTime((car ? 48 : bike.spec.electric ? 190 : 85) * (1 + rev * 1.7) * k, now, .07);
  if (!bike.spec.engine && !input.throttle && v > 1) { clickPhase += v * dt * 5; if (clickPhase > 1) { clickPhase %= 1; sfx('freewheel'); } } // freewheel
  if (s.hits !== hits) { hits = s.hits; if (s.impact > .8) sfx('crash', Math.min(1, s.impact / 8)); }
}

// The loops hold their last level, so fade them while the ride is paused.
function hush() { if (audio) for (const n of [audio.wind, audio.tyre, audio.skid, audio.motor]) n.g.gain.setTargetAtTime(0, audio.ctx.currentTime, .05); }
function showSound() {
  $('#sound').textContent = `Sound: ${wantSound ? 'on' : 'off'}`; $('#sound').ariaPressed = wantSound;
  $('#mute').ariaPressed = wantSound; $('#mute').title = wantSound ? 'Turn sound off (X)' : 'Turn sound on (X)';
}
function setSound(on, save = true) {
  wantSound = soundOn = on;
  if (on) { startAudio(); if (!document.hidden) audio.ctx.resume(); hits = bike.state.hits; } else audio?.ctx.suspend();
  if (save) try { localStorage.setItem('doha-sound', on ? 'on' : 'off'); } catch { /* kept for this visit only */ }
  showSound();
  if (on && save) sfx('start');
}
const wake = e => {
  if (e.target.closest?.('#mute,#sound') || e.code === 'KeyX') return;   // these decide for themselves
  if (wantSound && !soundOn) setSound(true, false);
  if (soundOn && audio.ctx.state !== 'running' && !document.hidden) audio.ctx.resume();
};
for (const ev of ['pointerup', 'keydown']) addEventListener(ev, wake, true);
document.addEventListener('visibilitychange', () => { if (soundOn) audio.ctx[document.hidden ? 'suspend' : 'resume'](); });
// Every button clicks, apart from those with a sound of their own.
addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('#mute,#sound,#pedals,#work,#sgo,[data-k],[data-o]')) sfx('tap'); });

// ---------- menu ----------
$('#keys').innerHTML = (touch
  ? [['Deliver', 'start a shift: collect an order, stop at the light, beat the clock'], ['Vehicle', 'choose what to ride or drive, and an outfit'], ['Street', 'tap the blue sign to change it'], ['Steer', 'left pad'], ['Go', 'hold; double tap and hold to sprint'], ['Brake', 'hold; keep holding to roll back'], ['Destination', 'tap it to skip to another place or order']]
  : [['W S', 'go, brake and reverse'], ['1 to 4', 'bicycle, e-scooter, motorbike, car'], ['O', 'next outfit'], ['J', 'start or end a delivery shift'], ['V', 'choose vehicle and outfit'], ['A D', 'steer'], ['Shift', 'sprint'], ['Space', 'skid, or handbrake in the car'], ['E', 'hop, on the bicycle'], ['C', 'camera'], ['T', 'day, sunset, night'], ['G', 'change street'], ['N', 'another destination'], ['X', 'sound on or off'], ['R', 'back on the street'], ['B', 'bell, with sound on'], ['M', 'menu']]
).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
$('#district').innerHTML = Object.keys(DISTRICTS).map(d => `<option>${d}</option>`).join('');
const sheet = $('#sheet');
const ICON = {
  escooter: '<circle cx="9" cy="21" r="3.500"/><circle cx="35" cy="21" r="3.500"/><path d="M12 20h17l4-3L30 2h-5M33 17l2 4"/>',
  bicycle: '<circle cx="11" cy="18" r="6.5"/><circle cx="35" cy="18" r="6.5"/><path d="M11 18l7-11h12l-9 11zM18 7l3 11M30 7l5 11M28 3h5M15 6h6"/>',
  motorbike: '<circle cx="9" cy="19" r="5.5"/><circle cx="37" cy="19" r="5.5"/><path d="M9 19h6l4-8h10l3 5M19 11H8M29 11l3-6h-5M32 5l5 14M15 19h13l4-3"/>',
  car: '<path d="M4 19v-7l6-1 5-7h15l7 7 6 1v7h-4M15 19h16M4 19h3M15 11h21M23 4v7"/><circle cx="11" cy="20" r="4"/><circle cx="35" cy="20" r="4"/>',
};
$('#vehicles').innerHTML = SHOWN.map(([k, v]) => `<button data-k="${k}" aria-pressed="${k === kind}"><svg viewBox="0 0 46 26" aria-hidden="true">${ICON[k] || ICON.car}</svg>${v.name}</button>`).join('');
$('#outfits').innerHTML = Object.entries(OUTFITS).map(([k, v]) => `<button data-o="${k}" aria-pressed="${k === outfit}"><i style="background:linear-gradient(90deg,${v.swatch[0]} 62%,${v.swatch[1]} 62%)"></i>${v.name}</button>`).join('');
$('#shed').addEventListener('click', e => { const b = e.target.closest('[data-k],[data-o]'); if (b) choose(b.dataset.k || kind, b.dataset.o || outfit); else if (e.target === $('#shed')) $('#shed').close(); });
// While the picker is open the view shifts up, so that the vehicle stays in sight above it.
function openShed() { release(); $('#shed').showModal(); camera.setViewOffset(innerWidth, innerHeight, 0, Math.min($('#shed').offsetHeight * .62, innerHeight * .34), innerWidth, innerHeight); }
$('#shed').addEventListener('close', () => camera.clearViewOffset());
function openMenu() { release(); hush(); $('#err').textContent = ''; sheet.showModal(); }
showSound();
const TIMES = [[0, 'Day'], [.36, 'Sunset'], [1, 'Night']];
function toggleTime(to) { // day, sunset, night, and round again; the button names what comes next
  let i = TIMES.findIndex(t => t[0] === nightGoal); i = TIMES.some(t => t[0] === to) ? TIMES.findIndex(t => t[0] === to) : (i + 1) % 3;
  nightGoal = TIMES[i][0]; $('#time').textContent = TIMES[(i + 1) % 3][1];
}
const click = (id, f) => $(id).addEventListener('click', f);
click('#menu', openMenu); click('#garage', openShed); click('#ride', () => $('#shed').close()); click('#cam', nextCamera); click('#time', () => toggleTime()); click('#goal', nextGoal);
click('#resume', () => sheet.close()); click('#respawn', () => { respawn(); jumped(); sheet.close(); }); click('#work', () => work(!working));
for (const id of ['#sound', '#mute']) click(id, () => setSound(!wantSound));
click('#copyq', async e => {
  const q = overpassQuery(DISTRICTS[$('#district').value]);
  try { await navigator.clipboard.writeText(q); e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy the map query', 1800); }
  catch { $('#err').textContent = 'Copying was blocked. The query: ' + q; }
});
// Claude's page viewer blocks calls to other hosts, so the live button shows only where the page is hosted elsewhere.
$('#live').hidden = !/^https?:$/.test(location.protocol) || /claude/i.test(location.hostname);
function swap(json) {
  try { setCity(json); custom = true; nextGoal(); sheet.close(); toast('New map loaded'); }
  catch (e) { $('#err').textContent = e instanceof SyntaxError ? 'This file is not valid JSON.' : e.message; }
}
click('#live', async e => {
  const b = e.target; b.disabled = true; b.textContent = 'Loading…'; $('#err').textContent = '';
  try { swap(await fetchOverpass(DISTRICTS[$('#district').value])); }
  catch (x) { $('#err').textContent = `OpenStreetMap's query server did not answer (${x.message}). Try again in a minute.`; }
  b.disabled = false; b.textContent = 'Load from OpenStreetMap';
});
const readFile = async f => f && swap(await f.text());
$('#file').addEventListener('change', e => { readFile(e.target.files[0]); e.target.value = ''; });
click('#openfile', () => $('#file').click());
addEventListener('dragover', e => { e.preventDefault(); if (!sheet.open) openMenu(); $('#drop').classList.add('over'); });
addEventListener('dragleave', () => $('#drop').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('#drop').classList.remove('over'); readFile(e.dataTransfer.files[0]); });

// ---------- loop ----------
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); film?.composer.setPixelRatio(ratio); film?.composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
let last = 0, slow = 0, frame = 0;
const me = { x: 0, z: 0, speed: 0, heading: 0, radius: .7 };
function update(dt) {
  readInput();
  bike.step(dt, input, world);
  const s = bike.state;
  surf = built.surfaceAt(s.x, s.z);
  if (surf.type === 'water') { if (!wet) sfx('splash'); wet += dt; if (wet > 1.2) { toast('That was the water. Back to dry land.'); respawn(lastDry); } }
  else { wet = 0; if (surf.road && !s.crashed && frame % 30 === 0) lastDry = { x: s.x, z: s.z, heading: s.heading }; }
  runJob(dt);
  if (s.impact > 1.5) shake = Math.max(shake, Math.min(1, s.impact / 8));
  if (night !== nightGoal) { night = nightGoal > night ? Math.min(1, night + dt / 1.6) : Math.max(0, night - dt / 1.6); applyTime(night); }
  lift += ((built.heightAt?.(s.x, s.z) || 0) - lift) * (1 - Math.exp(-dt * 14));
  bike.object.position.y += lift;
  moveCamera(dt);
  me.x = s.x; me.z = s.z; me.speed = s.speed; me.heading = s.heading; me.radius = isCar() ? 1.6 : .7;
  traffic?.update(dt, me, camera.position); people?.update(dt, me, camera.position);
  light.follow(camera.position, s.x + Math.sin(camYaw) * 55, s.z - Math.cos(camYaw) * 55, dt);
  const fx = Math.sin(s.heading), fz = -Math.cos(s.heading), nose = isCar() ? 2.4 : .7;
  lamp.position.set(s.x + fx * nose, 1, s.z + fz * nose); lamp.target.position.set(s.x + fx * 12, 0, s.z + fz * 12);
  built.update(dt, camera.position);
  sound(dt);
  if (frame++ % 2 === 0) { hud(); drawMap(); }
}
function tick(now) {
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(raw, .1);
  if (!sheet.open) update(dt);
  draw();
  // Drop resolution, then shadows, on devices that can't keep up.
  if (raw < .2 && document.visibilityState === 'visible') slow = mix(slow, raw, .03);
  if (frame > 120 && slow > .027) { if (ratio > 1.25) { ratio = Math.max(1.25, ratio - .25); resize(); slow = .018; } else if (film?.on) { film.on = false; slow = .018; } else if (ratio > 1) { ratio = 1; resize(); slow = .018; } else if (sun.castShadow && slow > .034) { sun.castShadow = false; slow = .018; } }
}

// ---------- start ----------
async function readMap(url) { // streams so that the bar shows real progress
  const r = await fetch(url); if (!r.ok) throw new Error('map file ' + r.status);
  const total = +r.headers.get('Content-Length') || 4e5, reader = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; loading(40 + 45 * Math.min(1, got / total)); }
  return new Blob(parts).text();
}
async function start(saved) {
  try {
    loading(40, 'Loading the streets of Doha');
    const map = await readMap('data/doha.json');
    loading(88, 'Building the city'); await new Promise(r => setTimeout(r, 80));   // building blocks the page, so let this show first
    setCity(map);
    const crowd = Promise.all([import('./traffic.js'), import('./people.js')]).then(([a, b]) => { life = { ...a, ...b }; populate(); }).catch(e => console.warn('No traffic:', e));
    if (location.hash.includes('test')) await Promise.all([crowd, built.photos]);
    if (saved?.vehicle) choose(saved.vehicle, saved.outfit);
    if (saved?.x != null && !saved.other) { respawn(saved); bike.state.distance = saved.d || 0; if (saved.night) toggleTime(saved.night === true ? 1 : saved.night); }
    if (saved?.working) work(true); else nextGoal(); resize(); applyTime(night);
    $('#hud').hidden = false; loading(100);
    if (!location.hash.includes('test')) renderer.setAnimationLoop(tick);
    $('#card').classList.add('gone'); setTimeout(() => $('#card').hidden = true, 1000);
    $('#view').focus();
    window.claude?.hot?.snapshot?.(() => ({ x: bike.state.x, z: bike.state.z, heading: bike.state.heading, d: bike.state.distance, night: nightGoal, other: custom, vehicle: kind, outfit, working }));
  } catch (e) { console.error(e); $('#msg').textContent = 'The map could not be loaded: ' + e.message; $('#pct').hidden = true; }
}
// For tests: step the clock by hand (#test stops the loop).
window.ride = { step: (dt, n = 1) => { for (let i = 0; i < n; i++) update(dt); }, draw, get traffic() { return traffic; }, get people() { return people; }, get built() { return built; }, get bike() { return bike; }, choose, camera, work, picker, get order() { return order; }, get shift() { return shift; }, keys, renderer, respawn, get city() { return city; }, get goals() { return goals; }, setCity, night: t => { night = nightGoal = t; applyTime(t); }, cam: i => { camI = i; }, sharpness: r => { ratio = r; resize(); } };
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
