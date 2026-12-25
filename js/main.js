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
import { BUNDLED, loadLandmarks, mooredBoats, mooring, placeLandmarks } from './landmarks.js';
import { createSea, hasSea } from './sea.js';
import { buildDunes } from './dunes.js';
import { DRIVE_MODES } from './car-physics.js';
import { ATTRACTIONS } from './attractions.js';
import { prepareExtras } from './city-extras.js';
import { createWatch } from './signals.js';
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
// The picture in the car's mirrors: the road behind, drawn small and at a third of the frame rate, on computers only.
const behind = touch ? null : { on: true, n: 0, cam: new THREE.PerspectiveCamera(32, 3, .1, 700), target: new THREE.WebGLRenderTarget(576, 192, { type: THREE.HalfFloatType }), given: null };
function drawMirrors() {
  const cabin = bike.inside && bike.cabin; if (!behind || !cabin) return;
  if (behind.given !== cabin) { cabin.mirrors(behind.on ? behind.target.texture : null); behind.given = cabin; }
  if (!behind.on || behind.n++ % 3) return;
  const s = bike.state, dx = Math.sin(s.heading), dz = -Math.cos(s.heading), c = behind.cam;
  c.position.set(s.x - dx * 2.5, bike.object.position.y + 1.3, s.z - dz * 2.5); c.up.set(0, 1, 0); c.lookAt(s.x - dx * 30, bike.object.position.y + .7 - (built.hilly ? tilt.climb * 27 : 0), s.z - dz * 30);
  const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(behind.target); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto;
}
function draw() {
  if (film?.on) { film.grade.uniforms.time.value = (film.grade.uniforms.time.value + .017) % 10; film.composer.render(); } else renderer.render(scene, camera);
  if (evidence) takePhoto();
  drawMirrors();   // after the main picture, which prepares the shadows that this one shares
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
  if (!life || city.wild) return;
  const opts = { quality: touch ? 'low' : 'high', surfaceAt: built.surfaceAt, resolve: built.resolve, heightAt: built.heightAt, signals: built.signals, signalTime: built.signalTime }, here = built;
  traffic = life.createTraffic(city, opts); scene.add(traffic.group); traffic.setTime(night);
  const crowd = () => { if (built !== here) return; people = life.createPeople(city, opts); scene.add(people.group); people.setTime(night); };
  if (location.hash.includes('test')) crowd(); else setTimeout(crowd, 60);   // a separate frame, so that nothing stutters
}

function setCity(json) {
  if (typeof json === 'string') json = JSON.parse(json);
  const quality = touch ? 'low' : 'high', desert = json.dunes ? buildDunes(json, { quality }) : null;
  const next = desert ? desert.city : placeLandmarks(prepareExtras(parseCity(json)));              // throws before anything is replaced
  const nextBuilt = desert || buildCity(next, { quality });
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
  sea = undefined; lastWet = null; seaGoals = null; lastDry = { ...city.spawn };
  if (isBoat() && !hasSea(city)) choose('bicycle', outfit);
  document.body.classList.toggle('inland', !hasSea(city)); document.body.classList.toggle('wild', !!city.wild);
  if (working && city.wild) work(false);
  setCar();
  if (city.wild && !isCar() && !isBoat() && kind !== 'motorbike') choose('car', outfit);
  signText();
  watch = built.signals?.length ? createWatch(built.signals.filter(s => s.camera), built.signalTime) : null;
  drawBaseMap(); makeGoals(); makeStreets(); respawn(home()); populate(); applyTime(night);
  if (city.wild) { $('#about').textContent = 'The shoreline and the extent of the dunes are from OpenStreetMap. The shapes and heights of the dunes, and the camp, are made up, because there is no height data.'; return; }
  const n = (v, w) => `${v.toLocaleString('en')} ${w}${v === 1 ? '' : 's'}`;
  const rows = city.trees.filter(x => x.row).length, known = city.buildings.filter(x => x.heightKnown).length;
  $('#about').textContent = `${n(city.roads.length, 'street segment')}, ${n(city.buildings.length, 'building')} and ${n(city.trees.length, 'tree')} from OpenStreetMap${rows ? ` (${rows} of them spaced along mapped tree rows)` : ''}. ` +
    `${known} of the buildings have a mapped height; the rest are estimated by type. Street lamps are decoration.`;
}

// ---------- boats ----------
const isBoat = (k = kind) => !!VEHICLES[k]?.boat;
let sea, lastWet = null, seaGoals = null;   // the sea is worked out the first time a boat is chosen
const theSea = () => sea === undefined ? (sea = createSea(city, built.surfaceAt, mooredBoats(city), city.moor || mooring(city))) : sea;
function harbour() { const m = city.moor || mooring(city), s = bike.state; return m ? theSea()?.spot(m.x, m.z, m.heading) : theSea()?.spot(s.x, s.z); }
const signText = () => { $('#plate em').firstChild.textContent = isBoat() ? 'Go ashore ' : city.wild ? 'Choose a place ' : 'Streets and sights '; };
const home = () => isBoat() ? harbour() || city.spawn : city.spawn;

// Swap vehicle or outfit on the spot. Boats start from the water, and land vehicles from the last street.
function choose(nextKind, nextOutfit) {
  const from = isBoat(), to = isBoat(nextKind);
  if (to && !from) {
    if (!theSea()) { toast('No sea here. Open the menu and pick a place with the sailing boat sign.', 4000); return; }
    if (working) work(false);
  }
  const berth = to && !from ? harbour() : !to && from ? lastDry || city.spawn : null;
  if (order && !order.done && VEHICLES[nextKind]) jobs.changeVehicle(order, nextKind);
  const s = bike.state, at = berth || { x: s.x, z: s.z, heading: s.heading }, ridden = s.distance;
  bike.dispose();
  kind = VEHICLES[nextKind] ? nextKind : 'bicycle'; outfit = OUTFITS[nextOutfit] ? nextOutfit : 'casual';
  bike = createVehicle(kind, OUTFITS[outfit]); scene.add(bike.object); bike.setLights(night);
  const hit = !to && built.resolve(at.x, at.z, bike.spec.radius); if (hit) { at.x = hit.x; at.z = hit.z; }
  setCar();
  if (berth) respawn(at); else bike.reset(at.x, at.z, at.heading);
  bike.state.distance = ridden; hits = knocks = 0; sfx('swap');
  document.body.classList.toggle('engine', !!bike.spec.engine); document.body.classList.toggle('boat', to); document.body.classList.toggle('ev', !!bike.spec.ev);
  signText();
  $('#speed small').textContent = to ? 'knots' : 'km/h';
  if (bike.spec.ev && !drive.told) { drive.told = true; toast(touch ? 'One-pedal driving: let go of Go and the car slows, stops and holds.' : 'One-pedal driving: let go of W and the car slows, stops and holds. Shift for full power.', 5500); }
  if (from !== to) { nextGoal(); if (to) toast(touch ? 'Hold Go to sail. Drag the view to look around.' : 'W to sail, A and D to steer. Drag the view to look around.', 5000); }
  for (const b of document.querySelectorAll('#shed [data-k]')) b.ariaPressed = b.dataset.k === kind;
  for (const b of document.querySelectorAll('#shed [data-o]')) b.ariaPressed = b.dataset.o === outfit;
}

// ---------- the car's screen: drive mode and one-pedal braking ----------
const drive = { mode: 'standard', regen: 'standard' };
try { const d = JSON.parse(localStorage.getItem('doha-drive')); if (d && DRIVE_MODES[d.mode] && d.mode !== 'offroad') drive.mode = d.mode; if (d?.regen === 'low') drive.regen = 'low'; } catch { /* use the defaults */ }
let sandMode = 'offroad';   // the desert remembers a mode of its own
const dash = { gears: [...document.querySelectorAll('#dash .prnd b')], speed: $('#dash strong'), hold: $('#dash .hold'), flow: $('#dash .flow i'), fill: $('#dash .batt i i'), battery: $('#dash em'), mode: $('#mode b'), regen: $('#regen b') };
function setCar() {
  if (!bike.spec.ev) return;
  bike.state.mode = city.wild ? sandMode : drive.mode; bike.state.regen = drive.regen;
  dash.mode.textContent = DRIVE_MODES[bike.state.mode].name; dash.regen.textContent = drive.regen === 'low' ? 'Low' : 'Standard';
}
function saveDrive() { setCar(); try { localStorage.setItem('doha-drive', JSON.stringify(drive)); } catch { /* kept for this visit only */ } }
function nextMode() {
  if (!bike.spec.ev) return; const all = Object.keys(DRIVE_MODES), to = all[(all.indexOf(bike.state.mode) + 1) % all.length];
  if (city.wild) sandMode = to; else drive.mode = to; saveDrive();
}
function nextRegen() { if (bike.spec.ev) { drive.regen = drive.regen === 'low' ? 'standard' : 'low'; saveDrive(); } }
$('#mode').addEventListener('click', () => { nextMode(); $('#view').focus(); }); $('#regen').addEventListener('click', () => { nextRegen(); $('#view').focus(); });
function showDash(s) {
  for (const g of dash.gears) g.classList.toggle('on', g.textContent === s.shift);
  put(dash.speed, String(Math.round(Math.abs(s.speed) * 3.6))); put(dash.battery, `${Math.round(s.battery)}%`); dash.fill.style.transform = `scaleX(${s.battery / 100})`;
  const esc = s.stability > .3; put(dash.hold, esc ? 'Grip' : 'Hold'); dash.hold.classList.toggle('on', esc || s.hold); dash.hold.classList.toggle('esc', esc);
  dash.flow.classList.toggle('back', s.pull < 0); dash.flow.style.transform = `scaleX(${Math.abs(s.pull).toFixed(3)})`;
}

function respawn(p = city.spawn) {
  bike.reset(p.x, p.z, p.heading); wet = 0; look = lookUp = 0; watch?.reset();
  if (isBoat()) lastWet = { ...p }; else lastDry = { ...p };
  const back = isBoat() ? 18 : 5;
  camYaw = p.heading; camPos.set(p.x - Math.sin(p.heading) * back, back * .48, p.z + Math.cos(p.heading) * back);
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
  if (city.wild) { goals = built.goals.map(g => ({ h: 0, ...g })); goal = null; order = null; return; }
  const seen = new Set(), b = city.bounds;
  goals = [];
  for (const q of city.buildings) {
    if (!q.name || seen.has(q.name)) continue;
    const cx = q.ring.reduce((s, p) => s + p[0], 0) / q.ring.length, cz = q.ring.reduce((s, p) => s + p[1], 0) / q.ring.length;
    let best = null, d = Math.max(70, 30 + Math.max(...q.ring.map(p => Math.hypot(p[0] - cx, p[1] - cz))));   // a street within 70 m, or beside a very large building
    for (const r of city.roads) if (!r.tunnel && r.kind !== 'steps') for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az;
      const t = clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), x = ax + dx * t, z = az + dz * t, e = Math.hypot(x - cx, z - cz);
      if (e < d && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && !built.resolve(x, z, .8)) { d = e; best = { x, z }; }
    }
    if (best) { seen.add(q.name); goals.push({ name: q.name, h: q.height, ...best }); }
  }
  goal = null; order = null;
}
function setGoal(g) {
  goal = g; beam.visible = !!g; $('#goal').hidden = !g;
  if (g) { beam.position.set(g.x, built.hilly ? built.heightAt(g.x, g.z) - 2 : 0, g.z); $('#goal b').textContent = g.name; }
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
  if (isBoat()) seaGoals ||= theSea()?.stops([...goals].sort((a, b) => b.h - a.h)) || [];   // the tallest sights first
  const all = isBoat() ? seaGoals : goals, s = bike.state, far = all.filter(g => g !== goal && Math.hypot(g.x - s.x, g.z - s.z) > 120), from = far.length ? far : all.filter(g => g !== goal);
  setGoal(from[Math.floor(Math.random() * from.length)] || null);
}

// ---------- street picker ----------
const picker = createPicker({
  map: () => ({ image: base, scale: mapScale, x: city.bounds.minX - mapPad, z: city.bounds.minZ - mapPad }),
  me: () => bike.state,
  sights: () => ATTRACTIONS.map(a => ({ ...a, ...spotOf(a) })),
  go(s) { if (s.sight) { goSee(s); return; } if (isBoat()) choose('bicycle', outfit); respawn(s.start); sfx('travel'); streak = 0; jumped(); $('#view').focus(); },
});
const makeStreets = () => picker.fill(listStreets(city, arabic, (x, z) => !built.resolve(x, z, 1)));
// ---------- attractions: the same search finds them in every district ----------
function spotOf(a) { // where it lies on the present map, if it does
  const o = city.origin, b = city.bounds, x = (a.lon - o.lon) * 111320 * Math.cos(o.lat * Math.PI / 180), z = -(a.lat - o.lat) * 110574, m = a.place === placeNow ? 400 : 0, here = x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m;   // a sight may stand just past the edge of its own map
  return { sight: true, here, x, z, lines: [], box: here ? [x - 160, z - 160, x + 160, z + 160] : null, start: here ? { x, z, heading: 0 } : null };
}
async function goSee(a) {
  if (!spotOf(a).here) {
    toast(`Travelling to ${a.place}…`, 15000); await visit(a.place, document.createElement('small'));
    if (!spotOf(a).here) { toast('That place could not be loaded. Check your connection and try again.', 4500); return; }
  }
  if (isBoat()) choose(city.wild ? 'car' : 'bicycle', outfit);
  const { x, z } = spotOf(a), g = a.goal && goals.find(q => q.name === a.goal); let best = g || null, d = 1e9;
  const tower = city.buildings.filter(b => b.height > 60 && b.ring.some(p => Math.hypot(p[0] - x, p[1] - z) < 60)).sort((p, q) => q.height - p.height)[0];
  const off = tower ? 25 + tower.height * .4 : 25;                              // a tall tower is seen better from farther away
  if (!g) for (const r of city.roads) if (!r.tunnel && r.kind !== 'steps' && !/runway|taxiway/.test(r.kind)) for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, b = city.bounds;
    const e = Math.abs(Math.hypot(px - x, pz - z) - off) + (r.foot ? isCar() ? 90 : 25 : 0) + (r.width < 3 ? 15 : 0);       // near, on a street if there is one, but not under its walls
    if (e < d && px > b.minX && px < b.maxX && pz > b.minZ && pz < b.maxZ && !built.resolve(px, pz, isCar() ? 2.4 : 1.2) && built.surfaceAt(px, pz).type !== 'water') { d = e; best = { x: px, z: pz }; }
  }
  if (!best) best = { x: city.spawn.x, z: city.spawn.z };
  respawn({ x: best.x, z: best.z, heading: Math.atan2(x - best.x, -(z - best.z)) }); sfx('travel'); streak = 0; jumped(); toast(a.name); $('#view').focus();
  // Look up at it, so that its top is in the picture.
  if (tower) { lookUp = clamp(Math.atan(tower.height / Math.max(20, Math.hypot(x - best.x, z - best.z))) - .27, 0, bike.inside && bike.eye ? .5 : 1.05); looked = -4; }
}
function openStreets() { release(); picker.open(surf?.road); }
$('#street').addEventListener('click', openStreets);

// ---------- input ----------
const keys = new Set(), input = { throttle: 0, brake: 0, steer: 0, sprint: false, skid: false, hop: false };
const pad = { steer: 0, go: false, stop: false, sprint: false };
let ridden = false, hop = false, bestJump = 0;
const RIDE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE']);
addEventListener('keydown', e => {
  if ($('#sheet').open || $('#shed').open || $('#streets').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (RIDE.has(e.code)) { if (e.code === 'Space' && e.target.closest?.('button')) e.target.blur(); e.preventDefault(); keys.add(e.code); }
  if (e.repeat) return;
  if (e.code === 'KeyE') { hop = true; if (kind === 'bicycle') sfx('hop'); }
  if (e.code === 'KeyX') setSound(!wantSound);
  if (e.code === 'KeyC') nextCamera();
  if (e.code === 'KeyH') setBird(!isBird());
  if (isBird() && /^(Equal|NumpadAdd)$/.test(e.code)) zoomBy(.8);
  if (isBird() && /^(Minus|NumpadSubtract)$/.test(e.code)) zoomBy(1.25);
  if (e.code === 'KeyT') toggleTime();
  if (e.code === 'KeyR') respawn(isBoat() ? lastWet : lastDry);
  if (e.code === 'KeyN') { sfx('tap'); nextGoal(); }
  if (e.code === 'KeyB') bell();
  if (/^Digit[1-9]$/.test(e.code) && SHOWN[e.code[5] - 1]) choose(SHOWN[e.code[5] - 1][0], outfit);
  if (e.code === 'KeyO') { const all = Object.keys(OUTFITS); choose(kind, all[(all.indexOf(outfit) + 1) % all.length]); }
  if (e.code === 'KeyF') nextMode();
  if (e.code === 'KeyZ') nextRegen();
  if (e.code === 'KeyV') openShed();
  if (e.code === 'KeyJ' && !city.wild) work(!working);
  if (e.code === 'KeyM') openMenu();
  if (e.code === 'KeyG') { e.preventDefault(); openStreets(); }
});
addEventListener('keyup', e => keys.delete(e.code));
const release = () => { keys.clear(); Object.assign(pad, { steer: 0, go: false, stop: false }); knob(0); };
addEventListener('blur', release);
$('#view').addEventListener('pointerdown', () => $('#view').focus());
// Drag the view to look around; it swings back once you are under way again.
let look = 0, lookUp = 0, dragging = null, looked = 0;
$('#view').addEventListener('pointerdown', e => { dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; $('#view').setPointerCapture(e.pointerId); });
$('#view').addEventListener('pointermove', e => { if (dragging?.id !== e.pointerId) return; look = wrap(look - (e.clientX - dragging.x) * 4 / Math.max(innerWidth, 600)); if (bike.inside && bike.eye) look = clamp(look, -2.3, 2.3);
  const dy = (e.clientY - dragging.y) / Math.max(innerHeight, 500); if (fingers.size < 2) { if (isBird()) tiltBack = clamp((tiltBack ?? slant) - dy * 3.2, .05, 2.4); else lookUp = clamp(lookUp - dy * 2.6, bike.inside && bike.eye ? -.75 : -.35, bike.inside && bike.eye ? .8 : 1.35); }
  dragging.moved += Math.abs(e.clientX - dragging.x) + Math.abs(e.clientY - dragging.y); dragging.x = e.clientX; dragging.y = e.clientY; looked = 0; });
for (const ev of ['pointerup', 'pointercancel']) $('#view').addEventListener(ev, e => { if (ev === 'pointerup' && dragging?.moved < 8) touchScreen(e); dragging = null; });
// Zoom of the bird's-eye view: wheel, two fingers, or + and -.
$('#view').addEventListener('wheel', e => { if (isBird()) { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY, -120, 120) * .0016)); } }, { passive: false });
const fingers = new Map(); let spread = 0;
$('#view').addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); spread = 0; });
$('#view').addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size !== 2 || !isBird()) return;
  const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread && d) zoomBy(spread / d); spread = d;
});
for (const ev of ['pointerup', 'pointercancel']) $('#view').addEventListener(ev, e => { fingers.delete(e.pointerId); spread = 0; });
// A tap on the car's centre screen works its buttons.
const ray = new THREE.Raycaster();
function touchScreen(e) {
  if (!bike.inside || !bike.cabin) return;
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const at = ray.intersectObject(bike.cabin.screen)[0], what = at && bike.cabin.hit(at.uv); if (!what) return;
  sfx('tap'); if (what === 'mode') nextMode(); else if (what === 'regen') nextRegen(); else nextGoal();
}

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
const CAMS = [{ back: .36, up: 1.6, look: .2, ahead: 7, own: true }, { back: 4.6, up: 2, look: 1.2, ahead: 5 }, { back: 24, up: 19, look: 0, ahead: 9 }, { bird: true }];
// The fourth looks down from high up: `zoom` metres above the ground, or above the tallest tower close by, whose top it
// must clear. `tiltBack` is how far it leans back, set by dragging: metres back for each metre up, or null to decide itself.
let zoom = 150, summit = 0, summitTo = 0, tiltBack = null;
const isBird = () => camI === 3, zoomBy = k => { zoom = clamp(zoom * k, 45, 480); looked = 0; };
const CAM_NAMES = ['', 'Following', 'From above'];
const marker = new THREE.Group(); { // a ring and an arrow on the vehicle, drawn over everything, so that it is never lost among the roofs
  const arrow = new THREE.Shape([[0, 9.4], [2.9, 5.4], [0, 6.3], [-2.9, 5.4]].map(p => new THREE.Vector2(...p))), flat = (g, color, order) => { const m = new THREE.Mesh(g.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false })); m.renderOrder = order; marker.add(m); };
  flat(new THREE.RingGeometry(3.7, 5.2, 48), 0xffffff, 90); flat(new THREE.RingGeometry(4, 4.9, 48), 0x0b57a4, 91);
  flat(new THREE.ShapeGeometry(arrow).scale(1.22, 1.1, 1).translate(0, -.75, 0), 0xffffff, 90); flat(new THREE.ShapeGeometry(arrow), 0x0b57a4, 91);
  marker.visible = false; scene.add(marker);
}
// Four wheels or two?
const isCar = () => kind === 'car';
const OWN_CAMS = { motorbike: { 0: { back: .3, up: 1.5, look: .35, ahead: 8, own: true } }, car: { 0: { back: -1.35, up: 1.36, look: 1.05, ahead: 14, own: true }, 1: { back: 7.4, up: 2.7, look: 1.2, ahead: 6 } } };
let camI = 0, camYaw = 0, shake = 0, push = 0;
let lift = 0; // height of a raised pavement under the wheels, or of the dunes
const tilt = { climb: 0, side: 0, up: new THREE.Vector3(0, 1, 0), turn: new THREE.Quaternion() };
// Lays the vehicle on the slope it stands on. In the air it keeps its attitude and drops its nose a little.
function layOnSlope(dt) {
  const s = bike.state, d = isCar() ? 1.45 : .7, sin = Math.sin(s.heading), cos = Math.cos(s.heading), h = built.heightAt, go = 1 - Math.exp(-dt * 13);
  if (!s.airborne) {
    tilt.climb += ((h(s.x + sin * d, s.z - cos * d) - h(s.x - sin * d, s.z + cos * d)) / (2 * d) - tilt.climb) * go;
    tilt.side += (isCar() ? (h(s.x + cos * .9, s.z + sin * .9) - h(s.x - cos * .9, s.z - sin * .9)) / 1.8 - tilt.side : -tilt.side) * go;
  } else tilt.climb -= dt * .28;
  tilt.climb = clamp(tilt.climb, -1.1, 1.1);
  tilt.up.set(-tilt.climb * sin - tilt.side * cos, 1, tilt.climb * cos - tilt.side * sin).normalize();
  bike.object.quaternion.premultiply(tilt.turn.setFromUnitVectors(UP, tilt.up));
}
const UP = new THREE.Vector3(0, 1, 0);
const camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
let camBefore = 1;   // where the bird's-eye button returns to
function setBird(on) {
  if (on === isBird()) return;
  if (on) { camBefore = camI; camI = 3; toast(`Bird's-eye view. ${touch ? 'Pinch' : 'Scroll'} to zoom, drag to turn and tilt.`, 3500); } else camI = camBefore;
  $('#bird').ariaPressed = on;
}
function nextCamera() { // the views near the vehicle; from the air, back to the one before
  if (isBird()) setBird(false); else camI = (camI + 1) % 3;
  toast(CAM_NAMES[camI] || (isCar() ? "Driver's seat" : isBoat() ? 'At the helm' : "Rider's view"), 1500);
}
// Whether a building stands between the vehicle and a camera that leans back by `slope` metres for each metre of height.
function towerInTheWay(x, z, dx, dz, slope) {
  for (const b of city.buildings) {
    const p = b.ring[0], reach = b.height * slope; if (b.height < 9 || Math.hypot(p[0] - x, p[1] - z) > reach + 160) continue;
    for (let d = 4; d < reach; d += 5) { const px = x + dx * d, pz = z + dz * d; let hit = false; for (let r = b.ring, i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > pz) !== (r[j][1] > pz) && px < (r[j][0] - r[i][0]) * (pz - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; if (hit) return true; }
  }
  return false;
}
let slant = .55, slantTo = .55;
function birdCamera(dt) {
  const s = bike.state, yaw = camYaw + look, dx = -Math.sin(yaw), dz = Math.cos(yaw), y = (s.y || 0) + lift;
  if (frame % 30 === 0 || !marker.visible) { summitTo = 0; for (const b of city.buildings) if (b.height > 60 && b.height > summitTo && Math.hypot(b.ring[0][0] - s.x, b.ring[0][1] - s.z) < 320) summitTo = b.height; }
  summit += (summitTo - summit) * (1 - Math.exp(-dt * 1.6)); const up = zoom + summit * .92, k = up / 150;
  if (tiltBack !== null) slantTo = tiltBack; else if (frame % 12 === 0) slantTo = [.55, .3, .08].find(q => q < .1 || !towerInTheWay(s.x, s.z, dx, dz, q));   // straight down among towers
  slant += (slantTo - slant) * (1 - Math.exp(-dt * (tiltBack === null ? 2.2 : 7)));
  camPos.lerp(new THREE.Vector3(s.x + dx * up * slant, y + up, s.z + dz * up * slant), 1 - Math.exp(-dt * 6)); shake = 0;
  camera.position.copy(camPos); camera.up.set(0, 1, 0); camera.lookAt(camAim.set(s.x - dx * up * .1 * Math.min(1, slant / .55), y + up * .32 * clamp(slant - .7, 0, 1), s.z - dz * up * .1 * Math.min(1, slant / .55)));
  marker.position.set(s.x, y + .4, s.z); marker.rotation.y = -s.heading; marker.scale.setScalar(Math.max(k, bike.spec.radius * .28));
  const fov = innerWidth < innerHeight ? 62 : 54; if (Math.abs(camera.fov - fov) > .05) { camera.fov = mix(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
}
// In the driver's seat the head moves with the body of the car, on its springs and over the dunes.
const headTurn = new THREE.Euler(0, 0, 0, 'YXZ'), headQ = new THREE.Quaternion();
function seatCamera(dt) {
  const s = bike.state, tall = innerWidth < innerHeight; bike.eye.updateWorldMatrix(true, false);
  camera.position.setFromMatrixPosition(bike.eye.matrixWorld); camera.quaternion.setFromRotationMatrix(bike.eye.matrixWorld);
  shake = Math.max(0, shake - dt * 1.8); camera.position.y += (Math.random() - .5) * shake * .05;
  const glance = look ? 0 : clamp(s.steer * 1.1, -.16, .16);                    // the eyes lead into the corner
  camera.quaternion.multiply(headQ.setFromEuler(headTurn.set((tall ? -.2 : -.13) + lookUp, -look - glance, 0))); camPos.copy(camera.position);
  const fov = (tall ? 78 : 62) + clamp(Math.abs(s.speed), 0, 30) * .22;
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = Math.abs(camera.fov - fov) > 12 ? fov : mix(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
}
function moveCamera(dt) {
  const s = bike.state, c = bike.spec.cams?.[camI] || OWN_CAMS[kind]?.[camI] || (isCar() && OWN_CAMS.car[camI]) || CAMS[camI], first = !!c.own; if (bike.inside !== first) lookUp = Math.min(lookUp, .5); bike.ownView = first; document.body.classList.toggle('cabin', first && !!bike.eye && innerWidth > innerHeight);
  camYaw += wrap(s.heading - camYaw) * (first ? 1 : 1 - Math.exp(-dt * 3.6));
  if ((look || lookUp) && !dragging && (looked += dt) > (isBoat() ? 6 : 1.5) && Math.abs(s.speed) > 1) { look *= Math.exp(-dt * 1.5); lookUp *= Math.exp(-dt * 1.5); if (Math.abs(look) < .002) look = 0; if (Math.abs(lookUp) < .002) lookUp = 0; }
  if (isBird()) { const was = marker.visible; birdCamera(dt); if (!was) { summit = summitTo; marker.visible = true; } }
  else marker.visible = false;
  beam.scale.x = beam.scale.z = isBird() ? Math.max(1, (zoom + summit) / 55) : 1;
  if (isBird()) return;
  if (first && bike.eye) { seatCamera(dt); return; }
  const yaw = camYaw + look, dx = -Math.sin(yaw), dz = Math.cos(yaw), y = (s.y || 0) + lift, hilly = built.hilly && !isBoat(), follow = first || hilly ? 1 : .5;
  let back = c.back;
  if (camI === 1 && !isBoat()) for (let d = .8; d <= c.back; d += .4) if (built.resolve(s.x + dx * d, s.z + dz * d, .25)) { back = Math.max(.9, d - .4); break; }
  push += ((bike.spec.ev && !first && camI === 1 ? clamp(s.accel * .1, -.55, .75) : 0) - push) * (1 - Math.exp(-dt * 3)); if (back === c.back) back += push;   // falls behind as the car pulls away, closes up as it brakes
  const want = new THREE.Vector3(s.x + dx * back, c.up + y * follow + Math.max(0, c.back - back - 1) * .25 * !first, s.z + dz * back);
  if (hilly && !first) want.y = Math.max(want.y, built.heightAt(want.x, want.z) + 1.5);   // never inside a dune
  camPos.lerp(want, first ? 1 : 1 - Math.exp(-dt * 9));
  if (hilly) camPos.y = Math.max(camPos.y, built.heightAt(camPos.x, camPos.z) + .9);
  shake = Math.max(0, shake - dt * 1.8);
  camera.position.copy(camPos);
  camera.position.x += (Math.random() - .5) * shake * .25; camera.position.y += (Math.random() - .5) * shake * .25;
  camAim.set(s.x - dx * c.ahead, c.look + y * follow + (hilly ? tilt.climb * c.ahead * (first ? 1 : .3) : 0), s.z - dz * c.ahead);
  camera.up.set(0, 1, 0); camera.lookAt(camAim); if (lookUp) camera.rotateX(lookUp);   // dragged up, to see the tops of the towers
  if (first && !isCar() && !isBoat()) { // the head moves with the bike, but stays more level than it
    camera.position.x += Math.cos(camYaw) * Math.sin(s.lean) * 1.1; camera.position.z += Math.sin(camYaw) * Math.sin(s.lean) * 1.1; camera.position.y -= (1 - Math.cos(s.lean)) * 1.2;
    camera.rotateZ(-s.lean * .55);
  }
  if (first && bike.spec.ev) { camera.rotateX(s.pitch * .7); camera.rotateZ(s.lean * .8); camera.position.y += s.heave * .8; }   // you sit in the body, on its springs
  const fov = (first ? 66 : 56) + (innerWidth < innerHeight ? 8 : 0) + clamp(Math.abs(s.speed), 0, 15) * .9;
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = mix(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
}

// ---------- minimap ----------
const mapEl = $('#map'), mapC = mapEl.getContext('2d'), base = document.createElement('canvas');
let mapScale = 1, mapPad = 60;
function drawBaseMap() {
  const b = city.bounds; mapPad = hasSea(city) && b.maxX - b.minX < 3000 ? 500 : 60;   // room to sail
  const pad = mapPad, w = b.maxX - b.minX + pad * 2, h = b.maxZ - b.minZ + pad * 2;
  mapScale = Math.min(2, 2600 / Math.max(w, h));
  base.width = w * mapScale; base.height = h * mapScale;
  const c = base.getContext('2d');
  c.fillStyle = city.wild ? '#dcb98d' : '#ecdcc4'; c.fillRect(0, 0, base.width, base.height);
  c.scale(mapScale, mapScale); c.translate(pad - b.minX, pad - b.minZ);
  if (built.relief) { c.drawImage(built.relief(), b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ); return; }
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
  mapC.setTransform(1, 0, 0, 1, 0, 0); mapC.fillStyle = isBoat() ? '#7fb9cf' : city.wild ? '#dcb98d' : '#ecdcc4'; mapC.fillRect(0, 0, S, S);
  mapC.translate(S / 2, S * .6); mapC.rotate(-camYaw);
  mapC.save(); mapC.scale(z / mapScale, z / mapScale);
  mapC.drawImage(base, -(s.x - b.minX + mapPad) * mapScale, -(s.z - b.minZ + mapPad) * mapScale); mapC.restore();
  if (goal) {
    let gx = (goal.x - s.x) * z, gz = (goal.z - s.z) * z; const d = Math.hypot(gx, gz), max = S * .36;
    if (d > max) { gx *= max / d; gz *= max / d; }
    mapC.beginPath(); mapC.arc(gx, gz, 11, 0, TAU); mapC.fillStyle = '#8a1538'; mapC.fill(); mapC.lineWidth = 4; mapC.strokeStyle = '#fff'; mapC.stroke();
  }
  mapC.rotate(s.heading);
  mapC.beginPath(); mapC.moveTo(0, -17); mapC.lineTo(12, 13); mapC.lineTo(0, 7); mapC.lineTo(-12, 13); mapC.closePath();
  mapC.fillStyle = '#0b57a4'; mapC.fill(); mapC.lineWidth = 3; mapC.strokeStyle = '#fff'; mapC.stroke();
}

// ---------- red-light cameras and challans (traffic fines) ----------
// The fine and the points for driving through a red light in Qatar, as reported by The Peninsula in February 2024.
const FINE = 6000, POINTS = 7;
let watch = null, evidence = null, slipT = 0, challans = { count: 0, total: 0, points: 0, list: [] };
try { const c = JSON.parse(localStorage.getItem('doha-challans')); if (c && Number.isFinite(c.count) && Number.isFinite(c.total) && Array.isArray(c.list)) challans = { points: 0, ...c }; } catch { /* a clean record */ }
const saveChallans = () => { try { localStorage.setItem('doha-challans', JSON.stringify(challans)); } catch { /* kept for this visit only */ } showChallans(); };
const riyals = n => `QR ${n.toLocaleString('en')}`;
function caught(signal) {
  const flash = $('#flash'); flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); sfx('camera');
  if (kind !== 'car' && kind !== 'motorbike') { toast(`Red light! In a car or on a motorbike that is a ${riyals(FINE)} challan.`, 4500); return; }
  const now = new Date(), street = surf?.road || 'Doha';
  challans.count++; challans.total += FINE; challans.points += POINTS;
  challans.list.unshift({ street, vehicle: bike.spec.name, at: now.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), fine: FINE }); challans.list.length = Math.min(20, challans.list.length); saveChallans();
  evidence = signal;
  $('#challan [data-f=street]').textContent = street; $('#challan [data-f=time]').textContent = challans.list[0].at; $('#challan [data-f=vehicle]').textContent = bike.spec.name; $('#challan [data-f=fine]').textContent = riyals(FINE); $('#challan [data-f=points]').textContent = `${POINTS} points`;
  $('#challan [data-f=total]').textContent = challans.count > 1 ? `${challans.count} challans so far, ${riyals(challans.total)} in all` : 'Your first challan. Stop behind the line on red.';
  $('#challan').hidden = false; clearTimeout(slipT); slipT = setTimeout(() => $('#challan').hidden = true, 11000);
}
/** The picture on the slip: the scene from the camera on its pole, drawn once, small, with its flash. */
function takePhoto() {
  const [cx, cz] = evidence.camera, s = bike.state, W = 336, H = 190, own = bike.inside, o = bike.object, at = o.position.clone(), turn = o.quaternion.clone(), hold = [marker.visible, beam.visible]; evidence = null;
  const outside = v => { bike.ownView = v; bike.step(0, input, world); o.position.copy(at); o.quaternion.copy(turn); };   // in the driver's seat the outside of the vehicle is hidden
  if (own) outside(false); marker.visible = beam.visible = false;
  const d = Math.hypot(s.x - cx, s.z - cz), cam = new THREE.PerspectiveCamera(clamp(1500 / Math.max(d, 14), 22, 62), W / H, .1, 900), t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }), px = new Uint16Array(W * H * 4);
  cam.position.set(cx + (s.x - cx) / Math.max(d, 1) * .75, 3.6, cz + (s.z - cz) / Math.max(d, 1) * .75); cam.lookAt(s.x, 1.1, s.z);   // in front of its own housing
  const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(t); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(t, 0, 0, W, H, px); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto; t.dispose();
  if (own) outside(true); [marker.visible, beam.visible] = hold;
  const c = $('#challan canvas').getContext('2d'), img = c.createImageData(W, H), gain = renderer.toneMappingExposure * (1.7 + night * 1.9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((H - 1 - y) * W + x) * 4, j = (y * W + x) * 4; const q = [0, 1, 2].map(k => THREE.DataUtils.fromHalfFloat(px[i + k])), top = Math.max(...q, 1e-5), f = (1 - Math.exp(-top * gain)) / top; for (let k = 0; k < 3; k++) img.data[j + k] = 255 * Math.min(1, q[k] * f) ** .4545; img.data[j + 3] = 255; }   // by the brightest colour, so that a red lamp stays red
  c.putImageData(img, 0, 0); c.fillStyle = '#000a'; c.fillRect(0, H - 22, W, 22); c.fillStyle = '#fff'; c.font = '600 12px "Readex Pro",sans-serif'; c.textBaseline = 'middle'; c.fillText(`RED LIGHT  ${challans.list[0]?.at || ''}`, 8, H - 11); c.fillStyle = '#ff3b30'; c.beginPath(); c.arc(W - 14, H - 11, 5, 0, TAU); c.fill();
}
function showChallans() {
  $('#fines summary span').textContent = challans.count ? `Challans: ${challans.count} · ${riyals(challans.total)}` : 'Challans: none';
  $('#fines ul').innerHTML = ''; for (const f of challans.list) { const li = document.createElement('li'); li.textContent = `${f.at}: red light, ${f.street} (${f.vehicle}), ${riyals(f.fine)}`; $('#fines ul').append(li); }
  $('#fines p').textContent = challans.count ? `${challans.points} points on your licence. Only in this game: nobody has to pay.` : 'Cameras watch the traffic lights. Stop behind the line on red.'; $('#clearfines').hidden = !challans.count;
}
$('#clearfines').addEventListener('click', () => { challans = { count: 0, total: 0, points: 0, list: [] }; saveChallans(); });
$('#challan button').addEventListener('click', () => { $('#challan').hidden = true; $('#view').focus(); });
showChallans();

// ---------- HUD ----------
const SURF = { asphalt: 'Street', path: 'Path', grass: 'On the grass', sand: 'On sand', paving: 'Pavement', water: 'In the water' };
const plateB = $('#plate b'), plateS = $('#plate span'), speedB = $('#speed b'), stam = $('#speed i'), dist = $('#speed span');
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
let toastT = 0;
function toast(t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }
let wet = 0, surf = null;
function hud() {
  const s = bike.state, ar = surf.road && arabic.get(surf.road);
  put(plateB, isBoat() ? 'On the water' : ar || surf.road || (city.wild && surf.type === 'sand' ? 'Open desert' : SURF[surf.type])); put(plateS, ar ? surf.road : ''); plateS.hidden = !ar;
  put(speedB, String(Math.round(Math.abs(s.speed) * (isBoat() ? 1.944 : 3.6))));
  if (bike.spec.ev) showDash(s);
  if (bike.inside && bike.cabin && frame % 6 < 2) { const d = goal ? Math.hypot(goal.x - s.x, goal.z - s.z) : 0; bike.cabin.draw({ state: s, map: mapEl, mode: DRIVE_MODES[s.mode].name, regen: drive.regen === 'low' ? 'Low' : 'Standard', goal: goal?.name, far: d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 5) * 5 + ' m' }); }
  stam.style.transform = `scaleX(${clamp(s.stamina ?? 1, 0, 1)})`;
  put(dist, `${(s.distance / 1000).toFixed(2)} km ${isBoat() ? 'sailed' : 'ridden'}`);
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
    if (!working && d < (isBoat() ? 30 : city.wild ? 16 : 9)) { toast(isBoat() ? `${goal.name}: a fine view from here` : `You reached ${goal.name}`); sfx('arrive', streak++); nextGoal(); }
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
  set(audio.tyre, Math.min(.25, v * .02 * (surf.roll > 1.2 ? 2 : 1))); set(audio.skid, bike.spec.ev ? (surf.type === 'sand' || s.airborne ? 0 : clamp(s.slip - .25, 0, .6) * .22) : input.skid && v > 1.5 ? .12 : 0);
  const hush = bike.spec.electric ? .35 : 1, m = audio.motor, car = isCar() || isBoat(), gear = Math.floor(v / 6), rev = v < .3 ? 0 : (v - gear * 6) / 6 * .7 + Math.min(.3, gear * .1);
  set(m, bike.spec.engine ? (input.throttle ? .07 : .035) * hush : 0); m.q.frequency.setTargetAtTime((car ? 260 : 500) + rev * 700 + input.throttle * 250, now, .08);
  if (bike.spec.ev) { // no gears: a whine that climbs with speed, louder under power or regeneration
    set(m, v < .3 ? 0 : .006 + Math.abs(s.pull) * .022); m.q.frequency.setTargetAtTime(700 + v * 30, now, .06);
    for (const { o, k } of m.saws) o.frequency.setTargetAtTime((120 + v * 27) * (k < 1 ? 1.5 : 1), now, .05);
  } else for (const { o, k } of m.saws) o.frequency.setTargetAtTime((car ? 48 : bike.spec.electric ? 190 : 85) * (1 + rev * 1.7) * k, now, .07);
  if (!bike.spec.engine && !input.throttle && v > 1) { clickPhase += v * dt * 5; if (clickPhase > 1) { clickPhase %= 1; sfx('freewheel'); } } // freewheel
  if (s.hits !== hits) { hits = s.hits; if (s.impact > .8) sfx('crash', Math.min(1, s.impact / 8)); }
}

// The loops hold their last level, so fade them while the ride is paused.
function hush() { if (audio) for (const n of [audio.wind, audio.tyre, audio.skid, audio.motor]) n.g.gain.setTargetAtTime(0, audio.ctx.currentTime, .05); }
function showSound() {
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
  if (e.target.closest?.('#mute,[data-t=sound]') || e.code === 'KeyX') return;   // these decide for themselves
  if (wantSound && !soundOn) setSound(true, false);
  if (soundOn && audio.ctx.state !== 'running' && !document.hidden) audio.ctx.resume();
};
for (const ev of ['pointerup', 'keydown']) addEventListener(ev, wake, true);
document.addEventListener('visibilitychange', () => { if (soundOn) audio.ctx[document.hidden ? 'suspend' : 'resume'](); });
// Every button clicks, apart from those with a sound of their own.
addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('#mute,[data-t=sound],[data-t=work],#pedals,#work,#sgo,[data-k],[data-o]')) sfx('tap'); });

// ---------- menu ----------
$('#keys').innerHTML = (touch
  ? [['Deliver', 'start a shift: collect an order, stop at the light, beat the clock'], ['Vehicle', 'choose a bicycle, scooter, car or boat, and an outfit'], ['Look around', 'drag the view; drag up to see the tops of the towers'], ['Camera', 'tap for the next view'], ['Bird\'s eye', 'tap to go up or come back; pinch to zoom, drag to tilt'], ['Streets and sights', 'tap the blue sign to search'], ['Steer', 'left pad'], ['Go', 'hold; double tap and hold to sprint'], ['Brake', 'hold; keep holding to roll back'], ['In the car', 'let go of Go to slow down and stop; tap the car screen for the drive mode and one-pedal strength'], ['Destination', 'tap the arrow to skip to another place or order']]
  : [['W S', 'go, brake and reverse'], ['1 to 6', 'bicycle, e-scooter, motorbike, car, yacht, dhow'], ['drag', 'look around, and up at the towers'], ['O', 'next outfit'], ['J', 'start or end a delivery shift'], ['V', 'choose vehicle and outfit'], ['A D', 'steer'], ['Shift', 'sprint; in the car, full power'], ['F Z', 'car: drive mode, one-pedal strength. Let go of W to slow down and stop'], ['Space', 'skid, or handbrake in the car'], ['E', 'hop, on the bicycle'], ['C', 'camera: own view, following, from above'], ['H', 'bird\'s-eye view on or off'], ['+ −', 'zoom the bird\'s-eye view; the mouse wheel does too'], ['T', 'day, sunset, night'], ['G', 'find a street or an attraction'], ['N', 'another destination'], ['X', 'sound on or off'], ['R', 'back on the street'], ['B', 'bell, with sound on'], ['M', 'menu']]
).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
$('#district').innerHTML = Object.keys(DISTRICTS).map(d => `<option>${d}</option>`).join('');
const sheet = $('#sheet');
const ICON = {
  escooter: '<circle cx="9" cy="21" r="3.500"/><circle cx="35" cy="21" r="3.500"/><path d="M12 20h17l4-3L30 2h-5M33 17l2 4"/>',
  bicycle: '<circle cx="11" cy="18" r="6.5"/><circle cx="35" cy="18" r="6.5"/><path d="M11 18l7-11h12l-9 11zM18 7l3 11M30 7l5 11M28 3h5M15 6h6"/>',
  motorbike: '<circle cx="9" cy="19" r="5.5"/><circle cx="37" cy="19" r="5.5"/><path d="M9 19h6l4-8h10l3 5M19 11H8M29 11l3-6h-5M32 5l5 14M15 19h13l4-3"/>',
  yacht: '<path d="M3 17h40l-5 6H8zM12 17l4-7h13l5 7M20 10V6h7M36 17v-5"/>',
  dhow: '<path d="M2 13q8 5 20 5t21-7l-6 12H9zM21 18V2M21 3L8 15M21 3q11 5 9 13"/>',
  car: '<path d="M4 19v-7l6-1 5-7h15l7 7 6 1v7h-4M15 19h16M4 19h3M15 11h21M23 4v7"/><circle cx="11" cy="20" r="4"/><circle cx="35" cy="20" r="4"/>',
};
$('#vehicles').innerHTML = SHOWN.map(([k, v]) => `<button data-k="${k}"${v.boat ? ' data-boat' : ''} aria-pressed="${k === kind}"><svg viewBox="0 0 46 26" aria-hidden="true">${ICON[k] || ICON.car}</svg>${v.name}</button>`).join('');
$('#outfits').innerHTML = Object.entries(OUTFITS).map(([k, v]) => `<button data-o="${k}" aria-pressed="${k === outfit}"><i style="background:linear-gradient(90deg,${v.swatch[0]} 62%,${v.swatch[1]} 62%)"></i>${v.name}</button>`).join('');
$('#shed').addEventListener('click', e => { const b = e.target.closest('[data-k],[data-o]'); if (b) choose(b.dataset.k || kind, b.dataset.o || outfit); else if (e.target === $('#shed')) $('#shed').close(); });
// While the picker is open the view shifts up, so that the vehicle stays in sight above it.
function openShed() { release(); $('#shed').showModal(); camera.setViewOffset(innerWidth, innerHeight, 0, Math.min($('#shed').offsetHeight * .62, innerHeight * .34), innerWidth, innerHeight); }
$('#shed').addEventListener('close', () => camera.clearViewOffset());
function openMenu() { release(); hush(); $('#err').textContent = ''; tiles(); places(); sheet.showModal(); sheet.scrollTop = 0; }
showSound();
const TIMES = [[0, 'Day'], [.36, 'Sunset'], [1, 'Night']];
function toggleTime(to) { // day, sunset, night, and round again; the button names what comes next
  let i = TIMES.findIndex(t => t[0] === nightGoal); i = TIMES.some(t => t[0] === to) ? TIMES.findIndex(t => t[0] === to) : (i + 1) % 3;
  nightGoal = TIMES[i][0]; $('#time').textContent = TIMES[(i + 1) % 3][1];
}
const click = (id, f) => $(id).addEventListener('click', f);
// The big buttons at the top of the menu. Each shows its present state and closes the menu, unless there is more to see.
const TILE = {
  ride: ['Vehicle', '<circle cx="6" cy="16" r="3.6"/><circle cx="18" cy="16" r="3.6"/><path d="M6 16l4-7h5l3 7M9 7h3M10 9l4 7"/>', () => { sheet.close(); openShed(); }],
  street: ['Search', '<path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>', () => { sheet.close(); openStreets(); }],
  work: ['Deliver', '<path d="M4 9h16v11H4zM4 9l2-4h12l2 4M12 5v4M9 13h6"/>', () => { sheet.close(); if (city.wild) { toast('No deliveries out here. Aim for the crests instead.'); return; } if (isBoat()) choose('bicycle', outfit); work(!working); }, () => working ? 'End shift' : 'Deliver', () => working],
  boat: ['Boat', '<path d="M3 16h18l-3 5H6zM12 16V3M12 4l7 9h-7M12 7l-5 6h5"/>', () => { choose(isBoat() ? city.wild ? 'car' : 'bicycle' : 'yacht', outfit); sheet.close(); }, () => isBoat() ? 'To land' : 'Boat', () => isBoat()],
  time: ['Time', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>', () => { toggleTime(); tiles(); }, () => TIMES.find(t => t[0] === nightGoal)?.[1] || 'Time'],
  cam: ['Camera', '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.600"/>', () => { nextCamera(); sheet.close(); }],
  sound: ['Sound', '<path d="M4 9v6h4l5 4V5L8 9zM16 9q3 3 0 6M18.500 6.500q5 5.500 0 11"/>', () => { setSound(!wantSound); tiles(); }, () => wantSound ? 'Sound on' : 'Sound off', () => wantSound],
  start: ['Restart', '<path d="M4 12a8 8 0 1 0 3-6.200M4 4v5h5"/>', () => { respawn(home()); jumped(); sheet.close(); }],
};
function tiles() {
  $('#tiles').innerHTML = Object.entries(TILE).map(([k, [name, icon, , label, on]]) => `<button data-t="${k}"${on ? ` aria-pressed="${!!on()}"` : ''}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label ? label() : name}</button>`).join('');
}
$('#tiles').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const k = b.dataset.t; TILE[k][2](); if (sheet.open) $(`[data-t="${k}"]`).focus(); });

// Every place that comes with the game, one tap away.
let placeNow = 'West Bay';
const SAILS = new Set(['West Bay', 'The Pearl and Gewan Island', 'Lusail', 'Katara Cultural Village', 'Museums and the Corniche', 'Old Doha Port and Mina District', 'Hamad International Airport', 'Inland Sea (Khor Al Adaid)']);
function places() {
  $('#places').innerHTML = Object.entries(BUNDLED).map(([name, p]) => `<button data-p="${name}"${name === placeNow ? ' aria-current="true"' : ''}><span><b>${name}</b><small>${p.about}</small></span>${SAILS.has(name) ? '<svg class="ico" viewBox="0 0 24 24" role="img" aria-label="Boats"><path d="M3 16h18l-3 5H6zM12 16V3M12 4l7 9h-7"/></svg>' : ''}</button>`).join('');
}
$('#places').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { $('#district').value = b.dataset.p; showLive(); visit(b.dataset.p, b.querySelector('small')); } });
// Loads a bundled place, or a district from OpenStreetMap. `note` is where progress is shown.
let visiting = false;
async function visit(name, note) {
  if (visiting) return; visiting = true;
  const own = BUNDLED[name], buttons = document.querySelectorAll('#places button, #live'), was = note.textContent;
  for (const b of buttons) b.disabled = true; note.textContent = 'Loading…'; $('#err').textContent = '';
  try {
    if (own) { const r = await fetch(own.map); if (!r.ok) throw new Error('map file ' + r.status); const map = await r.json(); await new Promise(r => setTimeout(r, 30)); await swap(map, name); }   // the pause lets "Loading" show before the city is built
    else await swap(await fetchOverpass(DISTRICTS[name]), name);
  } catch (x) { $('#err').textContent = own ? `This place could not be loaded (${x.message}). Check your connection and try again.` : `OpenStreetMap's query server did not answer (${x.message}). Try again in a minute.`; }
  visiting = false; note.textContent = was; for (const b of buttons) b.disabled = false; showLive(); places();
}
click('#menu', openMenu); click('#garage', openShed); click('#ride', () => $('#shed').close()); click('#cam', nextCamera); click('#bird', () => setBird(!isBird())); click('#time', () => toggleTime()); click('#goal', nextGoal);
click('#resume', () => sheet.close()); click('#work', () => work(!working));
for (const id of ['#mute']) click(id, () => setSound(!wantSound));
click('#copyq', async e => {
  const q = overpassQuery(DISTRICTS[$('#district').value]);
  try { await navigator.clipboard.writeText(q); e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy the map query', 1800); }
  catch { $('#err').textContent = 'Copying was blocked. The query: ' + q; }
});
// Claude's page viewer blocks calls to other hosts, so the live button shows only where the page is hosted elsewhere.
const online = /^https?:$/.test(location.protocol) && !/claude/i.test(location.hostname);
function showLive() { const own = BUNDLED[$('#district').value]; $('#live').hidden = !own && !online; $('#live').textContent = own ? 'Ride here' : 'Load from OpenStreetMap'; }
$('#district').addEventListener('change', showLive); showLive();
async function swap(json, name = null) {
  try { if (typeof json === 'string') json = JSON.parse(json); await loadLandmarks(json.bbox); setCity(json); custom = true; placeNow = name; nextGoal(); sheet.close(); toast(city.wild ? 'Keep your speed up the gentle side, then fly off the crest.' : name ? `Welcome to ${name}` : 'New map loaded', city.wild ? 5500 : 2600); }
  catch (e) { $('#err').textContent = e instanceof SyntaxError ? 'This file is not valid JSON.' : e.message; }
}
click('#live', () => visit($('#district').value, $('#live')));
const readFile = async f => f && swap(await f.text());
$('#file').addEventListener('change', e => { readFile(e.target.files[0]); e.target.value = ''; });
click('#openfile', () => $('#file').click());
addEventListener('dragover', e => { e.preventDefault(); if (!sheet.open) openMenu(); $('#drop').open = true; $('#drop').classList.add('over'); });
addEventListener('dragleave', () => $('#drop').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('#drop').classList.remove('over'); readFile(e.dataTransfer.files[0]); });

// ---------- loop ----------
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); film?.composer.setPixelRatio(ratio); film?.composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
let last = 0, slow = 0, frame = 0;
const overhead = new THREE.Vector3(), me = { x: 0, z: 0, speed: 0, heading: 0, radius: .7 };
function update(dt) {
  readInput();
  if (built.hilly) bike.object.rotation.set(0, 0, 0);
  bike.step(dt, input, isBoat() ? sea.world : world);
  const s = bike.state;
  if (s.landed) { // a jump is over
    const j = s.landed; s.landed = null;
    if (j.hit > 3) { shake = Math.max(shake, Math.min(1, j.hit / 14)); sfx('crash', Math.min(.6, j.hit / 24)); built.spray?.(1 / 6, s, built.heightAt(s.x, s.z), 1, .9); }
    if (j.time > .8) { const best = j.time > bestJump; if (best) bestJump = j.time; toast(`${best ? 'Best jump yet' : j.time > 1.8 ? 'Huge air' : 'Nice jump'}: ${j.time.toFixed(1)} s, ${Math.round(j.length)} m`, 2600); }
  }
  surf = built.surfaceAt(s.x, s.z);
  if (isBoat()) { wet = 0; if (frame % 60 === 0) lastWet = { x: s.x, z: s.z, heading: s.heading }; }
  else if (surf.type === 'water') { if (!wet) sfx('splash'); wet += dt; if (wet > 1.2) { toast('That was the water. Back to dry land.'); respawn(lastDry); } }
  else { wet = 0; if ((surf.road || (city.wild && !s.airborne && surf.type === 'sand')) && !s.crashed && frame % 30 === 0) lastDry = { x: s.x, z: s.z, heading: s.heading }; }
  if (watch && !isBoat() && !s.crashed) { const c = watch.step(dt, s.x, s.z, s.heading, s.speed, isCar() ? 2.2 : .8); if (c) caught(c.signal); }
  runJob(dt);
  if (s.impact > 1.5) shake = Math.max(shake, Math.min(1, s.impact / 8));
  if (night !== nightGoal) { night = nightGoal > night ? Math.min(1, night + dt / 1.6) : Math.max(0, night - dt / 1.6); applyTime(night); }
  if (isBoat()) lift = 0;
  else if (built.hilly) {
    lift = built.heightAt(s.x, s.z); layOnSlope(dt);
    const v = Math.abs(s.speed); if (!s.airborne && v > 3 && surf.type === 'sand') built.spray(dt, s, lift, clamp((v - 3) / 14, 0, 1) * (.35 + s.slip * 1.6 + Math.abs(s.steer) * 1.2 + (input.throttle ? .25 : 0)), isCar() ? .8 : .12);
  } else lift += ((built.heightAt?.(s.x, s.z) || 0) - lift) * (1 - Math.exp(-dt * 14));
  bike.object.position.y += lift;
  moveCamera(dt);
  me.x = s.x; me.z = s.z; me.speed = s.speed; me.heading = s.heading; me.radius = isCar() ? 1.6 : isBoat() ? 3 : .7;
  // From high up, what matters is around the vehicle and not around the camera. Beyond 60 m from the rider, traffic and
  // people are kept on all sides instead of only in front.
  const around = isBird() ? overhead.set(s.x + Math.sin(camYaw) * 61, 3, s.z - Math.cos(camYaw) * 61) : camera.position, ahead = isBird() ? 0 : 55;
  traffic?.update(dt, me, around); people?.update(dt, me, around);
  light.follow(camera.position, s.x + Math.sin(camYaw) * ahead, s.z - Math.cos(camYaw) * ahead, dt);
  const fx = Math.sin(s.heading), fz = -Math.cos(s.heading), nose = isCar() ? 2.4 : isBoat() ? 8 : .7;
  lamp.position.set(s.x + fx * nose, 1 + lift, s.z + fz * nose); lamp.target.position.set(s.x + fx * 12, lift + (built.hilly ? tilt.climb * 12 : 0), s.z + fz * 12);
  built.update(dt, around);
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
  if (frame > 120 && slow > .027) { if (behind?.on && bike.inside && bike.eye) { behind.on = false; behind.given = null; slow = .018; } else if (ratio > 1.25) { ratio = Math.max(1.25, ratio - .25); resize(); slow = .018; } else if (film?.on) { film.on = false; slow = .018; } else if (ratio > 1) { ratio = 1; resize(); slow = .018; } else if (sun.castShadow && slow > .034) { sun.castShadow = false; slow = .018; } }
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
    const [map] = await Promise.all([readMap('data/doha.json'), loadLandmarks([51.524, 25.316, 51.534, 25.326])]);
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
window.ride = { step: (dt, n = 1) => { for (let i = 0; i < n; i++) update(dt); }, draw, get traffic() { return traffic; }, get people() { return people; }, get built() { return built; }, get bike() { return bike; }, choose, camera, work, picker, get order() { return order; }, get shift() { return shift; }, keys, renderer, respawn, get city() { return city; }, get goals() { return goals; }, setCity, goSee, ATTRACTIONS, look: (a, b = 0) => { look = a; lookUp = b; }, mirrors: () => behind, night: t => { night = nightGoal = t; applyTime(t); }, cam: i => { setBird(i === 3); if (i < 3) camI = i; }, zoom: (z, t = null) => { zoom = z; tiltBack = t; }, sharpness: r => { ratio = r; resize(); } };
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
